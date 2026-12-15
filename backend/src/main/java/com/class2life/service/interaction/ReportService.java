package com.class2life.service.interaction;

import com.class2life.common.PageResponse;
import com.class2life.dto.interaction.*;
import com.class2life.entity.course.CourseStatus;
import com.class2life.entity.interaction.*;
import com.class2life.entity.user.User;
import com.class2life.entity.user.UserRole;
import com.class2life.exception.ApiException;
import com.class2life.exception.ErrorCode;
import com.class2life.repository.interaction.*;
import com.class2life.service.audit.AdminAuditLogService;
import com.class2life.service.auth.AuthenticatedUserService;
import com.class2life.service.course.CourseService;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ReportService {
    private final ReportedContentRepository reportRepository;
    private final LessonQnaRepository qnaRepository;
    private final AuthenticatedUserService authenticatedUser;
    private final AdminAuditLogService auditService;
    private final CourseService courseService;
    private final LessonQnaService qnaService;
    private final NotificationService notificationService;

    @Transactional
    public ReportResponse create(CreateReportRequest request) {
        User actor = authenticatedUser.requireActive();
        if (actor.getRole() == UserRole.ADMIN) throw new ApiException(ErrorCode.FORBIDDEN);
        reportRepository.lockTarget(request.entityId());
        ensureReportable(actor, request.entityType(), request.entityId());
        if (reportRepository.existsByReporterIdAndReportedEntityTypeAndReportedEntityIdAndStatus(
                actor.getId(), request.entityType().name(), request.entityId(), ReportStatus.PENDING))
            throw new ApiException(ErrorCode.ALREADY_REPORTED, "You already have a pending report on this content");
        ReportedContent report = new ReportedContent();
        report.setReporter(actor);
        report.setReportedEntityType(request.entityType().name());
        report.setReportedEntityId(request.entityId());
        report.setReason(request.reason().trim());
        report.setStatus(ReportStatus.PENDING);
        return response(reportRepository.saveAndFlush(report));
    }

    @Transactional(readOnly = true)
    public PageResponse<ReportResponse> list(ReportStatus status, Pageable pageable) {
        requireAdmin();
        ReportStatus effective = status == null ? ReportStatus.PENDING : status;
        Pageable safePageable = PageRequest.of(pageable.getPageNumber(), pageable.getPageSize());
        Page<ReportedContent> page = reportRepository.findByStatusOrderByCreatedAtAsc(effective, safePageable);
        return PageResponse.of(page.map(this::response));
    }

    @Transactional
    public ReportResponse resolve(UUID reportId, ResolveReportRequest request) {
        User actor = requireAdmin();
        UUID targetId = reportRepository.findTargetId(reportId)
                .orElseThrow(() -> new ApiException(ErrorCode.REPORT_NOT_FOUND));
        reportRepository.lockTarget(targetId);
        ReportedContent report = reportRepository.findById(reportId)
                .orElseThrow(() -> new ApiException(ErrorCode.REPORT_NOT_FOUND));
        if (report.getStatus() != ReportStatus.PENDING)
            throw new ApiException(ErrorCode.REPORT_ALREADY_RESOLVED);
        ReportAction action = request.action();
        List<ReportedContent> pending = new ArrayList<>(reportRepository.findByReportedEntityTypeAndReportedEntityIdAndStatus(
                report.getReportedEntityType(), targetId, ReportStatus.PENDING));
        switch (action) {
            case DELETE_CONTENT -> deleteReportedContent(report, pending);
            case WARN_USER -> warnReportedUser(report);
            case DISMISS -> { }
        }
        ReportStatus outcome = action == ReportAction.DISMISS ? ReportStatus.DISMISSED : ReportStatus.RESOLVED;
        LocalDateTime now = LocalDateTime.now();
        for (ReportedContent sibling : pending) {
            sibling.setStatus(outcome);
            sibling.setResolvedBy(actor);
            sibling.setResolvedAt(now);
        }
        reportRepository.saveAll(pending);
        auditService.writeAuditLog(actor, "RESOLVE_REPORT:" + action.name(), "reported_contents", reportId);
        return response(report);
    }

    private void deleteReportedContent(ReportedContent report, List<ReportedContent> pending) {
        switch (report.getReportedEntityType()) {
            case "QNA" -> {
                LessonQna q = qnaRepository.findById(report.getReportedEntityId())
                        .orElseThrow(() -> new ApiException(ErrorCode.QNA_NOT_FOUND));
                List<LessonQna> replies = qnaRepository.findByParentIdOrderByCreatedAtAsc(q.getId());
                if (!replies.isEmpty()) {
                    List<UUID> ids = replies.stream().map(LessonQna::getId).sorted().toList();
                    ids.forEach(reportRepository::lockTarget);
                    pending.addAll(reportRepository.findByReportedEntityTypeAndReportedEntityIdInAndStatus(
                            "QNA", ids, ReportStatus.PENDING));
                    qnaRepository.deleteAll(replies);
                }
                qnaRepository.delete(q);
            }
            case "COURSE" -> courseService.changeCourseStatus(report.getReportedEntityId(), CourseStatus.HIDDEN);
            default -> throw new ApiException(ErrorCode.VALIDATION_ERROR, "Unsupported report target");
        }
    }

    private void warnReportedUser(ReportedContent report) {
        UUID targetId = switch (report.getReportedEntityType()) {
            case "QNA" -> qnaRepository.findById(report.getReportedEntityId())
                    .orElseThrow(() -> new ApiException(ErrorCode.QNA_NOT_FOUND)).getAuthor().getId();
            case "COURSE" -> courseService.getCourseDetails(report.getReportedEntityId()).instructorId();
            default -> throw new ApiException(ErrorCode.VALIDATION_ERROR, "Unsupported report target");
        };
        notificationService.notifyUser(targetId, NotificationType.SYSTEM,
                "A report concerning your content was reviewed by an administrator. Please review the platform rules.");
    }

    private void ensureReportable(User actor, ReportEntityType type, UUID id) {
        switch (type) {
            case QNA -> {
                LessonQna post = qnaRepository.findById(id)
                        .orElseThrow(() -> new ApiException(ErrorCode.QNA_NOT_FOUND));
                qnaService.ensureCanAccessLesson(actor, post.getLesson());
            }
            case COURSE -> {
                var course = courseService.getCourseDetails(id);
                if (course.status() != CourseStatus.PUBLISHED && !actor.getId().equals(course.instructorId()))
                    throw new ApiException(ErrorCode.COURSE_NOT_FOUND);
            }
        }
    }

    private ReportResponse response(ReportedContent r) {
        User reporter = r.getReporter();
        return new ReportResponse(r.getId(),
                new ReportResponse.Reporter(reporter.getId(), reporter.getFullName()),
                r.getReportedEntityType(), r.getReportedEntityId(), r.getReason(), r.getStatus(),
                r.getCreatedAt(),
                r.getResolvedBy() == null ? null : r.getResolvedBy().getId(),
                r.getResolvedAt());
    }

    private User requireAdmin() {
        User user = authenticatedUser.requireActive();
        if (user.getRole() != UserRole.ADMIN) throw new ApiException(ErrorCode.FORBIDDEN);
        return user;
    }
}
