package com.class2life.service.live;

import com.class2life.dto.live.NoteDto;
import com.class2life.dto.live.RoomWhiteboardResponse;
import com.class2life.dto.live.WhiteboardSaveResponse;
import com.class2life.entity.live.BreakoutRoom;
import com.class2life.entity.live.WhiteboardNote;
import com.class2life.repository.live.BreakoutRoomRepository;
import com.class2life.repository.live.WhiteboardNoteRepository;
import com.class2life.repository.user.UserRepository;
import com.class2life.service.assessment.FileStorageService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Copies every room's live board (Redis) into permanent storage:
 * whiteboard_notes rows in Postgres + a JSON snapshot in MinIO -> room.finalWhiteboardUrl.
 *
 * Deliberately NOT @Transactional: it always runs inside the caller's transaction
 * (API-45 updateSessionStatus or API-46 saveWhiteboards). Without its own proxy, an exception
 * here doesn't mark the caller's transaction rollback-only, so API-45 can catch it and still
 * complete the session.
 */
@Service
@RequiredArgsConstructor
public class WhiteboardService {
    private final BreakoutRoomRepository breakoutRoomRepository;
    private final WhiteboardNoteRepository whiteboardNoteRepository;
    private final UserRepository userRepository;
    private final WhiteboardNoteStore noteStore;
    private final FileStorageService fileStorageService;
    private final ObjectMapper objectMapper;

    public WhiteboardSaveResponse saveAllRooms(UUID sessionId) {
        List<BreakoutRoom> rooms = breakoutRoomRepository.findBySessionIdOrderByCreatedAtAsc(sessionId);
        List<RoomWhiteboardResponse> saved = new ArrayList<>();
        List<UUID> roomsToClear = new ArrayList<>();

        // Drop the Redis boards only once Postgres has committed; if the commit fails, the live notes survive
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                roomsToClear.forEach(noteStore::deleteRoom);
            }
        });

        for (BreakoutRoom room : rooms) {
            // Idempotent: a room saved earlier (auto on COMPLETED, then a manual API-46) is not saved twice
            if (room.getFinalWhiteboardUrl() != null) {
                saved.add(new RoomWhiteboardResponse(room.getId(), room.getFinalWhiteboardUrl(),
                        whiteboardNoteRepository.countByRoomId(room.getId())));
                continue;
            }

            List<NoteDto> notes = noteStore.findAll(room.getId());

            // 1. upload first: if MinIO fails, nothing has been written for this room yet
            String key = "whiteboards/" + sessionId + "/" + room.getId() + ".json";
            byte[] json = objectMapper.writeValueAsString(notes).getBytes(StandardCharsets.UTF_8);
            String url = fileStorageService.uploadBytes(json, key, "application/json");

            // 2. one row per note; getReferenceById = no SELECT for the author
            List<WhiteboardNote> rows = notes.stream()
                    .map(note -> WhiteboardNote.builder()
                            .content(note.content())
                            .posX(note.posX())
                            .posY(note.posY())
                            .color(note.color())
                            .room(room)
                            .createdBy(userRepository.getReferenceById(note.createdBy()))
                            .build())
                    .toList();
            whiteboardNoteRepository.saveAll(rows);

            // 3. managed entity: the UPDATE is written at commit (dirty checking)
            room.setFinalWhiteboardUrl(url);

            roomsToClear.add(room.getId());
            saved.add(new RoomWhiteboardResponse(room.getId(), url, rows.size()));
        }
        return new WhiteboardSaveResponse(saved);
    }
}
