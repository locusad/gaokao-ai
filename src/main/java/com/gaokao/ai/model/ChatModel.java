package com.gaokao.ai.model;

import java.util.List;

/**
 * 本地模型适配接口。更换 Ollama、llama.cpp、vLLM 等实现时，只需替换本接口的实现 Bean。
 */
public interface ChatModel {

    String complete(List<ChatMessage> messages, ModelOptions options);

    boolean isAvailable();
}
