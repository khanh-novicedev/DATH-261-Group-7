package com.class2life.service.interaction;

import com.class2life.common.PageResponse;
import com.class2life.dto.interaction.QnaRequest;
import com.class2life.dto.interaction.QnaResponse;
import com.class2life.dto.interaction.QnaThreadResponse;
import com.class2life.entity.course.CourseStatus;
import com.class2life.entity.course.Lesson;
import com.class2life.entity.interaction.LessonQna;
import com.class2life.entity.user.User;
import com.class2life.entity.user.UserRole;
import com.class2life.exception.ApiException;
import com.class2life.exception.ErrorCode;
import com.class2life.repository.interaction.LessonQnaRepository;
import com.class2life.service.auth.AuthenticatedUserService;
import com.class2life.service.course.CourseService;
import com.class2life.service.enrolment.EnrolmentService;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class LessonQnaService {
    private final LessonQnaRepository qnaRepository;
    private final CourseService courseService;
    private final EnrolmentService enrolmentService;
    private final AuthenticatedUserService authenticatedUser;

    @Transactional(readOnly = true)
    public PageResponse<QnaThreadResponse> list(UUID lessonId, Pageable pageable) {
        Lesson lesson = courseService.getLessonOrThrow(lessonId);
        ensureCanAccessLesson(authenticatedUser.requireActive(), lesson);
        Pageable safePageable = PageRequest.of(pageable.getPageNumber(), pageable.getPageSize());
        Page<LessonQna> questions = qnaRepository
                .findByLessonIdAndParentIsNullOrderByCreatedAtDesc(lessonId, safePageable);
        List<UUID> ids = questions.getContent().stream().map(LessonQna::getId).toList();
        Map<UUID, List<QnaResponse>> repliesByParent = ids.isEmpty() ? Map.of()
                : qnaRepository.findByParentIdInOrderByCreatedAtAsc(ids).stream()
                .collect(Collectors.groupingBy(r -> r.getParent().getId(),
                        Collectors.mapping(this::response, Collectors.toList())));
        return PageResponse.of(questions.map(q -> new QnaThreadResponse(q.getId(), author(q),
                q.getContent(), q.getCreatedAt(), repliesByParent.getOrDefault(q.getId(), List.of()))));
    }

    @Transactional
    public QnaResponse ask(UUID lessonId, QnaRequest request) {
        User user = requireWriter();
        Lesson lesson = courseService.getLessonOrThrow(lessonId);
        ensureCanAccessLesson(user, lesson);
        LessonQna qna = new LessonQna();
        qna.setLesson(lesson); qna.setAuthor(user); qna.setContent(request.content().trim());
        return response(qnaRepository.saveAndFlush(qna));
    }

    @Transactional
    public QnaResponse reply(UUID qnaId, QnaRequest request) {
        User user = requireWriter();
        LessonQna target = qnaRepository.findById(qnaId)
                .orElseThrow(() -> new ApiException(ErrorCode.QNA_NOT_FOUND, "Question not found"));
        LessonQna parent = target.getParent() == null ? target : target.getParent();
        ensureCanAccessLesson(user, parent.getLesson());
        LessonQna reply = new LessonQna();
        reply.setLesson(parent.getLesson()); reply.setParent(parent); reply.setAuthor(user);
        reply.setContent(request.content().trim());
        return response(qnaRepository.saveAndFlush(reply));
    }

    void ensureCanAccessLesson(User user, Lesson lesson) {
        if (user.getRole() == UserRole.ADMIN) return;
        if (user.getRole() == UserRole.INSTRUCTOR && lesson.getCourse().getInstructor().getId().equals(user.getId())) return;
        if (user.getRole() == UserRole.LEARNER && lesson.getCourse().getStatus() != CourseStatus.PUBLISHED)
            throw new ApiException(ErrorCode.LESSON_NOT_FOUND);
        if (user.getRole() == UserRole.LEARNER &&
                enrolmentService.isEnrolled(user.getId(), lesson.getCourse().getId())) return;
        throw new ApiException(ErrorCode.NOT_ENROLLED, "You must be enrolled in the course or own the course to access Q&A");
    }

    private User requireWriter() {
        User user = authenticatedUser.requireActive();
        if (user.getRole() == UserRole.ADMIN) throw new ApiException(ErrorCode.FORBIDDEN);
        return user;
    }

    private QnaResponse response(LessonQna q) {
        return new QnaResponse(q.getId(), author(q), q.getContent(), q.getCreatedAt());
    }

    private QnaResponse.Author author(LessonQna q) {
        User u = q.getAuthor();
        return new QnaResponse.Author(u.getId(), u.getFullName(), u.getRole());
    }
}
