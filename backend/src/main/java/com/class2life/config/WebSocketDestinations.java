package com.class2life.config;

public final class WebSocketDestinations {
    private WebSocketDestinations() {}

    public static final String ENDPOINT = "/ws";
    public static final String APP_PREFIX = "/app";
    public static final String TOPIC_PREFIX = "/topic";

    // Path templates (reusable directly in @MessageMapping annotations)
    public static final String ROOM_CHAT_PATH = "/room/{roomId}/chat";
    public static final String ROOM_NOTES_PATH = "/room/{roomId}/notes";
    public static final String SESSION_STATUS_PATH = "/session/{sessionId}/status";
    public static final String SESSION_BROADCAST_PATH = "/session/{sessionId}/broadcast";

    // Subscribe destinations
    public static final String SUBSCRIBE_CHAT = TOPIC_PREFIX + ROOM_CHAT_PATH;
    public static final String SUBSCRIBE_NOTES = TOPIC_PREFIX + ROOM_NOTES_PATH;
    public static final String SUBSCRIBE_STATUS = TOPIC_PREFIX + SESSION_STATUS_PATH;
    public static final String SUBSCRIBE_ERRORS = "/user/queue/errors";

    // Send destinations
    public static final String SEND_CHAT = APP_PREFIX + ROOM_CHAT_PATH;
    public static final String SEND_NOTES = APP_PREFIX + ROOM_NOTES_PATH;
    public static final String SEND_BROADCAST = APP_PREFIX + SESSION_BROADCAST_PATH;
}
