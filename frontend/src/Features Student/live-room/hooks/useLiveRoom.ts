import { useCallback, useEffect, useRef, useState } from 'react'
import { createStompClient, type LiveSessionDetailDto, type StompClient } from '@shared/api'
import { useAuth } from '@shared/context'
import type { UserSummary } from '@shared/types'
import { toNoteColor } from '../api/liveSessionApi'
import type { NoteColor, RoomMessage, WhiteboardNote } from '../types'

interface ChatEvent {
  id: string
  senderId: string
  senderName: string
  content: string
  isBroadcast: boolean
  sentAt: string
}

interface NoteEvent {
  action: 'CREATE' | 'UPDATE' | 'DELETE'
  note: { id: string; content?: string; posX?: number; posY?: number; color?: string; createdBy?: string }
  by: string
}

interface PendingSend {
  destination: string
  body: unknown
}

const RECONNECT_MS = 2000

const fill = (template: string, roomId: string, sessionId: string) =>
  template.replace('{roomId}', roomId).replace('{sessionId}', sessionId)

const toWire = (note: WhiteboardNote) => ({
  id: note.id,
  content: note.content,
  posX: note.posX,
  posY: note.posY,
  color: note.color,
})

export function useLiveRoom(detail: LiveSessionDetailDto) {
  const { user } = useAuth()
  const myId = user?.id ?? ''
  const room = detail.rooms.find((r) => r.id === detail.myRoomId)
  const socket = detail.websocket
  const [notes, setNotes] = useState<WhiteboardNote[]>([])
  const [messages, setMessages] = useState<RoomMessage[]>([])
  const [color, setColor] = useState<NoteColor>('yellow')
  const [connected, setConnected] = useState(false)
  const [pending, setPending] = useState(0)
  const [socketError, setSocketError] = useState<string | null>(null)
  const clientRef = useRef<StompClient | null>(null)
  const queue = useRef<PendingSend[]>([])

  // API-44 is polled every few seconds and returns new objects each time. The socket
  // effect keys on these strings; keying on detail would reconnect on every poll.
  const roomId = room?.id ?? null
  const endpoint = socket?.endpoint ?? null
  const chatTopic = socket && roomId ? fill(socket.subscribe.chat, roomId, detail.id) : null
  const notesTopic = socket && roomId ? fill(socket.subscribe.notes, roomId, detail.id) : null
  const errorQueue = socket?.subscribe.errors ?? null
  const chatSend = socket && roomId ? fill(socket.send.chat, roomId, detail.id) : null
  const notesSend = socket && roomId ? fill(socket.send.notes, roomId, detail.id) : null

  const names = useRef(new Map<string, string>())
  names.current = new Map(room?.participants.map((p) => [p.userId, p.fullName]))
  const person = useCallback(
    (id: string): UserSummary => ({ id, fullName: names.current.get(id) ?? 'Participant', role: 'LEARNER' }),
    [],
  )

  const flush = useCallback(() => {
    const client = clientRef.current
    if (!client?.isConnected()) return
    for (const item of queue.current.splice(0)) client.publish(item.destination, item.body)
    setPending(0)
  }, [])

  // Sends made while the socket is down are queued and flushed on reconnect, so a
  // dropped connection loses no notes or messages.
  const send = useCallback((destination: string | null, body: unknown) => {
    if (!destination) return
    const client = clientRef.current
    if (client?.isConnected()) {
      client.publish(destination, body)
      return
    }
    queue.current.push({ destination, body })
    setPending(queue.current.length)
  }, [])

  useEffect(() => {
    if (!endpoint || !chatTopic || !notesTopic || !errorQueue) return
    let active = true
    let retry: ReturnType<typeof setTimeout> | undefined

    const reconnectLater = () => {
      if (!active || retry) return
      retry = setTimeout(() => {
        retry = undefined
        client.connect()
      }, RECONNECT_MS)
    }

    const client = createStompClient(endpoint, {
      onConnect: () => {
        setConnected(true)
        setSocketError(null)
        flush()
      },
      onDisconnect: () => {
        setConnected(false)
        reconnectLater()
      },
      onError: (message) => {
        setSocketError(message)
        reconnectLater()
      },
    })

    client.subscribe(errorQueue, (body) => setSocketError((JSON.parse(body) as { message: string }).message))
    client.subscribe(chatTopic, (body) => {
      const event = JSON.parse(body) as ChatEvent
      const message: RoomMessage = {
        id: event.id,
        sender: { id: event.senderId, fullName: event.senderName, role: 'LEARNER' },
        content: event.content,
        isBroadcast: event.isBroadcast,
        sentAt: event.sentAt,
      }
      setMessages((list) => [...list, message])
    })
    client.subscribe(notesTopic, (body) => {
      const event = JSON.parse(body) as NoteEvent
      if (event.action === 'DELETE') {
        setNotes((list) => list.filter((n) => n.id !== event.note.id))
        return
      }
      // Our own edits are already on screen. Applying their echo while a note is
      // being dragged would pull it back to an older position for a moment.
      if (event.by === myId) return
      const note: WhiteboardNote = {
        id: event.note.id,
        content: event.note.content ?? '',
        posX: event.note.posX ?? 0,
        posY: event.note.posY ?? 0,
        color: toNoteColor(event.note.color ?? ''),
        createdBy: person(event.note.createdBy ?? event.by),
      }
      setNotes((list) => (list.some((n) => n.id === note.id) ? list.map((n) => (n.id === note.id ? note : n)) : [...list, note]))
    })

    clientRef.current = client
    client.connect()
    return () => {
      active = false
      clearTimeout(retry)
      client.disconnect()
      clientRef.current = null
    }
  }, [endpoint, chatTopic, notesTopic, errorQueue, myId, flush, person])

  const addNote = () => {
    const note: WhiteboardNote = {
      id: crypto.randomUUID(),
      content: 'Content',
      posX: 24 + (notes.length % 3) * 200,
      posY: 48 + Math.floor(notes.length / 3) * 144,
      color,
      createdBy: person(myId),
    }
    setNotes((list) => [...list, note])
    send(notesSend, { action: 'CREATE', note: toWire(note) })
  }

  const updateNote = (id: string, patch: Partial<WhiteboardNote>) => {
    const current = notes.find((n) => n.id === id)
    if (!current) return
    const next = { ...current, ...patch }
    setNotes((list) => list.map((n) => (n.id === id ? next : n)))
    send(notesSend, { action: 'UPDATE', note: toWire(next) })
  }

  const sendMessage = (content: string) => {
    if (content.trim()) send(chatSend, { content: content.trim() })
  }

  return {
    room,
    hasSocket: Boolean(socket),
    notes,
    messages: messages.filter((m) => !m.isBroadcast),
    broadcast: [...messages].reverse().find((m) => m.isBroadcast),
    color,
    setColor,
    addNote,
    updateNote,
    sendMessage,
    currentUserId: myId,
    socketError,
    sync: { state: !connected ? 'offline' : pending > 0 ? 'syncing' : 'synced', pending, online: connected } as const,
  }
}
