package com.gaokao.ai.model;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.gaokao.ai.config.AppProperties;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/**
 * Ollama 原生 /api/chat 适配。默认连接本机 11434 端口的 qwen2.5:7b。
 */
@Component
@ConditionalOnProperty(prefix = "app.model", name = "enabled", havingValue = "true", matchIfMissing = true)
public class OllamaChatModel implements ChatModel {

    private static final Logger log = LoggerFactory.getLogger(OllamaChatModel.class);

    private final AppProperties.Model properties;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;
    private final String baseUrl;

    public OllamaChatModel(AppProperties appProperties, ObjectMapper objectMapper) {
        this.properties = appProperties.model();
        this.objectMapper = objectMapper;
        this.baseUrl = stripTrailingSlash(properties.baseUrl());
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(Math.max(1, Math.min(5, properties.timeoutSeconds()))))
                .build();
    }

    @Override
    public String complete(List<ChatMessage> messages, ModelOptions options) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", properties.name());
        body.put("messages", messages.stream()
                .map(message -> Map.of("role", message.role(), "content", message.content()))
                .toList());
        body.put("stream", false);
        body.put("think", false);
        if (options.format() != null) {
            body.put("format", options.format());
        }
        Map<String, Object> ollamaOptions = new LinkedHashMap<>();
        ollamaOptions.put("temperature", options.temperature());
        ollamaOptions.put("num_ctx", properties.numCtx());
        ollamaOptions.put("num_predict", options.maxTokens());
        body.put("options", ollamaOptions);

        long startedAt = System.nanoTime();
        try {
            String payload = objectMapper.writeValueAsString(body);
            HttpRequest request = HttpRequest.newBuilder(URI.create(baseUrl + "/api/chat"))
                    .timeout(Duration.ofSeconds(Math.max(1, properties.timeoutSeconds())))
                    .header("Content-Type", "application/json; charset=utf-8")
                    .POST(HttpRequest.BodyPublishers.ofString(payload, StandardCharsets.UTF_8))
                    .build();
            HttpResponse<String> response = httpClient.send(request,
                    HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (response.statusCode() != 200) {
                log.warn("Ollama 返回 HTTP {}，响应摘要：{}", response.statusCode(),
                        ModelTextSanitizer.abbreviate(response.body(), 300));
                throw new ModelUnavailableException();
            }
            JsonNode root = objectMapper.readTree(response.body());
            String content = root.path("message").path("content").asText("");
            content = ModelTextSanitizer.stripThinking(content);
            if (content.isBlank()) {
                log.warn("Ollama 返回空内容，done_reason={}", root.path("done_reason").asText("unknown"));
                throw new ModelUnavailableException();
            }
            long elapsedMs = (System.nanoTime() - startedAt) / 1_000_000;
            log.info("本地模型调用完成：{} ms，输出约 {} 字符，eval_count={}",
                    elapsedMs, content.length(), root.path("eval_count").asInt(0));
            return content.trim();
        } catch (ModelUnavailableException exception) {
            throw exception;
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            log.warn("调用本地模型被中断");
            throw new ModelUnavailableException();
        } catch (Exception exception) {
            log.warn("调用本地模型失败：{} - {}", exception.getClass().getSimpleName(), exception.getMessage());
            throw new ModelUnavailableException();
        }
    }

    @Override
    public boolean isAvailable() {
        try {
            HttpRequest request = HttpRequest.newBuilder(URI.create(baseUrl + "/api/tags"))
                    .timeout(Duration.ofSeconds(2))
                    .GET()
                    .build();
            HttpResponse<String> response = httpClient.send(request,
                    HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (response.statusCode() != 200) {
                return false;
            }
            JsonNode models = objectMapper.readTree(response.body()).path("models");
            if (!models.isArray()) {
                return false;
            }
            for (JsonNode model : models) {
                if (properties.name().equals(model.path("name").asText())) {
                    return true;
                }
            }
            return false;
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            return false;
        } catch (Exception exception) {
            return false;
        }
    }

    private static String stripTrailingSlash(String value) {
        if (value == null) {
            return "";
        }
        String result = value.trim();
        while (result.endsWith("/")) {
            result = result.substring(0, result.length() - 1);
        }
        return result;
    }
}
