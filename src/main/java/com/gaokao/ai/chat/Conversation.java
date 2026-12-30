package com.gaokao.ai.chat;

import com.gaokao.ai.model.ChatMessage;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.List;

public final class Conversation {

    private final String id;
    private final boolean teacherMode;
    private final Instant createdAt;
    private final int maxHistoryMessages;
    private final Deque<ChatMessage> messages = new ArrayDeque<>();
    private Instant lastAccessAt;

    Conversation(String id, boolean teacherMode, Instant now, int maxHistoryMessages) {
        this.id = id;
        this.teacherMode = teacherMode;
        this.createdAt = now;
        this.lastAccessAt = now;
        this.maxHistoryMessages = Math.max(2, maxHistoryMessages - (maxHistoryMessages % 2));
    }

    public String id() {
        return id;
    }

    public boolean teacherMode() {
        return teacherMode;
    }

    public Instant createdAt() {
        return createdAt;
    }

    public synchronized Instant lastAccessAt() {
        return lastAccessAt;
    }

    public synchronized void touch(Instant now) {
        this.lastAccessAt = now;
    }

    public synchronized List<ChatMessage> history() {
        return List.copyOf(messages);
    }

    /**
     * 只保存一轮完整的“用户提问 + 助手回答”，并成对裁剪，避免历史以 assistant 角色开头。
     */
    public synchronized void addExchange(ChatMessage user, ChatMessage assistant) {
        messages.addLast(user);
        messages.addLast(assistant);
        while (messages.size() > maxHistoryMessages) {
            messages.removeFirst();
            messages.removeFirst();
        }
    }
}
