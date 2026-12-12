import type { AssignmentType, CompletionStatus, LessonType, UUID } from '@shared/types'

export interface LessonDetail {
  id: UUID
  courseId: UUID
  courseTitle: string
  sequenceNumber: number
  title: string
  type: LessonType
  contentUrl: string | null
  isEnrolled: boolean
  isCompleted: boolean
  previousLessonId: UUID | null
  nextRoute: string | null
  liveRoute: string | null
  assignments: LessonAssignment[]
}

export interface LessonAssignment {
  id: UUID
  title: string
  type: AssignmentType
  submitted: boolean
  route: string
}

export interface LessonProgressUpdate {
  completionStatus: CompletionStatus
  completedLessons: number
  totalLessons: number
  progressPercent: number
  lastPositionLessonId: UUID | null
}
