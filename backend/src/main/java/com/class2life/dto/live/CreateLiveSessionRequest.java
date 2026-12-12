package com.class2life.dto.live;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

// API-42 body. rooms is optional: missing or empty -> one empty "Main" room.
public record CreateLiveSessionRequest(
        @NotNull
        UUID lessonId,
        @NotNull
        LocalDateTime scheduledTime,
        @Valid
        List<RoomRequest> rooms
) {
    // One breakout room and the learners placed in it (each must be enrolled in the course)
    public record RoomRequest(
            @NotBlank @Size(max = 255)
            String name,
            List<UUID> learnerIds
    ) {
    }
}
