package com.gaokao.ai.web.dto;

public record ChatResponse(
        String conversationId,
        String mode,
        String moduleId,
        String subjectName,
        String moduleName,
        boolean blocked,
        String answer) {
}
