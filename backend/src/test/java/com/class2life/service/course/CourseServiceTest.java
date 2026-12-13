
package com.class2life.service.course;
import com.class2life.service.audit.AdminAuditLogService;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.Optional;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;

import org.junit.jupiter.api.AfterEach;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import com.class2life.entity.user.User;
import com.class2life.repository.user.UserRepository;
import com.class2life.entity.user.UserRole;
import com.class2life.exception.ApiException;
import com.class2life.exception.ErrorCode;
import com.class2life.repository.enrolment.EnrolmentRepository;
import com.class2life.dto.course.UpdateCourseRequest;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.never;

import com.class2life.common.PageResponse;
import com.class2life.dto.course.CourseCatalogResponse;
import com.class2life.dto.course.CourseResponse;
import com.class2life.dto.course.CreateCourseRequest;
import com.class2life.entity.course.Course;
import com.class2life.entity.course.CourseStatus;
import com.class2life.mapper.CourseMapper;
import com.class2life.repository.course.CourseRepository;
import com.class2life.entity.course.Lesson;
import com.class2life.repository.course.LessonRepository;

@ExtendWith(MockitoExtension.class)
class CourseServiceTest {
    @Mock
    private CourseRepository courseRepository;

    @Mock // just added
    private UserRepository userRepository;

    @Mock
    private LessonRepository lessonRepository;

    @Mock
    private CourseMapper courseMapper;

    @Mock
    private EnrolmentRepository enrolmentRepository;

    @InjectMocks
    private CourseService courseService;

    @Mock
    private AdminAuditLogService adminAuditLogService;
    @Test
    void createCourse_Success() {
        CreateCourseRequest request = new CreateCourseRequest(
                "Presentation Skills",
                "Course description",
                "Soft Skills",
                new ArrayList<>()
        );

        Course mockSavedCourse = new Course();
        mockSavedCourse.setId(UUID.randomUUID());
        mockSavedCourse.setTitle("Presentation Skills");
        mockSavedCourse.setStatus(CourseStatus.DRAFT);

        CourseResponse mockResponse = new CourseResponse(
                mockSavedCourse.getId(),
                UUID.randomUUID(),
                "Presentation Skills",
                "Course description",
                "Soft Skills",
//                null, // Thêm dòng null này cho trường prerequisites mới
                CourseStatus.DRAFT,
                new ArrayList<>(),
                null,
                null
        );

        when(courseRepository.saveAndFlush(any(Course.class))).thenReturn(mockSavedCourse);
        when(courseMapper.toCourseResponse(any(Course.class), anyList())).thenReturn(mockResponse);


        //------------

        String email = "instructor@class2life.com";
        User instructor = new User();
        instructor.setEmail(email);

        SecurityContextHolder.getContext().setAuthentication(
        new UsernamePasswordAuthenticationToken(
                email,
                null,
                java.util.Collections.emptyList()
        )
        );

        when(userRepository.findByEmail(email))
        .thenReturn(Optional.of(instructor));

        //------------


        CourseResponse result = courseService.createCourse(request);

        assertNotNull(result);
        assertEquals("Presentation Skills", result.title());
        assertEquals(CourseStatus.DRAFT, result.status());

        verify(courseRepository, times(1)).saveAndFlush(any(Course.class));
    }

    @Test
    void getCourseCatalog_Success() {
        // 1. Chuẩn bị dữ liệu giả lập
        Course mockCourse = new Course();
        mockCourse.setId(UUID.randomUUID());
        mockCourse.setTitle("Advanced Communication");
        mockCourse.setCategory("Soft Skills");
        mockCourse.setStatus(CourseStatus.PUBLISHED);

        Page<Course> mockPage = new PageImpl<>(List.of(mockCourse));

        // 2. Giả lập hành vi của Database
        when(courseRepository.findCoursesByFilters(
                any(), any(), eq(CourseStatus.PUBLISHED), any(PageRequest.class)
        )).thenReturn(mockPage);
        
        when(lessonRepository.countByCourseId(mockCourse.getId())).thenReturn(5); // Giả lập khóa học có 5 bài

        // 3. Thực thi hàm cần test
        PageResponse<CourseCatalogResponse> result = courseService.getCourseCatalog(null, "Soft Skills", 0, 10);

        // 4. Xác nhận kết quả
        assertNotNull(result);
        assertEquals(1, result.items().size()); // Tổng số khóa học trả về là 1
        assertEquals("Advanced Communication", result.items().get(0).title());
        assertEquals(5, result.items().get(0).lessonCount()); // Kiểm tra đếm số bài học chính xác

        // Xác minh repository đã được gọi đúng tham số
        verify(courseRepository, times(1)).findCoursesByFilters(
                any(), any(), eq(CourseStatus.PUBLISHED), any(PageRequest.class)
        );
        verify(lessonRepository, times(1)).countByCourseId(mockCourse.getId());
    }

    @Test
    void getCourseDetails_LimitedView_Success() {
        // 1. Chuẩn bị dữ liệu giả
        UUID courseId = UUID.randomUUID();
        Course mockCourse = new Course();
        mockCourse.setId(courseId);
        mockCourse.setTitle("Public Course");
        mockCourse.setStatus(CourseStatus.PUBLISHED);

        Lesson mockLesson = new Lesson();
        mockLesson.setId(UUID.randomUUID());
        mockLesson.setSequenceNumber(1);
        mockLesson.setTitle("Secret Lesson");
        mockLesson.setContentUrl("https://secret-video.mp4"); // Có chứa URL thật

        // Giả lập hộp đồ ăn mà Mapper sẽ trả về (đã giấu URL thành null)
        CourseResponse mockResponse = new CourseResponse(
                courseId, null, "Public Course", null, null, CourseStatus.PUBLISHED,
                List.of(new com.class2life.dto.course.LessonResponse(
                        mockLesson.getId(), 1, "Secret Lesson", null, null, null, null)),
                null, null
        );

        // A logged-in learner who is NOT enrolled -> limited view
        User learner = loginAs("learner@class2life.com", UserRole.LEARNER);
        when(enrolmentRepository.existsByUserIdAndCourseId(learner.getId(), courseId)).thenReturn(false);

        // 2. Giả lập Database VÀ Mapper
        when(courseRepository.findById(courseId)).thenReturn(java.util.Optional.of(mockCourse));
        when(lessonRepository.findByCourseIdOrderBySequenceNumberAsc(courseId)).thenReturn(List.of(mockLesson));
        
        // Dạy cho Mock Mapper biết phải trả về cái gì khi nhận lệnh ẩn (false)
        when(courseMapper.toCourseResponse(any(Course.class), anyList(), eq(false))).thenReturn(mockResponse);

        // 3. Chạy hàm lấy chi tiết
        CourseResponse result = courseService.getCourseDetails(courseId);

        // 4. Kiểm tra
        assertNotNull(result);
        assertEquals("Public Course", result.title());
        org.junit.jupiter.api.Assertions.assertNull(result.lessons().get(0).contentUrl(), "URL bài học phải bị giấu (null) với Limited View");

        // Dòng quyết định: Đảm bảo Service đã ra lệnh giấu URL (isFullView = false) cho Mapper
        verify(courseMapper, times(1)).toCourseResponse(any(Course.class), anyList(), eq(false));
    }

    @Test
    void getCourseDetails_EnrolledLearner_FullView() {
        UUID courseId = UUID.randomUUID();
        Course course = new Course();
        course.setId(courseId);
        course.setStatus(CourseStatus.PUBLISHED);
        User learner = loginAs("learner@class2life.com", UserRole.LEARNER);
        when(courseRepository.findById(courseId)).thenReturn(Optional.of(course));
        when(enrolmentRepository.existsByUserIdAndCourseId(learner.getId(), courseId)).thenReturn(true);
        when(lessonRepository.findByCourseIdOrderBySequenceNumberAsc(courseId)).thenReturn(List.of());

        courseService.getCourseDetails(courseId);

        verify(courseMapper).toCourseResponse(any(Course.class), anyList(), eq(true));
    }

    @Test
    void getCourseDetails_LearnerOnDraftCourse_ThrowsNotFound() {
        UUID courseId = UUID.randomUUID();
        Course course = new Course();
        course.setId(courseId);
        course.setStatus(CourseStatus.DRAFT);
        loginAs("learner@class2life.com", UserRole.LEARNER);
        when(courseRepository.findById(courseId)).thenReturn(Optional.of(course));

        ApiException ex = assertThrows(ApiException.class, () -> courseService.getCourseDetails(courseId));
        assertEquals(ErrorCode.COURSE_NOT_FOUND, ex.getErrorCode());
    }

    @Test
    void getCourseDetails_UnknownCourse_ThrowsNotFound() {
        UUID courseId = UUID.randomUUID();
        when(courseRepository.findById(courseId)).thenReturn(Optional.empty());

        ApiException ex = assertThrows(ApiException.class, () -> courseService.getCourseDetails(courseId));
        assertEquals(ErrorCode.COURSE_NOT_FOUND, ex.getErrorCode());
    }

    @Test
    void updateCourse_NotOwner_ThrowsForbidden() {
        UUID courseId = UUID.randomUUID();
        User owner = new User();
        owner.setId(UUID.randomUUID());
        Course course = new Course();
        course.setId(courseId);
        course.setInstructor(owner);
        loginAs("other@class2life.com", UserRole.INSTRUCTOR);
        when(courseRepository.findById(courseId)).thenReturn(Optional.of(course));

        UpdateCourseRequest request = new UpdateCourseRequest("Hijacked", "x", "y", null, List.of());
        ApiException ex = assertThrows(ApiException.class, () -> courseService.updateCourse(courseId, request));
        assertEquals(ErrorCode.FORBIDDEN, ex.getErrorCode());
        verify(courseRepository, never()).save(any(Course.class));
    }

    @Test
    void changeCourseStatus_NotOwner_ThrowsForbidden() {
        UUID courseId = UUID.randomUUID();
        User owner = new User();
        owner.setId(UUID.randomUUID());
        Course course = new Course();
        course.setId(courseId);
        course.setInstructor(owner);
        loginAs("other@class2life.com", UserRole.INSTRUCTOR);
        when(courseRepository.findById(courseId)).thenReturn(Optional.of(course));

        ApiException ex = assertThrows(ApiException.class,
                () -> courseService.changeCourseStatus(courseId, CourseStatus.HIDDEN));
        assertEquals(ErrorCode.FORBIDDEN, ex.getErrorCode());
        verify(courseRepository, never()).save(any(Course.class));
    }

    // Puts a user with this email and role into the security context and the user repository mock
    private User loginAs(String email, UserRole role) {
        User user = new User();
        user.setId(UUID.randomUUID());
        user.setEmail(email);
        user.setRole(role);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(email, null, java.util.Collections.emptyList()));
        when(userRepository.findByEmail(email)).thenReturn(Optional.of(user));
        return user;
    }
    // Rule: an instructor cannot remove a lesson that learners have already used
    // (progress, assignments, Q&A or live sessions). Guards bug fix 5a769ae.
    @Test
    void updateCourse_RemovesLessonInUse_ThrowsLessonInUseAndDeletesNothing() {
        User instructor = loginAs("instructor@class2life.com", UserRole.INSTRUCTOR);
        Course course = new Course();
        course.setId(UUID.randomUUID());
        course.setInstructor(instructor);
        Lesson usedLesson = new Lesson();
        usedLesson.setId(UUID.randomUUID());
        usedLesson.setCourse(course);
        when(courseRepository.findById(course.getId())).thenReturn(Optional.of(course));
        when(lessonRepository.findByCourseIdOrderBySequenceNumberAsc(course.getId())).thenReturn(List.of(usedLesson));
        when(lessonRepository.anyLessonInUse(any())).thenReturn(true);

        // the update sends no lessons, so the existing (used) lesson would be removed
        UpdateCourseRequest request = new UpdateCourseRequest("New title", "New description", "Soft Skills", null, List.of());

        ApiException ex = assertThrows(ApiException.class, () -> courseService.updateCourse(course.getId(), request));

        assertEquals(ErrorCode.LESSON_IN_USE, ex.getErrorCode());
        verify(lessonRepository, never()).deleteAll(any());
        verify(lessonRepository, never()).saveAll(any());
    }

    // Rule: a course whose lessons are in use cannot be deleted (it should be hidden instead).
    // Guards bug fix 5a769ae.
    @Test
    void deleteCourse_LessonsInUse_ThrowsLessonInUseAndDeletesNothing() {
        User instructor = loginAs("instructor@class2life.com", UserRole.INSTRUCTOR);
        Course course = new Course();
        course.setId(UUID.randomUUID());
        course.setInstructor(instructor);
        Lesson usedLesson = new Lesson();
        usedLesson.setId(UUID.randomUUID());
        usedLesson.setCourse(course);
        when(courseRepository.findById(course.getId())).thenReturn(Optional.of(course));
        when(lessonRepository.findByCourseIdOrderBySequenceNumberAsc(course.getId())).thenReturn(List.of(usedLesson));
        when(lessonRepository.anyLessonInUse(any())).thenReturn(true);

        ApiException ex = assertThrows(ApiException.class, () -> courseService.deleteCourse(course.getId()));

        assertEquals(ErrorCode.LESSON_IN_USE, ex.getErrorCode());
        verify(lessonRepository, never()).deleteAll(any());
        verify(courseRepository, never()).delete(any());
    }

    // Rule: when an administrator publishes or hides someone else's course,
    // the action is written to the audit log
    @Test
    void changeCourseStatus_ByAdmin_ChangesStatusAndWritesAuditLog() {
        User admin = loginAs("admin@class2life.com", UserRole.ADMIN);
        User owner = new User();
        owner.setId(UUID.randomUUID());
        Course course = new Course();
        course.setId(UUID.randomUUID());
        course.setInstructor(owner);
        course.setStatus(CourseStatus.PUBLISHED);
        when(courseRepository.findById(course.getId())).thenReturn(Optional.of(course));

        courseService.changeCourseStatus(course.getId(), CourseStatus.HIDDEN);

        assertEquals(CourseStatus.HIDDEN, course.getStatus());
        verify(adminAuditLogService).writeAuditLog(admin, "CHANGE_COURSE_STATUS", "courses", course.getId());
    }

    @AfterEach
        void clearSecurityContext() {
    SecurityContextHolder.clearContext();
        }
}