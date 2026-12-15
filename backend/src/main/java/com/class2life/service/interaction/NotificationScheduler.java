package com.class2life.service.interaction;

import com.class2life.repository.interaction.NotificationEventRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;

@Component
@EnableScheduling
@RequiredArgsConstructor
public class NotificationScheduler {
    private final NotificationEventRepository events;

    @Scheduled(fixedDelayString = "${app.notifications.interval-ms:60000}",
               initialDelayString = "${app.notifications.interval-ms:60000}")
    @Transactional
    public void sendNotifications() {
        LocalDateTime now = LocalDateTime.now();
        events.notifyNewContent(now.minusDays(1), now);
        events.notifyDeadlines(now, now.plusDays(1));
        events.notifyResults(now.minusDays(1), now);
    }
}
