package com.class2life.service.interaction;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.Collections;
import java.util.List;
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

import com.class2life.entity.interaction.Notification;
import com.class2life.entity.user.User;
import com.class2life.entity.user.UserRole;
import com.class2life.exception.ApiException;
import com.class2life.exception.ErrorCode;
import com.class2life.repository.interaction.NotificationRepository;
import com.class2life.repository.user.UserRepository;

@ExtendWith(MockitoExtension.class)
class NotificationServiceTest {

    @Mock
    private NotificationRepository notificationRepository;

    @Mock
    private UserRepository userRepository;

    @InjectMocks
    private NotificationService notificationService;

    @AfterEach
    void clearLogin() {
        SecurityContextHolder.clearContext();
    }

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
        Notification unread1 = notification(learner, false);
        Notification unread2 = notification(learner, false);
        Notification alreadyRead = notification(learner, true);
        when(notificationRepository.findByUserIdOrderByCreatedAtDesc(learner.getId()))
                .thenReturn(List.of(unread1, unread2, alreadyRead));

        int changed = notificationService.markAllRead();

        assertEquals(2, changed);
        assertTrue(unread1.getIsRead());
        assertTrue(unread2.getIsRead());
        assertTrue(alreadyRead.getIsRead());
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

    private Notification notification(User owner, boolean read) {
        Notification notification = new Notification();
        notification.setId(UUID.randomUUID());
        notification.setUser(owner);
        notification.setContent("New lesson available");
        notification.setIsRead(read);
        return notification;
    }
}