import { findMyCourseProgress, getCourse, getLessonAssignments, type AssignmentDto, type LessonDto } from '@shared/api'
import type { AssignmentType, LessonType } from '@shared/types'
import type { CourseSyllabus, SyllabusItem } from '../types'

const TYPE_LABEL: Record<LessonType, string> = {
  VIDEO: 'Video',
  TEXT: 'Document',
  LIVE_PRACTICE: 'Live practice',
}

const ASSIGNMENT_LABEL: Record<AssignmentType, string> = {
  QUIZ: 'Quiz',
  FILE_SUBMISSION: 'Assignment',
}

function assignmentItem(lesson: LessonDto, assignment: AssignmentDto): SyllabusItem {
  const due = assignment.deadline ? ` · Due ${new Date(assignment.deadline).toLocaleDateString()}` : ''
  return {
    lessonId: lesson.id,
    sequenceNumber: lesson.sequenceNumber,
    title: assignment.title,
    type: lesson.type,
    meta: ASSIGNMENT_LABEL[assignment.type] + due,
    status: assignment.submitted ? 'done' : 'todo',
    assignment: { id: assignment.id, type: assignment.type },
  }
}

export async function getCourseSyllabus(courseId: string): Promise<CourseSyllabus> {
  const [course, progress] = await Promise.all([getCourse(courseId), findMyCourseProgress(courseId)])
  const lessons = (course.lessons ?? []).slice().sort((a, b) => a.sequenceNumber - b.sequenceNumber)
  const completedIds = new Set(progress?.lessons.filter((p) => p.isCompleted).map((p) => p.lessonId))
  const remaining = lessons.filter((l) => !completedIds.has(l.id))
  const currentId = remaining.find((l) => l.id === progress?.lastPositionLessonId)?.id ?? remaining[0]?.id
  const isEnrolled = course.enrolled ?? progress !== undefined
  const assignmentsByLesson = await Promise.all(lessons.map((l) => (isEnrolled ? getLessonAssignments(l.id) : [])))

  return {
    course: { id: course.id, title: course.title, description: course.description ?? '', category: course.category },
    isEnrolled,
    learnerCount: 0,
    forum: { threadCount: 0, unansweredCount: 0 },
    items: lessons.flatMap((l, i) => {
      const lessonItem: SyllabusItem = {
        lessonId: l.id,
        sequenceNumber: l.sequenceNumber,
        title: l.title,
        type: l.type,
        meta: TYPE_LABEL[l.type] ?? 'Lesson',
        status: completedIds.has(l.id) ? 'done' : progress && l.id === currentId ? 'current' : 'todo',
        liveSessionId: l.type === 'LIVE_PRACTICE' ? l.id : undefined,
      }
      return [lessonItem, ...assignmentsByLesson[i].map((a) => assignmentItem(l, a))]
    }),
  }
}
