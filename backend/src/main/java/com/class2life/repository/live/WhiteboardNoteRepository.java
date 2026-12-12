package com.class2life.repository.live;

import com.class2life.entity.live.WhiteboardNote;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

@Repository
public interface WhiteboardNoteRepository extends JpaRepository<WhiteboardNote, UUID> {
    // API-46: noteCount of a room that was already saved
    long countByRoomId(UUID roomId);

    // API-48: saved notes of several rooms in one query
    List<WhiteboardNote> findByRoomIdIn(Collection<UUID> roomIds);
}
