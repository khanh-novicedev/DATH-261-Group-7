package com.class2life.repository.live;

import com.class2life.entity.live.LiveSession;
import com.class2life.entity.live.SessionStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;
@Repository
public interface LiveSessionRepository extends JpaRepository<LiveSession, UUID> {
    // Does this user host this session?
    boolean existsByIdAndHostEmail(UUID sessionId, String email);

    List<LiveSession> findByLessonIdOrderByScheduledTimeAsc(UUID lessonId);
    List<LiveSession> findByLessonIdAndSessionStatusOrderByScheduledTimeAsc(UUID lessonId , SessionStatus sessionStatus);
}