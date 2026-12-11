import { useEffect, useRef, useState } from 'react'
import { Bell } from 'lucide-react'
import { cn } from '@shared/utils'
import { useNotifications } from '../hooks/useNotifications'

export function NotificationBell() {
  const n = useNotifications()
  const [open, setOpen] = useState(false)
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onClick = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [open])

  function toggle() {
    if (!open) void n.load()
    setOpen((value) => !value)
  }

  return (
    <div ref={panelRef} className="relative">
      <button
        type="button"
        aria-label={n.unread > 0 ? `Notifications, ${n.unread} unread` : 'Notifications'}
        aria-expanded={open}
        onClick={toggle}
        className="relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-white/80 hover:text-slate-900"
      >
        <Bell className="h-4.5 w-4.5" />
        {n.unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold text-white">
            {n.unread > 99 ? '99+' : n.unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 rounded-xl border border-slate-200 bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <p className="text-sm font-semibold text-slate-900">Notifications</p>
            <button
              type="button"
              disabled={n.unread === 0}
              onClick={() => void n.readAll()}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 disabled:cursor-default disabled:text-slate-300"
            >
              Mark all as read
            </button>
          </div>
          {n.error && <p className="px-4 py-3 text-sm text-red-600">{n.error}</p>}
          {!n.items && !n.error && <p className="px-4 py-3 text-sm text-slate-500">Loading…</p>}
          {n.items?.length === 0 && <p className="px-4 py-3 text-sm text-slate-500">No notifications yet.</p>}
          {n.items && n.items.length > 0 && (
            <ul className="max-h-96 overflow-y-auto py-1">
              {n.items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => void n.read(item)}
                    className="flex w-full gap-2.5 px-4 py-2.5 text-left hover:bg-slate-50"
                  >
                    <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', item.isRead ? 'bg-transparent' : 'bg-blue-500')} />
                    <span className="space-y-0.5">
                      <span className={cn('block text-sm', item.isRead ? 'text-slate-600' : 'font-medium text-slate-900')}>
                        {item.content}
                      </span>
                      <span className="block text-xs text-slate-500">{new Date(item.createdAt).toLocaleString()}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
