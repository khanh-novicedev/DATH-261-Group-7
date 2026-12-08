package com.class2life.config;

import io.minio.MinioClient;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@EnableConfigurationProperties(MinioProperties.class)
@Configuration
public class MinioConfig {
    @Bean
    public MinioClient minioClient(MinioProperties minioProperties) {
        return MinioClient.builder().credentials(minioProperties.accessKey(),  minioProperties.secretKey()).endpoint(minioProperties.endpoint()).build();
    }
}
