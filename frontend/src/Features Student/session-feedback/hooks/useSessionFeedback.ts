import { useEffect, useState } from 'react'
import { errorMessage } from '@shared/api'
import { useAsync } from '@shared/hooks'
import { getSessionSummary, sendFeedback } from '../api/feedbackApi'

export function useSessionFeedback(sessionId: string, courseId: string | null) {
  const summary = useAsync(() => getSessionSummary(sessionId, courseId), [sessionId, courseId])
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent'>('idle')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (summary.data?.feedbackSent) setStatus('sent')
  }, [summary.data])

  async function submit() {
    setStatus('sending')
    setError(null)
    try {
      await sendFeedback(sessionId, { rating, comment: comment.trim() })
      setStatus('sent')
    } catch (err) {
      setError(errorMessage(err))
      setStatus('idle')
    }
  }

  return {
    summary: summary.data,
    loading: summary.loading,
    summaryError: summary.error ? errorMessage(summary.error) : null,
    rating,
    setRating,
    comment,
    setComment,
    status,
    error,
    submit,
  }
}
