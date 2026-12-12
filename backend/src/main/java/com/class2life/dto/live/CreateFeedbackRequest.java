package com.class2life.dto.live;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

// API-47 body: {"rating": 5, "comment": "Very useful"}
public record CreateFeedbackRequest(
        @NotNull @Min(1) @Max(5)
        Integer rating,

        @Size(max = 1000)
        String comment
) {
}
