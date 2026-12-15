package com.class2life.repository.interaction;

import com.class2life.entity.interaction.Notification;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;

import java.time.LocalDateTime;
import java.util.UUID;

// Read committed course/assessment data without changing the source modules.
// A stable UUID per recipient and event makes overlapping scans safe, including after a restart.
// PostgreSQL's md5 is used only for deterministic IDs, never for passwords or tokens.
public interface NotificationEventRepository extends Repository<Notification, UUID> {
    @Modifying
    @Query(value = """
            with content as (
                select l.course_id, l.created_at, concat('lesson:', l.id) as event_id,
                       concat('New lesson: ', l.title) as message
                from lessons l where l.created_at between :since and :now
                union all
                select l.course_id, a.created_at, concat('assignment:', a.id),
                       concat('New assignment: ', a.title)
                from assignments a join lessons l on a.lesson_id = l.id
                where a.created_at between :since and :now
            )
            insert into notifications (id, user_id, type, content, created_at)
            select cast(md5(concat(e.user_id, ':', x.event_id)) as uuid),
                   e.user_id, 'NEW_CONTENT', concat(x.message, ' (', c.title, ')'), x.created_at
            from content x
            join courses c on c.id = x.course_id and c.status = 'PUBLISHED'
            join enrolments e on e.course_id = c.id and e.enrolled_at < x.created_at
            join app_users u on u.id = e.user_id and u.status = 'ACTIVE'
            on conflict (id) do nothing
            """, nativeQuery = true)
    int notifyNewContent(LocalDateTime since, LocalDateTime now);

    @Modifying
    @Query(value = """
            insert into notifications (id, user_id, type, content, created_at)
            select cast(md5(concat('deadline:', e.user_id, ':', a.id, ':', a.deadline)) as uuid),
                   e.user_id, 'DEADLINE',
                   concat(a.title, ' (', c.title, ') is due ', to_char(a.deadline, 'YYYY-MM-DD HH24:MI')), :now
            from assignments a
            join lessons l on a.lesson_id = l.id
            join courses c on c.id = l.course_id and c.status = 'PUBLISHED'
            join enrolments e on e.course_id = c.id
            join app_users u on u.id = e.user_id and u.status = 'ACTIVE'
            where a.deadline > :now and a.deadline <= :until
              and not exists (select 1 from submissions s where s.assignment_id = a.id and s.user_id = e.user_id)
              and not exists (select 1 from quiz_attempts q where q.assignment_id = a.id and q.user_id = e.user_id)
            on conflict (id) do nothing
            """, nativeQuery = true)
    int notifyDeadlines(LocalDateTime now, LocalDateTime until);

    @Modifying
    @Query(value = """
            with results as (
                select s.user_id, s.assignment_id, s.graded_at as at_time,
                       concat('grade:', s.id, ':', s.graded_at) as event_id
                from submissions s where s.graded_at between :since and :now and s.score is not null
                union all
                select q.user_id, q.assignment_id, q.attempted_at, concat('quiz:', q.id)
                from quiz_attempts q where q.attempted_at between :since and :now and q.total_score is not null
            )
            insert into notifications (id, user_id, type, content, created_at)
            select cast(md5(concat(r.user_id, ':', r.event_id)) as uuid), r.user_id, 'SYSTEM',
                   concat('Your result for ', a.title, ' is available.'), r.at_time
            from results r
            join assignments a on a.id = r.assignment_id
            join lessons l on l.id = a.lesson_id
            join courses c on c.id = l.course_id and c.status = 'PUBLISHED'
            join enrolments e on e.course_id = c.id and e.user_id = r.user_id and e.enrolled_at <= r.at_time
            join app_users u on u.id = r.user_id and u.status = 'ACTIVE'
            on conflict (id) do nothing
            """, nativeQuery = true)
    int notifyResults(LocalDateTime since, LocalDateTime now);
}
