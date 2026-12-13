package com.class2life.service.assessment;

import com.class2life.exception.ApiException;
import com.class2life.exception.ErrorCode;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.multipart.MultipartFile;

import java.net.URI;
import java.util.UUID;

/**
 * Stores files in Supabase Storage through its REST API. Used when deployed (app.storage.provider=supabase);
 * local runs keep MinioFileStorageService. The MinIO client cannot be pointed at Supabase's S3 endpoint
 * because it rejects an endpoint with a path (/storage/v1/s3).
 *
 * The bucket must exist and be marked Public in the Supabase dashboard; nothing is created from here.
 */
@Service
@Slf4j
@ConditionalOnProperty(name = "app.storage.provider", havingValue = "supabase")
public class SupabaseFileStorageService implements FileStorageService {

    // file_url is varchar(255)
    private static final int MAX_URL_LENGTH = 255;

    private final RestClient restClient;
    private final String uploadBase;  // {url}/storage/v1/object/{bucket}/
    private final String publicBase;  // {url}/storage/v1/object/public/{bucket}/

    public SupabaseFileStorageService(@Value("${app.storage.supabase.url}") String url,
                                      @Value("${app.storage.supabase.key}") String key,
                                      @Value("${app.storage.supabase.bucket}") String bucket) {
        String base = url.endsWith("/") ? url.substring(0, url.length() - 1) : url;
        this.uploadBase = base + "/storage/v1/object/" + bucket + "/";
        this.publicBase = base + "/storage/v1/object/public/" + bucket + "/";

        RestClient.Builder builder = RestClient.builder().defaultHeader("apikey", key);
        // A legacy service_role key is a JWT and also goes in Authorization; a new sb_secret_ key goes in apikey only
        if (key.startsWith("eyJ")) {
            builder.defaultHeader(HttpHeaders.AUTHORIZATION, "Bearer " + key);
        }
        this.restClient = builder.build();
    }

    @Override
    public String uploadFile(MultipartFile file, String directory) {
        String prefix = directory.strip() + "/" + UUID.randomUUID() + "-";
        int room = MAX_URL_LENGTH - publicBase.length() - prefix.length();
        String key = prefix + MinioFileStorageService.cleanFilename(file.getOriginalFilename(), room);
        try {
            put(key, file.getBytes(), file.getContentType());
        } catch (Exception e) {
            // The client never sees the cause; the log is the only place it survives
            log.error("Upload to Supabase Storage failed for key {}", key, e);
            throw new ApiException(ErrorCode.INTERNAL_ERROR, "File storage is unavailable");
        }
        return publicBase + key;
    }

    @Override
    public String uploadBytes(byte[] content, String key, String contentType) {
        try {
            put(key, content, contentType);
        } catch (Exception e) {
            log.error("Upload to Supabase Storage failed for key {}", key, e);
            throw new ApiException(ErrorCode.INTERNAL_ERROR, "File storage is unavailable");
        }
        return publicBase + key;
    }

    // Keys contain only [A-Za-z0-9._/-] (UUIDs, fixed folder names, cleaned filenames), so no URL encoding is needed
    private void put(String key, byte[] content, String contentType) {
        restClient.post()
                .uri(URI.create(uploadBase + key))
                .contentType(contentType == null ? MediaType.APPLICATION_OCTET_STREAM : MediaType.parseMediaType(contentType))
                .header("x-upsert", "true")
                .body(content)
                .retrieve()
                .toBodilessEntity();
    }
}
