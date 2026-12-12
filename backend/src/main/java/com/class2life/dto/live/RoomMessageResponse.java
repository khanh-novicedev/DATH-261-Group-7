package com.class2life.dto.live;

import com.class2life.entity.live.RoomMessage;

import java.time.LocalDateTime;
import java.util.UUID;

// Chat message pushed to /topic/room/{roomId}/chat (shape = APIList "Chat message out")
public record RoomMessageResponse(
        UUID id,
        UUID roomId,
        UUID senderId,
        String senderName,
        String content,
        Boolean isBroadcast,
        LocalDateTime sentAt
) {
    public static RoomMessageResponse from(RoomMessage roomMessage) {
        return new RoomMessageResponse(
                roomMessage.getId(),
                roomMessage.getRoom().getId(),
                roomMessage.getUser().getId(),
                roomMessage.getUser().getFullName(),
                roomMessage.getContent(),
                roomMessage.getIsBroadcast(),
                roomMessage.getSentAt());
    }
}