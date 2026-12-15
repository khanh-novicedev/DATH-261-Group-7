package com.class2life.repository.enrolment;

import com.class2life.entity.enrolment.CompletionStatus;
import com.class2life.entity.enrolment.Enrolment;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface EnrolmentRepository extends JpaRepository<Enrolment, UUID> {
    boolean existsByUserIdAndCourseId(UUID userId, UUID courseId);
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<Enrolment> findForUpdateByUserIdAndCourseId(UUID userId, UUID courseId);

    Optional<Enrolment> findByUserIdAndCourseId(UUID userId, UUID courseId);
    // API-21: one page of a learner's enrolments, newest first; course fetched in the same query
    @EntityGraph(attributePaths = "course")
    Page<Enrolment> findByUserIdOrderByEnrolledAtDesc(UUID userId, Pageable pageable);

    // The syllabus can grow after a learner completes the original set of lessons.
    String IS_COMPLETE = """
            exists (select l.id from Lesson l where l.course = e.course)
            and not exists (select l.id from Lesson l where l.course = e.course
                and not exists (select p.id from LessonProgress p
                    where p.enrolment = e and p.lesson = l and p.isCompleted = true))
            """;

    @EntityGraph(attributePaths = "course")
    @Query("select e from Enrolment e where e.user.id = :userId and (case when " + IS_COMPLETE +
            " then true else false end) = :completed order by e.enrolledAt desc")
    Page<Enrolment> findByCompletion(UUID userId, boolean completed, Pageable pageable);

    @Modifying
    @Query("update Enrolment e set e.completionStatus = :status where e.completionStatus <> :status " +
            "and (case when " + IS_COMPLETE + " then true else false end) = :completed")
    int reconcileCompletion(CompletionStatus status, boolean completed);

    List<Enrolment> findByCourseId(UUID courseId);

    // API-51: a course's learners by name; user fetched in the same query
    @EntityGraph(attributePaths = "user")
    List<Enrolment> findByCourseIdOrderByUserFullNameAsc(UUID courseId);

    // API-24 batch counts: one row per course -> [courseId, count]
    @Query("select e.course.id, count(e) from Enrolment e where e.course.id in :courseIds group by e.course.id")
    List<Object[]> countByCourseIds(@Param("courseIds") Collection<UUID> courseIds);

    @Query("select e.course.id, count(e) from Enrolment e where e.course.id in :courseIds and " +
            IS_COMPLETE + " group by e.course.id")
    List<Object[]> countCompletedByCourseIds(@Param("courseIds") Collection<UUID> courseIds);
    long countByCourseId(UUID courseId);
}
