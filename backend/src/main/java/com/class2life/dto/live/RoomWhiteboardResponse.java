package com.class2life.dto.live;

import java.util.UUID;

// API-46: one saved room
public record RoomWhiteboardResponse(
        UUID roomId,
        String finalWhiteboardUrl,
        long noteCount
) {
}
