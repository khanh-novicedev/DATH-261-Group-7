import { useCallback, useState } from 'react'
import { errorMessage } from '@shared/api'
import { useAuth } from '@shared/context'
import { useAsync } from '@shared/hooks'
import { getQuiz, submitQuiz } from '../api/quizApi'
import type { QuizAnswers, QuizAttempt } from '../types'

export function useQuizAttempt(assignmentId: string, lessonId: string | null) {
  const { user } = useAuth()
  const { data: quiz, loading, error: loadError } = useAsync(() => getQuiz(assignmentId, lessonId), [assignmentId, lessonId])
  const [started, setStarted] = useState(false)
  const [index, setIndex] = useState(0)
  const [answers, setAnswers] = useState<QuizAnswers>({})
  const [attempt, setAttempt] = useState<QuizAttempt | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const total = quiz?.questions.length ?? 0

  const submit = useCallback(async () => {
    if (!quiz || !user || submitting) return
    setSubmitting(true)
    setSubmitError(null)
    try {
      setAttempt(await submitQuiz(quiz, user.id, answers))
    } catch (error) {
      setSubmitError(errorMessage(error))
    } finally {
      setSubmitting(false)
    }
  }, [answers, quiz, user, submitting])

  let phase: 'intro' | 'running' | 'done' | 'taken' = started ? 'running' : 'intro'
  if (quiz?.submitted) phase = 'taken'
  if (attempt) phase = 'done'

  return {
    quiz,
    loading,
    loadError: loadError ? errorMessage(loadError) : null,
    phase,
    start: () => setStarted(true),
    index,
    total,
    question: quiz?.questions[index],
    answers,
    unanswered: total - Object.keys(answers).length,
    goTo: (i: number) => setIndex(Math.max(0, Math.min(total - 1, i))),
    choose: (questionId: string, optionId: string) => setAnswers((a) => ({ ...a, [questionId]: optionId })),
    submit,
    submitting,
    submitError,
    attempt,
  }
}
