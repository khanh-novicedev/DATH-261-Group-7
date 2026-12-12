package com.class2life.service.assessment;

import org.springframework.web.multipart.MultipartFile;

import java.util.Set;

// The only entry point for saving files, so the storage backend can be swapped without touching callers
public interface FileStorageService {

    // Every user upload (lesson material API-18, learner submissions) must be one of these types.
    // One list for the whole app. The size limit is spring.servlet.multipart.max-file-size.
    Set<String> ALLOWED_CONTENT_TYPES = Set.of(
            "application/pdf",
            "video/mp4", "video/webm",
            "application/vnd.ms-powerpoint",
            "application/vnd.openxmlformats-officedocument.presentationml.presentation",
            "application/msword",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "image/jpeg", "image/png", "image/gif", "image/webp"
    );

    /**
     * Stores the file under the given logical directory and returns its URL.
     *
     * @param file      the uploaded file
     * @param directory logical folder inside the bucket, for example "submissions/{assignmentId}"
     * @return the URL to save in the database (file_url is varchar(255))
     */
    String uploadFile(MultipartFile file, String directory);

    /**
     * Stores raw bytes under an exact key (no random prefix) and returns its URL.
     * Used for server-generated files such as whiteboard JSON snapshots.
     *
     * @param content     the bytes to store
     * @param key         full object key, for example "whiteboards/{sessionId}/{roomId}.json"
     * @param contentType MIME type, for example "application/json"
     * @return the URL to save in the database
     */
    String uploadBytes(byte[] content, String key, String contentType);
}