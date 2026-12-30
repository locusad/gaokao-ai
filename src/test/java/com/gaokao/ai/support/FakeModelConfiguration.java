package com.gaokao.ai.support;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;

@TestConfiguration(proxyBeanMethods = false)
public class FakeModelConfiguration {

    @Bean
    public StubChatModel stubChatModel() {
        return new StubChatModel();
    }
}
