import type { UserSummary, UUID } from '@shared/types'

export type NoteColor = 'yellow' | 'blue' | 'green' | 'pink'

export interface WhiteboardNote {
  id: UUID
  content: string
  posX: number
  posY: number
  color: NoteColor
  createdBy: UserSummary
}

export interface RoomMessage {
  id: UUID
  sender: UserSummary
  content: string
  isBroadcast: boolean
  sentAt: string
}

export type LiveSessionStatus = 'SCHEDULED' | 'ONGOING' | 'COMPLETED'

export interface LiveSession {
  id: UUID
  title: string
  courseId: UUID | null
  courseTitle: string | null
  lessonSequence: number | null
  scheduledTime: string
  status: LiveSessionStatus
  myRoomId: UUID | null
}

export interface SessionHistory {
  session: LiveSession
  roomName: string
  finalNotes: WhiteboardNote[]
  messages: RoomMessage[]
  feedbackSent: boolean
}
