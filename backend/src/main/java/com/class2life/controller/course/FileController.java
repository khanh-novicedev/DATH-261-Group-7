package com.class2life.controller.course;

import com.class2life.common.ApiResponse;
import com.class2life.dto.course.FileUploadResponse;
import com.class2life.exception.ApiException;
import com.class2life.exception.ErrorCode;
import com.class2life.service.assessment.FileStorageService;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/files")
public class FileController {

    private static final long MAX_FILE_SIZE_BYTES = 100L * 1024 * 1024;

    private final FileStorageService fileStorageService;

    public FileController(FileStorageService fileStorageService) {
        this.fileStorageService = fileStorageService;
    }

    // API-18: POST /api/files
    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ApiResponse<FileUploadResponse>> uploadFile(
            @RequestParam("file") MultipartFile file
    ) {
        if (file == null || file.isEmpty()) {
            throw new ApiException(ErrorCode.INVALID_FILE, "Uploaded file cannot be empty");
        }
        if (file.getSize() > MAX_FILE_SIZE_BYTES) {
            throw new ApiException(ErrorCode.INVALID_FILE, "File size exceeds the 100MB limit");
        }

        String fileUrl = fileStorageService.uploadFile(file, "lessons");
        String fileName = file.getOriginalFilename() != null ? file.getOriginalFilename() : "file";
        FileUploadResponse response = new FileUploadResponse(fileUrl, fileName, file.getSize());

        return new ResponseEntity<>(
                new ApiResponse<>(true, "File uploaded successfully", response),
                HttpStatus.CREATED
        );
    }
}
