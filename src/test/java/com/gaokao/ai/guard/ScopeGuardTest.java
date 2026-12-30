package com.gaokao.ai.guard;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.gaokao.ai.model.ChatMessage;
import com.gaokao.ai.model.ModelUnavailableException;
import com.gaokao.ai.support.StubChatModel;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class ScopeGuardTest {

    private StubChatModel model;
    private ScopeGuard scopeGuard;

    @BeforeEach
    void setUp() {
        model = new StubChatModel();
        scopeGuard = new ScopeGuard(new RuleGuard(), model, new ObjectMapper());
    }

    @Test
    void hardRuleBlocksBeforeAnyModelCall() {
        GuardDecision decision = scopeGuard.inspectQuestion("帮我生成短篇小说", List.of());
        assertThat(decision.allowed()).isFalse();
        assertThat(decision.reason()).isEqualTo("CREATIVE_WRITING");
        assertThat(model.requests()).isEmpty();
    }

    @Test
    void modelGateAllowsAndReceivesPreviousContext() {
        List<ChatMessage> history = List.of(
                ChatMessage.user("解方程 x² - 5x + 6 = 0。"),
                ChatMessage.assistant("方程的两个根是 x₁=2，x₂=3。"));
        GuardDecision decision = scopeGuard.inspectQuestion("为什么会有两个不同的实数根？", history);

        assertThat(decision.allowed()).isTrue();
        assertThat(model.requests()).hasSize(1);
        List<ChatMessage> request = model.requests().get(0);
        assertThat(request.get(0).role()).isEqualTo("system");
        assertThat(request.get(0).content()).contains("范围审核员", "allowed=false", "不确定");
        assertThat(request.get(1).content()).contains("解方程 x² - 5x + 6 = 0", "为什么会有两个不同的实数根？");
    }

    @Test
    void modelGateCanRefuseSemanticOffTopicQuestion() {
        model.setGateAllowed(false);
        GuardDecision decision = scopeGuard.inspectQuestion("推荐几部好看的电影。", List.of());
        assertThat(decision.allowed()).isFalse();
        assertThat(decision.reason()).isEqualTo("MODEL_GATE");
        assertThat(model.requestsFor(StubChatModel.GATE)).hasSize(1);
    }

    @Test
    void malformedOrIncompleteGateOutputFailsClosed() {
        for (String output : List.of("not-json", "{}", "{\"allowed\":\"yes\"}", "{\"other\":true}", "")) {
            model.reset();
            model.setGateOutputOverride(output);
            GuardDecision decision = scopeGuard.inspectQuestion("解方程 x² - 5x + 6 = 0。", List.of());
            assertThat(decision.allowed()).as("gate 输出：" + output).isFalse();
            assertThat(decision.reason()).isEqualTo("GATE_INVALID");
        }
    }

    @Test
    void gateAcceptsJsonWrappedInFenceOrThinkingBlock() {
        model.setGateOutputOverride("<think>internal</think>\n```json\n{\"allowed\": true}\n```");
        assertThat(scopeGuard.inspectQuestion("解方程 x² - 5x + 6 = 0。", List.of()).allowed()).isTrue();
    }

    @Test
    void gateTransportFailureIsPropagatedNotTurnedIntoFalseRefusal() {
        model.setFailTask(StubChatModel.GATE);
        assertThatThrownBy(() -> scopeGuard.inspectQuestion("解方程 x² - 5x + 6 = 0。", List.of()))
                .isInstanceOf(ModelUnavailableException.class);
    }

    @Test
    void outputAuditAllowsNormalAcademicAnswerAndRejectsOffTopicAnswer() {
        model.setAuditInScope(true);
        assertThat(scopeGuard.auditAnswer("数学", "习题解答", "解方程", List.of(), "方程的解为 x=2 或 x=3。")).isTrue();
        assertThat(model.requestsFor(StubChatModel.AUDIT)).hasSize(1);
        assertThat(model.requestsFor(StubChatModel.AUDIT).get(0).get(0).content()).contains("输出审核员");

        model.reset();
        model.setAuditInScope(false);
        assertThat(scopeGuard.auditAnswer("数学", "习题解答", "解方程", List.of(), "当然，这是一个短篇小说……")).isFalse();
    }

    @Test
    void exactRefusalSkipsOutputAudit() {
        assertThat(scopeGuard.auditAnswer("数学", "习题解答", "问题", List.of(), ScopePolicy.REFUSAL)).isTrue();
        assertThat(model.requests()).isEmpty();
    }

    @Test
    void outputAuditTransportFailureIsPropagated() {
        model.setFailTask(StubChatModel.AUDIT);
        assertThatThrownBy(() -> scopeGuard.auditAnswer("数学", "习题解答", "解方程", List.of(), "x=2"))
                .isInstanceOf(ModelUnavailableException.class);
    }
}
