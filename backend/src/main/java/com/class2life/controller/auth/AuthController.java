package com.class2life.controller.auth;

import com.class2life.common.ApiResponse;
import com.class2life.dto.auth.*;
import com.class2life.service.auth.AuthService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.security.Principal;
import java.time.Duration;
import java.util.UUID;

@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class AuthController {
    private static final String LOGOUT_COOKIE = "c2l_logout";
    private final AuthService authService;

    @PostMapping("/register")
    public ResponseEntity<ApiResponse<AuthUserResponse>> register(@Valid @RequestBody RegisterRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(new ApiResponse<>(true, "Registration successful", authService.register(request)));
    }

    @PostMapping("/login")
    public ResponseEntity<ApiResponse<LoginResponse>> login(@Valid @RequestBody LoginRequest request,
                                                            HttpServletRequest http) {
        // The SPA clears its access token before posting logout. Bind this browser to that
        // refresh session with a separate opaque value that cannot authenticate other APIs.
        String proof = UUID.randomUUID().toString();
        LoginResponse login = authService.login(request, proof);
        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, logoutCookie(http, proof, AuthService.REFRESH_TTL))
                .body(new ApiResponse<>(true, "Login successful", login));
    }

    @PostMapping("/refresh")
    public ApiResponse<RefreshResponse> refresh(@Valid @RequestBody RefreshRequest request) {
        return new ApiResponse<>(true, "Tokens refreshed", authService.refresh(request.refreshToken()));
    }

    @PostMapping("/logout")
    public ResponseEntity<ApiResponse<Void>> logout(@Valid @RequestBody LogoutRequest request,
                                                    Principal principal, HttpServletRequest http,
                                                    @CookieValue(name = LOGOUT_COOKIE, required = false) String proof) {
        authService.logout(request.refreshToken(), principal, proof);
        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, logoutCookie(http, "", Duration.ZERO))
                .body(new ApiResponse<>(true, "Logged out successfully", (Void) null));
    }

    private String logoutCookie(HttpServletRequest http, String proof, Duration lifetime) {
        boolean secure = http.isSecure() || "https".equalsIgnoreCase(http.getHeader("X-Forwarded-Proto"));
        return ResponseCookie.from(LOGOUT_COOKIE, proof).httpOnly(true).secure(secure)
                .sameSite("Strict").path("/api/auth/logout").maxAge(lifetime).build().toString();
    }

    @PostMapping("/forgot-password")
    public ApiResponse<Void> forgotPassword(@Valid @RequestBody ForgotPasswordRequest request) {
        authService.forgotPassword(request.email());
        return new ApiResponse<>(true,
                "If an account exists for this email, a password-reset link will be sent.",
                (Void) null);
    }

    @PostMapping("/reset-password")
    public ApiResponse<Void> resetPassword(@Valid @RequestBody ResetPasswordRequest request) {
        authService.resetPassword(request.token(), request.newPassword());
        return new ApiResponse<>(true, "Password reset successfully", (Void) null);
    }
}
