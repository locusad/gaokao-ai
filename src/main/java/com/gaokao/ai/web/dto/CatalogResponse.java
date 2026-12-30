package com.gaokao.ai.web.dto;

import com.gaokao.ai.catalog.Subject;
import java.util.List;

public record CatalogResponse(
        List<Subject> subjects,
        String model,
        int maxMessageLength,
        int teacherSessionMinutes) {
}
