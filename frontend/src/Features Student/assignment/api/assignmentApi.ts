import { apiClient, findLessonAssignment, unwrap } from '@shared/api'
import type { FileAssignment, Submission } from '../types'

interface SubmissionResult {
  score: number | null
  submittedAt: string
  fileUrl: string | null
  feedback: string | null
  gradedAt: string | null
}

const fileNameOf = (url: string) => decodeURIComponent(url.slice(url.lastIndexOf('/') + 1))

function toSubmission(result: SubmissionResult): Submission {
  return {
    status: result.gradedAt ? 'GRADED' : 'SUBMITTED',
    fileName: result.fileUrl ? fileNameOf(result.fileUrl) : undefined,
    fileUrl: result.fileUrl ?? undefined,
    submittedAt: result.submittedAt,
    score: result.score ?? undefined,
    feedback: result.feedback ?? undefined,
  }
}

export async function getAssignment(assignmentId: string, lessonId: string | null): Promise<FileAssignment> {
  const [assignment, results] = await Promise.all([
    lessonId ? findLessonAssignment(lessonId, assignmentId) : undefined,
    unwrap<{ items: SubmissionResult[] }>(apiClient.get(`/assignments/${assignmentId}/results`)),
  ])
  if (!assignment) throw new Error('Open this assignment from the course syllabus.')
  const [latest] = results.items
  return {
    id: assignment.id,
    title: assignment.title,
    instructions: assignment.instructions ?? null,
    deadline: assignment.deadline,
    latestSubmission: latest ? toSubmission(latest) : null,
  }
}

export async function submitFile(assignmentId: string, file: File): Promise<Submission> {
  const form = new FormData()
  form.append('file', file)
  // apiClient sends JSON by default, and axios would then turn the FormData into JSON.
  const created = await unwrap<{ fileUrl: string; submittedAt: string }>(
    apiClient.post(`/assignments/${assignmentId}/submissions`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  )
  return { status: 'SUBMITTED', fileName: file.name, fileUrl: created.fileUrl, submittedAt: created.submittedAt }
}
