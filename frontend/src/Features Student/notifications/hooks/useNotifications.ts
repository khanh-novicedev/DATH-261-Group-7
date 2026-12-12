import { useCallback, useEffect, useState } from 'react'
import { errorMessage } from '@shared/api'
import { countUnread, getNotifications, markAllRead, markRead } from '../api/notificationApi'
import type { NotificationItem } from '../types'

const UNREAD_POLL_MS = 60_000

export function useNotifications() {
  const [unread, setUnread] = useState(0)
  const [items, setItems] = useState<NotificationItem[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const refreshUnread = useCallback(() => {
    // A failed poll keeps the last count on the badge; the next poll tries again.
    countUnread()
      .then(setUnread)
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    refreshUnread()
    const timer = setInterval(refreshUnread, UNREAD_POLL_MS)
    return () => clearInterval(timer)
  }, [refreshUnread])

  async function load() {
    setError(null)
    try {
      const page = await getNotifications()
      setItems(page.items)
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  async function read(item: NotificationItem) {
    if (item.isRead) return
    try {
      await markRead(item.id)
      setItems((list) => list?.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)) ?? null)
      setUnread((count) => Math.max(0, count - 1))
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  async function readAll() {
    try {
      await markAllRead()
      setItems((list) => list?.map((n) => ({ ...n, isRead: true })) ?? null)
      setUnread(0)
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  return { unread, items, error, load, read, readAll }
}
