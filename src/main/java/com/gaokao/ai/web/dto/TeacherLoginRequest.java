package com.gaokao.ai.web.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record TeacherLoginRequest(
        @NotBlank(message = "请输入教师密码。")
        @Size(max = 128, message = "密码长度不合法。")
        String password) {
}
