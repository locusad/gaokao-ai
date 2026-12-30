package com.gaokao.ai.teacher;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.gaokao.ai.config.AppProperties;
import com.gaokao.ai.support.MutableClock;
import com.gaokao.ai.support.TestFixtures;
import com.gaokao.ai.web.error.ApiException;
import java.time.Duration;
import java.time.Instant;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

class TeacherAuthServiceTest {

    private MutableClock clock;
    private TeacherAuthService service;

    @BeforeEach
    void setUp() {
        clock = new MutableClock(Instant.parse("2026-01-01T00:00:00Z"));
        AppProperties properties = TestFixtures.properties("8888", 120, 5, 10);
        service = new TeacherAuthService(properties, clock);
    }

    @Test
    void initialPasswordIssuesOpaqueTokenThatCanBeRevoked() {
        TeacherSession session = service.login("8888", "127.0.0.1");
        assertThat(session.token()).isNotBlank().hasSizeGreaterThanOrEqualTo(40).doesNotContain("8888");
        assertThat(session.expiresAt()).isEqualTo(clock.instant().plus(Duration.ofMinutes(120)));
        assertThat(service.isValidToken(session.token())).isTrue();

        service.revoke(session.token());
        assertThat(service.isValidToken(session.token())).isFalse();
        assertThat(service.isValidToken(null)).isFalse();
        assertThat(service.isValidToken("forged-token")).isFalse();
    }

    @Test
    void wrongPasswordIsRejectedWithoutIssuingToken() {
        assertThatThrownBy(() -> service.login("0000", "127.0.0.1"))
                .isInstanceOfSatisfying(ApiException.class, exception -> {
                    assertThat(exception.status()).isEqualTo(HttpStatus.UNAUTHORIZED);
                    assertThat(exception.code()).isEqualTo("INVALID_PASSWORD");
                });
        assertThat(service.isValidToken("0000")).isFalse();
        assertThat(service.isValidToken(null)).isFalse();
    }

    @Test
    void tooManyFailuresLockClientEvenForCorrectPasswordUntilWindowExpires() {
        for (int attempt = 0; attempt < 5; attempt++) {
            assertThatThrownBy(() -> service.login("wrong", "10.0.0.8"))
                    .isInstanceOfSatisfying(ApiException.class,
                            exception -> assertThat(exception.code()).isEqualTo("INVALID_PASSWORD"));
        }
        assertThatThrownBy(() -> service.login("8888", "10.0.0.8"))
                .isInstanceOfSatisfying(ApiException.class, exception -> {
                    assertThat(exception.status()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
                    assertThat(exception.code()).isEqualTo("TOO_MANY_ATTEMPTS");
                    assertThat(exception.retryAfterSeconds()).isGreaterThan(0);
                });

        clock.advance(Duration.ofMinutes(10).plusSeconds(1));
        TeacherSession session = service.login("8888", "10.0.0.8");
        assertThat(service.isValidToken(session.token())).isTrue();
    }

    @Test
    void successfulLoginClearsFailureWindow() {
        for (int attempt = 0; attempt < 4; attempt++) {
            assertThatThrownBy(() -> service.login("wrong", "10.0.0.9")).isInstanceOf(ApiException.class);
        }
        assertThat(service.login("8888", "10.0.0.9").token()).isNotBlank();
        for (int attempt = 0; attempt < 4; attempt++) {
            assertThatThrownBy(() -> service.login("wrong", "10.0.0.9")).isInstanceOf(ApiException.class);
        }
        assertThat(service.login("8888", "10.0.0.9").token()).isNotBlank();
    }

    @Test
    void oneClientBeingLockedDoesNotBlockAnotherClient() {
        for (int attempt = 0; attempt < 5; attempt++) {
            assertThatThrownBy(() -> service.login("wrong", "10.0.0.1")).isInstanceOf(ApiException.class);
        }
        assertThatThrownBy(() -> service.login("8888", "10.0.0.1")).isInstanceOf(ApiException.class);
        assertThat(service.login("8888", "10.0.0.2").token()).isNotBlank();
    }

    @Test
    void tokensExpireAfterConfiguredTtl() {
        TeacherSession session = service.login("8888", "10.0.0.3");
        clock.advance(Duration.ofMinutes(119).plusSeconds(59));
        assertThat(service.isValidToken(session.token())).isTrue();
        clock.advance(Duration.ofSeconds(2));
        assertThat(service.isValidToken(session.token())).isFalse();
    }

    @Test
    void configuredPasswordReplacesDefault() {
        TeacherAuthService custom = new TeacherAuthService(
                TestFixtures.properties("NotDefault-9527"), clock);
        assertThatThrownBy(() -> custom.login("8888", "10.0.0.4")).isInstanceOf(ApiException.class);
        assertThat(custom.login("NotDefault-9527", "10.0.0.4").token()).isNotBlank();
    }
}
