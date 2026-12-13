package com.class2life.service.live;

import com.class2life.config.WebSocketDestinations;
import com.class2life.dto.live.*;
import com.class2life.entity.course.Lesson;
import com.class2life.entity.course.LessonType;
import com.class2life.entity.live.BreakoutRoom;
import com.class2life.entity.live.LiveSession;
import com.class2life.entity.live.RoomMessage;
import com.class2life.entity.live.RoomParticipant;
import com.class2life.entity.live.SessionFeedback;
import com.class2life.entity.live.SessionStatus;
import com.class2life.entity.live.WhiteboardNote;
import com.class2life.entity.user.User;
import com.class2life.entity.user.UserRole;
import com.class2life.exception.ApiException;
import com.class2life.exception.ErrorCode;
import com.class2life.repository.course.LessonRepository;
import com.class2life.repository.live.BreakoutRoomRepository;
import com.class2life.repository.live.LiveSessionRepository;
import com.class2life.repository.live.RoomMessageRepository;
import com.class2life.repository.live.RoomParticipationRepository;
import com.class2life.repository.live.SessionFeedbackRepository;
import com.class2life.repository.live.WhiteboardNoteRepository;
import com.class2life.repository.user.UserRepository;
import com.class2life.service.enrolment.EnrolmentService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Slf4j
public class LiveSessionService {
    private final LiveSessionRepository liveSessionRepository;
    private final UserRepository userRepository;
    private final LessonRepository lessonRepository;
    private final BreakoutRoomRepository breakoutRoomRepository ;
    private final RoomParticipationRepository roomParticipationRepository;
    private final EnrolmentService enrolmentService;
    private final SimpMessagingTemplate simpMessagingTemplate;
    private final WhiteboardService whiteboardService;
    private final SessionFeedbackRepository sessionFeedbackRepository;
    private final WhiteboardNoteRepository whiteboardNoteRepository;
    private final RoomMessageRepository roomMessageRepository;
    private final WhiteboardNoteStore whiteboardNoteStore;

    @Transactional
    public LiveSessionResponse createLiveSession(CreateLiveSessionRequest createLiveSessionRequest) {
        User currentUser = currentUser();
        Lesson currentLesson = lessonRepository.findById(createLiveSessionRequest.lessonId()).orElseThrow(() -> new ApiException(ErrorCode.LESSON_NOT_FOUND));

        if (currentLesson.getType() != LessonType.LIVE_PRACTICE){
            throw new ApiException(ErrorCode.LESSON_NOT_LIVE_PRACTICE);
        }
        if (currentUser.getRole() == UserRole.INSTRUCTOR){
            if (!currentLesson.getCourse().getInstructor().getId().equals(currentUser.getId())){
                throw new ApiException(ErrorCode.FORBIDDEN);
            }
        }
        // Check every learner before writing anything: enrolled in this course, and in one room only
        List<CreateLiveSessionRequest.RoomRequest> roomRequests = createLiveSessionRequest.rooms() == null
                ? List.of() : createLiveSessionRequest.rooms();
        UUID courseId = currentLesson.getCourse().getId();
        Set<UUID> placedLearners = new HashSet<>();
        for (CreateLiveSessionRequest.RoomRequest roomRequest : roomRequests) {
            for (UUID learnerId : roomRequest.learnerIds() == null ? List.<UUID>of() : roomRequest.learnerIds()) {
                if (!placedLearners.add(learnerId)) {
                    throw new ApiException(ErrorCode.VALIDATION_ERROR, "Learner " + learnerId + " is placed in more than one room");
                }
                if (!enrolmentService.isEnrolled(learnerId, courseId)) {
                    throw new ApiException(ErrorCode.VALIDATION_ERROR, "Learner " + learnerId + " is not enrolled in this course");
                }
            }
        }

        LiveSession liveSession = LiveSession.builder().lesson(currentLesson).host(currentUser).scheduledTime(createLiveSessionRequest.scheduledTime()).build();
        liveSessionRepository.saveAndFlush(liveSession); // flush so createdAt is filled in the response

        if (roomRequests.isEmpty()) {
            // No rooms sent: one empty "Main" room, as before
            breakoutRoomRepository.save(BreakoutRoom.builder().name("Main").session(liveSession).build());
        } else {
            List<RoomParticipant> participants = new ArrayList<>();
            for (CreateLiveSessionRequest.RoomRequest roomRequest : roomRequests) {
                BreakoutRoom room = breakoutRoomRepository.save(
                        BreakoutRoom.builder().name(roomRequest.name().trim()).session(liveSession).build());
                for (UUID learnerId : roomRequest.learnerIds() == null ? List.<UUID>of() : roomRequest.learnerIds()) {
                    participants.add(RoomParticipant.builder().room(room).user(userRepository.getReferenceById(learnerId)).build());
                }
            }
            roomParticipationRepository.saveAll(participants);
        }
        return LiveSessionResponse.fromSessionToLiveSessionResponse(liveSession);
    }
    @Transactional(readOnly = true)
    public LiveSessionDetailResponse getSessionDetail(UUID sessionId) {
        User currentUser = currentUser();                                                   // SQL 1
        LiveSession liveSession = liveSessionRepository.findById(sessionId)
                .orElseThrow(() -> new ApiException(ErrorCode.SESSION_NOT_FOUND));          // SQL 2

        // proxy id -> no query
        boolean isHost = liveSession.getHost().getId().equals(currentUser.getId());

        List<BreakoutRoom> rooms = breakoutRoomRepository.findBySessionIdOrderByCreatedAtAsc(sessionId); // SQL 3
        List<UUID> roomIds = rooms.stream().map(BreakoutRoom::getId).toList();
        List<RoomParticipant> participants = roomIds.isEmpty()
                ? List.of()
                : roomParticipationRepository.findByRoomIdInOrderByJoinedAtAsc(roomIds);    // SQL 4 (users fetched by @EntityGraph)

        UUID myRoomId = null;
        if (!isHost) {
            myRoomId = participants.stream()
                    .filter(p -> p.getUser().getId().equals(currentUser.getId()))
                    .map(p -> p.getRoom().getId())
                    .findFirst()
                    .orElseThrow(() -> new ApiException(ErrorCode.NOT_IN_SESSION));
        }

        Map<UUID, List<RoomParticipantResponse>> participantsByRoom = participants.stream()
                .collect(Collectors.groupingBy(
                        p -> p.getRoom().getId(),
                        Collectors.mapping(RoomParticipantResponse::from, Collectors.toList())));

        List<BreakoutRoomResponse> roomResponses = rooms.stream()
                .map(room -> BreakoutRoomResponse.from(room, participantsByRoom.getOrDefault(room.getId(), List.of())))
                .toList();

        return LiveSessionDetailResponse.from(liveSession, roomResponses, myRoomId, isHost);
    }

    /**
     * API-43: sessions of one lesson, earliest first, optionally filtered by status.
     * Learner -> must be enrolled in the lesson's course (NOT_ENROLLED)
     * Instructor -> must own the course (FORBIDDEN) · Admin -> always.
     * At most 4 SQL: user, lesson, access check, sessions.
     */
    @Transactional(readOnly = true)
    public List<LiveSessionSummaryResponse> getLessonSessions(UUID lessonId, SessionStatus status) {
        User currentUser = currentUser();                                              // SQL 1
        Lesson lesson = lessonRepository.findById(lessonId)
                .orElseThrow(() -> new ApiException(ErrorCode.LESSON_NOT_FOUND));       // SQL 2

        switch (currentUser.getRole()) {
            case ADMIN -> { }                                                           // admin sees every lesson
            case INSTRUCTOR -> {                                                        // SQL 3: loads the course
                if (!lesson.getCourse().getInstructor().getId().equals(currentUser.getId())) {
                    throw new ApiException(ErrorCode.FORBIDDEN);
                }
            }
            case LEARNER -> {                                                           // SQL 3: enrolment check
                // getCourse().getId() reads the proxy id -> no extra query
                if (!enrolmentService.isEnrolled(currentUser.getId(), lesson.getCourse().getId())) {
                    throw new ApiException(ErrorCode.NOT_ENROLLED);
                }
            }
        }

        List<LiveSession> sessions = (status == null)                                   // SQL 4
                ? liveSessionRepository.findByLessonIdOrderByScheduledTimeAsc(lessonId)
                : liveSessionRepository.findByLessonIdAndSessionStatusOrderByScheduledTimeAsc(lessonId, status);

        return sessions.stream().map(LiveSessionSummaryResponse::from).toList();
    }

    /**
     * API-45: the host moves a session SCHEDULED -> ONGOING -> COMPLETED,
     * then everyone on /topic/session/{sessionId}/status gets {sessionId, status}.
     * 403 FORBIDDEN if not the host · 404 SESSION_NOT_FOUND · 409 INVALID_STATUS_TRANSITION.
     */
    @Transactional
    public SessionStatusResponse updateSessionStatus(UUID sessionId, UpdateSessionStatusRequest request) {
        User currentUser = currentUser();                                              // SQL 1
        LiveSession liveSession = liveSessionRepository.findById(sessionId)
                .orElseThrow(() -> new ApiException(ErrorCode.SESSION_NOT_FOUND));     // SQL 2

        // host only (proxy id -> no query); an admin who is not the host is refused too
        if (!liveSession.getHost().getId().equals(currentUser.getId())) {
            throw new ApiException(ErrorCode.FORBIDDEN);
        }

        // read the current status BEFORE changing anything
        SessionStatus current = liveSession.getSessionStatus();
        SessionStatus next = request.status();
        if (!current.canMoveTo(next)) {
            throw new ApiException(ErrorCode.INVALID_STATUS_TRANSITION,
                    "Cannot move from " + current + " to " + next);
        }

        liveSession.setSessionStatus(next);
        // flush the UPDATE now, so a DB error throws before clients are told
        liveSessionRepository.saveAndFlush(liveSession);                                // SQL 3

        if (next == SessionStatus.COMPLETED) {
            // Auto-save every room's board (same work as API-46). If storage is down, the session still
            // completes; rooms that failed keep their Redis board and the host can retry with API-46.
            try {
                whiteboardService.saveAllRooms(sessionId);
            } catch (ApiException e) {
                log.warn("Auto whiteboard save failed for session {}; retry with API-46", sessionId, e);
            }
        }

        String statusTopic = WebSocketDestinations.SUBSCRIBE_STATUS.replace("{sessionId}", sessionId.toString());
        simpMessagingTemplate.convertAndSend(statusTopic, SessionStatusEvent.from(liveSession));

        return SessionStatusResponse.from(liveSession);
    }

    /**
     * API-46: save the final whiteboard of every room (host only, session must be COMPLETED).
     * Safe to call again: rooms already saved are returned as they are, not saved twice.
     */
    @Transactional
    public WhiteboardSaveResponse saveWhiteboards(UUID sessionId) {
        User currentUser = currentUser();
        LiveSession liveSession = liveSessionRepository.findById(sessionId)
                .orElseThrow(() -> new ApiException(ErrorCode.SESSION_NOT_FOUND));
        if (!liveSession.getHost().getId().equals(currentUser.getId())) {
            throw new ApiException(ErrorCode.FORBIDDEN);
        }
        if (liveSession.getSessionStatus() != SessionStatus.COMPLETED) {
            throw new ApiException(ErrorCode.SESSION_NOT_COMPLETED);
        }
        return whiteboardService.saveAllRooms(sessionId);
    }

    /**
     * API-47: a learner who took part rates the session's host, once, after the session is COMPLETED.
     * 404 SESSION_NOT_FOUND · 409 SESSION_NOT_COMPLETED · 403 NOT_IN_SESSION · 409 FEEDBACK_ALREADY_SUBMITTED.
     */
    @Transactional
    public FeedbackResponse createFeedback(UUID sessionId, CreateFeedbackRequest request) {
        User learner = currentUser();
        LiveSession liveSession = liveSessionRepository.findById(sessionId)
                .orElseThrow(() -> new ApiException(ErrorCode.SESSION_NOT_FOUND));
        if (liveSession.getSessionStatus() != SessionStatus.COMPLETED) {
            throw new ApiException(ErrorCode.SESSION_NOT_COMPLETED);
        }
        // "took part" = has a room_participants row in this session (the host has none, so cannot rate themselves)
        if (!roomParticipationRepository.existsByRoomSessionIdAndUserEmail(sessionId, learner.getEmail())) {
            throw new ApiException(ErrorCode.NOT_IN_SESSION);
        }
        if (sessionFeedbackRepository.existsBySessionIdAndLearnerId(sessionId, learner.getId())) {
            throw new ApiException(ErrorCode.FEEDBACK_ALREADY_SUBMITTED);
        }

        SessionFeedback feedback = SessionFeedback.builder()
                .rating(request.rating())
                .comment(request.comment())
                .session(liveSession)
                .learner(learner)
                .instructor(liveSession.getHost())
                .build();
        // flush so the INSERT runs now and @CreationTimestamp has filled createdAt for the response
        sessionFeedbackRepository.saveAndFlush(feedback);
        return FeedbackResponse.from(feedback);
    }

    /**
     * API-48: what happened in the session.
     * Host -> every room + every feedback. Learner -> only their own room + their own feedback.
     * Anyone else -> 403 NOT_IN_SESSION. 6 SQL at most: user, session, rooms (or own room), notes, messages, feedbacks.
     */
    @Transactional(readOnly = true)
    public SessionHistoryResponse getSessionHistory(UUID sessionId) {
        User currentUser = currentUser();                                                   // SQL 1
        LiveSession liveSession = liveSessionRepository.findById(sessionId)
                .orElseThrow(() -> new ApiException(ErrorCode.SESSION_NOT_FOUND));          // SQL 2
        boolean isHost = liveSession.getHost().getId().equals(currentUser.getId());

        List<BreakoutRoom> rooms;
        List<SessionFeedback> feedbacks;
        if (isHost) {
            rooms = breakoutRoomRepository.findBySessionIdOrderByCreatedAtAsc(sessionId);   // SQL 3
            feedbacks = sessionFeedbackRepository.findBySessionIdOrderByCreatedAtAsc(sessionId);
        } else {
            RoomParticipant participation = roomParticipationRepository
                    .findFirstByRoomSessionIdAndUserIdOrderByJoinedAtAsc(sessionId, currentUser.getId()) // SQL 3 (+ room)
                    .orElseThrow(() -> new ApiException(ErrorCode.NOT_IN_SESSION));
            rooms = List.of(participation.getRoom());
            feedbacks = sessionFeedbackRepository.findBySessionIdAndLearnerId(sessionId, currentUser.getId());
        }                                                                                   // SQL 6 (feedbacks)

        List<UUID> roomIds = rooms.stream().map(BreakoutRoom::getId).toList();
        List<WhiteboardNote> notes = roomIds.isEmpty() ? List.of() : whiteboardNoteRepository.findByRoomIdIn(roomIds);        // SQL 4
        List<RoomMessage> messages = roomIds.isEmpty() ? List.of() : roomMessageRepository.findByRoomIdInOrderBySentAtAsc(roomIds); // SQL 5

        // group in memory by the room's proxy id (no extra SQL)
        Map<UUID, List<SessionHistoryResponse.NoteItem>> notesByRoom = notes.stream()
                .collect(Collectors.groupingBy(n -> n.getRoom().getId(),
                        Collectors.mapping(SessionHistoryResponse.NoteItem::from, Collectors.toList())));
        Map<UUID, List<SessionHistoryResponse.MessageItem>> messagesByRoom = messages.stream()
                .collect(Collectors.groupingBy(m -> m.getRoom().getId(),
                        Collectors.mapping(SessionHistoryResponse.MessageItem::from, Collectors.toList())));

        List<SessionHistoryResponse.RoomHistory> roomHistories = rooms.stream()
                .map(room -> SessionHistoryResponse.RoomHistory.from(room,
                        notesByRoom.getOrDefault(room.getId(), List.of()),
                        messagesByRoom.getOrDefault(room.getId(), List.of())))
                .toList();

        return new SessionHistoryResponse(
                SessionHistoryResponse.SessionInfo.from(liveSession),
                roomHistories,
                feedbacks.stream().map(SessionHistoryResponse.FeedbackItem::from).toList());
    }

    /**
     * Room state: the current board and the chat so far, so a client can redraw a room after a
     * reload or a reconnect (the STOMP topics only carry events from the moment you subscribe).
     * Notes come from Redis while the board is live, and from whiteboard_notes once the room's
     * board has been saved (finalWhiteboardUrl set). Access = the host, or a participant of the room.
     */
    @Transactional(readOnly = true)
    public RoomStateResponse getRoomState(UUID sessionId, UUID roomId) {
        User currentUser = currentUser();
        LiveSession liveSession = liveSessionRepository.findById(sessionId)
                .orElseThrow(() -> new ApiException(ErrorCode.SESSION_NOT_FOUND));
        BreakoutRoom room = breakoutRoomRepository.findById(roomId)
                .filter(r -> r.getSession().getId().equals(sessionId))
                .orElseThrow(() -> new ApiException(ErrorCode.ROOM_NOT_FOUND));

        boolean isHost = liveSession.getHost().getId().equals(currentUser.getId());
        if (!isHost && !roomParticipationRepository.existsByRoomIdAndUserEmail(roomId, currentUser.getEmail())) {
            throw new ApiException(ErrorCode.NOT_IN_ROOM);
        }

        List<NoteDto> notes = room.getFinalWhiteboardUrl() == null
                ? whiteboardNoteStore.findAll(roomId)
                : whiteboardNoteRepository.findByRoomIdIn(List.of(roomId)).stream()
                        .map(n -> new NoteDto(n.getId(), n.getContent(), n.getPosX(), n.getPosY(),
                                n.getColor(), n.getCreatedBy().getId()))
                        .toList();
        List<RoomMessageResponse> messages = roomMessageRepository.findByRoomIdOrderBySentAtAsc(roomId).stream()
                .map(RoomMessageResponse::from)
                .toList();

        return new RoomStateResponse(roomId, liveSession.getSessionStatus(), notes, messages);
    }

    private User currentUser() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        // No token -> Spring installs an anonymous auth whose name is "anonymousUser", not null
        if (auth == null || auth.getName() == null || "anonymousUser".equals(auth.getName())) {
            throw new ApiException(ErrorCode.UNAUTHORIZED);
        }
        // The JWT filter stores the email as the principal, so getName() returns the email
        return userRepository.findByEmail(auth.getName())
                .orElseThrow(() -> new ApiException(ErrorCode.USER_NOT_FOUND));
    }
}
