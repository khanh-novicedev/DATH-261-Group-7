import { useNavigate } from 'react-router-dom'
import { Play, Users } from 'lucide-react'
import { Button } from '@shared/components'
import type { LessonDetail } from '../types'

export function LessonMedia({ lesson }: { lesson: LessonDetail }) {
  const navigate = useNavigate()
  const { liveRoute } = lesson

  if (lesson.type === 'LIVE_PRACTICE') {
    return (
      <div className="flex flex-col items-center gap-3 px-6 text-center">
        <Users className="h-8 w-8 text-slate-300" />
        <p className="text-base font-semibold text-white">Live practice</p>
        {liveRoute ? (
          <Button onClick={() => navigate(liveRoute)}>Join live practice</Button>
        ) : (
          <p className="text-sm text-slate-300">The instructor has not opened a session for this lesson yet.</p>
        )}
      </div>
    )
  }

  if (lesson.type === 'VIDEO' && lesson.contentUrl) {
    return <video src={lesson.contentUrl} controls className="h-full w-full" />
  }

  return (
    <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white">
      <Play className="h-5 w-5 fill-slate-900 text-slate-900" />
    </span>
  )
}
