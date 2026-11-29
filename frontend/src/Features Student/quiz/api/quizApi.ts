import { apiClient, unwrap } from '@shared/api'
import type { Quiz, QuizAnswers, QuizAttempt, QuizQuestion } from '../types'

interface QuizQuestionsResponse {
  assignmentId: string
  title: string
  deadline: string | null
  questions: QuizQuestion[]
}

export async function getQuiz(assignmentId: string): Promise<Quiz> {
  const data = await unwrap<QuizQuestionsResponse | QuizQuestion[]>(apiClient.get(`/assignments/${assignmentId}/questions`))
  if (Array.isArray(data)) return { id: assignmentId, title: 'Quiz', deadline: null, questions: data }
  return { id: data.assignmentId, title: data.title, deadline: data.deadline, questions: data.questions }
}

export function submitQuiz(quiz: Quiz, userId: string, answers: QuizAnswers): Promise<QuizAttempt> {
  const body = {
    answers: quiz.questions.map((q) => ({ questionId: q.id, selectedOptionIds: answers[q.id] ? [answers[q.id]] : [] })),
  }
  return unwrap(apiClient.post(`/assignments/${quiz.id}/attempts`, body, { params: { userId } }))
}
