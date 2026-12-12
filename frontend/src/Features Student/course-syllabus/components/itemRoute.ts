import type { SyllabusItem } from '../types'

export function itemRoute(courseId: string, item: SyllabusItem) {
  if (item.assignment?.type === 'QUIZ') return `/student/quiz/${item.assignment.id}?lessonId=${item.lessonId}`
  if (item.assignment?.type === 'FILE_SUBMISSION') return `/student/assignments/${item.assignment.id}?lessonId=${item.lessonId}`
  if (item.liveSessionId) return `/student/live/${item.liveSessionId}?courseId=${courseId}`
  return `/student/courses/${courseId}/lessons/${item.lessonId}`
}
