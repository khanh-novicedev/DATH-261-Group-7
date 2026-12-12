package com.class2life.repository.live;

import com.class2life.entity.live.RoomParticipant;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface RoomParticipationRepository extends JpaRepository<RoomParticipant, UUID> {
    @EntityGraph(attributePaths = "user")
    List<RoomParticipant> findByRoomIdInOrderByJoinedAtAsc(Collection<UUID> roomIds);

    // Is this user a participant of this room?
    boolean existsByRoomIdAndUserEmail(UUID roomId, String email);

    // Is this user a participant of any room in this session?
    boolean existsByRoomSessionIdAndUserEmail(UUID sessionId, String email);

    // API-48: the learner's room in this session (room fetched in the same query)
    @EntityGraph(attributePaths = "room")
    Optional<RoomParticipant> findFirstByRoomSessionIdAndUserIdOrderByJoinedAtAsc(UUID sessionId, UUID userId);
}