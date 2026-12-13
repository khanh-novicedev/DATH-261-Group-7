import { useCallback, useEffect } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Banner } from '@shared/components'
import { useLiveSession } from '../hooks/useLiveSession'
import { AssigningRooms } from './AssigningRooms'
import { BreakoutRoom } from './BreakoutRoom'
import { WaitingRoom } from './WaitingRoom'

export function LiveRoomPage() {
  const { sessionId = '' } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const courseId = params.get('courseId')
  const { session, detail, error } = useLiveSession(sessionId, courseId)
  const query = courseId ? `?courseId=${courseId}` : ''

  const back = () => navigate(courseId ? `/student/courses/${courseId}` : '/student/courses')
  const leave = useCallback(() => navigate(`/student/live/${sessionId}/feedback${query}`), [navigate, sessionId, query])

  useEffect(() => {
    if (session?.status === 'COMPLETED') navigate(`/student/live/${sessionId}/history${query}`, { replace: true })
  }, [session?.status, navigate, sessionId, query])

  if (error && !session) return <Banner tone="danger">{error}</Banner>
  if (!session || !detail) return <p className="p-6 text-sm text-slate-500">Loading session…</p>
  if (session.status === 'SCHEDULED') return <WaitingRoom session={session} onBack={back} />
  if (session.status === 'ONGOING' && !session.myRoomId) return <AssigningRooms session={session} onBack={back} />
  if (session.status === 'ONGOING') return <BreakoutRoom session={session} detail={detail} onLeave={leave} />
  return null
}
