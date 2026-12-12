import { apiClient, getCourse, getLiveSessionDetail, getLiveSessionHistory, unwrap } from '@shared/api'
import type { SessionFeedbackInput, SessionSummary } from '../types'

export async function getSessionSummary(sessionId: string, courseId: string | null): Promise<SessionSummary> {
  const [history, detail, course] = await Promise.all([
    getLiveSessionHistory(sessionId),
    getLiveSessionDetail(sessionId),
    courseId ? getCourse(courseId) : null,
  ])
  const room = history.rooms[0]
  const myRoom = detail.rooms.find((r) => r.id === detail.myRoomId)
  const lesson = course?.lessons?.find((l) => l.id === detail.lessonId)
  return {
    courseId: course?.id ?? null,
    courseTitle: course?.title ?? null,
    lessonSequence: lesson?.sequenceNumber ?? null,
    roomName: room?.name ?? '',
    memberCount: myRoom?.participants.length ?? 0,
    scheduledTime: detail.scheduledTime,
    noteCount: room?.notes.length ?? 0,
    messageCount: room?.messages.filter((m) => !m.isBroadcast).length ?? 0,
    finalWhiteboardUrl: room?.finalWhiteboardUrl ?? null,
    feedbackSent: history.feedbacks.length > 0,
  }
}

export function sendFeedback(sessionId: string, input: SessionFeedbackInput): Promise<void> {
  return unwrap(apiClient.post(`/live-sessions/${sessionId}/feedbacks`, input))
}
