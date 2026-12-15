package com.class2life.service.interaction;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import com.class2life.entity.user.User;
import com.class2life.entity.user.UserRole;
import com.class2life.exception.ApiException;
import com.class2life.exception.ErrorCode;
import com.class2life.repository.interaction.NotificationRepository;
import com.class2life.service.auth.AuthenticatedUserService;

@ExtendWith(MockitoExtension.class)
class NotificationServiceTest {

    @Mock
    private NotificationRepository notificationRepository;

    @Mock
    private AuthenticatedUserService authenticatedUser;

    @InjectMocks
    private NotificationService notificationService;

    // Rule: a user can only mark their own notifications as read;
    // someone else's notification is treated as not found
    @Test
    void markRead_SomeoneElsesNotification_ThrowsNotificationNotFound() {
        User learner = loginAs("learner@class2life.com", UserRole.LEARNER);
        UUID othersNotificationId = UUID.randomUUID();
        when(notificationRepository.findByIdAndUserId(othersNotificationId, learner.getId())).thenReturn(Optional.empty());

        ApiException ex = assertThrows(ApiException.class,
                () -> notificationService.markRead(othersNotificationId));

        assertEquals(ErrorCode.NOTIFICATION_NOT_FOUND, ex.getErrorCode());
        verify(notificationRepository, never()).save(any());
    }

    // Rule: "mark all as read" marks every notification read and returns how many actually changed
    @Test
    void markAllRead_TwoUnreadOneRead_MarksAllReadAndReturnsTwo() {
        User learner = loginAs("learner@class2life.com", UserRole.LEARNER);
        when(notificationRepository.markAllRead(learner.getId())).thenReturn(2);

        assertEquals(2, notificationService.markAllRead());
        verify(notificationRepository).markAllRead(learner.getId());
    }

    @Test
    void markAllRead_RejectsNonLearner() {
        loginAs("teacher@example.test", UserRole.INSTRUCTOR);
        ApiException ex = assertThrows(ApiException.class, notificationService::markAllRead);
        assertEquals(ErrorCode.FORBIDDEN, ex.getErrorCode());
        verify(notificationRepository, never()).markAllRead(any());
    }

    private User loginAs(String email, UserRole role) {
        User user = new User();
        user.setId(UUID.randomUUID());
        user.setEmail(email);
        user.setRole(role);
        when(authenticatedUser.requireActive()).thenReturn(user);
        return user;
    }
}
