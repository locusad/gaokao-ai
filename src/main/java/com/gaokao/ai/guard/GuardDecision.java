package com.gaokao.ai.guard;

public record GuardDecision(boolean allowed, String reason) {

    public static GuardDecision allow() {
        return new GuardDecision(true, "IN_SCOPE");
    }

    public static GuardDecision block(String reason) {
        return new GuardDecision(false, reason);
    }
}
