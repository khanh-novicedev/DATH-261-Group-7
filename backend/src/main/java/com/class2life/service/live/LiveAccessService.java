package com.class2life.service.live;

import com.class2life.repository.live.BreakoutRoomRepository;
import com.class2life.repository.live.LiveSessionRepository;
import com.class2life.repository.live.RoomParticipationRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

// One place that answers "may this user touch this room or session?"
// Used by StompAuthChannelInterceptor (SUBSCRIBE/SEND) and the broadcast handler.
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class LiveAccessService {
    private final RoomParticipationRepository roomParticipationRepository;
    private final LiveSessionRepository liveSessionRepository;
    private final BreakoutRoomRepository breakoutRoomRepository;

    // host of the room's session, or a participant of that room
    public boolean canUseRoom(String email, UUID roomId) {
        return breakoutRoomRepository.existsByIdAndSessionHostEmail(roomId, email)
                || roomParticipationRepository.existsByRoomIdAndUserEmail(roomId, email);
    }

    // host of this session
    public boolean isHost(String email, UUID sessionId) {
        return liveSessionRepository.existsByIdAndHostEmail(sessionId, email);
    }

    // host, or a participant in any room of the session
    public boolean canSeeSession(String email, UUID sessionId) {
        return isHost(email, sessionId)
                || roomParticipationRepository.existsByRoomSessionIdAndUserEmail(sessionId, email);
    }
}