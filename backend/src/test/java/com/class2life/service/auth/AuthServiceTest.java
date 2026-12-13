package com.class2life.service.auth;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.LocalDateTime;
import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;

import com.class2life.dto.auth.LoginRequest;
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

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

    @Mock
    private UserRepository userRepository;

    @Mock
    private PasswordResetRepository passwordResetRepository;

    @Mock
    private JwtService jwtService;

    @Mock
    private PasswordEncoder passwordEncoder;

    @Mock
    private StringRedisTemplate redisTemplate;

    @InjectMocks
    private AuthService authService;

    // Rule: the password is stored only as a hash, never as plain text
    @Test
    void register_Success_StoresHashedPasswordNotPlainText() {
        when(userRepository.findByEmail("new@class2life.com")).thenReturn(Optional.empty());
        when(passwordEncoder.encode("Secret123!")).thenReturn("$2a$10$hashedValue");
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        authService.register(new RegisterRequest("New Learner", "New@Class2Life.com ", "Secret123!", null));

        ArgumentCaptor<User> saved = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(saved.capture());
        assertEquals("$2a$10$hashedValue", saved.getValue().getPasswordHash());
        assertNotEquals("Secret123!", saved.getValue().getPasswordHash());
        // email is normalised, and a missing role defaults to LEARNER
        assertEquals("new@class2life.com", saved.getValue().getEmail());
        assertEquals(UserRole.LEARNER, saved.getValue().getRole());
    }

    // Rule: one account per email
    @Test
    void register_EmailAlreadyUsed_ThrowsEmailAlreadyExists() {
        when(userRepository.findByEmail("taken@class2life.com")).thenReturn(Optional.of(new User()));

        ApiException ex = assertThrows(ApiException.class, () -> authService.register(
                new RegisterRequest("Someone", "taken@class2life.com", "Secret123!", UserRole.LEARNER)));

        assertEquals(ErrorCode.EMAIL_ALREADY_EXISTS, ex.getErrorCode());
        verify(userRepository, never()).save(any());
    }

    // Rule: nobody can register themselves as an administrator
    @Test
    void register_AsAdmin_ThrowsValidationErrorAndSavesNothing() {
        when(userRepository.findByEmail("boss@class2life.com")).thenReturn(Optional.empty());

        ApiException ex = assertThrows(ApiException.class, () -> authService.register(
                new RegisterRequest("Boss", "boss@class2life.com", "Secret123!", UserRole.ADMIN)));

        assertEquals(ErrorCode.VALIDATION_ERROR, ex.getErrorCode());
        verify(userRepository, never()).save(any());
    }

    // Rule: a wrong password and an unknown email give exactly the same error,
    // so the login form cannot be used to find out which emails are registered
    @Test
    void login_WrongPasswordAndUnknownEmail_GiveSameError() {
        User user = user("learner@class2life.com", UserStatus.ACTIVE);
        when(userRepository.findByEmail("learner@class2life.com")).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("wrong-password", user.getPasswordHash())).thenReturn(false);
        when(userRepository.findByEmail("ghost@class2life.com")).thenReturn(Optional.empty());

        ApiException wrongPassword = assertThrows(ApiException.class,
                () -> authService.login(new LoginRequest("learner@class2life.com", "wrong-password")));
        ApiException unknownEmail = assertThrows(ApiException.class,
                () -> authService.login(new LoginRequest("ghost@class2life.com", "whatever")));

        assertEquals(ErrorCode.INVALID_CREDENTIALS, wrongPassword.getErrorCode());
        assertEquals(wrongPassword.getErrorCode(), unknownEmail.getErrorCode());
        assertEquals(wrongPassword.getMessage(), unknownEmail.getMessage());
    }

    // Rule: a suspended account cannot log in, even with the right password, and gets no token
    @Test
    void login_SuspendedAccount_ThrowsAccountSuspendedAndIssuesNoToken() {
        User user = user("suspended@class2life.com", UserStatus.SUSPENDED);
        when(userRepository.findByEmail("suspended@class2life.com")).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("Secret123!", user.getPasswordHash())).thenReturn(true);

        ApiException ex = assertThrows(ApiException.class,
                () -> authService.login(new LoginRequest("suspended@class2life.com", "Secret123!")));

        assertEquals(ErrorCode.ACCOUNT_SUSPENDED, ex.getErrorCode());
        verify(jwtService, never()).generateToken(anyString(), any());
    }

    // Rule: a password-reset link stops working once it has expired
    @Test
    void resetPassword_ExpiredToken_ThrowsInvalidResetTokenAndKeepsOldPassword() {
        PasswordReset reset = new PasswordReset();
        reset.setUser(user("learner@class2life.com", UserStatus.ACTIVE));
        reset.setExpireAt(LocalDateTime.now().minusMinutes(1));
        when(passwordResetRepository.findByTokenHashAndUsedAtIsNull(anyString())).thenReturn(Optional.of(reset));

        ApiException ex = assertThrows(ApiException.class,
                () -> authService.resetPassword("expired-token", "NewSecret123!"));

        assertEquals(ErrorCode.INVALID_RESET_TOKEN, ex.getErrorCode());
        verify(userRepository, never()).save(any());
    }

    private User user(String email, UserStatus status) {
        User user = new User();
        user.setId(UUID.randomUUID());
        user.setEmail(email);
        user.setPasswordHash("$2a$10$storedHash");
        user.setRole(UserRole.LEARNER);
        user.setStatus(status);
        return user;
    }
}
