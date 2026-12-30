package com.gaokao.ai.guard;

public final class ScopePolicy {

    /**
     * 正常模式下所有越界、混合或审核失败的请求统一使用这句拒答语，不加任何前后缀。
     */
    public static final String REFUSAL = "请提问与高中科目有关的问题";

    private ScopePolicy() {
    }
}
