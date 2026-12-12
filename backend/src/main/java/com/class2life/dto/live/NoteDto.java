package com.class2life.dto.live;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.util.UUID;

/**
 * One whiteboard note. Used three ways:
 * - inside an incoming event (createdBy is ignored; the server sets it from the token)
 * - as the JSON value stored in the room's Redis hash
 * - inside the outgoing event (a DELETE echo carries only the id, so nulls are omitted)
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record NoteDto(
        UUID id,
        String content,
        Double posX,
        Double posY,
        String color,
        UUID createdBy
) {
    public static NoteDto onlyId(UUID id) {
        return new NoteDto(id, null, null, null, null, null);
    }
}
