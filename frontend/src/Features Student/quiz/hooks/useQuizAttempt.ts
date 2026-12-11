import { useCallback, useState } from 'react'
import { errorMessage } from '@shared/api'
import { useAsync } from '@shared/hooks'
import { getQuiz, submitQuiz } from '../api/quizApi'
import type { QuizAnswers, QuizAttempt } from '../types'

export function useQuizAttempt(assignmentId: string, lessonId: string | null) {
  const { data: quiz, loading, error: loadError } = useAsync(() => getQuiz(assignmentId, lessonId), [assignmentId, lessonId])
  const [started, setStarted] = useState(false)
  const [index, setIndex] = useState(0)
  const [answers, setAnswers] = useState<QuizAnswers>({})
  const [attempt, setAttempt] = useState<QuizAttempt | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const total = quiz?.questions.length ?? 0

  const submit = useCallback(async () => {
    if (!quiz || submitting) return
    setSubmitting(true)
    setSubmitError(null)
    try {
      setAttempt(await submitQuiz(quiz, answers))
    } catch (error) {
      setSubmitError(errorMessage(error))
    } finally {
      setSubmitting(false)
    }
  }, [answers, quiz, submitting])

  const finishedAttempt = attempt ?? quiz?.previousAttempt ?? null
  let phase: 'intro' | 'running' | 'done' = started ? 'running' : 'intro'
  if (finishedAttempt) phase = 'done'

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
    attempt: finishedAttempt,
  }
}
