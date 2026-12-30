package com.gaokao.ai.model;

import java.util.Map;

/**
 * 单次模型调用的推理参数。format 为空表示普通文本输出，否则为 JSON Schema。
 */
public record ModelOptions(double temperature, int maxTokens, Map<String, Object> format) {

    public static ModelOptions text(double temperature, int maxTokens) {
        return new ModelOptions(temperature, maxTokens, null);
    }

    public static ModelOptions json(Map<String, Object> schema, int maxTokens) {
        return new ModelOptions(0.0, maxTokens, schema);
    }
}
