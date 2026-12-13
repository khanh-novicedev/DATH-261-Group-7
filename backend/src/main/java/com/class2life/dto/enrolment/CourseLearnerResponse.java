package com.class2life.dto.enrolment;

import com.class2life.entity.enrolment.CompletionStatus;

import java.time.LocalDateTime;
import java.util.UUID;

// API-51: one learner enrolled in a course
public record CourseLearnerResponse(UUID learnerId, String fullName, String email,
                                    CompletionStatus completionStatus, LocalDateTime enrolledAt) {}
