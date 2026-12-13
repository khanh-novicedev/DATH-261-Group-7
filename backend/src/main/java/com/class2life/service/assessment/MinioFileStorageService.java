package com.class2life.service.assessment;

import com.class2life.config.MinioProperties;
import com.class2life.exception.ApiException;
import com.class2life.exception.ErrorCode;
import io.minio.BucketExistsArgs;
import io.minio.MakeBucketArgs;
import io.minio.MinioClient;
import io.minio.PutObjectArgs;
import io.minio.SetBucketPolicyArgs;
import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.util.UUID;

@Service
@Slf4j
@RequiredArgsConstructor
@ConditionalOnProperty(name = "app.storage.provider", havingValue = "minio", matchIfMissing = true)
public class MinioFileStorageService implements FileStorageService {

    // Keeps the stored URL under file_url varchar(255): base + bucket + folder + UUID take about 120 characters
    private static final int MAX_FILENAME_LENGTH = 100;

    // Anonymous read of single objects only. No s3:ListBucket, so nobody can list the bucket's contents.
    private static final String PUBLIC_READ_POLICY = """
            {
              "Version": "2012-10-17",
              "Statement": [{
                "Effect": "Allow",
                "Principal": {"AWS": ["*"]},
                "Action": ["s3:GetObject"],
                "Resource": ["arn:aws:s3:::%s/*"]
              }]
            }
            """;

    private final MinioClient minioClient;
    private final MinioProperties minioProperties;

    private volatile boolean bucketReady = false;

    // Failure-tolerant on purpose: the app (and the contextLoads test) must start even when MinIO is down.
    // If setup fails here, it is retried on the first upload.
    @PostConstruct
    public void initBucket() {
        try {
            ensureBucket();
        } catch (Exception e) {
            log.warn("MinIO bucket setup failed at startup, will retry on first upload: {}", e.getMessage());
        }
    }

    @Override
    public String uploadFile(MultipartFile file, String directory) {
        String key = directory.strip() + "/" + UUID.randomUUID() + "-" + cleanFilename(file.getOriginalFilename(), MAX_FILENAME_LENGTH);
        try (InputStream in = file.getInputStream()) {
            if (!bucketReady) {
                ensureBucket();
            }
            minioClient.putObject(PutObjectArgs.builder()
                    .bucket(minioProperties.bucket())
                    .object(key)
                    .stream(in, file.getSize(), -1)
                    .contentType(file.getContentType())
                    .build());
        } catch (Exception e) {
            // The client never sees the cause; the log is the only place it survives
            log.error("Upload to MinIO failed for key {}", key, e);
            throw new ApiException(ErrorCode.INTERNAL_ERROR, "File storage is unavailable");
        }
        return minioProperties.publicBaseUrl() + "/" + minioProperties.bucket() + "/" + key;
    }

    @Override
    public String uploadBytes(byte[] content, String key, String contentType) {
        try (InputStream in = new ByteArrayInputStream(content)) {
            if (!bucketReady) {
                ensureBucket();
            }
            minioClient.putObject(PutObjectArgs.builder()
                    .bucket(minioProperties.bucket())
                    .object(key)
                    .stream(in, content.length, -1)
                    .contentType(contentType)
                    .build());
        } catch (Exception e) {
            log.error("Upload to MinIO failed for key {}", key, e);
            throw new ApiException(ErrorCode.INTERNAL_ERROR, "File storage is unavailable");
        }
        return minioProperties.publicBaseUrl() + "/" + minioProperties.bucket() + "/" + key;
    }

    private synchronized void ensureBucket() throws Exception {
        if (bucketReady) {
            return;
        }
        String bucket = minioProperties.bucket();
        if (!minioClient.bucketExists(BucketExistsArgs.builder().bucket(bucket).build())) {
            minioClient.makeBucket(MakeBucketArgs.builder().bucket(bucket).build());
            log.info("Created MinIO bucket {}", bucket);
        }
        // Applied every time, so an existing bucket also gets the right policy
        minioClient.setBucketPolicy(SetBucketPolicyArgs.builder()
                .bucket(bucket)
                .config(PUBLIC_READ_POLICY.formatted(bucket))
                .build());
        bucketReady = true;
    }

    // Keeps only the last path segment, replaces unsafe characters, and caps the length (keeping the extension).
    // Shared with SupabaseFileStorageService, whose longer URLs leave less room for the name.
    static String cleanFilename(String originalFilename, int maxLength) {
        String name = originalFilename == null ? "file" : originalFilename;
        name = name.substring(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1);
        name = name.replaceAll("[^A-Za-z0-9._-]", "_");
        if (name.isBlank()) {
            name = "file";
        }
        if (name.length() > maxLength) {
            int dot = name.lastIndexOf('.');
            String ext = (dot > 0 && name.length() - dot <= 10) ? name.substring(dot) : "";
            name = name.substring(0, maxLength - ext.length()) + ext;
        }
        return name;
    }
}
