package com.class2life.repository.live;

import com.class2life.entity.live.RoomMessage;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

@Repository
public interface RoomMessageRepository extends JpaRepository<RoomMessage, UUID> {
    // API-48: chat of several rooms in one query, oldest first
    List<RoomMessage> findByRoomIdInOrderBySentAtAsc(Collection<UUID> roomIds);

    // Room state: one room's chat, oldest first, senders loaded in the same query (senderName needs them)
    @EntityGraph(attributePaths = "user")
    List<RoomMessage> findByRoomIdOrderBySentAtAsc(UUID roomId);
}
