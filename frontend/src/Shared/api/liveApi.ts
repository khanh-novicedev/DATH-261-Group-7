import type { SessionStatus, UUID } from "@shared/types";
import { apiClient, unwrap } from "./client";
import type { PageResponse } from "./types";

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
  sessionStatus?: SessionStatus;
  status?: SessionStatus;
  createdAt?: string;
}

// API-48: GET /api/live/{sessionId}/feedback (Shared -> Instructor / Student)
export async function getSessionFeedbacks(
  sessionId: UUID,
): Promise<SessionFeedbackDto[]> {
  const data = await unwrap<
    PageResponse<SessionFeedbackDto> | SessionFeedbackDto[]
  >(apiClient.get(`/live/${sessionId}/feedback`));
  return Array.isArray(data) ? data : (data?.items ?? []);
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
  websocket: { endpoint: string } | null;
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
  rooms: LiveRoomHistoryDto[];
  feedbacks: { learnerId: UUID; rating: number; comment: string | null }[];
}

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

export function getLiveSessionDetail(
  sessionId: UUID,
): Promise<LiveSessionDetailDto> {
  return unwrap(apiClient.get(`/live-sessions/${sessionId}`));
}

export function getLiveSessionHistory(
  sessionId: UUID,
): Promise<LiveSessionHistoryDto> {
  return unwrap(apiClient.get(`/live-sessions/${sessionId}/history`));
}
