package com.class2life.service.live;

import com.class2life.dto.live.NoteDto;
import lombok.RequiredArgsConstructor;
import org.springframework.data.redis.core.HashOperations;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Live whiteboard state during a session: one Redis hash per room.
 * key   = whiteboard:room:{roomId}
 * field = note id
 * value = the note as JSON (NoteDto)
 * Nothing here touches Postgres; WhiteboardService copies it there when the session ends.
 */
@Component
@RequiredArgsConstructor
public class WhiteboardNoteStore {
    private static final String KEY_PREFIX = "whiteboard:room:";

    private final StringRedisTemplate redisTemplate;
    private final ObjectMapper objectMapper;

    // HSETNX: stores the note only if the id is new; false = id already on the board (atomic, no race)
    public boolean create(UUID roomId, NoteDto note) {
        return Boolean.TRUE.equals(hash().putIfAbsent(key(roomId), note.id().toString(), toJson(note)));
    }

    public Optional<NoteDto> find(UUID roomId, UUID noteId) {
        String json = hash().get(key(roomId), noteId.toString());
        return Optional.ofNullable(json).map(this::fromJson);
    }

    // HSET: overwrites the note (used by UPDATE)
    public void put(UUID roomId, NoteDto note) {
        hash().put(key(roomId), note.id().toString(), toJson(note));
    }

    // HDEL: true if the note existed
    public boolean remove(UUID roomId, UUID noteId) {
        Long removed = hash().delete(key(roomId), noteId.toString());
        return removed != null && removed > 0;
    }

    // HVALS: every note of the room
    public List<NoteDto> findAll(UUID roomId) {
        return hash().values(key(roomId)).stream().map(this::fromJson).toList();
    }

    // DEL: drops the whole board (after it has been saved to Postgres + MinIO)
    public void deleteRoom(UUID roomId) {
        redisTemplate.delete(key(roomId));
    }

    private HashOperations<String, String, String> hash() {
        return redisTemplate.opsForHash();
    }

    private static String key(UUID roomId) {
        return KEY_PREFIX + roomId;
    }

    private String toJson(NoteDto note) {
        return objectMapper.writeValueAsString(note);
    }

    private NoteDto fromJson(String json) {
        return objectMapper.readValue(json, NoteDto.class);
    }
}
