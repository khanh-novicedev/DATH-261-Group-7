import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { CalendarClock, Check, MessageSquare, StickyNote, Users } from 'lucide-react'
import { Banner, Breadcrumb, Button, Card, CardTitle, IconStat, Textarea } from '@shared/components'
import { useSessionFeedback } from '../hooks/useSessionFeedback'
import { StarRating } from './StarRating'

export function SessionFeedbackPage() {
  const { sessionId = '' } = useParams()
  const [params] = useSearchParams()
  const courseId = params.get('courseId')
  const query = courseId ? `?courseId=${courseId}` : ''
  const navigate = useNavigate()
  const f = useSessionFeedback(sessionId, courseId)
  const s = f.summary

  if (f.loading) return <p className="text-sm text-slate-500">Loading…</p>

  const back = () => navigate(courseId ? `/student/courses/${courseId}` : '/student/courses')

  return (
    <div className="space-y-4">
      <Breadcrumb
        items={[
          s?.courseId && s.courseTitle
            ? { label: s.courseTitle, to: `/student/courses/${s.courseId}` }
            : { label: 'My Courses', to: '/student/courses' },
          { label: 'Live practice' },
        ]}
      />

      <div className="flex items-center gap-3.5">
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-green-100">
          <Check className="h-[22px] w-[22px] text-green-600" strokeWidth={2.5} />
        </span>
        <div>
          <h1 className="text-2xl font-semibold">Live practice has ended</h1>
          <p className="text-sm text-slate-500">Take a minute to share feedback for the instructor.</p>
        </div>
      </div>

      <div className="flex gap-6">
        <Card className="flex flex-1 flex-col gap-5 p-6">
          {f.status === 'sent' ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 py-12 text-center">
              <p className="text-lg font-semibold">Thanks for your feedback!</p>
              <Button onClick={back}>Back to course</Button>
            </div>
          ) : (
            <>
              <div className="space-y-2.5">
                <p className="text-sm font-medium">How would you rate this session?</p>
                <StarRating value={f.rating} onChange={f.setRating} />
              </div>
              <div className="space-y-2">
                <label htmlFor="feedback-comment" className="text-sm font-medium">
                  What did you learn, or what could be better?
                </label>
                <Textarea id="feedback-comment" placeholder="Content" value={f.comment} onChange={(e) => f.setComment(e.target.value)} />
                <p className="text-xs text-slate-500">Only the instructor can see your feedback.</p>
              </div>
              {f.error && <Banner tone="danger">{f.error}</Banner>}
              <div className="mt-auto flex justify-end gap-3">
                <Button variant="outline" onClick={back}>
                  Skip
                </Button>
                <Button disabled={f.rating === 0 || f.status === 'sending'} onClick={f.submit}>
                  Send feedback
                </Button>
              </div>
            </>
          )}
        </Card>

        {s ? (
          <Card className="flex w-[300px] shrink-0 flex-col gap-3.5 p-5">
            <CardTitle>Session summary</CardTitle>
            <IconStat icon={CalendarClock}>{new Date(s.scheduledTime).toLocaleString()}</IconStat>
            <IconStat icon={Users}>
              {s.roomName} · {s.memberCount} members
            </IconStat>
            <IconStat icon={StickyNote}>{s.noteCount} sticky notes</IconStat>
            <IconStat icon={MessageSquare}>{s.messageCount} messages</IconStat>
            <hr className="border-slate-200" />
            <p className="text-sm font-medium">Final whiteboard</p>
            {s.finalWhiteboardUrl ? (
              <img src={s.finalWhiteboardUrl} alt="Final whiteboard" className="h-[130px] w-full rounded-lg border border-slate-200 object-cover" />
            ) : (
              <div className="grid h-[130px] grid-cols-3 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                {['bg-yellow-200', 'bg-sky-200', 'bg-green-200', 'bg-yellow-200', 'bg-sky-200', 'bg-green-200'].map((c, i) => (
                  <span key={i} className={`rounded-[3px] ${c}`} />
                ))}
              </div>
            )}
            <p className="text-xs text-slate-500">Saved to the course's session history.</p>
            <Button variant="outline" fullWidth onClick={() => navigate(`/student/live/${sessionId}/history${query}`)}>
              View session history
            </Button>
          </Card>
        ) : (
          f.summaryError && <Banner tone="danger">{f.summaryError}</Banner>
        )}
      </div>
    </div>
  )
}
