import { apiClient, unwrap, type LiveSessionSummaryDto } from "@shared/api";
import type { SessionStatus, UUID } from "@shared/types";

export interface LiveBreakoutRoomInput {
  name: string;
  learnerIds: string[];
}

export interface CreateLiveSessionPayload {
  lessonId: string;
  scheduledTime: string; // ISO-8601 format: YYYY-MM-DDTHH:mm:ss
  rooms?: LiveBreakoutRoomInput[];
}

export type TeacherLiveSessionDto = LiveSessionSummaryDto;

export interface UpdateLiveSessionStatusPayload {
  status: SessionStatus; // "ONGOING" | "COMPLETED"
}

export interface BroadcastLiveMessagePayload {
  content: string;
}

export interface BroadcastLiveMessageResponse {
  id?: UUID;
  sessionId?: UUID;
  roomId?: UUID;
  senderId?: UUID;
  senderName?: string;
  content: string;
  isBroadcast?: boolean;
  sentAt?: string;
}

// API-42: POST /api/live
export function createLiveSessionApi(
  payload: CreateLiveSessionPayload,
): Promise<TeacherLiveSessionDto> {
  return unwrap(apiClient.post("/live", payload));
}

// API-45: PATCH /api/live/{sessionId}/status
export function updateLiveSessionStatusApi(
  sessionId: UUID,
  payload: UpdateLiveSessionStatusPayload,
): Promise<TeacherLiveSessionDto> {
  return unwrap(apiClient.patch(`/live/${sessionId}/status`, payload));
}

// API-46: POST /api/live/{sessionId}/broadcast
export function broadcastLiveMessageApi(
  sessionId: UUID,
  payload: BroadcastLiveMessagePayload,
): Promise<BroadcastLiveMessageResponse> {
  return unwrap(
    apiClient.post(`/live/${sessionId}/broadcast`, {
      content: payload.content.trim(),
    }),
  );
}
