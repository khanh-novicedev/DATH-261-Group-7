package com.class2life.dto.enrolment;

import com.fasterxml.jackson.annotation.JsonUnwrapped;

import java.time.LocalDateTime;
import java.util.UUID;

// Keep the existing progress fields for the UI and include the lesson fields from API-22.
public record LessonProgressUpdateResponse(@JsonUnwrapped CourseProgressResponse progress,
                                           UUID lessonId, boolean isCompleted, LocalDateTime completedAt) {}
