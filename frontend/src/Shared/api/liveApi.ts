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
