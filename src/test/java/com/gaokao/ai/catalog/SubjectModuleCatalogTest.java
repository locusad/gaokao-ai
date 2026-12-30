package com.gaokao.ai.catalog;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;

class SubjectModuleCatalogTest {

    private final SubjectModuleCatalog catalog = new SubjectModuleCatalog();

    @Test
    void exposesNineSubjectsAndTwentyFourModules() {
        List<String> subjectNames = catalog.subjects().stream().map(Subject::name).toList();
        assertThat(subjectNames).containsExactly(
                "语文", "数学", "英语", "物理", "化学", "生物", "思想政治", "历史", "地理");
        int moduleCount = catalog.subjects().stream().mapToInt(subject -> subject.modules().size()).sum();
        assertThat(moduleCount).isEqualTo(24);
    }

    @Test
    void containsRequiredExampleModules() {
        assertThat(catalog.findModule("chinese-essay-review"))
                .get()
                .satisfies(module -> {
                    assertThat(module.name()).isEqualTo("作文批改");
                    assertThat(module.subjectName()).isEqualTo("语文");
                });
        assertThat(catalog.findModule("math-homework"))
                .get()
                .satisfies(module -> {
                    assertThat(module.name()).isEqualTo("习题解答");
                    assertThat(module.subjectName()).isEqualTo("数学");
                });
        assertThat(catalog.findModule("english-grammar"))
                .get()
                .satisfies(module -> {
                    assertThat(module.name()).isEqualTo("语法分析");
                    assertThat(module.subjectName()).isEqualTo("英语");
                });
    }

    @Test
    void moduleDefinitionsAreCompleteAndUnique() {
        Set<String> ids = new HashSet<>();
        for (Subject subject : catalog.subjects()) {
            assertThat(subject.modules()).hasSizeGreaterThanOrEqualTo(2);
            assertThat(subject.icon()).isNotBlank();
            assertThat(subject.color()).matches("#[0-9A-Fa-f]{6}");
            for (SubjectModule module : subject.modules()) {
                assertThat(ids.add(module.id())).as("模块 ID 唯一：" + module.id()).isTrue();
                assertThat(module.id()).startsWith(subject.id() + "-");
                assertThat(module.subjectId()).isEqualTo(subject.id());
                assertThat(module.subjectName()).isEqualTo(subject.name());
                assertThat(module.name()).isNotBlank();
                assertThat(module.description()).isNotBlank();
                assertThat(module.placeholder()).isNotBlank();
                assertThat(module.prompt()).isNotBlank().contains("高中");
                assertThat(module.suggestions()).hasSizeGreaterThanOrEqualTo(2);
                assertThat(module.suggestions()).allSatisfy(suggestion -> assertThat(suggestion).isNotBlank());
            }
        }
        assertThat(ids).hasSize(24);
    }

    @Test
    void unknownOrNullModuleReturnsEmpty() {
        assertThat(catalog.findModule(null)).isEmpty();
        assertThat(catalog.findModule("not-a-module")).isEmpty();
    }
}
