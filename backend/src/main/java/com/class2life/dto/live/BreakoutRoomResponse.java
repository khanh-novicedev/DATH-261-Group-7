package com.class2life.dto.live;

import com.class2life.entity.live.BreakoutRoom;

import java.util.List;
import java.util.UUID;

public record BreakoutRoomResponse(
        UUID id,
        String name,
        List<RoomParticipantResponse> participants

) {
    public static BreakoutRoomResponse from (BreakoutRoom room, List<RoomParticipantResponse> participants){
        return new  BreakoutRoomResponse(room.getId(), room.getName(), participants);
    }
}
