package com.gaokao.ai.model;

import java.util.regex.Pattern;

/**
 * 清理部分推理模型在正文中残留的思考标签或 Markdown 代码围栏。
 */
public final class ModelTextSanitizer {

    private static final Pattern THINK_BLOCK = Pattern.compile("(?is)<think>.*?</think>");
    private static final Pattern LEADING_FENCE = Pattern.compile("^```(?:json)?\\s*");
    private static final Pattern TRAILING_FENCE = Pattern.compile("\\s*```\\s*$");

    private ModelTextSanitizer() {
    }

    public static String stripThinking(String raw) {
        if (raw == null) {
            return "";
        }
        return THINK_BLOCK.matcher(raw).replaceAll("").trim();
    }

    public static String extractJson(String raw) {
        String cleaned = stripThinking(raw);
        String withoutFence = LEADING_FENCE.matcher(cleaned).replaceFirst("");
        withoutFence = TRAILING_FENCE.matcher(withoutFence).replaceFirst("");
        int start = withoutFence.indexOf('{');
        int end = withoutFence.lastIndexOf('}');
        if (start >= 0 && end > start) {
            return withoutFence.substring(start, end + 1);
        }
        return withoutFence.trim();
    }

    public static String abbreviate(String text, int maxLength) {
        if (text == null) {
            return "";
        }
        String singleLine = text.replaceAll("\\s+", " ").trim();
        return singleLine.length() <= maxLength ? singleLine : singleLine.substring(0, maxLength) + "…";
    }
}
