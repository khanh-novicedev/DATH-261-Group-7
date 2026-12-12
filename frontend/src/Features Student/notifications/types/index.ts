import type { UUID } from '@shared/types'

export type NotificationType = 'NEW_CONTENT' | 'DEADLINE' | 'SYSTEM'

export interface NotificationItem {
  id: UUID
  type: NotificationType
  content: string
  isRead: boolean
  createdAt: string
}
