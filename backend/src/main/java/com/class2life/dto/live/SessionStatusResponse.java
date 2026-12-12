package com.class2life.dto.live;

import com.class2life.entity.live.LiveSession;
import com.class2life.entity.live.SessionStatus;

import java.util.UUID;

// API-45 REST response: {"id": "...", "status": "ONGOING"}
public record SessionStatusResponse(
        UUID id,
        SessionStatus status
) {
    public static SessionStatusResponse from(LiveSession liveSession) {
        return new SessionStatusResponse(liveSession.getId(), liveSession.getSessionStatus());
    }
}