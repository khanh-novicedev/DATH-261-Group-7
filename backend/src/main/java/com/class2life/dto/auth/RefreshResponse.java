package com.class2life.dto.auth;

public record RefreshResponse(String accessToken, long expiresIn) {}
