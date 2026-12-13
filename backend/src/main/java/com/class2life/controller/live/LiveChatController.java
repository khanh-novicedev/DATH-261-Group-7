package com.class2life.controller.live;

import com.class2life.common.ApiResponse;
import com.class2life.config.WebSocketDestinations;
import com.class2life.dto.live.NoteDto;
import com.class2life.dto.live.NoteEventRequest;
import com.class2life.dto.live.NoteEventResponse;
import com.class2life.dto.live.RoomMessageRequest;
import com.class2life.dto.live.RoomMessageResponse;
import com.class2life.entity.live.BreakoutRoom;
import com.class2life.entity.live.RoomMessage;
import com.class2life.entity.live.SessionStatus;
import com.class2life.entity.user.User;
import com.class2life.exception.ApiException;
import com.class2life.exception.ErrorCode;
import com.class2life.repository.live.BreakoutRoomRepository;
import com.class2life.repository.live.RoomMessageRepository;
import com.class2life.repository.user.UserRepository;
import com.class2life.service.live.WhiteboardNoteStore;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.messaging.handler.annotation.DestinationVariable;
import org.springframework.messaging.handler.annotation.MessageExceptionHandler;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.handler.annotation.Payload;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.messaging.simp.annotation.SendToUser;
import org.springframework.stereotype.Controller;
import org.springframework.transaction.annotation.Transactional;

import java.security.Principal;
import java.util.List;
import java.util.UUID;

// Receives chat messages over STOMP, saves each one as a RoomMessage,
// and pushes it to everyone subscribed to THAT ROOM's topic only.
// Access (host or member of the room) is already checked by StompAuthChannelInterceptor on SEND.
@Controller
@RequiredArgsConstructor
@Transactional
@Slf4j
public class LiveChatController {
    private final BreakoutRoomRepository breakoutRoomRepository;
    private final RoomMessageRepository roomMessageRepository;
    private final UserRepository userRepository;
    private final SimpMessagingTemplate simpMessagingTemplate;
    private final WhiteboardNoteStore noteStore;

    // One lock per room (striped: a fixed set, picked by the room id's hash, so memory stays bounded).
    // A note event's store write and its broadcast run as one step per room, so two concurrent edits
    // can't interleave: no UPDATE re-creating a note a DELETE just removed, and every client gets
    // the events in the order they were applied. Valid for a single backend instance.
    private final Object[] roomLocks = createLocks(64);

    /**
     * Client SEND /app/room/{roomId}/chat  {"content": "..."}
     * -> save the message in that room -> push it to /topic/room/{roomId}/chat
     */
    @MessageMapping(WebSocketDestinations.ROOM_CHAT_PATH)
    public void livechatHandling(@Payload RoomMessageRequest request, @DestinationVariable UUID roomId, Principal principal) {
        if (request.content() == null || request.content().isBlank()) {
            throw new ApiException(ErrorCode.VALIDATION_ERROR, "content must not be blank");
        }
        BreakoutRoom room = breakoutRoomRepository.findById(roomId)
                .orElseThrow(() -> new ApiException(ErrorCode.ROOM_NOT_FOUND));

        // Principal is never null here: the interceptor rejects any CONNECT without a valid JWT
        User user = userRepository.findByEmail(principal.getName())
                .orElseThrow(() -> new ApiException(ErrorCode.USER_NOT_FOUND));

        RoomMessage roomMessage = RoomMessage.builder().content(request.content()).room(room).user(user).build();
        // flush so the INSERT runs now and @CreationTimestamp has filled sentAt before the push
        roomMessageRepository.saveAndFlush(roomMessage);

        RoomMessageResponse response = RoomMessageResponse.from(roomMessage);
        String roomTopic = WebSocketDestinations.SUBSCRIBE_CHAT.replace("{roomId}", roomId.toString());
        simpMessagingTemplate.convertAndSend(roomTopic, response);
    }

    /**
     * Host SEND /app/session/{sessionId}/broadcast  {"content": "..."}
     * -> one RoomMessage per room (isBroadcast = true) -> pushed to every room's chat topic.
     * Host-only access is already checked by StompAuthChannelInterceptor (SEND_BROADCAST -> isHost).
     */
    @MessageMapping(WebSocketDestinations.SESSION_BROADCAST_PATH)
    public void broadcastToAllRooms(@Payload RoomMessageRequest request, @DestinationVariable UUID sessionId, Principal principal) {
        if (request.content() == null || request.content().isBlank()) {
            throw new ApiException(ErrorCode.VALIDATION_ERROR, "content must not be blank");
        }
        User host = userRepository.findByEmail(principal.getName())
                .orElseThrow(() -> new ApiException(ErrorCode.USER_NOT_FOUND));

        List<BreakoutRoom> rooms = breakoutRoomRepository.findBySessionIdOrderByCreatedAtAsc(sessionId);
        if (rooms.isEmpty()) {
            // only possible for sessions created before the Main room was restored
            throw new ApiException(ErrorCode.ROOM_NOT_FOUND);
        }

        // room_id is NOT NULL, so each room gets its own copy of the broadcast
        List<RoomMessage> messages = rooms.stream()
                .map(room -> RoomMessage.builder()
                        .content(request.content())
                        .room(room)
                        .user(host)
                        .isBroadcast(true)
                        .build())
                .toList();
        // flush so sentAt is filled before the pushes
        roomMessageRepository.saveAllAndFlush(messages);

        // push each copy to its own room's topic
        for (RoomMessage message : messages) {
            String roomTopic = WebSocketDestinations.SUBSCRIBE_CHAT.replace("{roomId}", message.getRoom().getId().toString());
            simpMessagingTemplate.convertAndSend(roomTopic, RoomMessageResponse.from(message));
        }
    }

    /**
     * Client SEND /app/room/{roomId}/notes  {"action": "CREATE|UPDATE|DELETE", "note": {...}}
     * -> change the room's live board in Redis -> push {action, note, by} to /topic/room/{roomId}/notes.
     * Only while the session is ONGOING. createdBy and by always come from the token, never the body.
     * Room access is already checked by StompAuthChannelInterceptor (SEND_NOTES -> canUseRoom).
     */
    @MessageMapping(WebSocketDestinations.ROOM_NOTES_PATH)
    public void handleNoteEvent(@Payload NoteEventRequest request, @DestinationVariable UUID roomId, Principal principal) {
        if (request.action() == null || request.note() == null || request.note().id() == null) {
            throw new ApiException(ErrorCode.VALIDATION_ERROR, "action, note and note.id are required");
        }
        BreakoutRoom room = breakoutRoomRepository.findById(roomId)
                .orElseThrow(() -> new ApiException(ErrorCode.ROOM_NOT_FOUND));
        if (room.getSession().getSessionStatus() != SessionStatus.ONGOING) {
            throw new ApiException(ErrorCode.SESSION_NOT_ONGOING);
        }
        User user = userRepository.findByEmail(principal.getName())
                .orElseThrow(() -> new ApiException(ErrorCode.USER_NOT_FOUND));

        NoteDto in = request.note();
        synchronized (roomLocks[Math.floorMod(roomId.hashCode(), roomLocks.length)]) {
            NoteDto out = switch (request.action()) {
                case CREATE -> {
                    requireNoteFields(in);
                    NoteDto note = new NoteDto(in.id(), in.content(), in.posX(), in.posY(), in.color(), user.getId());
                    if (!noteStore.create(roomId, note)) {
                        throw new ApiException(ErrorCode.NOTE_ALREADY_EXISTS);
                    }
                    yield note;
                }
                case UPDATE -> {
                    requireNoteFields(in);
                    NoteDto existing = noteStore.find(roomId, in.id())
                            .orElseThrow(() -> new ApiException(ErrorCode.NOTE_NOT_FOUND));
                    // the author never changes, whoever edits the note
                    NoteDto note = new NoteDto(in.id(), in.content(), in.posX(), in.posY(), in.color(), existing.createdBy());
                    noteStore.put(roomId, note);
                    yield note;
                }
                case DELETE -> {
                    if (!noteStore.remove(roomId, in.id())) {
                        throw new ApiException(ErrorCode.NOTE_NOT_FOUND);
                    }
                    yield NoteDto.onlyId(in.id());
                }
            };

            String notesTopic = WebSocketDestinations.SUBSCRIBE_NOTES.replace("{roomId}", roomId.toString());
            simpMessagingTemplate.convertAndSend(notesTopic, new NoteEventResponse(request.action(), out, user.getId()));
        }
    }

    private static Object[] createLocks(int count) {
        Object[] locks = new Object[count];
        for (int i = 0; i < count; i++) {
            locks[i] = new Object();
        }
        return locks;
    }

    // CREATE / UPDATE send the whole note: positions are NOT NULL in whiteboard_notes, content max 500 chars
    private static void requireNoteFields(NoteDto note) {
        if (note.posX() == null || note.posY() == null) {
            throw new ApiException(ErrorCode.VALIDATION_ERROR, "note.posX and note.posY are required");
        }
        if (note.content() != null && note.content().length() > 500) {
            throw new ApiException(ErrorCode.VALIDATION_ERROR, "note.content must be at most 500 characters");
        }
    }

    /**
     * Any ApiException thrown by a @MessageMapping above (e.g. ROOM_NOT_FOUND)
     * -> sent only to the tab that caused it, on /user/queue/errors.
     */
    @MessageExceptionHandler(ApiException.class)
    @SendToUser(destinations = "/queue/errors", broadcast = false)
    public ApiResponse<Void> handleApiException(ApiException ex) {
        return new ApiResponse<>(false, ex.getMessage(), null, ex.getErrorCode().name());
    }

    /**
     * Any other exception = a real bug: log the full stack trace,
     * send a generic INTERNAL_ERROR (never ex.getMessage()) to /user/queue/errors.
     */
    @MessageExceptionHandler(Exception.class)
    @SendToUser(destinations = "/queue/errors", broadcast = false)
    public ApiResponse<Void> handleUnexpected(Exception ex) {
        log.error("STOMP handler failed", ex);
        return new ApiResponse<>(false, "Internal error", null, "INTERNAL_ERROR");
    }
}