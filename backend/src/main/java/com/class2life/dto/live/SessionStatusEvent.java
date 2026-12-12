package com.class2life.dto.live;

import com.class2life.entity.live.LiveSession;
import com.class2life.entity.live.SessionStatus;

import java.util.UUID;

// Pushed on /topic/session/{sessionId}/status when API-45 changes the status
// (STOMP contract key is "sessionId", not "id")
public record SessionStatusEvent(
        UUID sessionId,
        SessionStatus status
) {
    public static SessionStatusEvent from(LiveSession liveSession) {
        return new SessionStatusEvent(liveSession.getId(), liveSession.getSessionStatus());
    }
}