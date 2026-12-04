import type { UUID } from '@shared/types'

export interface FileAssignment {
  id: UUID
  title: string
  instructions: string | null
  deadline: string | null
  submitted: boolean
}

export type SubmissionStatus = 'NOT_SUBMITTED' | 'SUBMITTED' | 'GRADED'

export interface Submission {
  status: SubmissionStatus
  fileName?: string
  fileUrl?: string
  submittedAt?: string
  score?: number
  feedback?: string
}
