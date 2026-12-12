package com.class2life.repository.live;

import com.class2life.entity.live.SessionFeedback;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface SessionFeedbackRepository extends JpaRepository<SessionFeedback, UUID> {
    // API-47: one feedback per learner per session
    boolean existsBySessionIdAndLearnerId(UUID sessionId, UUID learnerId);

    // API-48 host view: every feedback of the session
    List<SessionFeedback> findBySessionIdOrderByCreatedAtAsc(UUID sessionId);

    // API-48 learner view: only their own
    List<SessionFeedback> findBySessionIdAndLearnerId(UUID sessionId, UUID learnerId);
}
