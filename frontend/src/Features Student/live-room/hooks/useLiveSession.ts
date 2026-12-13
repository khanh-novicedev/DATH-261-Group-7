import { useEffect, useState } from 'react'
import { errorMessage, getCourse, getLiveSessionDetail, type LiveSessionDetailDto } from '@shared/api'
import { useAsync } from '@shared/hooks'
import { toLiveSession } from '../api/liveSessionApi'

const POLL_MS = 3000

export function useLiveSession(sessionId: string, courseId: string | null) {
  const course = useAsync(() => (courseId ? getCourse(courseId) : Promise.resolve(null)), [courseId])
  const [detail, setDetail] = useState<LiveSessionDetailDto | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    const load = () =>
      getLiveSessionDetail(sessionId)
        .then((d) => {
          if (!active) return
          setDetail(d)
          setError(null)
        })
        .catch((e) => active && setError(errorMessage(e)))
    void load()
    const timer = setInterval(load, POLL_MS)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [sessionId])

  return { session: detail ? toLiveSession(detail, course.data ?? null) : null, detail, error }
}
