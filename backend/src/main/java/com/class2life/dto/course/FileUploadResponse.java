package com.class2life.dto.course;

public record FileUploadResponse(
        String fileUrl,
        String fileName,
        long size
) {
}
