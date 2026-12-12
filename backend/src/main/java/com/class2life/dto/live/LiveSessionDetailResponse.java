package com.class2life.dto.live;

import com.class2life.config.WebSocketDestinations;
import com.class2life.entity.live.LiveSession;
import com.class2life.entity.live.SessionStatus;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

public record LiveSessionDetailResponse(
        UUID id,
        UUID lessonId,
        SessionStatus status,
        LocalDateTime scheduledTime,
        List<BreakoutRoomResponse> rooms,
        UUID myRoomId,
        WebSocketInfo websocket
) {
    public record SubscribeDestinations(
        String chat,
        String notes,
        String status,
        String errors
    ){}
    public record SendDestinations(
        String chat,
        String notes,
        String broadcast

    ){}
    public record WebSocketInfo(String endpoint, SubscribeDestinations subscribe, SendDestinations send){
        public static WebSocketInfo forCaller(boolean isHost){
            SubscribeDestinations subscribeDestinations = new SubscribeDestinations(WebSocketDestinations.SUBSCRIBE_CHAT, WebSocketDestinations.SUBSCRIBE_NOTES, WebSocketDestinations.SUBSCRIBE_STATUS, WebSocketDestinations.SUBSCRIBE_ERRORS);
            SendDestinations sendDestinations = new SendDestinations(WebSocketDestinations.SEND_CHAT, WebSocketDestinations.SEND_NOTES, isHost ? WebSocketDestinations.SEND_BROADCAST : null);
            return new WebSocketInfo(WebSocketDestinations.ENDPOINT, subscribeDestinations, sendDestinations);
        }
    }
    public static LiveSessionDetailResponse from(LiveSession liveSession, List<BreakoutRoomResponse> breakoutRooms, UUID myRoomId, boolean isHost) {
        return new LiveSessionDetailResponse(liveSession.getId(), liveSession.getLesson().getId(), liveSession.getSessionStatus(), liveSession.getScheduledTime(), breakoutRooms, myRoomId, WebSocketInfo.forCaller(isHost));
    }
}
