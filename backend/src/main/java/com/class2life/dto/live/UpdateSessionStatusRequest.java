package com.class2life.dto.live;

import com.class2life.entity.live.SessionStatus;
import jakarta.validation.constraints.NotNull;

// API-45 body: {"status": "ONGOING"}
public record UpdateSessionStatusRequest(
        @NotNull
        SessionStatus status
) {
}