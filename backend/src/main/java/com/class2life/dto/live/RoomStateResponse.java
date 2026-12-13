package com.class2life.dto.live;

import com.class2life.entity.live.SessionStatus;

import java.util.List;
import java.util.UUID;

// GET /api/live-sessions/{sessionId}/rooms/{roomId}/state: what a client needs to redraw a room
// after a reload or a reconnect (current board + chat so far)
public record RoomStateResponse(
        UUID roomId,
        SessionStatus status,
        List<NoteDto> notes,
        List<RoomMessageResponse> messages
) {
}
