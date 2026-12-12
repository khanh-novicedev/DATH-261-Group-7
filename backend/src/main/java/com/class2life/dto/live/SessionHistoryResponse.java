package com.class2life.dto.live;

import com.class2life.entity.live.BreakoutRoom;
import com.class2life.entity.live.LiveSession;
import com.class2life.entity.live.RoomMessage;
import com.class2life.entity.live.SessionFeedback;
import com.class2life.entity.live.SessionStatus;
import com.class2life.entity.live.WhiteboardNote;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

/**
 * API-48 response: {session, rooms[{..., notes[], messages[]}], feedbacks[]}.
 * Every id below is read from a lazy proxy (lesson, createdBy, user, learner), so mapping costs no SQL.
 */
public record SessionHistoryResponse(
        SessionInfo session,
        List<RoomHistory> rooms,
        List<FeedbackItem> feedbacks
) {
    public record SessionInfo(UUID id, UUID lessonId, SessionStatus status, LocalDateTime scheduledTime) {
        public static SessionInfo from(LiveSession s) {
            return new SessionInfo(s.getId(), s.getLesson().getId(), s.getSessionStatus(), s.getScheduledTime());
        }
    }

    public record RoomHistory(UUID id, String name, String finalWhiteboardUrl, List<NoteItem> notes, List<MessageItem> messages) {
        public static RoomHistory from(BreakoutRoom room, List<NoteItem> notes, List<MessageItem> messages) {
            return new RoomHistory(room.getId(), room.getName(), room.getFinalWhiteboardUrl(), notes, messages);
        }
    }

    public record NoteItem(UUID id, String content, Double posX, Double posY, String color, UUID createdBy) {
        public static NoteItem from(WhiteboardNote n) {
            return new NoteItem(n.getId(), n.getContent(), n.getPosX(), n.getPosY(), n.getColor(), n.getCreatedBy().getId());
        }
    }

    public record MessageItem(UUID senderId, String content, Boolean isBroadcast, LocalDateTime sentAt) {
        public static MessageItem from(RoomMessage m) {
            return new MessageItem(m.getUser().getId(), m.getContent(), m.getIsBroadcast(), m.getSentAt());
        }
    }

    public record FeedbackItem(UUID learnerId, Integer rating, String comment) {
        public static FeedbackItem from(SessionFeedback f) {
            return new FeedbackItem(f.getLearner().getId(), f.getRating(), f.getComment());
        }
    }
}
