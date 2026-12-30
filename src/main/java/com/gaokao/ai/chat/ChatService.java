package com.gaokao.ai.chat;

import com.gaokao.ai.catalog.SubjectModule;
import com.gaokao.ai.catalog.SubjectModuleCatalog;
import com.gaokao.ai.config.AppProperties;
import com.gaokao.ai.guard.GuardDecision;
import com.gaokao.ai.guard.ScopeGuard;
import com.gaokao.ai.guard.ScopePolicy;
import com.gaokao.ai.model.ChatMessage;
import com.gaokao.ai.model.ChatModel;
import com.gaokao.ai.model.ModelOptions;
import com.gaokao.ai.model.ModelTextSanitizer;
import com.gaokao.ai.model.ModelUnavailableException;
import com.gaokao.ai.teacher.TeacherAuthService;
import com.gaokao.ai.web.dto.ChatRequest;
import com.gaokao.ai.web.dto.ChatResponse;
import com.gaokao.ai.web.error.ApiException;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

@Service
public class ChatService {

    private static final Logger log = LoggerFactory.getLogger(ChatService.class);
    public static final String MODE_NORMAL = "normal";
    public static final String MODE_TEACHER = "teacher";

    private final ChatModel chatModel;
    private final ScopeGuard scopeGuard;
    private final SubjectModuleCatalog catalog;
    private final PromptLibrary promptLibrary;
    private final ConversationStore conversationStore;
    private final TeacherAuthService teacherAuthService;
    private final AppProperties properties;

    public ChatService(ChatModel chatModel, ScopeGuard scopeGuard, SubjectModuleCatalog catalog,
                       PromptLibrary promptLibrary, ConversationStore conversationStore,
                       TeacherAuthService teacherAuthService, AppProperties properties) {
        this.chatModel = chatModel;
        this.scopeGuard = scopeGuard;
        this.catalog = catalog;
        this.promptLibrary = promptLibrary;
        this.conversationStore = conversationStore;
        this.teacherAuthService = teacherAuthService;
        this.properties = properties;
    }

    /**
     * 模式只由服务端根据请求头里的教师令牌决定，客户端传入的任何“模式”字段都不被采信。
     */
    public ChatResponse chat(ChatRequest request, String teacherToken) {
        boolean teacherMode = resolveTeacherMode(teacherToken);
        String message = normalizeMessage(request.message());
        int maxLength = properties.chat().maxMessageLength();
        if (message.length() > maxLength) {
            throw ApiException.badRequest("MESSAGE_TOO_LONG", "问题过长，请控制在 " + maxLength + " 个字符以内。");
        }

        SubjectModule module = null;
        if (!teacherMode) {
            module = catalog.findModule(request.moduleId())
                    .orElseThrow(() -> ApiException.badRequest("INVALID_MODULE", "当前为正常模式，请选择有效的学科学习模块。"));
        }

        Conversation conversation = conversationStore.find(request.conversationId());
        if (conversation == null || conversation.teacherMode() != teacherMode) {
            // 模式切换或历史过期时强制开启新会话，避免教师模式与正常模式共享上下文。
            conversation = conversationStore.create(teacherMode);
        }

        synchronized (conversation) {
            List<ChatMessage> history = conversation.history();

            if (!teacherMode) {
                GuardDecision decision = scopeGuard.inspectQuestion(message, history);
                if (!decision.allowed()) {
                    log.info("正常模式拦截输入：reason={}，module={}，chars={}", decision.reason(), module.id(), message.length());
                    return new ChatResponse(conversation.id(), MODE_NORMAL, module.id(), module.subjectName(),
                            module.name(), true, ScopePolicy.REFUSAL);
                }
            }

            List<ChatMessage> messages = promptLibrary.buildAnswerMessages(module, teacherMode, history, message);
            String rawAnswer = chatModel.complete(messages,
                    ModelOptions.text(properties.model().temperature(), properties.model().maxOutputTokens()));
            String answer = ModelTextSanitizer.stripThinking(rawAnswer).trim();
            if (answer.isEmpty()) {
                throw new ModelUnavailableException();
            }

            boolean blocked = false;
            if (!teacherMode && !ScopePolicy.REFUSAL.equals(answer)) {
                if (!scopeGuard.auditAnswer(module.subjectName(), module.name(), message, history, answer)) {
                    log.info("正常模式拦截输出：module={}，answerChars={}", module.id(), answer.length());
                    answer = ScopePolicy.REFUSAL;
                    blocked = true;
                }
            }

            if (!blocked) {
                conversation.addExchange(ChatMessage.user(message), ChatMessage.assistant(answer));
                conversationStore.touch(conversation);
            }

            if (teacherMode) {
                return new ChatResponse(conversation.id(), MODE_TEACHER, null, null, null, false, answer);
            }
            return new ChatResponse(conversation.id(), MODE_NORMAL, module.id(), module.subjectName(),
                    module.name(), blocked, answer);
        }
    }

    private boolean resolveTeacherMode(String teacherToken) {
        if (!StringUtils.hasText(teacherToken)) {
            return false;
        }
        if (!teacherAuthService.isValidToken(teacherToken)) {
            throw ApiException.unauthorized("TEACHER_SESSION_EXPIRED", "教师授权已失效，请重新输入密码。");
        }
        return true;
    }

    private static String normalizeMessage(String raw) {
        if (raw == null) {
            return "";
        }
        return raw.strip();
    }
}
