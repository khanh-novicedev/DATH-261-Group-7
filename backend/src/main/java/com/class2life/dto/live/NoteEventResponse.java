package com.class2life.dto.live;

import java.util.UUID;

// Pushed on /topic/room/{roomId}/notes: the event, the note as stored, and who sent it (from the token)
public record NoteEventResponse(
        NoteAction action,
        NoteDto note,
        UUID by
) {
}
