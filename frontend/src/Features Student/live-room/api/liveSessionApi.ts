import {
  getCourse,
  getLiveSessionDetail,
  getLiveSessionHistory,
  type CourseDto,
  type LiveSessionDetailDto,
} from '@shared/api'
import type { UserSummary } from '@shared/types'
import type { LiveSession, NoteColor, SessionHistory } from '../types'

const NOTE_COLORS: NoteColor[] = ['yellow', 'blue', 'green', 'pink']

export const toNoteColor = (color: string) => NOTE_COLORS.find((c) => c === color) ?? 'yellow'

export function toLiveSession(detail: LiveSessionDetailDto, course: CourseDto | null): LiveSession {
  const lesson = course?.lessons?.find((l) => l.id === detail.lessonId)
  return {
    id: detail.id,
    title: lesson?.title ?? 'Live practice',
    courseId: course?.id ?? null,
    courseTitle: course?.title ?? null,
    lessonSequence: lesson?.sequenceNumber ?? null,
    scheduledTime: detail.scheduledTime,
    status: detail.status,
    myRoomId: detail.myRoomId,
  }
}

export async function getSessionHistory(sessionId: string, courseId: string | null): Promise<SessionHistory> {
  const [history, detail, course] = await Promise.all([
    getLiveSessionHistory(sessionId),
    getLiveSessionDetail(sessionId),
    courseId ? getCourse(courseId) : null,
  ])
  const room = history.rooms[0]
  const names = new Map(detail.rooms.flatMap((r) => r.participants).map((p) => [p.userId, p.fullName]))
  const person = (id: string): UserSummary => ({ id, fullName: names.get(id) ?? 'Participant', role: 'LEARNER' })

  return {
    session: toLiveSession(detail, course),
    roomName: room?.name ?? '',
    finalNotes: (room?.notes ?? []).map((n) => ({ ...n, color: toNoteColor(n.color), createdBy: person(n.createdBy) })),
    messages: (room?.messages ?? []).map((m, i) => ({
      id: `${m.sentAt}-${i}`,
      sender: person(m.senderId),
      content: m.content,
      isBroadcast: m.isBroadcast,
      sentAt: m.sentAt,
    })),
    feedbackSent: history.feedbacks.length > 0,
  }
}
