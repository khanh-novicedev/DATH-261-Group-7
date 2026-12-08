package com.class2life.dto.file;

// API-18 response: the URL to put in a lesson's contentUrl, plus the original name and size for the UI
public record FileUploadResponse(
        String fileUrl,
        String fileName,
        long size
) {
}
