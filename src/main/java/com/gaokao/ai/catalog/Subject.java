package com.gaokao.ai.catalog;

import java.util.List;

public record Subject(
        String id,
        String name,
        String icon,
        String color,
        String tagline,
        List<SubjectModule> modules) {
}
