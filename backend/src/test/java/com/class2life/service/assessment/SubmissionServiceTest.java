package com.class2life.service.assessment;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.class2life.dto.assessment.GradeSubmissionRequest;
import com.class2life.dto.assessment.SubmissionResponse;
import com.class2life.entity.assessment.Assignment;
import com.class2life.entity.assessment.AssignmentType;
import com.class2life.entity.assessment.Submission;
import com.class2life.entity.course.Course;
import com.class2life.entity.course.Lesson;
import com.class2life.entity.user.User;
import com.class2life.exception.ApiException;
import com.class2life.exception.ErrorCode;
import com.class2life.mapper.SubmissionMapper;
import com.class2life.repository.assessment.AssignmentRepository;
import com.class2life.repository.assessment.SubmissionRepository;
import com.class2life.repository.user.UserRepository;
import com.class2life.service.course.CourseService;
import com.class2life.service.enrolment.EnrolmentService;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.Collections;
import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

@ExtendWith(MockitoExtension.class)
class SubmissionServiceTest {

    @Mock
    private AssignmentRepository assignmentRepository;

    @Mock
    private SubmissionRepository submissionRepository;

    @Mock
    private CourseService courseService;

    @Mock
    private FileStorageService fileStorageService;

    @Mock
    private UserRepository userRepository;

    @Mock
    private EnrolmentService enrolmentService;

    private SubmissionService submissionService;

    private final UUID assignmentId = UUID.randomUUID();
    private final UUID lessonId = UUID.randomUUID();
    private final UUID learnerId = UUID.randomUUID();
    private final UUID instructorId = UUID.randomUUID();

    private Assignment assignment;
    private User learner;
    private User instructor;

    @BeforeEach
    void setUp() {
        submissionService = new SubmissionService(assignmentRepository, submissionRepository, courseService,
                fileStorageService, userRepository, new SubmissionMapper(), enrolmentService);

        // The assignment belongs to a course the learner is enrolled in (individual tests may override)
        Course course = new Course();
        course.setId(UUID.randomUUID());
        Lesson lesson = new Lesson();
        lesson.setId(lessonId);
        lesson.setCourse(course);
        lenient().when(enrolmentService.isEnrolled(any(), any())).thenReturn(true);

        assignment = new Assignment();
        assignment.setId(assignmentId);
        assignment.setLesson(lesson);
        assignment.setType(AssignmentType.FILE_SUBMISSION);

        learner = new User();
        learner.setId(learnerId);
        learner.setFullName("Learner One");
        learner.setEmail("learner@class2life.com");

        instructor = new User();
        instructor.setId(instructorId);
        instructor.setEmail("instructor@class2life.com");
    }

    @AfterEach
    void clearSecurityContext() {
        SecurityContextHolder.clearContext();
    }

    // Puts this user into the SecurityContext, as the JWT filter would
    private void loginAs(User user) {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(user.getEmail(), null, Collections.emptyList()));
        when(userRepository.findByEmail(user.getEmail())).thenReturn(Optional.of(user));
    }

    private MockMultipartFile pdfFile() {
        return new MockMultipartFile("file", "report.pdf", "application/pdf", "content".getBytes());
    }

    @Test
    void submitFile_Success() {
        loginAs(learner);
        when(assignmentRepository.findById(assignmentId)).thenReturn(Optional.of(assignment));
        when(fileStorageService.uploadFile(any(), eq("submissions/" + assignmentId))).thenReturn("http://storage/report.pdf");
        when(submissionRepository.saveAndFlush(any(Submission.class))).thenAnswer(invocation -> invocation.getArgument(0));

        SubmissionResponse response = submissionService.submitFile(assignmentId, pdfFile());

        assertEquals("http://storage/report.pdf", response.fileUrl());
        assertEquals(learnerId, response.learnerId());
        assertEquals(assignmentId, response.assignmentId());
    }

    @Test
    void submitFile_NotEnrolled_ThrowsNotEnrolled() {
        loginAs(learner);
        when(assignmentRepository.findById(assignmentId)).thenReturn(Optional.of(assignment));
        when(enrolmentService.isEnrolled(any(), any())).thenReturn(false);

        ApiException ex = assertThrows(ApiException.class,
                () -> submissionService.submitFile(assignmentId, pdfFile()));

        assertEquals(ErrorCode.NOT_ENROLLED, ex.getErrorCode());
        verify(fileStorageService, never()).uploadFile(any(), any());
        verify(submissionRepository, never()).saveAndFlush(any());
    }

    @Test
    void submitFile_EmptyFile_ThrowsInvalidFile() {
        loginAs(learner);
        when(assignmentRepository.findById(assignmentId)).thenReturn(Optional.of(assignment));
        MockMultipartFile emptyFile = new MockMultipartFile("file", "empty.pdf", "application/pdf", new byte[0]);

        ApiException exception = assertThrows(ApiException.class,
                () -> submissionService.submitFile(assignmentId, emptyFile));

        assertEquals(ErrorCode.INVALID_FILE, exception.getErrorCode());
        verify(submissionRepository, never()).saveAndFlush(any(Submission.class));
    }

    @Test
    void submitFile_ZipFile_ThrowsInvalidFile() {
        loginAs(learner);
        when(assignmentRepository.findById(assignmentId)).thenReturn(Optional.of(assignment));
        MockMultipartFile zipFile = new MockMultipartFile("file", "work.zip", "application/zip", "PK".getBytes());

        ApiException exception = assertThrows(ApiException.class,
                () -> submissionService.submitFile(assignmentId, zipFile));

        assertEquals(ErrorCode.INVALID_FILE, exception.getErrorCode());
        verify(fileStorageService, never()).uploadFile(any(), any());
    }

    @Test
    void submitFile_DeadlinePassed_ThrowsDeadlinePassed() {
        loginAs(learner);
        assignment.setDeadline(LocalDateTime.now().minusHours(1));
        when(assignmentRepository.findById(assignmentId)).thenReturn(Optional.of(assignment));

        ApiException exception = assertThrows(ApiException.class,
                () -> submissionService.submitFile(assignmentId, pdfFile()));

        assertEquals(ErrorCode.DEADLINE_PASSED, exception.getErrorCode());
        verify(submissionRepository, never()).saveAndFlush(any(Submission.class));
    }

    @Test
    void submitFile_QuizAssignment_ThrowsTypeMismatch() {
        loginAs(learner);
        assignment.setType(AssignmentType.QUIZ);
        when(assignmentRepository.findById(assignmentId)).thenReturn(Optional.of(assignment));

        ApiException exception = assertThrows(ApiException.class,
                () -> submissionService.submitFile(assignmentId, pdfFile()));

        assertEquals(ErrorCode.ASSIGNMENT_TYPE_MISMATCH, exception.getErrorCode());
    }

    @Test
    void gradeSubmission_Success() {
        UUID submissionId = UUID.randomUUID();
        Submission submission = new Submission();
        submission.setId(submissionId);
        submission.setAssignment(assignment);
        submission.setUser(learner);
        loginAs(instructor);

        when(submissionRepository.findById(submissionId)).thenReturn(Optional.of(submission));
        when(courseService.isLessonOwnedByInstructor(lessonId, instructorId)).thenReturn(true);
        when(submissionRepository.save(any(Submission.class))).thenAnswer(invocation -> invocation.getArgument(0));

        SubmissionResponse response = submissionService.gradeSubmission(
                submissionId, new GradeSubmissionRequest(new BigDecimal("8.5"), "Well done"));

        assertEquals(0, new BigDecimal("8.5").compareTo(response.score()));
        assertEquals("Well done", response.feedback());
        assertEquals(instructorId, response.gradedBy());
        assertNotNull(response.gradedAt());
    }

    @Test
    void gradeSubmission_NotOwner_ThrowsForbidden() {
        UUID submissionId = UUID.randomUUID();
        Submission submission = new Submission();
        submission.setId(submissionId);
        submission.setAssignment(assignment);
        submission.setUser(learner);
        loginAs(instructor);

        when(submissionRepository.findById(submissionId)).thenReturn(Optional.of(submission));
        when(courseService.isLessonOwnedByInstructor(lessonId, instructorId)).thenReturn(false);

        ApiException exception = assertThrows(ApiException.class, () -> submissionService.gradeSubmission(
                submissionId, new GradeSubmissionRequest(new BigDecimal("9"), null)));

        assertEquals(ErrorCode.FORBIDDEN, exception.getErrorCode());
        verify(submissionRepository, never()).save(any(Submission.class));
    }

    @Test
    void gradeSubmission_NotFound_ThrowsSubmissionNotFound() {
        UUID submissionId = UUID.randomUUID();
        loginAs(instructor);
        when(submissionRepository.findById(submissionId)).thenReturn(Optional.empty());

        ApiException exception = assertThrows(ApiException.class, () -> submissionService.gradeSubmission(
                submissionId, new GradeSubmissionRequest(new BigDecimal("9"), null)));

        assertEquals(ErrorCode.SUBMISSION_NOT_FOUND, exception.getErrorCode());
    }

    @Test
    void getLatestSubmissions_NotOwner_ThrowsForbidden() {
        loginAs(instructor);
        when(assignmentRepository.findById(assignmentId)).thenReturn(Optional.of(assignment));
        when(courseService.isLessonOwnedByInstructor(lessonId, instructorId)).thenReturn(false);

        ApiException exception = assertThrows(ApiException.class,
                () -> submissionService.getLatestSubmissions(assignmentId, 0, 10));

        assertEquals(ErrorCode.FORBIDDEN, exception.getErrorCode());
    }
}