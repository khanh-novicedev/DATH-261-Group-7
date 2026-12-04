package com.class2life.controller.assessment;

import com.class2life.common.ApiResponse;
import com.class2life.common.PageResponse;
import com.class2life.dto.assessment.GradeSubmissionRequest;
import com.class2life.dto.assessment.SubmissionResponse;
import com.class2life.service.assessment.SubmissionService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.UUID;

@RestController
@RequestMapping("/api")
public class SubmissionController {

    private final SubmissionService submissionService;

    public SubmissionController(SubmissionService submissionService) {
        this.submissionService = submissionService;
    }

    // API: POST /api/assignments/{assignmentId}/submissions (multipart/form-data, part name "file")
    // Role: LEARNER. The learner is read from the JWT in the service.
    @PostMapping(value = "/assignments/{assignmentId}/submissions", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ApiResponse<SubmissionResponse>> submitFile(
            @PathVariable UUID assignmentId,
            @RequestParam("file") MultipartFile file
    ) {
        SubmissionResponse response = submissionService.submitFile(assignmentId, file);
        return new ResponseEntity<>(
                new ApiResponse<>(true, "File submitted successfully", response), HttpStatus.CREATED);
    }

    // API: GET /api/assignments/{assignmentId}/submissions/me?page=0&size=10
    // Submission history and results of the logged-in learner, newest first
    @GetMapping("/assignments/{assignmentId}/submissions/me")
    public ResponseEntity<ApiResponse<PageResponse<SubmissionResponse>>> getMySubmissions(
            @PathVariable UUID assignmentId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size
    ) {
        PageResponse<SubmissionResponse> response = submissionService.getMySubmissions(assignmentId, page, size);
        return ResponseEntity.ok(new ApiResponse<>(true, "Submissions retrieved successfully", response));
    }

    // API: GET /api/assignments/{assignmentId}/submissions?page=0&size=10
    // Role: INSTRUCTOR (own courses only), read from the JWT in the service. Returns the latest submission of each learner.
    @GetMapping("/assignments/{assignmentId}/submissions")
    public ResponseEntity<ApiResponse<PageResponse<SubmissionResponse>>> getLatestSubmissions(
            @PathVariable UUID assignmentId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size
    ) {
        PageResponse<SubmissionResponse> response =
                submissionService.getLatestSubmissions(assignmentId, page, size);
        return ResponseEntity.ok(new ApiResponse<>(true, "Submissions retrieved successfully", response));
    }

    // API: PUT /api/submissions/{submissionId}/grade
    // Role: INSTRUCTOR (own courses only), read from the JWT in the service
    @PutMapping("/submissions/{submissionId}/grade")
    public ResponseEntity<ApiResponse<SubmissionResponse>> gradeSubmission(
            @PathVariable UUID submissionId,
            @Valid @RequestBody GradeSubmissionRequest request
    ) {
        SubmissionResponse response = submissionService.gradeSubmission(submissionId, request);
        return ResponseEntity.ok(new ApiResponse<>(true, "Submission graded successfully", response));
    }
}