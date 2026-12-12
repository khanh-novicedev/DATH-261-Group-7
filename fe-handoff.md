# Backend handoff for the FE merge (2026-12-12)

Everything in `APIList.md` now exists in the backend. Full request/response shapes are in `APIList.md`; this note lists what is **new or changed** since your last merge.

## 1. New live-classroom REST endpoints

| API | Method + path | Who | Notes |
|---|---|---|---|
| API-42 | POST `/api/live` | Teacher, Admin | unchanged; every new session gets a "Main" room |
| API-43 | GET `/api/lessons/{lessonId}/live-sessions?status=` | Student (enrolled), Teacher (owner), Admin | list of `{id, scheduledTime, status, hostId}`, earliest first |
| API-44 | GET `/api/live-sessions/{sessionId}` | host or a participant | session, `rooms`, your `myRoomId` (null for the host), and a `websocket` object with every STOMP destination |
| API-45 | PATCH `/api/live-sessions/{sessionId}/status` | host | body `{status}`; only SCHEDULED → ONGOING → COMPLETED (else 409 `INVALID_STATUS_TRANSITION`). Pushes `{sessionId, status}` to `/topic/session/{sessionId}/status`. COMPLETED auto-saves every whiteboard |
| API-46 | POST `/api/live-sessions/{sessionId}/whiteboard/save` | host | after COMPLETED only (else 409 `SESSION_NOT_COMPLETED`); safe to call twice |
| API-47 | POST `/api/live-sessions/{sessionId}/feedbacks` | Student who took part | body `{rating 1–5, comment?}`, 201; once per session (409 `FEEDBACK_ALREADY_SUBMITTED`); after COMPLETED only |
| API-48 | GET `/api/live-sessions/{sessionId}/history` | host or a participant | rooms with saved notes + chat, and feedback. Students get only their own room and their own feedback |

## 2. WebSocket (STOMP) — breaking changes

- Endpoint: `ws://<host>:8080/ws`, plain WebSocket, no SockJS.
- **CONNECT now requires** the STOMP header `Authorization: Bearer <accessToken>`. Missing/invalid → ERROR frame `UNAUTHORIZED`; expired → `TOKEN_EXPIRED` (refresh via API-03, reconnect).
- **Removed:** `/app/session/{sessionId}/chat` and `/topic/session/{sessionId}/chat`.
- Chat is now **per room**:
  - send `/app/room/{roomId}/chat` with `{content}`
  - subscribe `/topic/room/{roomId}/chat` → `{id, roomId, senderId, senderName, content, isBroadcast, sentAt}`
- Host broadcast: send `/app/session/{sessionId}/broadcast` → arrives in **every** room's chat with `isBroadcast: true`. The host may use every room (subscribe to each room's topic to see all chats).
- Whiteboard notes: send `/app/room/{roomId}/notes` with `{action: CREATE|UPDATE|DELETE, note: {id, content, posX, posY, color}}` — the client creates the note `id` (UUID). Subscribe `/topic/room/{roomId}/notes` → `{action, note (+createdBy), by}`. Only while the session is ONGOING. A DELETE echo carries only `note.id`.
- Status: subscribe `/topic/session/{sessionId}/status`.
- **Subscribe to `/user/queue/errors` right after CONNECT.** Handler errors arrive there as `{success: false, message, errorCode}` (e.g. `VALIDATION_ERROR`, `ROOM_NOT_FOUND`, `SESSION_NOT_ONGOING`, `NOTE_NOT_FOUND`, `NOTE_ALREADY_EXISTS`).
- Subscribing or sending to a room you are not in → ERROR frame `NOT_IN_ROOM` and the server closes the connection.
- Get room ids, `myRoomId` and all destination templates from API-44's `websocket` object; replace `{roomId}` / `{sessionId}`.

## 3. Assessment — behaviour changes you may hit

- Taking a quiz (POST `/api/assignments/{id}/attempts`) and submitting a file (POST `/api/assignments/{id}/submissions`) now return **403 `NOT_ENROLLED`** if the learner is not enrolled in the course.
- GET `/api/assignments/{id}/questions`, GET `/api/assignments/{id}/results` and GET `/api/assignments/{id}/attempts` are **learner-only** now (instructors/admins get 403).
- File submissions accept only the same file types as POST `/api/files` (below); anything else → 400 `INVALID_FILE`.

## 4. Files

- POST `/api/files` (multipart, field `file`) → `{fileUrl, fileName, size}`. Max 10 MB. Allowed: PDF, MP4/WebM, PPT(X), DOC(X), JPEG/PNG/GIF/WebP. `fileUrl` is a public link.

## Local setup reminder

- Use `127.0.0.1:8080` rather than `localhost:8080` if requests hang on Windows.
- Seed logins: see the team's seed-credentials note (admin / learner / instructor).
