package com.class2life.service.course;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import com.class2life.entity.user.User;
import com.class2life.entity.user.UserRole;
import com.class2life.exception.ApiException;
import com.class2life.exception.ErrorCode;
import com.class2life.repository.enrolment.EnrolmentRepository;
import com.class2life.repository.user.UserRepository;
import com.class2life.service.audit.AdminAuditLogService;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.NonNull;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.class2life.common.PageResponse;
import com.class2life.dto.course.CourseCatalogResponse;
import com.class2life.dto.course.CourseResponse;
import com.class2life.dto.course.CreateCourseRequest;
import com.class2life.dto.course.CreateLessonRequest;
import com.class2life.dto.course.UpdateCourseRequest;
import com.class2life.entity.course.Course;
import com.class2life.entity.course.CourseStatus;
import com.class2life.entity.course.Lesson;
import com.class2life.exception.ApiException;
import com.class2life.exception.ErrorCode;
import com.class2life.mapper.CourseMapper;
import com.class2life.repository.course.CourseRepository;
import com.class2life.repository.course.LessonRepository;

@Service
@RequiredArgsConstructor
public class CourseService {
    private final CourseRepository courseRepository;
    private final LessonRepository lessonRepository;
    private final CourseMapper courseMapper;
    private final UserRepository userRepository;
    private final EnrolmentRepository enrolmentRepository;
    private final AdminAuditLogService adminAuditLogService;
    // Tiêm các dependency thông qua Constructor

    @Transactional
    public CourseResponse createCourse(@NonNull CreateCourseRequest request) {
        // 1. Khởi tạo và lưu Entity Course
        Course course = new Course();
        course.setTitle(request.title());
        course.setDescription(request.description());
        course.setCategory(request.category());
        course.setStatus(CourseStatus.DRAFT); // Mặc định khóa học mới tạo là DRAFT
        // Gán instructor khi Leader hoàn thành file User và tính năng đăng nhập

        String email = SecurityContextHolder.getContext().getAuthentication().getName();
        User instructor = userRepository.findByEmail(email).orElseThrow(() ->
                new ApiException(ErrorCode.USER_NOT_FOUND));
        course.setInstructor(instructor);

        Course savedCourse = courseRepository.saveAndFlush(course); // flush so createdAt is filled in the response

        // 2. Xử lý danh sách Lesson lồng bên trong (nếu có)
        List<Lesson> savedLessons = new ArrayList<>();
        if (request.lessons() != null && !request.lessons().isEmpty()) {
            for (CreateLessonRequest lessonReq : request.lessons()) {
                Lesson lesson = new Lesson();
                lesson.setCourse(savedCourse);
                lesson.setSequenceNumber(lessonReq.sequenceNumber());
                lesson.setTitle(lessonReq.title());
                lesson.setType(lessonReq.type());
                lesson.setContentUrl(lessonReq.contentUrl());
                savedLessons.add(lesson);
            }
            // Lưu toàn bộ bài học vào cơ sở dữ liệu
            savedLessons = lessonRepository.saveAllAndFlush(savedLessons);
        }

        // 3. Map sang Response DTO và trả về
        return courseMapper.toCourseResponse(savedCourse, savedLessons);
    }
    // Hàm lấy danh sách khóa học
    public PageResponse<CourseCatalogResponse> getCourseCatalog(String keyword, String category, int page, int size) {
        // Tạo đối tượng phân trang (page trong Spring bắt đầu từ 0)
        var pageable = org.springframework.data.domain.PageRequest.of(page, size);
        
        // A null parameter inside LOWER(CONCAT(...)) cannot be typed by PostgreSQL,
        // so an empty keyword is used instead; '%%' matches every title.
        String normalizedKeyword = (keyword == null || keyword.isBlank()) ? "" : keyword.trim();

        // Tạm thời fix cứng lọc trạng thái PUBLISHED cho học viên (chưa áp dụng phân quyền RBAC)
        var coursePage = courseRepository.findCoursesByFilters(normalizedKeyword, category, CourseStatus.PUBLISHED, pageable);

        // Chuyển đổi từ Entity sang DTO Catalog
        var items = coursePage.getContent().stream()
                .map(course -> {
                    int lessonCount = lessonRepository.countByCourseId(course.getId());
                    return new CourseCatalogResponse(
                            course.getId(),
                            course.getTitle(),
                            course.getDescription(),
                            course.getCategory(),
                            course.getStatus(),
                            course.getInstructor() != null ? course.getInstructor().getId() : null,
                            lessonCount
                    );
                })
                .toList();

        // Đóng gói vào PageResponse chuẩn của team
        return new PageResponse<>(
                items,
                coursePage.getNumber(),
                coursePage.getSize(),
                coursePage.getTotalElements(),
                coursePage.getTotalPages()
        );
    }
    
    @Transactional(readOnly = true)
    public CourseResponse getCourseDetails(UUID courseId) {
        Course course = findCourseOrThrow(courseId);
        User currentUser = currentUser();
        boolean isLearner = currentUser.getRole() == UserRole.LEARNER;

        // Learners cannot see DRAFT/HIDDEN courses: answer as if the course did not exist
        if (isLearner && course.getStatus() != CourseStatus.PUBLISHED) {
            throw new ApiException(ErrorCode.COURSE_NOT_FOUND, "Course not found");
        }

        // Full view (lesson content URLs) = admin, the owner, or an enrolled learner
        boolean isFullView = currentUser.getRole() == UserRole.ADMIN
                || isOwner(course, currentUser)
                || (isLearner && enrolmentRepository.existsByUserIdAndCourseId(currentUser.getId(), courseId));

        List<Lesson> lessons = lessonRepository.findByCourseIdOrderBySequenceNumberAsc(courseId);

        return courseMapper.toCourseResponse(course, lessons, isFullView);
    }

    @Transactional
    public CourseResponse updateCourse(UUID courseId, UpdateCourseRequest request) {
        // 1. Tìm khóa học trong kho
        Course course = findCourseOrThrow(courseId);

        // Only the owner may edit (API-13)
        if (!isOwner(course, currentUser())) {
            throw new ApiException(ErrorCode.FORBIDDEN, "You can only edit your own courses");
        }

        // 2. Cập nhật thông tin Course
        course.setTitle(request.title());
        course.setDescription(request.description());
        course.setCategory(request.category());
        // course.setPrerequisites(request.prerequisites());
        Course updatedCourse = courseRepository.save(course);

        // 3. Lấy danh sách bài học cũ từ DB
        List<Lesson> existingLessons = lessonRepository.findByCourseIdOrderBySequenceNumberAsc(courseId);
        
        // Đưa vào Map để tra cứu siêu tốc (tránh lag khi vòng lặp lồng nhau)
        java.util.Map<UUID, Lesson> existingLessonMap = existingLessons.stream()
                .collect(java.util.stream.Collectors.toMap(Lesson::getId, l -> l));
        
        List<Lesson> lessonsToSave = new ArrayList<>();

        // 4. Xử lý danh sách bài học gửi từ Frontend
        if (request.lessons() != null) {
            for (com.class2life.dto.course.UpdateLessonRequest lessonReq : request.lessons()) {
                if (lessonReq.id() != null && existingLessonMap.containsKey(lessonReq.id())) {
                    // CÓ ID và KHỚP: Cập nhật
                    Lesson lesson = existingLessonMap.get(lessonReq.id());
                    lesson.setSequenceNumber(lessonReq.sequenceNumber());
                    lesson.setTitle(lessonReq.title());
                    lesson.setType(lessonReq.type());
                    lesson.setContentUrl(lessonReq.contentUrl());
                    lessonsToSave.add(lesson);
                    
                    // Rút bài học này ra khỏi Map (Đã xử lý xong)
                    existingLessonMap.remove(lessonReq.id());
                } else {
                    // ID NULL hoặc KHÔNG KHỚP: Thêm mới hoàn toàn
                    Lesson newLesson = new Lesson();
                    newLesson.setCourse(updatedCourse);
                    newLesson.setSequenceNumber(lessonReq.sequenceNumber());
                    newLesson.setTitle(lessonReq.title());
                    newLesson.setType(lessonReq.type());
                    newLesson.setContentUrl(lessonReq.contentUrl());
                    lessonsToSave.add(newLesson);
                }
            }
        }

        // 5. Các bài học còn kẹt lại trong Map là những bài KHÔNG ĐƯỢC GỬI LÊN -> Phải Xóa
        List<Lesson> lessonsToDelete = new ArrayList<>(existingLessonMap.values());
        if (!lessonsToDelete.isEmpty()) {
            // A lesson with progress, assignments, Q&A or live sessions cannot be removed (would break a foreign key)
            if (lessonRepository.anyLessonInUse(existingLessonMap.keySet())) {
                throw new ApiException(ErrorCode.LESSON_IN_USE,
                        "A lesson you removed has progress, assignments, Q&A or live sessions");
            }
            lessonRepository.deleteAll(lessonsToDelete);
        }

        // 6. Lưu toàn bộ (Sửa + Thêm mới)
        List<Lesson> finalLessons = lessonRepository.saveAll(lessonsToSave);

        // 7. Trả về kết quả (Góc nhìn Full View = true vì người sửa là Owner)
        return courseMapper.toCourseResponse(updatedCourse, finalLessons, true);
    }

    @Transactional
    public CourseResponse changeCourseStatus(UUID courseId, CourseStatus newStatus) {
        Course course = findCourseOrThrow(courseId);

        // Owner or admin (API-14); an admin change writes an audit row
        User currentUser = currentUser();
        boolean isAdmin = currentUser.getRole() == UserRole.ADMIN;
        if (!isAdmin && !isOwner(course, currentUser)) {
            throw new ApiException(ErrorCode.FORBIDDEN, "You can only change the status of your own courses");
        }

        course.setStatus(newStatus);
        Course updatedCourse = courseRepository.save(course);
        if (isAdmin) {
            adminAuditLogService.writeAuditLog(currentUser, "CHANGE_COURSE_STATUS", "courses", courseId);
        }

        List<Lesson> lessons = lessonRepository.findByCourseIdOrderBySequenceNumberAsc(courseId);
        return courseMapper.toCourseResponse(updatedCourse, lessons, true);
    }

    @Transactional
    public void deleteCourse(UUID courseId) {
        Course course = courseRepository.findById(courseId)
                .orElseThrow(() -> new ApiException(ErrorCode.COURSE_NOT_FOUND, "Course not found"));

        String email = SecurityContextHolder.getContext().getAuthentication().getName();
        User currentUser = userRepository.findByEmail(email)
                .orElseThrow(() -> new ApiException(ErrorCode.USER_NOT_FOUND, "User not found"));

        boolean isAdmin = currentUser.getRole() == UserRole.ADMIN;
        boolean isOwner = course.getInstructor() != null
                && course.getInstructor().getId().equals(currentUser.getId());
        if (!isAdmin && !isOwner) {
            throw new ApiException(ErrorCode.FORBIDDEN, "You can only delete your own courses");
        }

        if (enrolmentRepository.countByCourseId(courseId) > 0) {
            throw new ApiException(ErrorCode.COURSE_HAS_ENROLMENTS,
                    "Course has enrolments and cannot be deleted; hide it instead");
        }

        // Bắt buộc xóa hết bài học trước khi xóa khóa học (vì dính khóa ngoại)
        List<Lesson> lessons = lessonRepository.findByCourseIdOrderBySequenceNumberAsc(courseId);
        if (!lessons.isEmpty()) {
            // Assignments, Q&A or live sessions on a lesson would break a foreign key: refuse instead of a 500
            if (lessonRepository.anyLessonInUse(lessons.stream().map(Lesson::getId).toList())) {
                throw new ApiException(ErrorCode.LESSON_IN_USE,
                        "Course has assignments, Q&A or live sessions and cannot be deleted; hide it instead");
            }
            lessonRepository.deleteAll(lessons);
        }
        courseRepository.delete(course);

        if (isAdmin) {
            adminAuditLogService.writeAuditLog(currentUser, "DELETE_COURSE", "courses", courseId);
        }
    }

    private Course findCourseOrThrow(UUID courseId) {
        return courseRepository.findById(courseId)
                .orElseThrow(() -> new ApiException(ErrorCode.COURSE_NOT_FOUND, "Course not found"));
    }

    private User currentUser() {
        String email = SecurityContextHolder.getContext().getAuthentication().getName();
        return userRepository.findByEmail(email)
                .orElseThrow(() -> new ApiException(ErrorCode.USER_NOT_FOUND, "User not found"));
    }

    private boolean isOwner(Course course, User user) {
        return course.getInstructor() != null && course.getInstructor().getId().equals(user.getId());
    }

    // Used by the assessment module (modules call each other's services, never repositories)
    @Transactional(readOnly = true)
    public Lesson getLessonOrThrow(UUID lessonId) {
        return lessonRepository.findById(lessonId)
                .orElseThrow(() -> new ApiException(ErrorCode.LESSON_NOT_FOUND, "Lesson not found"));
    }

    // True only when the lesson's course belongs to this instructor (was a stub that always returned true)
    @Transactional(readOnly = true)
    public boolean isLessonOwnedByInstructor(UUID lessonId, UUID instructorId) {
        Course course = getLessonOrThrow(lessonId).getCourse();
        return course != null && course.getInstructor() != null
                && course.getInstructor().getId().equals(instructorId);
    }
}