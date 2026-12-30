package com.gaokao.ai.model;

public class ModelUnavailableException extends RuntimeException {

    public ModelUnavailableException() {
        super("本地模型暂时不可用，请确认 Ollama 已启动并已下载模型后重试。");
    }

    public ModelUnavailableException(String message) {
        super(message);
    }
}
