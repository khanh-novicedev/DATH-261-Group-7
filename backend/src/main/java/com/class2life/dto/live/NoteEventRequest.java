package com.class2life.dto.live;

// Client SEND /app/room/{roomId}/notes: {"action": "CREATE", "note": {...}}
public record NoteEventRequest(
        NoteAction action,
        NoteDto note
) {
}
