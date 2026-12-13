package com.class2life.config;

import com.class2life.common.ApiResponse;
import com.class2life.exception.ErrorCode;
import com.class2life.security.JwtAuthenticationFilter;
import com.class2life.security.JwtService;
import org.springframework.http.HttpMethod;
import org.springframework.web.cors.CorsConfigurationSource;
import tools.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.MediaType;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.AccessDeniedHandler;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;

@Configuration
@RequiredArgsConstructor
public class SecurityConfig {

    private final JwtService jwtService;

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder(10);
    }

    @Bean
    public SecurityFilterChain filterChain(HttpSecurity http, ObjectMapper objectMapper, CorsConfigurationSource corsConfigurationSource) throws Exception {
        JwtAuthenticationFilter jwtAuthenticationFilter = new JwtAuthenticationFilter(jwtService);

        http.csrf(csrf -> csrf.disable())
                .cors(cors -> cors.configurationSource(corsConfigurationSource))
                .sessionManagement(sm -> sm.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(request -> request
                        // ---- Public: auth + WebSocket handshake ----
                        .requestMatchers("/api/auth/**").permitAll()
                        .requestMatchers("/ws/**").permitAll()

                        // ---- User & audit (admin) ----
                        .requestMatchers(HttpMethod.GET, "/api/users/me").authenticated() // must sit above /api/users/**
                        .requestMatchers(HttpMethod.PUT, "/api/users/me").authenticated()
                        .requestMatchers("/api/users/**").hasRole("ADMIN")
                        .requestMatchers(HttpMethod.GET, "/api/audit-logs").hasRole("ADMIN")

                        // ---- Enrolment & progress (must sit above the /api/courses/** rules) ----
                        .requestMatchers(HttpMethod.POST, "/api/courses/*/enrolment").hasRole("LEARNER") // Enrol in course
                        .requestMatchers(HttpMethod.DELETE, "/api/courses/*/enrolment").hasRole("LEARNER") // API-20 leave course; must sit above the DELETE /api/courses/** rule
                        .requestMatchers(HttpMethod.GET, "/api/courses/*/progress").hasRole("LEARNER") // API-23 own progress; must sit above the GET /api/courses/** rule
                        .requestMatchers(HttpMethod.PUT, "/api/courses/*/progress/lessons/*").hasRole("LEARNER") // API-22 mark lesson progress; must sit above the PUT /api/courses/** rule
                        .requestMatchers(HttpMethod.GET, "/api/courses/*/learners").hasAnyRole("INSTRUCTOR", "ADMIN") // API-51 enrolled learners (owner checked in the service); must sit above the GET /api/courses/** rule
                        .requestMatchers("/api/enrolments", "/api/enrolments/**").hasRole("LEARNER")

                        // ---- Course ----
                        .requestMatchers(HttpMethod.POST, "/api/courses", "/api/courses/**").hasAnyRole("ADMIN", "INSTRUCTOR") // Create course
                        .requestMatchers(HttpMethod.PUT, "/api/courses/**").hasRole("INSTRUCTOR") // API-13 edit course (owner only, checked in the service)
                        .requestMatchers(HttpMethod.PATCH, "/api/courses/**").hasAnyRole("ADMIN", "INSTRUCTOR") // Publish/status
                        .requestMatchers(HttpMethod.DELETE, "/api/courses/**").hasAnyRole("ADMIN", "INSTRUCTOR") // Delete
                        .requestMatchers(HttpMethod.GET, "/api/courses/**").authenticated()

                        // ---- Assessment ----
                        .requestMatchers(HttpMethod.POST, "/api/lessons/{lessonId}/assignments").hasRole("INSTRUCTOR")
                        .requestMatchers(HttpMethod.PUT, "/api/submissions/{id}/grade").hasRole("INSTRUCTOR")
                        .requestMatchers(HttpMethod.POST, "/api/assignments/*/submissions").hasRole("LEARNER")
                        .requestMatchers(HttpMethod.GET, "/api/assignments/*/submissions").hasRole("INSTRUCTOR")
                        .requestMatchers(HttpMethod.GET, "/api/assignments/*/submissions/me").hasRole("LEARNER")
                        .requestMatchers(HttpMethod.POST, "/api/assignments/*/attempts").hasRole("LEARNER")
                        .requestMatchers(HttpMethod.GET, "/api/assignments/*/attempts").hasRole("LEARNER")
                        // API-27 / API-32 are GET endpoints (these rules were POST before and never matched)
                        .requestMatchers(HttpMethod.GET, "/api/assignments/*/questions").hasRole("LEARNER")
                        .requestMatchers(HttpMethod.GET, "/api/assignments/*/results").hasRole("LEARNER")

                        // ---- File upload ----
                        .requestMatchers(HttpMethod.POST, "/api/files").hasRole("INSTRUCTOR") // API-18 lesson material

                        // ---- Live classroom ----
                        .requestMatchers(HttpMethod.POST, "/api/live", "/api/live/**").hasAnyRole("ADMIN", "INSTRUCTOR")
                        .requestMatchers(HttpMethod.GET, "/api/live-sessions/*").authenticated()
                        .requestMatchers(HttpMethod.GET, "/api/lessons/*/live-sessions").authenticated() // API-43; access decided in the service
                        .requestMatchers(HttpMethod.PATCH, "/api/live-sessions/*/status").hasAnyRole("ADMIN", "INSTRUCTOR") // API-45; host-only check in the service
                        .requestMatchers(HttpMethod.POST, "/api/live-sessions/*/whiteboard/save").hasAnyRole("ADMIN", "INSTRUCTOR") // API-46; host-only check in the service
                        .requestMatchers(HttpMethod.POST, "/api/live-sessions/*/feedbacks").hasRole("LEARNER") // API-47; took-part check in the service
                        .requestMatchers(HttpMethod.GET, "/api/live-sessions/*/history").authenticated() // API-48; host / own-room rule in the service
                        .requestMatchers(HttpMethod.GET, "/api/live-sessions/*/rooms/*/state").authenticated() // room state; host / room-participant rule in the service
                        .anyRequest().authenticated())
                .exceptionHandling(ex -> ex
                        .authenticationEntryPoint(authenticationEntryPoint(objectMapper))
                        .accessDeniedHandler(accessDeniedHandler(objectMapper)))
                .addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class);

        return http.build();
    }

    @Bean
    public AuthenticationEntryPoint authenticationEntryPoint(ObjectMapper objectMapper) {
        return (request, response, authException) -> {
            // The JWT filter marks expired (but otherwise valid) tokens, so the FE knows to refresh instead of logging out
            boolean expired = Boolean.TRUE.equals(request.getAttribute(JwtAuthenticationFilter.TOKEN_EXPIRED_ATTRIBUTE));
            ErrorCode code = expired ? ErrorCode.TOKEN_EXPIRED : ErrorCode.UNAUTHORIZED;
            response.setStatus(HttpServletResponse.SC_UNAUTHORIZED); // 401
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            objectMapper.writeValue(response.getOutputStream(),
                    new ApiResponse<>(false, expired ? "Token expired" : "Unauthorized", null, code.name()));
        };
    }

    @Bean
    public AccessDeniedHandler accessDeniedHandler(ObjectMapper objectMapper) {
        return (request, response, accessDeniedException) -> {
            response.setStatus(HttpServletResponse.SC_FORBIDDEN); // 403
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            objectMapper.writeValue(response.getOutputStream(),
                    new ApiResponse<>(false, "Forbidden", null, ErrorCode.FORBIDDEN.name()));
        };
    }
}