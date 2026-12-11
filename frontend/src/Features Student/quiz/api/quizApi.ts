import { apiClient, findLessonAssignment, unwrap } from '@shared/api'
import type { Quiz, QuizAnswers, QuizAttempt, QuizQuestion } from '../types'

interface QuizResults {
  passScore: number | null
  items: { score: number; maxScore: number; submittedAt: string }[]
}

function latestAttempt(results: QuizResults): QuizAttempt | null {
  const [latest] = results.items
  if (!latest) return null
  return {
    totalScore: latest.score,
    maxScore: latest.maxScore,
    passed: results.passScore === null || latest.score >= results.passScore,
    attemptedAt: latest.submittedAt,
  }
}

export async function getQuiz(assignmentId: string, lessonId: string | null): Promise<Quiz> {
  const [data, assignment, results] = await Promise.all([
    unwrap<{ questions: QuizQuestion[] } | QuizQuestion[]>(apiClient.get(`/assignments/${assignmentId}/questions`)),
    lessonId ? findLessonAssignment(lessonId, assignmentId) : undefined,
    unwrap<QuizResults>(apiClient.get(`/assignments/${assignmentId}/results`)),
  ])
  return {
    id: assignmentId,
    title: assignment?.title ?? 'Quiz',
    deadline: assignment?.deadline ?? null,
    passScore: assignment?.passScore ?? null,
    questions: Array.isArray(data) ? data : data.questions,
    previousAttempt: latestAttempt(results),
  }
}

export function submitQuiz(quiz: Quiz, answers: QuizAnswers): Promise<QuizAttempt> {
  // The backend rejects an empty answers list, so every question is sent, unanswered ones with no option.
  const body = {
    answers: quiz.questions.map((q) => ({ questionId: q.id, selectedOptionIds: answers[q.id] ? [answers[q.id]] : [] })),
  }
  return unwrap(apiClient.post(`/assignments/${quiz.id}/attempts`, body))
}
