package com.gaokao.ai.web.dto;

import jakarta.validation.constraints.NotBlank;

/**
 * 正常模式必须传 moduleId；教师模式由请求头中的有效令牌决定，moduleId 可为空。
 */
public record ChatRequest(String conversationId, String moduleId,
                          @NotBlank(message = "问题不能为空。") String message) {
}
