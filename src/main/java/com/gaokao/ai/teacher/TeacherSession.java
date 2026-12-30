package com.gaokao.ai.teacher;

import java.time.Instant;

public record TeacherSession(String token, Instant expiresAt) {
}
