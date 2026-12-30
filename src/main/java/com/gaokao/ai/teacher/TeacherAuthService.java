package com.gaokao.ai.teacher;

import com.gaokao.ai.config.AppProperties;
import com.gaokao.ai.web.error.ApiException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Arrays;
import java.util.Base64;
import java.util.Deque;
import java.util.concurrent.ConcurrentHashMap;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * 教师模式鉴权：
 * - 初始密码来自配置（默认 8888），启动时用随机盐 + PBKDF2 保存摘要；
 * - 登录成功后签发高熵临时令牌，令牌只保存在服务端内存；
 * - 按来源地址统计连续失败次数，默认 10 分钟内最多失败 5 次，之后锁定至窗口结束。
 */
@Service
public class TeacherAuthService {

    private static final Logger log = LoggerFactory.getLogger(TeacherAuthService.class);
    private static final int PBKDF2_ITERATIONS = 120_000;
    private static final int KEY_LENGTH_BITS = 256;

    private final AppProperties.Teacher properties;
    private final Clock clock;
    private final SecureRandom secureRandom = new SecureRandom();
    private final byte[] passwordSalt = new byte[16];
    private final byte[] passwordHash;
    private final ConcurrentHashMap<String, Instant> tokens = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, Deque<Instant>> failuresByClient = new ConcurrentHashMap<>();

    public TeacherAuthService(AppProperties appProperties, Clock clock) {
        this.properties = appProperties.teacher();
        this.clock = clock;
        String initialPassword = properties.initialPassword();
        if (initialPassword == null || initialPassword.isBlank()) {
            log.warn("教师初始密码为空，请设置 TEACHER_INITIAL_PASSWORD；登录接口的参数校验会拒绝空密码。");
            initialPassword = "";
        }
        secureRandom.nextBytes(passwordSalt);
        this.passwordHash = pbkdf2(initialPassword.toCharArray(), passwordSalt);
    }

    public TeacherSession login(String password, String clientKey) {
        Instant now = clock.instant();
        purgeExpiredTokens(now);
        String key = (clientKey == null || clientKey.isBlank()) ? "unknown" : clientKey;
        Deque<Instant> failures = failuresByClient.computeIfAbsent(key, ignored -> new ArrayDeque<>());

        synchronized (failures) {
            Duration window = Duration.ofMinutes(Math.max(1, properties.failureWindowMinutes()));
            while (!failures.isEmpty() && !failures.peekFirst().isAfter(now.minus(window))) {
                failures.removeFirst();
            }
            int maxFailures = Math.max(1, properties.maxFailures());
            if (failures.size() >= maxFailures) {
                Instant unlockAt = failures.peekFirst().plus(window);
                long retryAfter = Math.max(1, Duration.between(now, unlockAt).toSeconds() + 1);
                throw ApiException.tooManyRequests("TOO_MANY_ATTEMPTS", "密码尝试次数过多，请稍后再试。", retryAfter);
            }
            if (!passwordMatches(password)) {
                failures.addLast(now);
                throw ApiException.unauthorized("INVALID_PASSWORD", "密码错误，请重试。");
            }
            failures.clear();
        }

        byte[] randomBytes = new byte[32];
        secureRandom.nextBytes(randomBytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(randomBytes);
        Instant expiresAt = now.plus(Duration.ofMinutes(Math.max(1, properties.tokenTtlMinutes())));
        tokens.put(token, expiresAt);
        return new TeacherSession(token, expiresAt);
    }

    public boolean isValidToken(String token) {
        if (token == null || token.isBlank()) {
            return false;
        }
        Instant expiresAt = tokens.get(token);
        if (expiresAt == null) {
            return false;
        }
        if (!expiresAt.isAfter(clock.instant())) {
            tokens.remove(token, expiresAt);
            return false;
        }
        return true;
    }

    public void revoke(String token) {
        if (token != null && !token.isBlank()) {
            tokens.remove(token);
        }
    }

    private boolean passwordMatches(String password) {
        if (password == null) {
            return false;
        }
        char[] chars = password.toCharArray();
        try {
            byte[] candidate = pbkdf2(chars, passwordSalt);
            return MessageDigest.isEqual(candidate, passwordHash);
        } finally {
            Arrays.fill(chars, '\0');
        }
    }

    private byte[] pbkdf2(char[] password, byte[] salt) {
        PBEKeySpec keySpec = new PBEKeySpec(password, salt, PBKDF2_ITERATIONS, KEY_LENGTH_BITS);
        try {
            SecretKeyFactory factory = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256");
            return factory.generateSecret(keySpec).getEncoded();
        } catch (Exception exception) {
            throw new IllegalStateException("无法初始化密码摘要算法", exception);
        } finally {
            keySpec.clearPassword();
        }
    }

    private void purgeExpiredTokens(Instant now) {
        tokens.entrySet().removeIf(entry -> !entry.getValue().isAfter(now));
    }
}
