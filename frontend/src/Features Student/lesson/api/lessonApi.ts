import {
  apiClient,
  findCurrentLiveSession,
  findMyCourseProgress,
  getCourse,
  getLessonAssignments,
  unwrap,
  type AssignmentDto,
  type LessonDto,
} from '@shared/api'
import type { LessonAssignment, LessonDetail, LessonProgressUpdate } from '../types'

async function liveSessionRoute(courseId: string, lessonId: string, isEnrolled: boolean): Promise<string | null> {
  if (!isEnrolled) return null
  // Until the backend serves API-43 this call fails; treat that as no open session.
  const session = await findCurrentLiveSession(lessonId).catch(() => undefined)
  return session ? `/student/live/${session.id}?courseId=${courseId}` : null
}

async function lessonRoute(courseId: string, lesson: LessonDto, isEnrolled: boolean) {
  const lessonPage = `/student/courses/${courseId}/lessons/${lesson.id}`
  if (lesson.type !== 'LIVE_PRACTICE') return lessonPage
  return (await liveSessionRoute(courseId, lesson.id, isEnrolled)) ?? lessonPage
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
  const isEnrolled = progress !== undefined
  const [assignments, nextRoute, liveRoute] = await Promise.all([
    isEnrolled ? getLessonAssignments(lesson.id) : [],
    next ? lessonRoute(courseId, next, isEnrolled) : null,
    lesson.type === 'LIVE_PRACTICE' ? liveSessionRoute(courseId, lesson.id, isEnrolled) : null,
  ])
  return {
    id: lesson.id,
    courseId,
    courseTitle: course.title,
    sequenceNumber: lesson.sequenceNumber,
    title: lesson.title,
    type: lesson.type,
    contentUrl: lesson.contentUrl ?? null,
    isEnrolled,
    isCompleted: progress?.lessons.some((p) => p.lessonId === lesson.id && p.isCompleted) ?? false,
    previousLessonId: lessons[index - 1]?.id ?? null,
    nextRoute,
    liveRoute,
    assignments: assignments.map((a) => toLessonAssignment(lesson.id, a)),
  }
}

export function saveLessonProgress(courseId: string, lessonId: string, isCompleted: boolean): Promise<LessonProgressUpdate> {
  return unwrap(apiClient.put(`/courses/${courseId}/progress/lessons/${lessonId}`, { isCompleted }))
}
