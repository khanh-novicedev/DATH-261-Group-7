package com.class2life.security;

import com.class2life.config.WebSocketDestinations;
import com.class2life.service.live.LiveAccessService;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.ExpiredJwtException;
import io.jsonwebtoken.JwtException;
import lombok.RequiredArgsConstructor;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.MessageDeliveryException;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.stereotype.Component;
import org.springframework.util.AntPathMatcher;

import java.security.Principal;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Component
@RequiredArgsConstructor
public class StompAuthChannelInterceptor implements ChannelInterceptor {

    private final JwtService jwtService;
    private final LiveAccessService liveAccessService;
    // Matches a destination like /topic/room/abc/chat against a template like /topic/room/{roomId}/chat
    private final AntPathMatcher antPathMatcher = new AntPathMatcher();

    /**
     * Runs before EVERY frame a client sends (like a servlet filter, but for STOMP).
     * CONNECT            -> check the JWT and attach the user to the WebSocket session.
     * SUBSCRIBE / SEND   -> check the user may use that destination.
     * Anything else      -> (DISCONNECT, UNSUBSCRIBE, ...) passes through.
     * Throwing a MessageDeliveryException makes Spring send an ERROR frame to the client.
     */
    @Override
    public Message<?> preSend(Message<?> message, MessageChannel channel) {
        // getAccessor returns the message's own (mutable) headers; wrap() would return a copy and setUser would be lost
        StompHeaderAccessor accessor = MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);
        if (accessor == null) {
            return message;
        }

        StompCommand command = accessor.getCommand();
        if (command == StompCommand.CONNECT) {
            authenticate(accessor);
        } else if (command == StompCommand.SUBSCRIBE || command == StompCommand.SEND) {
            authorize(accessor);
        }
        return message;
    }

    /**
     * CONNECT only: read "Authorization: Bearer <jwt>" from the STOMP frame,
     * validate it, and store the user on the session with setUser.
     * Every later frame of this connection (and every @MessageMapping Principal) gets this user.
     */
    private void authenticate(StompHeaderAccessor accessor) {
        // STOMP frame header (native header), not an HTTP header
        String header = accessor.getFirstNativeHeader("Authorization");
        if (header == null || !header.startsWith("Bearer ")) {
            throw new MessageDeliveryException("UNAUTHORIZED");
        }

        Claims claims;
        try {
            claims = jwtService.parseToken(header.substring(7));
        } catch (ExpiredJwtException e) {
            throw new MessageDeliveryException("TOKEN_EXPIRED");
        } catch (JwtException | IllegalArgumentException e) {
            throw new MessageDeliveryException("UNAUTHORIZED");
        }

        String email = claims.getSubject();
        String role = claims.get("role", String.class);
        List<SimpleGrantedAuthority> authorities = List.of(new SimpleGrantedAuthority("ROLE_" + role));
        UsernamePasswordAuthenticationToken auth = new UsernamePasswordAuthenticationToken(email, null, authorities);

        // Ties the user to this WebSocket session: every later @MessageMapping gets it as its Principal
        accessor.setUser(auth);
    }

    /**
     * SUBSCRIBE / SEND: decide whether this user may use this destination.
     * Rules are checked top to bottom; the first matching template wins.
     * No template matched -> denied (deny by default, so a new topic can't leak by accident).
     */
    private void authorize(StompHeaderAccessor accessor) {
        Principal user = accessor.getUser();   // set by authenticate() on CONNECT
        if (user == null) {
            throw new MessageDeliveryException("UNAUTHORIZED");
        }
        String email = user.getName();
        String destination = accessor.getDestination();
        if (destination == null) {
            throw new MessageDeliveryException("FORBIDDEN");
        }

        // Private per-user queue (e.g. /user/queue/errors): anyone logged in may subscribe to their own
        if (destination.startsWith("/user/")) {
            return;
        }

        // SUBSCRIBE: room chat / notes -> must be host or in that room
        if (antPathMatcher.match(WebSocketDestinations.SUBSCRIBE_CHAT, destination)) {
            require(liveAccessService.canUseRoom(email, uuidVar(WebSocketDestinations.SUBSCRIBE_CHAT, destination, "roomId")), "NOT_IN_ROOM");
            return;
        }
        if (antPathMatcher.match(WebSocketDestinations.SUBSCRIBE_NOTES, destination)) {
            require(liveAccessService.canUseRoom(email, uuidVar(WebSocketDestinations.SUBSCRIBE_NOTES, destination, "roomId")), "NOT_IN_ROOM");
            return;
        }
        // SUBSCRIBE: session status -> host or in any room of the session
        if (antPathMatcher.match(WebSocketDestinations.SUBSCRIBE_STATUS, destination)) {
            require(liveAccessService.canSeeSession(email, uuidVar(WebSocketDestinations.SUBSCRIBE_STATUS, destination, "sessionId")), "NOT_IN_SESSION");
            return;
        }

        // SEND: room chat / notes -> must be host or in that room
        if (antPathMatcher.match(WebSocketDestinations.SEND_CHAT, destination)) {
            require(liveAccessService.canUseRoom(email, uuidVar(WebSocketDestinations.SEND_CHAT, destination, "roomId")), "NOT_IN_ROOM");
            return;
        }
        if (antPathMatcher.match(WebSocketDestinations.SEND_NOTES, destination)) {
            require(liveAccessService.canUseRoom(email, uuidVar(WebSocketDestinations.SEND_NOTES, destination, "roomId")), "NOT_IN_ROOM");
            return;
        }
        // SEND: broadcast to every room -> host only
        if (antPathMatcher.match(WebSocketDestinations.SEND_BROADCAST, destination)) {
            require(liveAccessService.isHost(email, uuidVar(WebSocketDestinations.SEND_BROADCAST, destination, "sessionId")), "FORBIDDEN");
            return;
        }

        // Nothing matched -> unknown destination, refuse it
        throw new MessageDeliveryException("FORBIDDEN");
    }

    /**
     * Pulls one {variable} out of a destination and turns it into a UUID.
     * e.g. template /topic/room/{roomId}/chat + destination /topic/room/3f2a.../chat + "roomId" -> 3f2a...
     * A non-UUID value (/topic/room/banana/chat) -> VALIDATION_ERROR instead of a raw exception.
     */
    private UUID uuidVar(String template, String destination, String name) {
        Map<String, String> variables = antPathMatcher.extractUriTemplateVariables(template, destination);
        try {
            return UUID.fromString(variables.get(name));
        } catch (IllegalArgumentException e) {
            throw new MessageDeliveryException("VALIDATION_ERROR");
        }
    }

    /**
     * Small guard: if the access check said no, reject the frame with the given error code.
     */
    private void require(boolean allowed, String code) {
        if (!allowed) {
            throw new MessageDeliveryException(code);
        }
    }
}