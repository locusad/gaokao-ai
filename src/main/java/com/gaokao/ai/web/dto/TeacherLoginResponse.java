package com.gaokao.ai.web.dto;

public record TeacherLoginResponse(String token, String expiresAt, long expiresInSeconds) {
}
