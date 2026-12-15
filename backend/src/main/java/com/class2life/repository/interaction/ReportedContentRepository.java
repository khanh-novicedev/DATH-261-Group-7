package com.class2life.repository.interaction;

import com.class2life.entity.interaction.ReportStatus;
import com.class2life.entity.interaction.ReportedContent;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ReportedContentRepository extends JpaRepository<ReportedContent, UUID> {
    @EntityGraph(attributePaths = "reporter")
    Page<ReportedContent> findByStatusOrderByCreatedAtAsc(ReportStatus status, Pageable pageable);
    @Query("select r.reportedEntityId from ReportedContent r where r.id = :id")
    Optional<UUID> findTargetId(UUID id);

    List<ReportedContent> findByReportedEntityTypeAndReportedEntityIdInAndStatus(
            String type, List<UUID> ids, ReportStatus status);
    // Serialize reports on one target across requests and app instances. Released at transaction end.
    @Query(value = "select 1 from pg_advisory_xact_lock(hashtextextended(cast(:targetId as text), 0))",
            nativeQuery = true)
    int lockTarget(UUID targetId);

    // API-36: one open report per reporter per entity
    boolean existsByReporterIdAndReportedEntityTypeAndReportedEntityIdAndStatus(
            UUID reporterId, String reportedEntityType, UUID reportedEntityId, ReportStatus status);
    // API-38: every open report on the same entity is closed together
    List<ReportedContent> findByReportedEntityTypeAndReportedEntityIdAndStatus(
            String reportedEntityType, UUID reportedEntityId, ReportStatus status);
}
