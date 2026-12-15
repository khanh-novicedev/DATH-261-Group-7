package com.class2life.service.auth;

import com.class2life.dto.auth.AuthUserResponse;
import com.class2life.dto.auth.LoginRequest;
import com.class2life.dto.auth.LoginResponse;
import com.class2life.dto.auth.RefreshResponse;
import com.class2life.dto.auth.RegisterRequest;
import com.class2life.entity.user.PasswordReset;
import com.class2life.entity.user.User;
import com.class2life.entity.user.UserRole;
import com.class2life.entity.user.UserStatus;
import com.class2life.exception.ApiException;
import com.class2life.exception.ErrorCode;
import com.class2life.repository.user.PasswordResetRepository;
import com.class2life.repository.user.UserRepository;
import com.class2life.security.JwtService;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.Principal;
import java.security.SecureRandom;
import java.sql.SQLException;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.Base64;
import java.util.List;
import java.util.Locale;

@Service
@RequiredArgsConstructor
public class AuthService {
    private static final Logger log = LoggerFactory.getLogger(AuthService.class);
    public static final Duration REFRESH_TTL = Duration.ofDays(7);
    private static final Duration RESET_TTL = Duration.ofMinutes(30);
    private static final SecureRandom RANDOM = new SecureRandom();
    private final UserRepository userRepository;
    private final PasswordResetRepository passwordResetRepository;
    private final JwtService jwtService;
    private final PasswordEncoder passwordEncoder;
    private final StringRedisTemplate redisTemplate;
    @Value("${app.frontend-url:http://localhost:5173}") private String frontendUrl;
    @Value("${app.auth.log-reset-link:false}") private boolean logResetLink;

    @Transactional
    public AuthUserResponse register(RegisterRequest request) {
        validatePasswordBytes(request.password());
        String email = request.email().trim().toLowerCase(Locale.ROOT);
        if (userRepository.findByEmail(email).isPresent())
            throw new ApiException(ErrorCode.EMAIL_ALREADY_EXISTS);
        UserRole role = request.role() == null ? UserRole.LEARNER : request.role();
        if (role == UserRole.ADMIN)
            throw new ApiException(ErrorCode.VALIDATION_ERROR, "ADMIN accounts cannot self-register");
        User user = User.builder().fullName(request.fullName().trim()).email(email)
                .passwordHash(passwordEncoder.encode(request.password())).role(role).status(UserStatus.ACTIVE).build();
        try {
            user = userRepository.saveAndFlush(user);
        } catch (DataIntegrityViolationException ex) {
            // A second registration can win between the email check and the insert.
            if (ex.getMostSpecificCause() instanceof SQLException sql && "23505".equals(sql.getSQLState()))
                throw new ApiException(ErrorCode.EMAIL_ALREADY_EXISTS);
            throw ex;
        }
        return toAuthUser(user);
    }

    @Transactional(readOnly = true)
    public LoginResponse login(LoginRequest request, String logoutProof) {
        validatePasswordBytes(request.password());
        User user = userRepository.findByEmail(request.email().trim().toLowerCase(Locale.ROOT))
                .orElseThrow(() -> new ApiException(ErrorCode.INVALID_CREDENTIALS, "Invalid email or password"));
        if (!passwordEncoder.matches(request.password(), user.getPasswordHash()))
            throw new ApiException(ErrorCode.INVALID_CREDENTIALS, "Invalid email or password");
        ensureActive(user);
        String accessToken = jwtService.generateToken(user.getEmail(), user.getRole());
        String refreshToken = newRefreshToken();
        String session = sessionOwner(user) + "\n" + sha256(logoutProof);
        redisTemplate.opsForValue().set(refreshKey(refreshToken), session, REFRESH_TTL);
        return new LoginResponse(accessToken, jwtService.getExpirationSeconds(), refreshToken, toAuthUser(user));
    }

    @Transactional(readOnly = true)
    public RefreshResponse refresh(String refreshToken) {
        String key = refreshKey(refreshToken);
        String session = redisTemplate.opsForValue().get(key);
        if (session == null) throw new ApiException(ErrorCode.INVALID_REFRESH_TOKEN);
        String email = session.split("\n", 2)[0];
        User user = userRepository.findByEmail(email)
                .orElseThrow(() -> new ApiException(ErrorCode.INVALID_REFRESH_TOKEN));
        if (user.getStatus() == UserStatus.SUSPENDED) {
            redisTemplate.delete(key);
            throw new ApiException(ErrorCode.ACCOUNT_SUSPENDED, "Account is suspended");
        }
        // Accept legacy email-only sessions only if the password has never been reset.
        boolean valid = session.equals(email)
                ? !passwordResetRepository.existsByUserIdAndUsedAtIsNotNull(user.getId())
                : session.startsWith(sessionOwner(user) + "\n");
        if (!valid) {
            redisTemplate.delete(key);
            throw new ApiException(ErrorCode.INVALID_REFRESH_TOKEN);
        }
        // API-03 returns a new access token only; keep the existing refresh token valid
        // until logout or its seven-day Redis TTL expires.
        return new RefreshResponse(jwtService.generateToken(user.getEmail(), user.getRole()),
                jwtService.getExpirationSeconds());
    }

    public void logout(String refreshToken, Principal principal, String proof) {
        if (principal == null && proof == null) throw new ApiException(ErrorCode.UNAUTHORIZED);
        String key = refreshKey(refreshToken);
        String session = redisTemplate.opsForValue().get(key);
        if (session == null) {
            if (principal == null) throw new ApiException(ErrorCode.UNAUTHORIZED);
            return;
        }
        String[] fields = session.split("\n", 3);
        if (principal != null) {
            if (!fields[0].equals(principal.getName())) throw new ApiException(ErrorCode.INVALID_REFRESH_TOKEN);
        } else if (fields.length != 3 || !MessageDigest.isEqual(fields[2].getBytes(StandardCharsets.UTF_8),
                sha256(proof).getBytes(StandardCharsets.UTF_8))) {
            throw new ApiException(ErrorCode.UNAUTHORIZED);
        }
        redisTemplate.delete(key);
    }

    @Transactional
    public void forgotPassword(String email) {
        userRepository.findByEmail(email.trim().toLowerCase(Locale.ROOT)).ifPresent(user -> {
            byte[] random = new byte[32];
            RANDOM.nextBytes(random);
            String rawToken = Base64.getUrlEncoder().withoutPadding().encodeToString(random);
            PasswordReset reset = new PasswordReset();
            reset.setUser(user);
            reset.setTokenHash(sha256(rawToken));
            reset.setExpireAt(LocalDateTime.now().plus(RESET_TTL));
            passwordResetRepository.save(reset);
            // Local development only. Never include the account address in a reset link log.
            if (logResetLink) log.info("Local password reset link: {}/reset-password?token={}", frontendUrl, rawToken);
        });
    }

    @Transactional
    public void resetPassword(String token, String newPassword) {
        validatePasswordBytes(newPassword);
        String hash = sha256(token);
        List<PasswordReset> links = passwordResetRepository.lockUnusedByTokenHash(hash);
        LocalDateTime now = LocalDateTime.now();
        PasswordReset reset = links.stream()
                .filter(r -> hash.equals(r.getTokenHash()) && r.getExpireAt().isAfter(now))
                .findFirst()
                .orElseThrow(() -> new ApiException(ErrorCode.INVALID_RESET_TOKEN));
        User user = reset.getUser();
        user.setPasswordHash(passwordEncoder.encode(newPassword));
        userRepository.save(user);
        // JPA writes all managed links in the same transaction as the new password.
        links.forEach(link -> link.setUsedAt(now));
    }

    // A password change invalidates all existing refresh sessions without scanning Redis.
    private String sessionOwner(User user) {
        return user.getEmail() + "\n" + sha256(user.getPasswordHash());
    }

    private void validatePasswordBytes(String password) {
        if (password.getBytes(StandardCharsets.UTF_8).length > 72)
            throw new ApiException(ErrorCode.VALIDATION_ERROR, "Password cannot exceed 72 UTF-8 bytes");
    }

    private void ensureActive(User user) {
        if (user.getStatus() == UserStatus.SUSPENDED)
            throw new ApiException(ErrorCode.ACCOUNT_SUSPENDED, "Account is suspended");
    }

    private AuthUserResponse toAuthUser(User user) {
        return new AuthUserResponse(user.getId(), user.getFullName(), user.getEmail(), user.getRole(), user.getStatus());
    }

    private String newRefreshToken() {
        byte[] bytes = new byte[48];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private String refreshKey(String token) { return "auth:refresh:" + sha256(token); }

    private String sha256(String value) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is not available", e);
        }
    }
}
