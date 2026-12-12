package com.class2life.repository.course;

import com.class2life.entity.course.Lesson;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.Collection;
import java.util.UUID;
import java.util.List;

public interface LessonRepository extends JpaRepository<Lesson, UUID> {
    int countByCourseId(UUID courseId);

    // Batch count for API-21: one row per course -> [courseId, lessonCount]
    @Query("select l.course.id, count(l) from Lesson l where l.course.id in :courseIds group by l.course.id")
    List<Object[]> countByCourseIds(@Param("courseIds") Collection<UUID> courseIds);
    List<Lesson> findByCourseIdOrderBySequenceNumberAsc(UUID courseId);

    // True when any of these lessons is referenced by another table (deleting it would break a foreign key).
    // Never call with an empty collection.
    @Query(value = """
            SELECT (EXISTS (SELECT 1 FROM lesson_progress WHERE lesson_id IN (:lessonIds))
                 OR EXISTS (SELECT 1 FROM assignments WHERE lesson_id IN (:lessonIds))
                 OR EXISTS (SELECT 1 FROM lesson_qna WHERE lesson_id IN (:lessonIds))
                 OR EXISTS (SELECT 1 FROM live_sessions WHERE lesson_id IN (:lessonIds))
                 OR EXISTS (SELECT 1 FROM enrolments WHERE last_position_lesson_id IN (:lessonIds)))
            """, nativeQuery = true)
    boolean anyLessonInUse(@Param("lessonIds") Collection<UUID> lessonIds);
}