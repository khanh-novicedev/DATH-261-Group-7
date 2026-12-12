import type { UUID } from '@shared/types'

export interface SessionFeedbackInput {
  rating: number
  comment: string
}

export interface SessionSummary {
  courseId: UUID | null
  courseTitle: string | null
  lessonSequence: number | null
  roomName: string
  memberCount: number
  scheduledTime: string
  noteCount: number
  messageCount: number
  finalWhiteboardUrl: string | null
  feedbackSent: boolean
}
