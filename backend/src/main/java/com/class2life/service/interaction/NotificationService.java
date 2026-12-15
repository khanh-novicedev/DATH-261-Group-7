package com.class2life.service.interaction;

import com.class2life.common.PageResponse;
import com.class2life.dto.interaction.NotificationResponse;
import com.class2life.entity.interaction.Notification;
import com.class2life.entity.interaction.NotificationType;
import com.class2life.entity.user.User;
import com.class2life.entity.user.UserRole;
import com.class2life.exception.ApiException;
import com.class2life.exception.ErrorCode;
import com.class2life.repository.interaction.NotificationRepository;
import com.class2life.repository.user.UserRepository;
import com.class2life.service.auth.AuthenticatedUserService;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

@Service
@RequiredArgsConstructor
public class NotificationService {
    private final NotificationRepository notificationRepository;
    private final UserRepository userRepository;
    private final AuthenticatedUserService authenticatedUser;

    @Transactional
    public void notifyUser(UUID userId, NotificationType type, String content) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ApiException(ErrorCode.USER_NOT_FOUND));
        Notification notification = new Notification();
        notification.setUser(user);
        notification.setType(type);
        notification.setContent(content);
        notification.setIsRead(false);
        notificationRepository.save(notification);
    }

    @Transactional(readOnly = true)
    public PageResponse<NotificationResponse> getMyNotifications(Boolean unread, Pageable pageable) {
        User user = currentLearner();
        Pageable page = PageRequest.of(pageable.getPageNumber(), pageable.getPageSize());
        Page<Notification> notificationsPage = Boolean.TRUE.equals(unread)
                ? notificationRepository.findByUserIdAndIsReadFalseOrderByCreatedAtDesc(user.getId(), page)
                : notificationRepository.findByUserIdOrderByCreatedAtDesc(user.getId(), page);
        return PageResponse.of(notificationsPage.map(this::toResponse));
    }

    @Transactional
    public NotificationResponse markRead(UUID notificationId) {
        User user = currentLearner();
        Notification notification = notificationRepository.findByIdAndUserId(notificationId, user.getId())
                .orElseThrow(() -> new ApiException(ErrorCode.NOTIFICATION_NOT_FOUND));
        notification.setIsRead(true);
        return toResponse(notificationRepository.save(notification));
    }

    @Transactional
    public int markAllRead() {
        User user = currentLearner();
        return notificationRepository.markAllRead(user.getId());
    }

    private User currentLearner() {
        User user = authenticatedUser.requireActive();
        if (user.getRole() != UserRole.LEARNER) throw new ApiException(ErrorCode.FORBIDDEN);
        return user;
    }

    private NotificationResponse toResponse(Notification n) {
        return new NotificationResponse(n.getId(), n.getType(), n.getContent(),
                Boolean.TRUE.equals(n.getIsRead()), n.getCreatedAt());
    }
}
