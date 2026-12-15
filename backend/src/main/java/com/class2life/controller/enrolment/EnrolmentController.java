package com.class2life.controller.enrolment;

import com.class2life.common.ApiResponse;
import com.class2life.common.PageResponse;
import com.class2life.dto.enrolment.CourseLearnerResponse;
import com.class2life.dto.enrolment.CourseMetricsResponse;
import com.class2life.dto.enrolment.CourseProgressResponse;
import com.class2life.dto.enrolment.EnrolmentResponse;
import com.class2life.dto.enrolment.LessonProgressUpdateResponse;
import com.class2life.dto.enrolment.UpdateLessonProgressRequest;
import com.class2life.entity.enrolment.CompletionStatus;
import com.class2life.service.enrolment.EnrolmentService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Pageable;
import org.springframework.data.web.PageableDefault;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class EnrolmentController {
    private final EnrolmentService enrolmentService;

    // API-19
    @PostMapping("/courses/{courseId}/enrolment")
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<EnrolmentResponse> enrol(@PathVariable UUID courseId) {
        return new ApiResponse<>(true, "Enrol Successfully", enrolmentService.enrol(courseId));
    }

    // API-20
    @DeleteMapping("/courses/{courseId}/enrolment")
    public ApiResponse<Void> unenrol(@PathVariable UUID courseId) {
        enrolmentService.unenrol(courseId);
        return new ApiResponse<>(true, "Enrolment removed", (Void) null);
    }

    // API-21: paged, optional ?status=IN_PROGRESS|COMPLETED
    @GetMapping("/enrolments")
    public ApiResponse<PageResponse<EnrolmentResponse>> enrolmentList(
            @RequestParam(required = false) CompletionStatus status,
            @PageableDefault(size = 20) Pageable pageable) {
        return new ApiResponse<>(true, "Enrolments retrieved", enrolmentService.myEnrolments(status, pageable));
    }

    // API-22
    @PutMapping("/courses/{courseId}/progress/lessons/{lessonId}")
    public ApiResponse<LessonProgressUpdateResponse> updateProgress(
            @PathVariable UUID courseId,
            @PathVariable UUID lessonId,
            @Valid @RequestBody UpdateLessonProgressRequest request) {
        return new ApiResponse<>(true, "Progress updated",
                enrolmentService.updateProgress(courseId, lessonId, request.isCompleted()));
    }

    // API-23: learner-only, own progress
    @GetMapping("/courses/{courseId}/progress")
    public ApiResponse<CourseProgressResponse> getProgress(@PathVariable UUID courseId) {
        return new ApiResponse<>(true, "Progress retrieved", enrolmentService.getProgress(courseId));
    }

    // API-51: learners enrolled in the course (course owner or admin)
    @GetMapping("/courses/{courseId}/learners")
    public ApiResponse<List<CourseLearnerResponse>> courseLearners(@PathVariable UUID courseId) {
        return new ApiResponse<>(true, "Learners retrieved", enrolmentService.courseLearners(courseId));
    }

    // API-24: paged, optional ?courseId
    @GetMapping("/metrics/courses")
    public ApiResponse<PageResponse<CourseMetricsResponse>> courseMetrics(
            @RequestParam(required = false) UUID courseId,
            @PageableDefault(size = 20) Pageable pageable) {
        return new ApiResponse<>(true, "Course metrics retrieved", enrolmentService.courseMetrics(courseId, pageable));
    }
}
