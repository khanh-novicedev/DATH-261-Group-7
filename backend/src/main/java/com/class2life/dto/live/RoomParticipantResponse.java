package com.class2life.dto.live;

import com.class2life.entity.live.RoomParticipant;

import java.util.UUID;

public record RoomParticipantResponse(
        UUID userId,
        String fullName
) {
    public static RoomParticipantResponse from(RoomParticipant roomParticipant) {
        return new RoomParticipantResponse(roomParticipant.getUser().getId(), roomParticipant.getUser().getFullName());
    }
}
