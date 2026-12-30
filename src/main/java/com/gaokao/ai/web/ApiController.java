package com.gaokao.ai.web;

import com.gaokao.ai.catalog.SubjectModuleCatalog;
import com.gaokao.ai.chat.ChatService;
import com.gaokao.ai.config.AppProperties;
import com.gaokao.ai.model.ChatModel;
import com.gaokao.ai.teacher.TeacherAuthService;
import com.gaokao.ai.teacher.TeacherSession;
import com.gaokao.ai.web.dto.CatalogResponse;
import com.gaokao.ai.web.dto.ChatRequest;
import com.gaokao.ai.web.dto.ChatResponse;
import com.gaokao.ai.web.dto.TeacherLoginRequest;
import com.gaokao.ai.web.dto.TeacherLoginResponse;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.time.Clock;
import java.time.Duration;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public class ApiController {

    private final SubjectModuleCatalog catalog;
    private final ChatService chatService;
    private final TeacherAuthService teacherAuthService;
    private final ChatModel chatModel;
    private final AppProperties properties;
    private final Clock clock;

    public ApiController(SubjectModuleCatalog catalog, ChatService chatService,
                         TeacherAuthService teacherAuthService, ChatModel chatModel,
                         AppProperties properties, Clock clock) {
        this.catalog = catalog;
        this.chatService = chatService;
        this.teacherAuthService = teacherAuthService;
        this.chatModel = chatModel;
        this.properties = properties;
        this.clock = clock;
    }

    @GetMapping("/catalog")
    public CatalogResponse catalog() {
        return new CatalogResponse(catalog.subjects(), properties.model().name(),
                properties.chat().maxMessageLength(), properties.teacher().tokenTtlMinutes());
    }

    @GetMapping("/health")
    public Map<String, Object> health() {
        boolean available = chatModel.isAvailable();
        return Map.of(
                "status", available ? "UP" : "DEGRADED",
                "model", properties.model().name(),
                "modelAvailable", available);
    }

    @PostMapping("/chat")
    public ChatResponse chat(@Valid @RequestBody ChatRequest request,
                             @RequestHeader(value = "X-Teacher-Token", required = false) String teacherToken) {
        return chatService.chat(request, teacherToken);
    }

    @PostMapping("/teacher/login")
    public TeacherLoginResponse login(@Valid @RequestBody TeacherLoginRequest request,
                                      HttpServletRequest servletRequest) {
        TeacherSession session = teacherAuthService.login(request.password(), servletRequest.getRemoteAddr());
        long expiresInSeconds = Math.max(0, Duration.between(clock.instant(), session.expiresAt()).toSeconds());
        return new TeacherLoginResponse(session.token(), session.expiresAt().toString(), expiresInSeconds);
    }

    @PostMapping("/teacher/logout")
    public Map<String, String> logout(@RequestHeader(value = "X-Teacher-Token", required = false) String teacherToken) {
        if (teacherToken != null) {
            teacherAuthService.revoke(teacherToken);
        }
        return Map.of("status", "logged_out");
    }
}
