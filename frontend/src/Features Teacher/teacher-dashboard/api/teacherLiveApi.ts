import {
  apiClient,
  saveSessionWhiteboards,
  unwrap,
  updateLiveSessionStatus,
  type LiveSessionSummaryDto,
  type SaveWhiteboardRoomResultDto,
} from "@shared/api";
import type { SessionStatus, UUID } from "@shared/types";

export interface LiveBreakoutRoomInput {
  name: string;
  learnerIds: string[];
}

export interface CreateLiveSessionPayload {
  lessonId: string;
  scheduledTime: string; // YYYY-MM-DDTHH:mm:ss
  rooms: LiveBreakoutRoomInput[];
}

export type TeacherLiveSessionDto = LiveSessionSummaryDto;

export interface UpdateLiveSessionStatusPayload {
  status: SessionStatus; // "ONGOING" | "COMPLETED"
}

export interface CourseLearnerDto {
  learnerId: UUID;
  fullName: string;
  email: string;
  completionStatus: "IN_PROGRESS" | "COMPLETED";
  enrolledAt: string;
}

// API-51: GET /api/courses/{courseId}/learners (course owner or admin)
export function getCourseLearnersApi(courseId: UUID): Promise<CourseLearnerDto[]> {
  return unwrap(apiClient.get(`/courses/${courseId}/learners`));
}

// API-42: POST /api/live
export function createLiveSessionApi(
  payload: CreateLiveSessionPayload,
): Promise<TeacherLiveSessionDto> {
  return unwrap(apiClient.post("/live", payload));
}

// API-45: PATCH /api/live-sessions/{sessionId}/status
// Response chỉ trả về { id, status }; caller sẽ gọi lại API-44 để lấy dữ liệu phòng đầy đủ.
export function updateLiveSessionStatusApi(
  sessionId: UUID,
  payload: UpdateLiveSessionStatusPayload,
): Promise<{ id: UUID; status: SessionStatus }> {
  return updateLiveSessionStatus(sessionId, payload.status);
}

// API-46: POST /api/live-sessions/{sessionId}/whiteboard/save
export function saveLiveSessionWhiteboardsApi(
  sessionId: UUID,
): Promise<{ rooms: SaveWhiteboardRoomResultDto[] }> {
  return saveSessionWhiteboards(sessionId);
}
