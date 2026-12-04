package com.class2life.controller.file;

import com.class2life.common.ApiResponse;
import com.class2life.dto.file.FileUploadResponse;
import com.class2life.exception.ApiException;
import com.class2life.exception.ErrorCode;
import com.class2life.service.assessment.FileStorageService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.Set;

@RestController
@RequestMapping("/api/files")
@RequiredArgsConstructor
public class FileController {

    // Lesson material: video, slides, documents, images. The size limit is spring.servlet.multipart.max-file-size.
    private static final Set<String> ALLOWED_CONTENT_TYPES = Set.of(
            "application/pdf",
            "video/mp4", "video/webm",
            "application/vnd.ms-powerpoint",
            "application/vnd.openxmlformats-officedocument.presentationml.presentation",
            "application/msword",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "image/jpeg", "image/png", "image/gif", "image/webp"
    );

    private final FileStorageService fileStorageService;

    // API-18: POST /api/files (multipart/form-data, part name "file")
    // Role: INSTRUCTOR (SecurityConfig)
    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ApiResponse<FileUploadResponse>> uploadFile(@RequestParam("file") MultipartFile file) {
        if (file.isEmpty() || file.getOriginalFilename() == null || file.getOriginalFilename().isBlank()) {
            throw new ApiException(ErrorCode.INVALID_FILE, "A non-empty file is required");
        }
        if (file.getContentType() == null || !ALLOWED_CONTENT_TYPES.contains(file.getContentType())) {
            throw new ApiException(ErrorCode.INVALID_FILE, "File type not allowed: " + file.getContentType());
        }

        String fileUrl = fileStorageService.uploadFile(file, "lessons");
        FileUploadResponse response = new FileUploadResponse(fileUrl, file.getOriginalFilename(), file.getSize());
        return new ResponseEntity<>(new ApiResponse<>(true, "File uploaded successfully", response), HttpStatus.CREATED);
    }
}
