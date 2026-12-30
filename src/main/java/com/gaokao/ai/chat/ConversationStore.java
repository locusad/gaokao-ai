package com.gaokao.ai.chat;

import com.gaokao.ai.config.AppProperties;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.stereotype.Component;

/**
 * 内存会话存储。适合单机演示；生产环境可替换为 Redis 或数据库实现。
 */
@Component
public class ConversationStore {

    private final ConcurrentHashMap<String, Conversation> conversations = new ConcurrentHashMap<>();
    private final AppProperties.Chat properties;
    private final Clock clock;

    public ConversationStore(AppProperties appProperties, Clock clock) {
        this.properties = appProperties.chat();
        this.clock = clock;
    }

    public Conversation find(String id) {
        if (id == null || id.isBlank()) {
            return null;
        }
        Conversation conversation = conversations.get(id);
        if (conversation == null) {
            return null;
        }
        if (isExpired(conversation)) {
            conversations.remove(id, conversation);
            return null;
        }
        return conversation;
    }

    public Conversation create(boolean teacherMode) {
        Instant now = clock.instant();
        purgeExpired(now);
        int maxConversations = Math.max(1, properties.maxConversations());
        while (conversations.size() >= maxConversations) {
            evictOldest();
        }
        String id = UUID.randomUUID().toString();
        Conversation conversation = new Conversation(id, teacherMode, now, properties.maxHistoryMessages());
        conversations.put(id, conversation);
        return conversation;
    }

    public void touch(Conversation conversation) {
        conversation.touch(clock.instant());
    }

    private boolean isExpired(Conversation conversation) {
        Instant lastAccess = conversation.lastAccessAt();
        return lastAccess.plus(Duration.ofMinutes(Math.max(1, properties.historyTtlMinutes())))
                .isBefore(clock.instant());
    }

    private void purgeExpired(Instant now) {
        conversations.entrySet().removeIf(entry -> {
            Instant lastAccess = entry.getValue().lastAccessAt();
            return lastAccess.plus(Duration.ofMinutes(Math.max(1, properties.historyTtlMinutes()))).isBefore(now);
        });
    }

    private void evictOldest() {
        conversations.values().stream()
                .min(Comparator.comparing(Conversation::lastAccessAt))
                .ifPresent(oldest -> conversations.remove(oldest.id(), oldest));
    }
}
