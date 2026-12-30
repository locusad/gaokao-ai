package com.gaokao.ai.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * 应用配置。所有可调参数集中在 application.yml，并可通过环境变量覆盖。
 */
@ConfigurationProperties(prefix = "app")
public record AppProperties(Model model, Teacher teacher, Chat chat) {

    public record Model(
            boolean enabled,
            String baseUrl,
            String name,
            int timeoutSeconds,
            int numCtx,
            int maxOutputTokens,
            double temperature) {
    }

    public record Teacher(
            String initialPassword,
            int tokenTtlMinutes,
            int maxFailures,
            int failureWindowMinutes) {
    }

    public record Chat(
            int maxMessageLength,
            int maxHistoryMessages,
            int historyTtlMinutes,
            int maxConversations) {
    }
}
