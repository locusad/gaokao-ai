package com.gaokao.ai.support;

import com.gaokao.ai.config.AppProperties;

public final class TestFixtures {

    private TestFixtures() {
    }

    public static AppProperties properties() {
        return properties("8888");
    }

    public static AppProperties properties(String initialPassword) {
        return new AppProperties(
                new AppProperties.Model(false, "http://127.0.0.1:11434", "qwen2.5:7b",
                        180, 8192, 1536, 0.3),
                new AppProperties.Teacher(initialPassword, 120, 5, 10),
                new AppProperties.Chat(4000, 12, 60, 500));
    }

    public static AppProperties properties(String initialPassword, int tokenTtlMinutes,
                                           int maxFailures, int failureWindowMinutes) {
        return new AppProperties(
                new AppProperties.Model(false, "http://127.0.0.1:11434", "qwen2.5:7b",
                        180, 8192, 1536, 0.3),
                new AppProperties.Teacher(initialPassword, tokenTtlMinutes, maxFailures, failureWindowMinutes),
                new AppProperties.Chat(4000, 12, 60, 500));
    }
}
