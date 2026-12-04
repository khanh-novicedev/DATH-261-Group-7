import { useEffect, useState } from 'react'
import { errorMessage } from '@shared/api'
import { useAuth } from '@shared/context'
import { useAsync } from '@shared/hooks'
import { getAssignment, submitFile } from '../api/assignmentApi'
import type { Submission } from '../types'

export const MAX_FILE_BYTES = 50 * 1024 * 1024
export const ACCEPTED_TYPES = ['.mp4', '.pdf', '.docx']

export function useSubmission(assignmentId: string, lessonId: string | null) {
  const { user } = useAuth()
  const assignment = useAsync(() => getAssignment(assignmentId, lessonId), [assignmentId, lessonId])
  const [submission, setSubmission] = useState<Submission>({ status: 'NOT_SUBMITTED' })
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (assignment.data?.submitted) setSubmission({ status: 'SUBMITTED' })
  }, [assignment.data])

  const deadline = assignment.data?.deadline
  const isLate = deadline ? new Date(deadline).getTime() < Date.now() : false

  function pickFile(f: File | null) {
    setError(null)
    if (!f) return setFile(null)
    const ext = f.name.slice(f.name.lastIndexOf('.')).toLowerCase()
    if (!ACCEPTED_TYPES.includes(ext)) return setError('Only MP4, PDF or DOCX files are accepted.')
    if (f.size > MAX_FILE_BYTES) return setError('File is larger than 50 MB.')
    setFile(f)
  }

  async function submit() {
    if (!file || !user) return
    setSubmitting(true)
    setError(null)
    try {
      setSubmission(await submitFile(assignmentId, user.id, file))
      setFile(null)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  return {
    assignment: assignment.data,
    loading: assignment.loading,
    loadError: assignment.error ? errorMessage(assignment.error) : null,
    submission,
    file,
    error,
    isLate,
    submitting,
    pickFile,
    submit,
  }
}
