import { apiClient, unwrap } from '@shared/api'
import { mockResponse } from '@shared/utils'
import type { FileAssignment, Submission } from '../types'

export function getAssignment(id: string): Promise<FileAssignment> {
  return mockResponse({
    id,
    title: 'Assignment title',
    instructions: 'Content',
    gradingCriteria: 'Grading criteria',
    deadline: new Date(Date.now() + (id === 'a-overdue' ? -2 : 9) * 24 * 3_600_000).toISOString(),
    courseId: 'c-1',
    courseTitle: 'Course title',
    lessonSequence: 6,
  })
}

export function getMySubmission(id: string): Promise<Submission> {
  if (id === 'a-graded') {
    return mockResponse({
      status: 'GRADED' as const,
      fileName: 'file-name.pdf',
      submittedAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
      score: 8,
      feedback: 'Feedback',
    })
  }
  return mockResponse({ status: 'NOT_SUBMITTED' as const })
}

interface SubmissionResponse {
  fileUrl: string
  submittedAt: string
}

export async function submitFile(assignmentId: string, userId: string, file: File): Promise<Submission> {
  const form = new FormData()
  form.append('file', file)
  const created = await unwrap<SubmissionResponse>(
    apiClient.post(`/assignments/${assignmentId}/submissions`, form, {
      params: { userId },
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  )
  return { status: 'SUBMITTED', fileName: file.name, fileUrl: created.fileUrl, submittedAt: created.submittedAt }
}
