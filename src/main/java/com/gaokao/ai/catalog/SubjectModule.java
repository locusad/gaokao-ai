package com.gaokao.ai.catalog;

import com.fasterxml.jackson.annotation.JsonIgnore;
import java.util.List;

public record SubjectModule(
        String id,
        String subjectId,
        String subjectName,
        String name,
        String description,
        String placeholder,
        List<String> suggestions,
        @JsonIgnore String prompt) {
}
