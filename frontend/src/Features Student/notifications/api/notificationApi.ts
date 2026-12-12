import { apiClient, unwrap, type PageResponse } from '@shared/api'
import type { NotificationItem } from '../types'

const LIST_SIZE = 10

export function getNotifications(): Promise<PageResponse<NotificationItem>> {
  return unwrap(apiClient.get('/notifications', { params: { size: LIST_SIZE } }))
}

export async function countUnread(): Promise<number> {
  // The badge only needs totalElements, so one item per page is enough.
  const page = await unwrap<PageResponse<NotificationItem>>(apiClient.get('/notifications', { params: { unread: true, size: 1 } }))
  return page.totalElements
}

export function markRead(notificationId: string): Promise<void> {
  return unwrap(apiClient.put(`/notifications/${notificationId}/read`))
}

export function markAllRead(): Promise<void> {
  return unwrap(apiClient.put('/notifications/read-all'))
}
