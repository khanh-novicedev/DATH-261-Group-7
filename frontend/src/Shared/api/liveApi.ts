import type { SessionStatus, UUID } from "@shared/types";
import { apiClient, unwrap } from "./client";

export type ParticipationLevel = "LOW" | "MEDIUM" | "HIGH";

export interface SessionFeedbackDto {
  id: UUID;
  sessionId: UUID;
  learnerId: UUID;
  learnerName?: string;
  instructorId: UUID;
  rating: number | null;
  participation?: ParticipationLevel | null;
  comment: string | null;
  createdAt: string;
}

export interface LiveSessionSummaryDto {
  id: UUID;
  lessonId: UUID;
  hostId: UUID;
  scheduledTime: string;
  status?: SessionStatus;
  sessionStatus?: SessionStatus;
  createdAt?: string;
}

export interface LiveParticipantDto {
  userId: UUID;
  fullName: string;
}

export interface LiveRoomDto {
  id: UUID;
  name: string;
  participants: LiveParticipantDto[];
}

export interface LiveSessionDetailDto {
  id: UUID;
  lessonId: UUID;
  status: SessionStatus;
  scheduledTime: string;
  rooms: LiveRoomDto[];
  myRoomId: UUID | null;
  websocket: LiveSocketDto | null;
}

export interface LiveSocketDto {
  endpoint: string;
  subscribe: { chat: string; notes: string; status: string; errors: string };
  send: { chat: string; notes: string; broadcast: string | null };
}

export interface LiveNoteDto {
  id: UUID;
  content: string;
  posX: number;
  posY: number;
  color: string;
  createdBy: UUID;
}

export interface LiveMessageDto {
  senderId: UUID;
  content: string;
  isBroadcast: boolean;
  sentAt: string;
}

export interface LiveRoomHistoryDto {
  id: UUID;
  name: string;
  finalWhiteboardUrl: string | null;
  notes: LiveNoteDto[];
  messages: LiveMessageDto[];
}

export interface LiveSessionHistoryDto {
  session?: LiveSessionSummaryDto;
  rooms: LiveRoomHistoryDto[];
  feedbacks: { learnerId: UUID; rating: number; comment: string | null }[];
}

export interface SaveWhiteboardRoomResultDto {
  roomId: UUID;
  finalWhiteboardUrl: string | null;
  noteCount: number;
}

// API-43: GET /api/lessons/{lessonId}/live-sessions
export function getLessonLiveSessions(
  lessonId: UUID,
): Promise<LiveSessionSummaryDto[]> {
  return unwrap(apiClient.get(`/lessons/${lessonId}/live-sessions`));
}

const sessionStatus = (s: LiveSessionSummaryDto) => s.status ?? s.sessionStatus;
const scheduledAt = (s: LiveSessionSummaryDto) =>
  new Date(s.scheduledTime).getTime();

export async function findCurrentLiveSession(
  lessonId: UUID,
): Promise<LiveSessionSummaryDto | undefined> {
  const sessions = await getLessonLiveSessions(lessonId);
  const byStatus = (status: SessionStatus) =>
    sessions.filter((s) => sessionStatus(s) === status);
  return (
    byStatus("ONGOING")[0] ??
    byStatus("SCHEDULED").sort((a, b) => scheduledAt(a) - scheduledAt(b))[0] ??
    byStatus("COMPLETED").sort((a, b) => scheduledAt(b) - scheduledAt(a))[0]
  );
}

// API-44: GET /api/live-sessions/{sessionId}
export function getLiveSessionDetail(
  sessionId: UUID,
): Promise<LiveSessionDetailDto> {
  return unwrap(apiClient.get(`/live-sessions/${sessionId}`));
}

// API-45: PATCH /api/live-sessions/{sessionId}/status
export function updateLiveSessionStatus(
  sessionId: UUID,
  status: SessionStatus,
): Promise<{ id: UUID; status: SessionStatus }> {
  return unwrap(
    apiClient.patch(`/live-sessions/${sessionId}/status`, { status }),
  );
}

// API-46: POST /api/live-sessions/{sessionId}/whiteboard/save
export function saveSessionWhiteboards(
  sessionId: UUID,
): Promise<{ rooms: SaveWhiteboardRoomResultDto[] }> {
  return unwrap(apiClient.post(`/live-sessions/${sessionId}/whiteboard/save`));
}

// API-48: GET /api/live-sessions/{sessionId}/history
export function getLiveSessionHistory(
  sessionId: UUID,
): Promise<LiveSessionHistoryDto> {
  return unwrap(apiClient.get(`/live-sessions/${sessionId}/history`));
}

// Feedback lấy từ API-48 (/live-sessions/{sessionId}/history -> feedbacks)
export async function getSessionFeedbacks(
  sessionId: UUID,
): Promise<SessionFeedbackDto[]> {
  const history = await getLiveSessionHistory(sessionId);
  return (history.feedbacks ?? []).map((f, idx) => ({
    id: `${sessionId}-${f.learnerId}-${idx}`,
    sessionId,
    learnerId: f.learnerId,
    instructorId: history.session?.hostId ?? "",
    rating: f.rating,
    comment: f.comment,
    createdAt: history.session?.scheduledTime ?? new Date().toISOString(),
  }));
}

// API-50: GET /api/live-sessions/{sessionId}/rooms/{roomId}/state
export interface LiveRoomStateMessageDto {
  id: UUID;
  roomId: UUID;
  senderId: UUID;
  senderName: string;
  content: string;
  isBroadcast: boolean;
  sentAt: string;
}

export interface LiveRoomStateDto {
  roomId: UUID;
  status: SessionStatus;
  notes: LiveNoteDto[];
  messages: LiveRoomStateMessageDto[];
}

export function getLiveRoomState(
  sessionId: UUID,
  roomId: UUID,
): Promise<LiveRoomStateDto> {
  return unwrap(
    apiClient.get(`/live-sessions/${sessionId}/rooms/${roomId}/state`),
  );
}
