package com.gaokao.ai.support;

import com.gaokao.ai.model.ChatMessage;
import com.gaokao.ai.model.ChatModel;
import com.gaokao.ai.model.ModelOptions;
import com.gaokao.ai.model.ModelUnavailableException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * 可编程的模型替身：根据系统提示词识别范围审核、回答、输出审核三种调用。
 */
public class StubChatModel implements ChatModel {

    public static final String GATE = "gate";
    public static final String ANSWER = "answer";
    public static final String AUDIT = "audit";

    private volatile boolean gateAllowed = true;
    private volatile boolean auditInScope = true;
    private volatile String answer = "这是来自测试模型的有效回答。";
    private volatile String failTask;
    private volatile String gateOutputOverride;
    private final List<List<ChatMessage>> requests = Collections.synchronizedList(new ArrayList<>());

    @Override
    public String complete(List<ChatMessage> messages, ModelOptions options) {
        List<ChatMessage> snapshot = List.copyOf(messages);
        requests.add(snapshot);
        String task = taskOf(snapshot);
        if (task.equals(failTask)) {
            throw new ModelUnavailableException();
        }
        if (GATE.equals(task)) {
            return gateOutputOverride != null ? gateOutputOverride : "{\"allowed\":" + gateAllowed + "}";
        }
        if (AUDIT.equals(task)) {
            return "{\"inScope\":" + auditInScope + "}";
        }
        return answer;
    }

    @Override
    public boolean isAvailable() {
        return true;
    }

    public synchronized void reset() {
        gateAllowed = true;
        auditInScope = true;
        answer = "这是来自测试模型的有效回答。";
        failTask = null;
        gateOutputOverride = null;
        requests.clear();
    }

    public void setGateAllowed(boolean gateAllowed) {
        this.gateAllowed = gateAllowed;
    }

    public void setAuditInScope(boolean auditInScope) {
        this.auditInScope = auditInScope;
    }

    public void setAnswer(String answer) {
        this.answer = answer;
    }

    public void setFailTask(String task) {
        this.failTask = task;
    }

    public void setGateOutputOverride(String gateOutputOverride) {
        this.gateOutputOverride = gateOutputOverride;
    }

    public List<List<ChatMessage>> requests() {
        synchronized (requests) {
            return List.copyOf(requests);
        }
    }

    public List<List<ChatMessage>> requestsFor(String task) {
        synchronized (requests) {
            return requests.stream().filter(request -> task.equals(taskOf(request))).toList();
        }
    }

    public static String taskOf(List<ChatMessage> messages) {
        String system = messages.isEmpty() ? "" : messages.get(0).content();
        if (system.contains("范围审核员")) {
            return GATE;
        }
        if (system.contains("输出审核员")) {
            return AUDIT;
        }
        return ANSWER;
    }
}
