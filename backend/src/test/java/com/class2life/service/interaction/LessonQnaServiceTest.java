package com.class2life.service.interaction;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import com.class2life.dto.interaction.QnaRequest;
import com.class2life.entity.course.Course;
import com.class2life.entity.course.CourseStatus;
import com.class2life.entity.course.Lesson;
import com.class2life.entity.interaction.LessonQna;
import com.class2life.entity.user.User;
import com.class2life.entity.user.UserRole;
import com.class2life.exception.ApiException;
import com.class2life.exception.ErrorCode;
import com.class2life.service.course.CourseService;
import com.class2life.service.enrolment.EnrolmentService;
import com.class2life.repository.interaction.LessonQnaRepository;
import com.class2life.service.auth.AuthenticatedUserService;

@ExtendWith(MockitoExtension.class)
class LessonQnaServiceTest {

    @Mock
    private LessonQnaRepository qnaRepository;

    @Mock
    private CourseService courseService;

    @Mock
    private EnrolmentService enrolmentService;

    @Mock
    private AuthenticatedUserService authenticatedUser;

    @InjectMocks
    private LessonQnaService lessonQnaService;

    // Rule: a learner enrolled in the course can ask a question on its lesson; the text is trimmed
    @Test
    void ask_EnrolledLearner_SavesQuestionWithTrimmedContent() {
        User learner = loginAs("learner@class2life.com", UserRole.LEARNER);
        Lesson lesson = lesson();
        when(courseService.getLessonOrThrow(lesson.getId())).thenReturn(lesson);
        when(enrolmentService.isEnrolled(learner.getId(), lesson.getCourse().getId())).thenReturn(true);
        when(qnaRepository.saveAndFlush(any(LessonQna.class))).thenAnswer(inv -> inv.getArgument(0));

        lessonQnaService.ask(lesson.getId(), new QnaRequest("  What is a breakout room?  "));

        ArgumentCaptor<LessonQna> saved = ArgumentCaptor.forClass(LessonQna.class);
        verify(qnaRepository).saveAndFlush(saved.capture());
        assertEquals("What is a breakout room?", saved.getValue().getContent());
        assertEquals(learner, saved.getValue().getAuthor());
        assertEquals(lesson, saved.getValue().getLesson());
    }

    // Rule: a learner who is not enrolled in the course cannot post in its Q&A
    @Test
    void ask_LearnerNotEnrolled_ThrowsNotEnrolledAndSavesNothing() {
        User learner = loginAs("outsider@class2life.com", UserRole.LEARNER);
        Lesson lesson = lesson();
        when(courseService.getLessonOrThrow(lesson.getId())).thenReturn(lesson);
        when(enrolmentService.isEnrolled(learner.getId(), lesson.getCourse().getId())).thenReturn(false);

        ApiException ex = assertThrows(ApiException.class,
                () -> lessonQnaService.ask(lesson.getId(), new QnaRequest("Can I join?")));

        assertEquals(ErrorCode.NOT_ENROLLED, ex.getErrorCode());
        verify(qnaRepository, never()).saveAndFlush(any());
    }

    // Rule: a reply must target an existing post
    @Test
    void reply_UnknownQuestion_ThrowsQnaNotFound() {
        loginAs("learner@class2life.com", UserRole.LEARNER);
        UUID unknownQuestionId = UUID.randomUUID();
        when(qnaRepository.findById(unknownQuestionId)).thenReturn(Optional.empty());

        ApiException ex = assertThrows(ApiException.class,
                () -> lessonQnaService.reply(unknownQuestionId, new QnaRequest("An answer")));

        assertEquals(ErrorCode.QNA_NOT_FOUND, ex.getErrorCode());
        verify(qnaRepository, never()).saveAndFlush(any());
    }

    @Test
    void reply_ToExistingReply_UsesOriginalQuestionAsParent() {
        User learner = loginAs("learner@example.test", UserRole.LEARNER);
        Lesson lesson = lesson();
        LessonQna root = new LessonQna();
        root.setLesson(lesson);
        LessonQna reply = new LessonQna();
        reply.setId(UUID.randomUUID());
        reply.setParent(root);
        when(qnaRepository.findById(reply.getId())).thenReturn(Optional.of(reply));
        when(enrolmentService.isEnrolled(learner.getId(), lesson.getCourse().getId())).thenReturn(true);
        when(qnaRepository.saveAndFlush(any(LessonQna.class))).thenAnswer(inv -> inv.getArgument(0));
        lessonQnaService.reply(reply.getId(), new QnaRequest("Follow-up"));
        ArgumentCaptor<LessonQna> saved = ArgumentCaptor.forClass(LessonQna.class);
        verify(qnaRepository).saveAndFlush(saved.capture());
        assertEquals(root, saved.getValue().getParent());
        assertEquals(lesson, saved.getValue().getLesson());
    }

    @Test
    void ask_AdminCannotPublish() {
        loginAs("admin@example.test", UserRole.ADMIN);
        ApiException ex = assertThrows(ApiException.class,
                () -> lessonQnaService.ask(UUID.randomUUID(), new QnaRequest("Comment")));
        assertEquals(ErrorCode.FORBIDDEN, ex.getErrorCode());
        verify(qnaRepository, never()).saveAndFlush(any());
    }

    private User loginAs(String email, UserRole role) {
        User user = new User();
        user.setId(UUID.randomUUID());
        user.setEmail(email);
        user.setFullName("Test User");
        user.setRole(role);
        when(authenticatedUser.requireActive()).thenReturn(user);
        return user;
    }

    private Lesson lesson() {
        Course course = new Course();
        course.setId(UUID.randomUUID());
        course.setStatus(CourseStatus.PUBLISHED);
        Lesson lesson = new Lesson();
        lesson.setId(UUID.randomUUID());
        lesson.setCourse(course);
        return lesson;
    }
}
