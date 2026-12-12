package com.class2life.dto.live;

import java.util.List;

// API-46 response: {"rooms": [...]}
public record WhiteboardSaveResponse(
        List<RoomWhiteboardResponse> rooms
) {
}
