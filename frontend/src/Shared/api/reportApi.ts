import type { ReportStatus, UUID } from '@shared/types'
import { apiClient, unwrap } from './client'

export type ReportedEntityType = 'QNA' | 'COURSE'

export interface ReportInput {
  entityType: ReportedEntityType
  entityId: UUID
  reason: string
}

export interface ReportResult {
  id: UUID
  status: ReportStatus
  createdAt: string
}

export function reportContent(input: ReportInput): Promise<ReportResult> {
  return unwrap(apiClient.post('/reports', input))
}
