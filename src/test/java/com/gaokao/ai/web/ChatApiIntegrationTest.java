package com.gaokao.ai.web;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.gaokao.ai.guard.ScopePolicy;
import com.gaokao.ai.model.ChatMessage;
import com.gaokao.ai.support.FakeModelConfiguration;
import com.gaokao.ai.support.StubChatModel;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {
                "app.model.enabled=false",
                "app.teacher.initial-password=8888",
                "logging.level.com.gaokao.ai=WARN"
        })
@Import(FakeModelConfiguration.class)
class ChatApiIntegrationTest {

    @LocalServerPort
    private int port;

    @Autowired
    private TestRestTemplate restTemplate;

    @Autowired
    private StubChatModel stub;

    @BeforeEach
    void resetStub() {
        stub.reset();
    }

    @Test
    void catalogExposesNineSubjectsAndHidesSystemPrompts() {
        ResponseEntity<JsonNode> response = restTemplate.getForEntity(url("/api/catalog"), JsonNode.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode body = response.getBody();
        assertThat(body).isNotNull();
        assertThat(body.path("subjects").size()).isEqualTo(9);
        int moduleCount = 0;
        for (JsonNode subject : body.path("subjects")) {
            moduleCount += subject.path("modules").size();
            for (JsonNode module : subject.path("modules")) {
                assertThat(module.has("prompt")).isFalse();
                assertThat(module.has("suggestions")).isTrue();
            }
        }
        assertThat(moduleCount).isEqualTo(24);
        assertThat(body.path("model").asText()).isEqualTo("qwen2.5:7b");
        assertThat(body.path("maxMessageLength").asInt()).isEqualTo(4000);
    }

    @Test
    void healthReportsStubModelAsAvailable() {
        ResponseEntity<JsonNode> response = restTemplate.getForEntity(url("/api/health"), JsonNode.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody().path("status").asText()).isEqualTo("UP");
        assertThat(response.getBody().path("modelAvailable").asBoolean()).isTrue();
    }

    @Test
    void onTopicQuestionRunsGateAnswerAndAudit() {
        stub.setAnswer("### 解题步骤\n\n方程的解为 x₁=2，x₂=3。");

        ResponseEntity<JsonNode> response = postChat("math-homework", null,
                "解方程：x² - 5x + 6 = 0。", null);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode body = response.getBody();
        assertThat(body).isNotNull();
        assertThat(body.path("mode").asText()).isEqualTo("normal");
        assertThat(body.path("moduleId").asText()).isEqualTo("math-homework");
        assertThat(body.path("subjectName").asText()).isEqualTo("数学");
        assertThat(body.path("moduleName").asText()).isEqualTo("习题解答");
        assertThat(body.path("blocked").asBoolean()).isFalse();
        assertThat(body.path("answer").asText()).contains("x₁=2");
        assertThat(body.path("conversationId").asText()).isNotBlank();

        assertThat(stub.requestsFor(StubChatModel.GATE)).hasSize(1);
        assertThat(stub.requestsFor(StubChatModel.ANSWER)).hasSize(1);
        assertThat(stub.requestsFor(StubChatModel.AUDIT)).hasSize(1);
        List<ChatMessage> answerRequest = stub.requestsFor(StubChatModel.ANSWER).get(0);
        assertThat(answerRequest.get(0).content()).contains("高中数学", "习题解答", ScopePolicy.REFUSAL);
        assertThat(answerRequest.get(answerRequest.size() - 1).content()).isEqualTo("解方程：x² - 5x + 6 = 0。");
    }

    @Test
    void exactNovelExampleIsBlockedByRuleBeforeCallingModel() {
        ResponseEntity<JsonNode> response = postChat("chinese-essay-review", null, "帮我生成短篇小说", null);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody().path("blocked").asBoolean()).isTrue();
        assertThat(response.getBody().path("answer").asText()).isEqualTo(ScopePolicy.REFUSAL);
        assertThat(stub.requests()).isEmpty();
    }

    @Test
    void semanticGateRefusalReturnsExactRefusalAndSkipsGeneration() {
        stub.setGateAllowed(false);

        ResponseEntity<JsonNode> response = postChat("chinese-essay-review", null,
                "推荐几部好看的电影。", null);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody().path("blocked").asBoolean()).isTrue();
        assertThat(response.getBody().path("answer").asText()).isEqualTo(ScopePolicy.REFUSAL);
        assertThat(stub.requestsFor(StubChatModel.GATE)).hasSize(1);
        assertThat(stub.requestsFor(StubChatModel.ANSWER)).isEmpty();
        assertThat(stub.requestsFor(StubChatModel.AUDIT)).isEmpty();
    }

    @Test
    void malformedGateOutputFailsClosedToRefusal() {
        stub.setGateOutputOverride("{\"allowed\":\"maybe\"}");
        ResponseEntity<JsonNode> response = postChat("math-homework", null,
                "解方程：x² - 5x + 6 = 0。", null);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody().path("blocked").asBoolean()).isTrue();
        assertThat(response.getBody().path("answer").asText()).isEqualTo(ScopePolicy.REFUSAL);
        assertThat(stub.requestsFor(StubChatModel.ANSWER)).isEmpty();
    }

    @Test
    void outputAuditCanReplaceOffTopicAnswerAndBlockedExchangeIsNotStored() {
        stub.setAuditInScope(false);
        stub.setAnswer("当然可以：\n```python\nprint('这是一个跑题的程序')\n```");
        ResponseEntity<JsonNode> first = postChat("math-homework", null,
                "解方程：x² - 5x + 6 = 0。", null);

        assertThat(first.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(first.getBody().path("blocked").asBoolean()).isTrue();
        assertThat(first.getBody().path("answer").asText()).isEqualTo(ScopePolicy.REFUSAL);
        assertThat(stub.requestsFor(StubChatModel.GATE)).hasSize(1);
        assertThat(stub.requestsFor(StubChatModel.ANSWER)).hasSize(1);
        assertThat(stub.requestsFor(StubChatModel.AUDIT)).hasSize(1);
        String conversationId = first.getBody().path("conversationId").asText();

        stub.reset();
        stub.setAnswer("为什么这个方程有两个不同的实数根？可以从判别式来看。");
        ResponseEntity<JsonNode> second = postChat("math-homework", conversationId,
                "为什么这个方程有两个不同的实数根？", null);

        assertThat(second.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(second.getBody().path("blocked").asBoolean()).isFalse();
        assertThat(second.getBody().path("conversationId").asText()).isEqualTo(conversationId);
        String gateInput = stub.requestsFor(StubChatModel.GATE).get(0).get(1).content();
        assertThat(gateInput).doesNotContain("解方程").doesNotContain("这是一个跑题的程序");
    }

    @Test
    void followUpUsesServerStoredHistoryInGateAndAnswer() {
        stub.setAnswer("第一轮回答：可以先考虑判别式。");
        ResponseEntity<JsonNode> first = postChat("math-homework", null,
                "解方程：x² - 5x + 6 = 0。", null);
        assertThat(first.getStatusCode()).isEqualTo(HttpStatus.OK);
        String conversationId = first.getBody().path("conversationId").asText();

        stub.setAnswer("第二轮回答：因为判别式 Δ 大于零。");
        ResponseEntity<JsonNode> second = postChat("math-homework", conversationId,
                "为什么这个方程有两个不同的实数根？", null);

        assertThat(second.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(second.getBody().path("blocked").asBoolean()).isFalse();
        assertThat(second.getBody().path("answer").asText()).isEqualTo("第二轮回答：因为判别式 Δ 大于零。");
        assertThat(second.getBody().path("conversationId").asText()).isEqualTo(conversationId);

        List<List<ChatMessage>> gateRequests = stub.requestsFor(StubChatModel.GATE);
        assertThat(gateRequests).hasSize(2);
        assertThat(gateRequests.get(1).get(1).content())
                .contains("解方程：x² - 5x + 6 = 0。")
                .contains("第一轮回答：可以先考虑判别式。")
                .contains("为什么这个方程有两个不同的实数根？");

        List<ChatMessage> secondAnswerRequest = stub.requestsFor(StubChatModel.ANSWER).get(1);
        assertThat(secondAnswerRequest).hasSize(4);
        assertThat(secondAnswerRequest.get(0).role()).isEqualTo("system");
        assertThat(secondAnswerRequest.get(1)).isEqualTo(ChatMessage.user("解方程：x² - 5x + 6 = 0。"));
        assertThat(secondAnswerRequest.get(2)).isEqualTo(ChatMessage.assistant("第一轮回答：可以先考虑判别式。"));
        assertThat(secondAnswerRequest.get(3))
                .isEqualTo(ChatMessage.user("为什么这个方程有两个不同的实数根？"));
    }

    @Test
    void teacherLoginWrongPasswordThenCorrectPasswordAndTeacherChatBypassesGuards() {
        ResponseEntity<JsonNode> wrong = login("0000");
        assertThat(wrong.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(wrong.getBody().path("code").asText()).isEqualTo("INVALID_PASSWORD");
        assertThat(wrong.getBody().has("token")).isFalse();

        ResponseEntity<JsonNode> login = login("8888");
        assertThat(login.getStatusCode()).isEqualTo(HttpStatus.OK);
        String token = login.getBody().path("token").asText();
        assertThat(token).isNotBlank().doesNotContain("8888");
        assertThat(login.getBody().path("expiresInSeconds").asLong()).isPositive();

        stub.setAnswer("在遥远的未来，一台机器人走进了高考考场。");
        ResponseEntity<JsonNode> teacherChat = postChat(null, null,
                "帮我生成短篇小说", token);

        assertThat(teacherChat.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(teacherChat.getBody().path("mode").asText()).isEqualTo("teacher");
        assertThat(teacherChat.getBody().path("blocked").asBoolean()).isFalse();
        assertThat(teacherChat.getBody().path("answer").asText()).contains("机器人");
        assertThat(stub.requestsFor(StubChatModel.GATE)).isEmpty();
        assertThat(stub.requestsFor(StubChatModel.AUDIT)).isEmpty();
        List<ChatMessage> answerRequest = stub.requestsFor(StubChatModel.ANSWER).get(0);
        assertThat(answerRequest).hasSize(2);
        assertThat(answerRequest.get(0).content()).contains("自由问答模式", "不设高中九科范围限制");

        ResponseEntity<JsonNode> logout = restTemplate.exchange(url("/api/teacher/logout"),
                HttpMethod.POST, new HttpEntity<>(tokenHeaders(token)), JsonNode.class);
        assertThat(logout.getStatusCode()).isEqualTo(HttpStatus.OK);
        ResponseEntity<JsonNode> afterLogout = postChat(null, null, "再讲个故事", token);
        assertThat(afterLogout.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(afterLogout.getBody().path("code").asText()).isEqualTo("TEACHER_SESSION_EXPIRED");
    }

    @Test
    void forgedClientModeFieldsWithoutValidTokenCannotEscalate() {
        stub.setGateAllowed(false);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("moduleId", "chinese-essay-review");
        body.put("message", "推荐几部好看的电影。");
        body.put("mode", "teacher");
        body.put("teacherMode", true);

        ResponseEntity<JsonNode> response = restTemplate.exchange(url("/api/chat"), HttpMethod.POST,
                new HttpEntity<>(body, jsonHeaders(null)), JsonNode.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody().path("mode").asText()).isEqualTo("normal");
        assertThat(response.getBody().path("blocked").asBoolean()).isTrue();
        assertThat(response.getBody().path("answer").asText()).isEqualTo(ScopePolicy.REFUSAL);
    }

    @Test
    void switchingBetweenNormalAndTeacherCreatesFreshConversationWithoutCrossModeHistory() {
        stub.setAnswer("正常模式回答");
        ResponseEntity<JsonNode> normal = postChat("math-homework", null,
                "解方程：x² - 5x + 6 = 0。", null);
        String normalConversation = normal.getBody().path("conversationId").asText();

        ResponseEntity<JsonNode> teacherLogin = login("8888");
        String token = teacherLogin.getBody().path("token").asText();
        stub.reset();
        stub.setAnswer("教师模式回答");
        ResponseEntity<JsonNode> teacher = postChat(null, normalConversation,
                "为我写一篇三句话的短篇小说。", token);

        assertThat(teacher.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(teacher.getBody().path("mode").asText()).isEqualTo("teacher");
        String teacherConversation = teacher.getBody().path("conversationId").asText();
        assertThat(teacherConversation).isNotEqualTo(normalConversation);
        List<ChatMessage> teacherAnswerRequest = stub.requestsFor(StubChatModel.ANSWER).get(0);
        assertThat(teacherAnswerRequest).hasSize(2);
        assertThat(teacherAnswerRequest).noneMatch(message -> message.content().contains("解方程"));

        stub.reset();
        stub.setAnswer("正常模式第二轮回答");
        ResponseEntity<JsonNode> backToNormal = postChat("math-homework", teacherConversation,
                "为什么抛物线 y=x² 的开口向上？", null);

        assertThat(backToNormal.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(backToNormal.getBody().path("mode").asText()).isEqualTo("normal");
        assertThat(backToNormal.getBody().path("conversationId").asText()).isNotEqualTo(teacherConversation);
        assertThat(stub.requestsFor(StubChatModel.GATE).get(0).get(1).content())
                .doesNotContain("三句话的短篇小说");
        assertThat(stub.requestsFor(StubChatModel.ANSWER).get(0)).hasSize(2);
    }

    @Test
    void requestValidationReturnsClearClientErrors() {
        ResponseEntity<JsonNode> blank = postChat("math-homework", null, "   ", null);
        assertThat(blank.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(blank.getBody().path("code").asText()).isEqualTo("INVALID_REQUEST");

        ResponseEntity<JsonNode> missingModule = postChat(null, null, "解方程 x² - 5x + 6 = 0。", null);
        assertThat(missingModule.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(missingModule.getBody().path("code").asText()).isEqualTo("INVALID_MODULE");

        ResponseEntity<JsonNode> invalidModule = postChat("not-a-module", null, "解方程 x² - 5x + 6 = 0。", null);
        assertThat(invalidModule.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(invalidModule.getBody().path("code").asText()).isEqualTo("INVALID_MODULE");

        ResponseEntity<JsonNode> tooLong = postChat("math-homework", null, "a".repeat(4001), null);
        assertThat(tooLong.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(tooLong.getBody().path("code").asText()).isEqualTo("MESSAGE_TOO_LONG");

        assertThat(stub.requests()).isEmpty();
    }

    @Test
    void modelTransportFailureReturns503InsteadOfMisleadingRefusal() {
        stub.setFailTask(StubChatModel.GATE);
        ResponseEntity<JsonNode> response = postChat("math-homework", null,
                "解方程：x² - 5x + 6 = 0。", null);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
        assertThat(response.getBody().path("code").asText()).isEqualTo("MODEL_UNAVAILABLE");
        assertThat(response.getBody().path("message").asText()).contains("本地模型暂时不可用");
        assertThat(response.getBody().has("answer")).isFalse();
        assertThat(stub.requestsFor(StubChatModel.ANSWER)).isEmpty();
        assertThat(stub.requestsFor(StubChatModel.AUDIT)).isEmpty();
    }

    private ResponseEntity<JsonNode> postChat(String moduleId, String conversationId, String message, String token) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("moduleId", moduleId);
        body.put("conversationId", conversationId);
        body.put("message", message);
        return restTemplate.exchange(url("/api/chat"), HttpMethod.POST,
                new HttpEntity<>(body, jsonHeaders(token)), JsonNode.class);
    }

    private ResponseEntity<JsonNode> login(String password) {
        return restTemplate.exchange(url("/api/teacher/login"), HttpMethod.POST,
                new HttpEntity<>(Map.of("password", password), jsonHeaders(null)), JsonNode.class);
    }

    private HttpHeaders jsonHeaders(String teacherToken) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        if (teacherToken != null) {
            headers.set("X-Teacher-Token", teacherToken);
        }
        return headers;
    }

    private HttpHeaders tokenHeaders(String teacherToken) {
        HttpHeaders headers = new HttpHeaders();
        headers.set("X-Teacher-Token", teacherToken);
        return headers;
    }

    private String url(String path) {
        return "http://127.0.0.1:" + port + path;
    }
}
