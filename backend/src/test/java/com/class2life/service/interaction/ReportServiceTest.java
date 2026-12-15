package com.class2life.service.interaction;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import com.class2life.dto.interaction.CreateReportRequest;
import com.class2life.dto.interaction.ReportAction;
import com.class2life.dto.interaction.ReportEntityType;
import com.class2life.dto.interaction.ResolveReportRequest;
import com.class2life.entity.interaction.ReportStatus;
import com.class2life.entity.course.CourseStatus;
import com.class2life.entity.interaction.LessonQna;
import com.class2life.entity.interaction.ReportedContent;
import com.class2life.entity.user.User;
import com.class2life.entity.user.UserRole;
import com.class2life.exception.ApiException;
import com.class2life.exception.ErrorCode;
import com.class2life.service.audit.AdminAuditLogService;
import com.class2life.service.course.CourseService;
import com.class2life.repository.interaction.LessonQnaRepository;
import com.class2life.repository.interaction.ReportedContentRepository;
import com.class2life.service.auth.AuthenticatedUserService;

@ExtendWith(MockitoExtension.class)
class ReportServiceTest {

    @Mock
    private ReportedContentRepository reportRepository;

    @Mock
    private LessonQnaRepository qnaRepository;

    @Mock
    private AuthenticatedUserService authenticatedUser;

    @Mock
    private AdminAuditLogService auditService;

    @Mock
    private CourseService courseService;

    @Mock
    private LessonQnaService qnaService;

    @Mock
    private NotificationService notificationService;

    @InjectMocks
    private ReportService reportService;

    // Rule: you cannot report the same content again while your first report is still waiting
    @Test
    void create_SameContentAlreadyPending_ThrowsAlreadyReported() {
        User learner = loginAs("learner@class2life.com", UserRole.LEARNER);
        UUID questionId = UUID.randomUUID();
        when(qnaRepository.findById(questionId)).thenReturn(Optional.of(new LessonQna()));
        when(reportRepository.existsByReporterIdAndReportedEntityTypeAndReportedEntityIdAndStatus(
                learner.getId(), "QNA", questionId, ReportStatus.PENDING)).thenReturn(true);

        ApiException ex = assertThrows(ApiException.class, () -> reportService.create(
                new CreateReportRequest(ReportEntityType.QNA, questionId, "Spam")));

        assertEquals(ErrorCode.ALREADY_REPORTED, ex.getErrorCode());
        verify(reportRepository, never()).saveAndFlush(any());
    }

    // Rule: only an administrator can decide on a report
    @Test
    void resolve_ByLearner_ThrowsForbidden() {
        loginAs("learner@class2life.com", UserRole.LEARNER);

        ApiException ex = assertThrows(ApiException.class, () -> reportService.resolve(
                UUID.randomUUID(), new ResolveReportRequest(ReportAction.DISMISS, null)));

        assertEquals(ErrorCode.FORBIDDEN, ex.getErrorCode());
        verify(reportRepository, never()).saveAll(any());
    }

    // Rule: deciding on a report also closes other users' waiting reports on the same content,
    // with the same decision, and the decision is written to the audit log
    @Test
    void resolve_Dismiss_ClosesOtherPendingReportsOnSameContentAndAudits() {
        User admin = loginAs("admin@class2life.com", UserRole.ADMIN);
        UUID questionId = UUID.randomUUID();
        ReportedContent report = pendingReport(questionId);
        ReportedContent otherReport = pendingReport(questionId);
        when(reportRepository.findTargetId(report.getId())).thenReturn(Optional.of(questionId));
        when(reportRepository.findById(report.getId())).thenReturn(Optional.of(report));
        when(reportRepository.findByReportedEntityTypeAndReportedEntityIdAndStatus("QNA", questionId, ReportStatus.PENDING))
                .thenReturn(List.of(report, otherReport));

        reportService.resolve(report.getId(), new ResolveReportRequest(ReportAction.DISMISS, null));

        assertEquals(ReportStatus.DISMISSED, report.getStatus());
        assertEquals(ReportStatus.DISMISSED, otherReport.getStatus());
        assertEquals(admin, otherReport.getResolvedBy());
        verify(auditService).writeAuditLog(admin, "RESOLVE_REPORT:DISMISS", "reported_contents", report.getId());
    }

    @Test
    void resolve_CourseDeletion_HidesCourseAndAudits() {
        User admin = loginAs("admin@example.test", UserRole.ADMIN);
        UUID courseId = UUID.randomUUID();
        ReportedContent report = pendingReport(courseId);
        report.setReportedEntityType("COURSE");
        when(reportRepository.findTargetId(report.getId())).thenReturn(Optional.of(courseId));
        when(reportRepository.findById(report.getId())).thenReturn(Optional.of(report));
        when(reportRepository.findByReportedEntityTypeAndReportedEntityIdAndStatus("COURSE", courseId, ReportStatus.PENDING))
                .thenReturn(List.of(report));

        var result = reportService.resolve(report.getId(), new ResolveReportRequest(ReportAction.DELETE_CONTENT, null));
        verify(courseService).changeCourseStatus(courseId, CourseStatus.HIDDEN);
        verify(courseService, never()).deleteCourse(any());
        verify(auditService).writeAuditLog(admin, "RESOLVE_REPORT:DELETE_CONTENT", "reported_contents", report.getId());
        assertEquals(ReportStatus.RESOLVED, result.status());
        assertEquals(admin.getId(), result.resolvedBy());
    }

    private User loginAs(String email, UserRole role) {
        User user = new User();
        user.setId(UUID.randomUUID());
        user.setEmail(email);
        user.setRole(role);
        when(authenticatedUser.requireActive()).thenReturn(user);
        return user;
    }

    private ReportedContent pendingReport(UUID questionId) {
        User reporter = new User();
        reporter.setId(UUID.randomUUID());
        ReportedContent report = new ReportedContent();
        report.setId(UUID.randomUUID());
        report.setReporter(reporter);
        report.setReportedEntityType("QNA");
        report.setReportedEntityId(questionId);
        report.setReason("Spam");
        report.setStatus(ReportStatus.PENDING);
        return report;
    }
}
