package com.class2life.service.enrolment;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.Collections;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import com.class2life.entity.course.Course;
import com.class2life.entity.course.CourseStatus;
import com.class2life.entity.course.Lesson;
import com.class2life.entity.enrolment.CompletionStatus;
import com.class2life.entity.enrolment.Enrolment;
import com.class2life.entity.enrolment.LessonProgress;
import com.class2life.entity.user.User;
import com.class2life.entity.user.UserRole;
import com.class2life.exception.ApiException;
import com.class2life.exception.ErrorCode;
import com.class2life.repository.course.CourseRepository;
import com.class2life.repository.course.LessonRepository;
import com.class2life.repository.enrolment.EnrolmentRepository;
import com.class2life.repository.enrolment.LessonProgressRepository;
import com.class2life.repository.user.UserRepository;

@ExtendWith(MockitoExtension.class)
class EnrolmentServiceTest {

    @Mock
    private EnrolmentRepository enrolmentRepository;

    @Mock
    private LessonProgressRepository lessonProgressRepository;

    @Mock
    private CourseRepository courseRepository;

    @Mock
    private LessonRepository lessonRepository;

    @Mock
    private UserRepository userRepository;

    @InjectMocks
    private EnrolmentService enrolmentService;

    @AfterEach
    void clearLogin() {
        SecurityContextHolder.clearContext();
    }

    // Rule: a learner can enrol in a published course, and gets one progress row per lesson
    @Test
    void enrol_PublishedCourse_SavesEnrolmentAndOneProgressRowPerLesson() {
        User learner = loginAs("learner@class2life.com", UserRole.LEARNER);
        Course course = course(CourseStatus.PUBLISHED);
        when(courseRepository.findById(course.getId())).thenReturn(Optional.of(course));
        when(enrolmentRepository.existsByUserIdAndCourseId(learner.getId(), course.getId())).thenReturn(false);
        when(enrolmentRepository.save(any(Enrolment.class))).thenAnswer(inv -> inv.getArgument(0));
        when(lessonRepository.findByCourseIdOrderBySequenceNumberAsc(course.getId()))
                .thenReturn(List.of(lesson(course, 1), lesson(course, 2)));

        enrolmentService.enrol(course.getId());

        verify(enrolmentRepository).save(any(Enrolment.class));
        verify(lessonProgressRepository, times(2)).save(any(LessonProgress.class));
    }

    // Rule: a course that is not published (draft or hidden) cannot be enrolled in
    @Test
    void enrol_DraftCourse_ThrowsCourseNotPublished() {
        loginAs("learner@class2life.com", UserRole.LEARNER);
        Course course = course(CourseStatus.DRAFT);
        when(courseRepository.findById(course.getId())).thenReturn(Optional.of(course));

        ApiException ex = assertThrows(ApiException.class, () -> enrolmentService.enrol(course.getId()));

        assertEquals(ErrorCode.COURSE_NOT_PUBLISHED, ex.getErrorCode());
        verify(enrolmentRepository, never()).save(any());
    }

    // Rule: a learner cannot enrol twice in the same course
    @Test
    void enrol_AlreadyEnrolled_ThrowsAlreadyEnrolled() {
        User learner = loginAs("learner@class2life.com", UserRole.LEARNER);
        Course course = course(CourseStatus.PUBLISHED);
        when(courseRepository.findById(course.getId())).thenReturn(Optional.of(course));
        when(enrolmentRepository.existsByUserIdAndCourseId(learner.getId(), course.getId())).thenReturn(true);

        ApiException ex = assertThrows(ApiException.class, () -> enrolmentService.enrol(course.getId()));

        assertEquals(ErrorCode.ALREADY_ENROLLED, ex.getErrorCode());
        verify(enrolmentRepository, never()).save(any());
    }

    // Rule: progress can only be recorded for a lesson of the course the learner is enrolled in
    @Test
    void updateProgress_LessonFromAnotherCourse_ThrowsValidationError() {
        User learner = loginAs("learner@class2life.com", UserRole.LEARNER);
        Course course = course(CourseStatus.PUBLISHED);
        Lesson foreignLesson = lesson(course(CourseStatus.PUBLISHED), 1);
        when(enrolmentRepository.findByUserIdAndCourseId(learner.getId(), course.getId()))
                .thenReturn(Optional.of(enrolment(learner, course)));
        when(lessonRepository.findById(foreignLesson.getId())).thenReturn(Optional.of(foreignLesson));

        ApiException ex = assertThrows(ApiException.class,
                () -> enrolmentService.updateProgress(course.getId(), foreignLesson.getId(), true));

        assertEquals(ErrorCode.VALIDATION_ERROR, ex.getErrorCode());
        verify(lessonProgressRepository, never()).save(any());
    }

    // Rule: completing the last lesson marks the course COMPLETED, and the lesson becomes
    // the resume position ("Continue" opens it)
    @Test
    void updateProgress_LastLessonCompleted_MarksCourseCompletedAndSavesResumePosition() {
        User learner = loginAs("learner@class2life.com", UserRole.LEARNER);
        Course course = course(CourseStatus.PUBLISHED);
        Lesson first = lesson(course, 1);
        Lesson last = lesson(course, 2);
        Enrolment enrolment = enrolment(learner, course);
        when(enrolmentRepository.findByUserIdAndCourseId(learner.getId(), course.getId())).thenReturn(Optional.of(enrolment));
        when(lessonRepository.findById(last.getId())).thenReturn(Optional.of(last));
        when(lessonProgressRepository.findByEnrolmentIdAndLessonId(enrolment.getId(), last.getId())).thenReturn(Optional.empty());
        when(lessonRepository.findByCourseIdOrderBySequenceNumberAsc(course.getId())).thenReturn(List.of(first, last));
        when(lessonProgressRepository.countByEnrolmentIdAndIsCompletedTrue(enrolment.getId())).thenReturn(2L);

        enrolmentService.updateProgress(course.getId(), last.getId(), true);

        assertEquals(CompletionStatus.COMPLETED, enrolment.getCompletionStatus());
        assertEquals(last, enrolment.getLastPositionLesson());
        verify(enrolmentRepository).save(enrolment);
    }

    // Rule: leaving a course deletes the enrolment and its progress rows
    @Test
    void unenrol_Enrolled_DeletesProgressAndEnrolment() {
        User learner = loginAs("learner@class2life.com", UserRole.LEARNER);
        Course course = course(CourseStatus.PUBLISHED);
        Enrolment enrolment = enrolment(learner, course);
        when(enrolmentRepository.findByUserIdAndCourseId(learner.getId(), course.getId())).thenReturn(Optional.of(enrolment));

        enrolmentService.unenrol(course.getId());

        verify(lessonProgressRepository).deleteByEnrolmentId(enrolment.getId());
        verify(enrolmentRepository).delete(enrolment);
    }

    // Rule: the course owner can list who is enrolled, so they can assign breakout groups without knowing IDs
    @Test
    void courseLearners_Owner_ReturnsEnrolledLearners() {
        User owner = loginAs("instructor@class2life.com", UserRole.INSTRUCTOR);
        Course course = course(CourseStatus.PUBLISHED);
        course.setInstructor(owner);
        User learner = new User();
        learner.setId(UUID.randomUUID());
        learner.setFullName("Learner A");
        learner.setEmail("a@class2life.com");
        when(courseRepository.findById(course.getId())).thenReturn(Optional.of(course));
        when(enrolmentRepository.findByCourseIdOrderByUserFullNameAsc(course.getId()))
                .thenReturn(List.of(enrolment(learner, course)));

        var learners = enrolmentService.courseLearners(course.getId());

        assertEquals(1, learners.size());
        assertEquals(learner.getId(), learners.getFirst().learnerId());
        assertEquals("Learner A", learners.getFirst().fullName());
    }

    // Rule: another instructor must not see who is enrolled in a course they do not own
    @Test
    void courseLearners_OtherInstructor_ThrowsForbidden() {
        loginAs("other@class2life.com", UserRole.INSTRUCTOR);
        Course course = course(CourseStatus.PUBLISHED);
        User owner = new User();
        owner.setId(UUID.randomUUID());
        course.setInstructor(owner);
        when(courseRepository.findById(course.getId())).thenReturn(Optional.of(course));

        ApiException ex = assertThrows(ApiException.class, () -> enrolmentService.courseLearners(course.getId()));

        assertEquals(ErrorCode.FORBIDDEN, ex.getErrorCode());
        verify(enrolmentRepository, never()).findByCourseIdOrderByUserFullNameAsc(any());
    }

    private User loginAs(String email, UserRole role) {
        User user = new User();
        user.setId(UUID.randomUUID());
        user.setEmail(email);
        user.setRole(role);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(email, null, Collections.emptyList()));
        when(userRepository.findByEmail(email)).thenReturn(Optional.of(user));
        return user;
    }

    private Course course(CourseStatus status) {
        Course course = new Course();
        course.setId(UUID.randomUUID());
        course.setTitle("Presentation Skills");
        course.setStatus(status);
        return course;
    }

    private Lesson lesson(Course course, int sequence) {
        Lesson lesson = new Lesson();
        lesson.setId(UUID.randomUUID());
        lesson.setCourse(course);
        lesson.setSequenceNumber(sequence);
        lesson.setTitle("Lesson " + sequence);
        return lesson;
    }

    private Enrolment enrolment(User learner, Course course) {
        Enrolment enrolment = new Enrolment();
        enrolment.setId(UUID.randomUUID());
        enrolment.setUser(learner);
        enrolment.setCourse(course);
        enrolment.setCompletionStatus(CompletionStatus.IN_PROGRESS);
        return enrolment;
    }
}
