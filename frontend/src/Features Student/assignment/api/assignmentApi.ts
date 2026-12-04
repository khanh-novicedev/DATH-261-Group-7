import { apiClient, findLessonAssignment, unwrap } from '@shared/api'
import type { FileAssignment, Submission } from '../types'

export async function getAssignment(assignmentId: string, lessonId: string | null): Promise<FileAssignment> {
  const assignment = lessonId ? await findLessonAssignment(lessonId, assignmentId) : undefined
  if (!assignment) throw new Error('Open this assignment from the course syllabus.')
  return {
    id: assignment.id,
    title: assignment.title,
    instructions: assignment.instructions ?? null,
    deadline: assignment.deadline,
    submitted: assignment.submitted ?? false,
  }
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
