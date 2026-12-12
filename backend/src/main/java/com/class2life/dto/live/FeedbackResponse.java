package com.class2life.dto.live;

import com.class2life.entity.live.SessionFeedback;

import java.time.LocalDateTime;
import java.util.UUID;

// API-47 response (201): {id, rating, comment, createdAt}
public record FeedbackResponse(
        UUID id,
        Integer rating,
        String comment,
        LocalDateTime createdAt
) {
    public static FeedbackResponse from(SessionFeedback feedback) {
        return new FeedbackResponse(feedback.getId(), feedback.getRating(), feedback.getComment(), feedback.getCreatedAt());
    }
}
