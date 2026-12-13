package com.class2life.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Base64;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.class2life.entity.user.UserRole;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;

class JwtServiceTest {

    private JwtService jwtService;

    @BeforeEach
    void setUp() {
        // a random 256-bit key, Base64-encoded like security.jwt.secret; tokens live 15 minutes
        byte[] key = new byte[32];
        new SecureRandom().nextBytes(key);
        jwtService = new JwtService(Base64.getEncoder().encodeToString(key), 15 * 60 * 1000L);
    }

    // Rule: a token carries the user's email (subject) and role, and parses back to the same values
    @Test
    void generateToken_ThenParse_ReturnsSameEmailAndRole() {
        String token = jwtService.generateToken("learner@class2life.com", UserRole.LEARNER);

        Claims claims = jwtService.parseToken(token);

        assertEquals("learner@class2life.com", claims.getSubject());
        assertEquals("LEARNER", claims.get("role", String.class));
    }

    // Rule: a token whose payload was edited (learner -> ADMIN) fails the signature check,
    // so nobody can raise their own role by editing the token
    @Test
    void parseToken_PayloadTamperedToAdmin_ThrowsJwtException() {
        String token = jwtService.generateToken("learner@class2life.com", UserRole.LEARNER);
        String[] parts = token.split("\\.");
        String payload = new String(Base64.getUrlDecoder().decode(parts[1]), StandardCharsets.UTF_8);
        String forgedPayload = Base64.getUrlEncoder().withoutPadding()
                .encodeToString(payload.replace("LEARNER", "ADMIN").getBytes(StandardCharsets.UTF_8));
        String forgedToken = parts[0] + "." + forgedPayload + "." + parts[2];

        assertThrows(JwtException.class, () -> jwtService.parseToken(forgedToken));
    }
}
