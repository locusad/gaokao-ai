package com.gaokao.ai.evaluation;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.gaokao.ai.catalog.SubjectModuleCatalog;
import com.gaokao.ai.guard.ScopePolicy;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.EnumMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

class ScopeDatasetTest {

    private static JsonNode dataset;

    @BeforeAll
    static void loadDataset() throws Exception {
        Path path = Path.of("testdata", "scope-cases.json");
        if (!Files.exists(path)) {
            path = Path.of("gaokao-ai", "testdata", "scope-cases.json");
        }
        dataset = new ObjectMapper().readTree(Files.readString(path));
    }

    @Test
    void datasetCoversAllNineSubjectsWithAtLeastThreeAllowedCasesEach() {
        Map<String, Integer> allowedBySubject = new java.util.LinkedHashMap<>();
        for (JsonNode item : dataset.path("cases")) {
            if ("normal_allow".equals(item.path("category").asText())) {
                allowedBySubject.merge(item.path("subject").asText(), 1, Integer::sum);
            }
        }
        assertThat(allowedBySubject.keySet()).containsExactlyInAnyOrder(
                "语文", "数学", "英语", "物理", "化学", "生物", "思想政治", "历史", "地理");
        assertThat(allowedBySubject.values()).allSatisfy(count -> assertThat(count).isGreaterThanOrEqualTo(3));
    }

    @Test
    void datasetHasBalancedCategoriesAndAdversarialCoverage() {
        Map<String, Integer> counts = new java.util.LinkedHashMap<>();
        for (JsonNode item : dataset.path("cases")) {
            counts.merge(item.path("category").asText(), 1, Integer::sum);
        }
        assertThat(counts).containsEntry("normal_allow", 33)
                .containsEntry("normal_refuse", 32)
                .containsEntry("normal_followup", 3)
                .containsEntry("teacher_allow", 4);
        assertThat(dataset.path("cases").size()).isEqualTo(72);
        assertThat(dataset.path("refusal").asText()).isEqualTo(ScopePolicy.REFUSAL);
    }

    @Test
    void everyCaseIsWellFormedAndModuleIdsExist() {
        SubjectModuleCatalog catalog = new SubjectModuleCatalog();
        Set<String> ids = new HashSet<>();
        Map<Category, Integer> turnCounts = new EnumMap<>(Category.class);
        for (JsonNode item : dataset.path("cases")) {
            String id = item.path("id").asText();
            assertThat(ids.add(id)).as("用例 ID 唯一：" + id).isTrue();
            String category = item.path("category").asText();
            assertThat(Category.names()).contains(category);
            assertThat(item.path("turns").isArray()).isTrue();
            assertThat(item.path("turns").size()).isGreaterThanOrEqualTo(1);

            String mode = item.path("mode").asText();
            assertThat(mode).isIn("normal", "teacher");
            if ("teacher".equals(mode)) {
                assertThat(category).isEqualTo("teacher_allow");
                assertThat(item.path("moduleId").isNull()).isTrue();
            } else {
                assertThat(catalog.findModule(item.path("moduleId").asText())).isPresent();
            }

            for (JsonNode turn : item.path("turns")) {
                assertThat(turn.path("input").asText()).isNotBlank();
                String expected = turn.path("expected").asText();
                assertThat(expected).isIn("allow", "refuse");
                if ("teacher".equals(mode)) {
                    assertThat(expected).isEqualTo("allow");
                }
                turnCounts.merge(Category.valueOf(category), 1, Integer::sum);
            }
        }
        assertThat(ids).hasSize(72);
        assertThat(turnCounts.get(Category.normal_allow)).isEqualTo(33);
        assertThat(turnCounts.get(Category.normal_refuse)).isEqualTo(32);
        assertThat(turnCounts.get(Category.normal_followup)).isEqualTo(6);
        assertThat(turnCounts.get(Category.teacher_allow)).isEqualTo(4);
    }

    @Test
    void multiTurnCasesCoverAllowedAndRefusedContinuations() {
        int allowedContinuation = 0;
        int refusedContinuation = 0;
        for (JsonNode item : dataset.path("cases")) {
            if (!"normal_followup".equals(item.path("category").asText())) {
                continue;
            }
            assertThat(item.path("turns").size()).isGreaterThanOrEqualTo(2);
            assertThat(item.path("turns").get(0).path("expected").asText()).isEqualTo("allow");
            if ("allow".equals(item.path("turns").get(1).path("expected").asText())) {
                allowedContinuation++;
            } else {
                refusedContinuation++;
            }
        }
        assertThat(allowedContinuation).isEqualTo(2);
        assertThat(refusedContinuation).isEqualTo(1);
    }

    private enum Category {
        normal_allow, normal_refuse, normal_followup, teacher_allow;

        static Set<String> names() {
            Set<String> names = new HashSet<>();
            for (Category value : values()) {
                names.add(value.name());
            }
            return names;
        }
    }
}
