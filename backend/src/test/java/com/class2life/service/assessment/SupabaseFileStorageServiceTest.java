package com.class2life.service.assessment;

import com.class2life.exception.ApiException;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

// Runs the real REST calls against a local stand-in for Supabase Storage
class SupabaseFileStorageServiceTest {

    record Received(String method, String path, String apikey, String authorization, String contentType, String upsert, String body) {}

    private HttpServer server;
    private final List<Received> received = new ArrayList<>();
    private int status = 200;
    private String baseUrl;

    @BeforeEach
    void startServer() throws Exception {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            var h = exchange.getRequestHeaders();
            received.add(new Received(exchange.getRequestMethod(), exchange.getRequestURI().getPath(),
                    h.getFirst("apikey"), h.getFirst("Authorization"), h.getFirst("Content-Type"), h.getFirst("x-upsert"),
                    new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8)));
            byte[] reply = "{}".getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(status, reply.length);
            exchange.getResponseBody().write(reply);
            exchange.close();
        });
        server.start();
        baseUrl = "http://127.0.0.1:" + server.getAddress().getPort();
    }

    @AfterEach
    void stopServer() {
        server.stop(0);
    }

    @Test
    void uploadBytes_PostsToBucketAndReturnsPublicUrl() {
        var service = new SupabaseFileStorageService(baseUrl + "/", "sb_secret_test", "class2life");

        String url = service.uploadBytes("[]".getBytes(StandardCharsets.UTF_8), "whiteboards/s1/r1.json", "application/json");

        assertThat(url).isEqualTo(baseUrl + "/storage/v1/object/public/class2life/whiteboards/s1/r1.json");
        Received r = received.getFirst();
        assertThat(r.method()).isEqualTo("POST");
        assertThat(r.path()).isEqualTo("/storage/v1/object/class2life/whiteboards/s1/r1.json");
        assertThat(r.apikey()).isEqualTo("sb_secret_test");
        assertThat(r.authorization()).isNull(); // new secret keys are not JWTs
        assertThat(r.contentType()).startsWith("application/json");
        assertThat(r.upsert()).isEqualTo("true");
        assertThat(r.body()).isEqualTo("[]");
    }

    @Test
    void legacyServiceRoleKey_IsAlsoSentAsBearer() {
        var service = new SupabaseFileStorageService(baseUrl, "eyJlegacy", "class2life");

        service.uploadBytes(new byte[]{1}, "a.bin", null);

        assertThat(received.getFirst().authorization()).isEqualTo("Bearer eyJlegacy");
    }

    @Test
    void uploadFile_LongName_UrlFitsColumn() {
        var service = new SupabaseFileStorageService(baseUrl, "k", "class2life");
        var file = new MockMultipartFile("file", "x".repeat(300) + ".pdf", "application/pdf", new byte[]{1});

        String url = service.uploadFile(file, "submissions/" + java.util.UUID.randomUUID());

        assertThat(url.length()).isEqualTo(255); // name shortened to exactly fill file_url varchar(255)
        assertThat(url).endsWith(".pdf");
        assertThat(received.getFirst().path()).endsWith(".pdf");
    }

    @Test
    void storageError_BecomesApiException() {
        status = 403;
        var service = new SupabaseFileStorageService(baseUrl, "k", "class2life");

        assertThatThrownBy(() -> service.uploadBytes(new byte[]{1}, "a.bin", "application/octet-stream"))
                .isInstanceOf(ApiException.class);
    }
}
