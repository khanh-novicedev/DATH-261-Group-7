package com.class2life.dto.live;


import com.class2life.entity.live.LiveSession;
import com.class2life.entity.live.SessionStatus;

import java.time.LocalDateTime;
import java.util.UUID;

public record LiveSessionSummaryResponse(
        UUID id,
        LocalDateTime scheduledTime,
        SessionStatus status,
        UUID hostId
) {
    public static LiveSessionSummaryResponse from(LiveSession liveSession) {
        return new LiveSessionSummaryResponse(liveSession.getId(), liveSession.getScheduledTime(), liveSession.getSessionStatus(), liveSession.getHost().getId());
    }
}
