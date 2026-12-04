import { apiClient, findLessonAssignment, unwrap } from '@shared/api'
import type { Quiz, QuizAnswers, QuizAttempt, QuizQuestion } from '../types'

export async function getQuiz(assignmentId: string, lessonId: string | null): Promise<Quiz> {
  const [data, assignment] = await Promise.all([
    unwrap<{ questions: QuizQuestion[] } | QuizQuestion[]>(apiClient.get(`/assignments/${assignmentId}/questions`)),
    lessonId ? findLessonAssignment(lessonId, assignmentId) : undefined,
  ])
  return {
    id: assignmentId,
    title: assignment?.title ?? 'Quiz',
    deadline: assignment?.deadline ?? null,
    passScore: assignment?.passScore ?? null,
    submitted: assignment?.submitted ?? false,
    questions: Array.isArray(data) ? data : data.questions,
  }
}

export function submitQuiz(quiz: Quiz, userId: string, answers: QuizAnswers): Promise<QuizAttempt> {
  const body = {
    answers: quiz.questions.map((q) => ({ questionId: q.id, selectedOptionIds: answers[q.id] ? [answers[q.id]] : [] })),
  }
  return unwrap(apiClient.post(`/assignments/${quiz.id}/attempts`, body, { params: { userId } }))
}
