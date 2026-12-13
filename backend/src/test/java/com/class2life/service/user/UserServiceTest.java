package com.class2life.service.user;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.Collections;
import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import com.class2life.dto.user.UpdateUserStatusRequest;
import com.class2life.entity.user.User;
import com.class2life.entity.user.UserRole;
import com.class2life.entity.user.UserStatus;
import com.class2life.exception.ApiException;
import com.class2life.exception.ErrorCode;
import com.class2life.repository.user.UserRepository;
import com.class2life.service.audit.AdminAuditLogService;

@ExtendWith(MockitoExtension.class)
class UserServiceTest {

    @Mock
    private UserRepository userRepository;

    @Mock
    private AdminAuditLogService adminAuditLogService;

    @InjectMocks
    private UserService userService;

    @AfterEach
    void clearLogin() {
        SecurityContextHolder.clearContext();
    }

    // Rule: suspending a user changes their status and writes an audit-log row naming the admin
    @Test
    void changeStatus_AdminSuspendsUser_SetsStatusAndWritesAuditLog() {
        User admin = loginAs("admin@class2life.com", UserRole.ADMIN);
        User target = new User();
        target.setId(UUID.randomUUID());
        target.setStatus(UserStatus.ACTIVE);
        when(userRepository.findById(target.getId())).thenReturn(Optional.of(target));

        userService.changeStatus(target.getId(), new UpdateUserStatusRequest(UserStatus.SUSPENDED));

        assertEquals(UserStatus.SUSPENDED, target.getStatus());
        verify(adminAuditLogService).writeAuditLog(admin, "SUSPEND_USER", "USER", target.getId());
    }

    // Rule: an admin cannot suspend their own account (no audit row, nothing changed)
    @Test
    void changeStatus_AdminTargetsOwnAccount_ThrowsValidationError() {
        User admin = loginAs("admin@class2life.com", UserRole.ADMIN);
        admin.setStatus(UserStatus.ACTIVE);
        when(userRepository.findById(admin.getId())).thenReturn(Optional.of(admin));

        ApiException ex = assertThrows(ApiException.class, () ->
                userService.changeStatus(admin.getId(), new UpdateUserStatusRequest(UserStatus.SUSPENDED)));

        assertEquals(ErrorCode.VALIDATION_ERROR, ex.getErrorCode());
        assertEquals(UserStatus.ACTIVE, admin.getStatus());
        verify(adminAuditLogService, never()).writeAuditLog(any(), anyString(), anyString(), any());
    }

    private User loginAs(String email, UserRole role) {
        User user = new User();
        user.setId(UUID.randomUUID());
        user.setEmail(email);
        user.setRole(role);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(email, null, Collections.emptyList()));
        when(userRepository.findByEmail(email)).thenReturn(Optional.of(user));
        return user;
    }
}
