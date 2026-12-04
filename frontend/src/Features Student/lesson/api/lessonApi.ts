import { apiClient, findMyCourseProgress, getCourse, getLessonAssignments, unwrap, type AssignmentDto, type LessonDto } from '@shared/api'
import type { LessonAssignment, LessonDetail, LessonProgressUpdate } from '../types'

function lessonRoute(courseId: string, lesson: LessonDto) {
  if (lesson.type === 'LIVE_PRACTICE') return `/student/live/${lesson.id}`
  return `/student/courses/${courseId}/lessons/${lesson.id}`
}

function toLessonAssignment(lessonId: string, assignment: AssignmentDto): LessonAssignment {
  const page = assignment.type === 'QUIZ' ? 'quiz' : 'assignments'
  return {
    id: assignment.id,
    title: assignment.title,
    type: assignment.type,
    submitted: assignment.submitted ?? false,
    route: `/student/${page}/${assignment.id}?lessonId=${lessonId}`,
  }
}

export async function getLesson(courseId: string, lessonId: string): Promise<LessonDetail> {
  const [course, progress] = await Promise.all([getCourse(courseId), findMyCourseProgress(courseId)])
  const lessons = (course.lessons ?? []).slice().sort((a, b) => a.sequenceNumber - b.sequenceNumber)
  const index = lessons.findIndex((l) => l.id === lessonId)
  if (index === -1) throw new Error('Lesson not found.')

  const lesson = lessons[index]
  const next = lessons[index + 1]
  const assignments = progress ? await getLessonAssignments(lesson.id) : []
  return {
    id: lesson.id,
    courseId,
    courseTitle: course.title,
    sequenceNumber: lesson.sequenceNumber,
    title: lesson.title,
    type: lesson.type,
    contentUrl: lesson.contentUrl ?? null,
    isEnrolled: progress !== undefined,
    isCompleted: progress?.lessons.some((p) => p.lessonId === lesson.id && p.isCompleted) ?? false,
    previousLessonId: lessons[index - 1]?.id ?? null,
    nextRoute: next ? lessonRoute(courseId, next) : null,
    assignments: assignments.map((a) => toLessonAssignment(lesson.id, a)),
  }
}

export function saveLessonProgress(courseId: string, lessonId: string, isCompleted: boolean): Promise<LessonProgressUpdate> {
  return unwrap(apiClient.put(`/courses/${courseId}/progress/lessons/${lessonId}`, { isCompleted }))
}
