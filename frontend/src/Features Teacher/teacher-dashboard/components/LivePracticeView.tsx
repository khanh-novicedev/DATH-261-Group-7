import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  createStompClient,
  errorMessage,
  getLessonLiveSessions,
  getLiveRoomState,
  getLiveSessionDetail,
  getLiveSessionHistory,
  type LiveNoteDto,
  type LiveSessionDetailDto,
  type LiveSessionHistoryDto,
  type LiveSessionSummaryDto,
  type StompClient,
} from "@shared/api";
import { useAuth } from "@shared/context";
import type { SessionStatus } from "@shared/types";
import { ChevronRightIcon } from "./Icons";
import {
  createLiveSessionApi,
  getCourseLearnersApi,
  saveLiveSessionWhiteboardsApi,
  updateLiveSessionStatusApi,
  type CourseLearnerDto,
  type TeacherLiveSessionDto,
} from "../api/teacherLiveApi";
import type { Course, Lesson } from "../types/course";

interface StickyNoteItem {
  id: string;
  content: string;
  posX: number;
  posY: number;
  color: string;
  createdBy: string;
}

interface ChatMessage {
  id: string;
  roomId: string;
  author: string;
  text: string;
  time: string;
  isBroadcast?: boolean;
}

interface DraftRoomInput {
  id: string;
  name: string;
  learnerIdsText: string;
}

interface LivePracticeViewProps {
  course: Course;
  lesson: Lesson;
  onBack: () => void;
  onGoToCourses: () => void;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const NOTE_PALETTE: { hex: string; label: string }[] = [
  { hex: "#FFE066", label: "Yellow" },
  { hex: "#BAE6FD", label: "Blue" },
  { hex: "#BBF7D0", label: "Green" },
  { hex: "#FBCFE8", label: "Pink" },
];

const LEGACY_COLOR_MAP: Record<string, string> = {
  yellow: "#FFE066",
  blue: "#BAE6FD",
  green: "#BBF7D0",
  pink: "#FBCFE8",
};

function resolveNoteColor(color?: string): string {
  if (!color) return "#FFE066";
  if (color.startsWith("#")) return color;
  return LEGACY_COLOR_MAP[color.toLowerCase()] ?? "#FFE066";
}

function defaultScheduledLocal(): string {
  const nextHour = new Date(Date.now() + 3_600_000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${nextHour.getFullYear()}-${pad(nextHour.getMonth() + 1)}-${pad(
    nextHour.getDate(),
  )}T${pad(nextHour.getHours())}:${pad(nextHour.getMinutes())}`;
}

function getSummaryStatus(s: LiveSessionSummaryDto): SessionStatus {
  return s.status ?? s.sessionStatus ?? "SCHEDULED";
}

function pickCurrentSession(
  sessions: LiveSessionSummaryDto[],
): LiveSessionSummaryDto | undefined {
  const byStatus = (status: SessionStatus) =>
    sessions.filter((s) => getSummaryStatus(s) === status);
  const timeOf = (s: LiveSessionSummaryDto) =>
    new Date(s.scheduledTime).getTime();

  return (
    byStatus("ONGOING")[0] ??
    byStatus("SCHEDULED").sort((a, b) => timeOf(a) - timeOf(b))[0] ??
    byStatus("COMPLETED").sort((a, b) => timeOf(b) - timeOf(a))[0]
  );
}

function parseLearnerUuids(raw: string): {
  valid: string[];
  invalid: string[];
} {
  const tokens = raw
    .split(/[\s,;]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  const valid: string[] = [];
  const invalid: string[] = [];
  for (const token of tokens) {
    if (UUID_REGEX.test(token)) {
      valid.push(token);
    } else {
      invalid.push(token);
    }
  }
  return { valid, invalid };
}

export function LivePracticeView({
  course,
  lesson,
  onBack,
  onGoToCourses,
}: LivePracticeViewProps) {
  const { user } = useAuth();
  const teacherName = user?.fullName ?? "Instructor";

  // Dữ liệu tách biệt hoàn toàn theo từng phòng (Room A ≠ Room B)
  const [activeRoomId, setActiveRoomId] = useState<string>("");
  const [roomChats, setRoomChats] = useState<Record<string, ChatMessage[]>>({});
  const [roomNotes, setRoomNotes] = useState<Record<string, StickyNoteItem[]>>(
    {},
  );
  const [unreadByRoom, setUnreadByRoom] = useState<Record<string, number>>({});
  const [selectedNoteColor, setSelectedNoteColor] = useState<string>("#FFE066");
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  const [draft, setDraft] = useState("");
  const [chatOpen, setChatOpen] = useState(true);
  const [wsConnected, setWsConnected] = useState(false);

  // API-42: Form tạo buổi live + chia nhóm
  const [scheduledTime, setScheduledTime] = useState(
    lesson.openAt ? lesson.openAt.slice(0, 16) : defaultScheduledLocal(),
  );
  const [bulkLearnerIdsText, setBulkLearnerIdsText] = useState("");
  // API-51: enrolled learners, so the teacher never has to look up IDs
  const [courseLearners, setCourseLearners] = useState<CourseLearnerDto[]>([]);
  const [isLoadingLearners, setIsLoadingLearners] = useState(false);
  const [draftRooms, setDraftRooms] = useState<DraftRoomInput[]>([
    { id: "draft-1", name: "Group 1", learnerIdsText: "" },
    { id: "draft-2", name: "Group 2", learnerIdsText: "" },
  ]);
  const [createdSession, setCreatedSession] =
    useState<TeacherLiveSessionDto | null>(null);
  const [isCreatingSession, setIsCreatingSession] = useState(false);
  const [sessionError, setSessionError] = useState("");

  // API-43 & API-44
  const [lessonSessions, setLessonSessions] = useState<LiveSessionSummaryDto[]>(
    [],
  );
  const [sessionDetail, setSessionDetail] =
    useState<LiveSessionDetailDto | null>(null);
  const [isLoadingSessionData, setIsLoadingSessionData] = useState(false);

  // API-45 & API-46
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [isSavingWhiteboards, setIsSavingWhiteboards] = useState(false);

  // Broadcast qua STOMP /app/session/{sessionId}/broadcast
  const [broadcastDraft, setBroadcastDraft] = useState("");
  const [latestBroadcast, setLatestBroadcast] = useState<{
    sender: string;
    content: string;
    time: string;
  } | null>(null);
  const [broadcastNotice, setBroadcastNotice] = useState("");

  // API-48: Lịch sử buổi học & feedbacks
  const [sessionHistory, setSessionHistory] =
    useState<LiveSessionHistoryDto | null>(null);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  const stompRef = useRef<StompClient | null>(null);
  const activeRoomIdRef = useRef<string>("");
  const dragPreviewRef = useRef<{
    noteId: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    currX: number;
    currY: number;
  } | null>(null);
  const [, setDragTick] = useState(0);

  const activeSessionId = createdSession?.id ?? "";
  const sessionStatus: SessionStatus =
    sessionDetail?.status ??
    createdSession?.status ??
    createdSession?.sessionStatus ??
    "SCHEDULED";

  const isBoardInteractive = sessionStatus === "ONGOING" && wsConnected;

  const rooms = useMemo(() => sessionDetail?.rooms ?? [], [sessionDetail]);
  const currentRoom =
    rooms.find((r) => r.id === activeRoomId) ?? rooms[0] ?? null;
  const resolvedRoomId = currentRoom?.id ?? "";

  useEffect(() => {
    activeRoomIdRef.current = resolvedRoomId;
    if (resolvedRoomId) {
      setUnreadByRoom((prev) =>
        prev[resolvedRoomId] ? { ...prev, [resolvedRoomId]: 0 } : prev,
      );
    }
  }, [resolvedRoomId]);

  const participantNameMap = useMemo(() => {
    const map = new Map<string, string>();
    if (user?.id) map.set(user.id, `${user.fullName} (Host)`);
    for (const r of rooms) {
      for (const p of r.participants) {
        map.set(p.userId, p.fullName);
      }
    }
    return map;
  }, [rooms, user]);

  useEffect(() => {
    if (rooms.length > 0 && !rooms.some((r) => r.id === activeRoomId)) {
      setActiveRoomId(rooms[0].id);
    }
  }, [rooms, activeRoomId]);

  // API-48: Tải lịch sử buổi học (bảng từng phòng, MinIO JSON URL, chat log, feedbacks)
  const handleLoadHistory = useCallback(
    async (sessionId = activeSessionId) => {
      if (!sessionId) return;
      setIsLoadingHistory(true);
      try {
        const history = await getLiveSessionHistory(sessionId);
        setSessionHistory(history);
      } catch (err: unknown) {
        setSessionError(errorMessage(err));
      } finally {
        setIsLoadingHistory(false);
      }
    },
    [activeSessionId],
  );

  // API-44: Tải chi tiết session, danh sách phòng, myRoomId, websocket.endpoint
  const loadSessionDetail = useCallback(
    async (sessionId: string) => {
      if (!UUID_REGEX.test(sessionId)) return;
      try {
        const detail = await getLiveSessionDetail(sessionId);
        setSessionDetail(detail);
        setCreatedSession((prev) =>
          prev && prev.id === detail.id
            ? {
                ...prev,
                status: detail.status,
                sessionStatus: detail.status,
                scheduledTime: detail.scheduledTime,
              }
            : prev,
        );
        if (detail.status === "COMPLETED") {
          void handleLoadHistory(sessionId);
        }
      } catch (err: unknown) {
        setSessionError(errorMessage(err));
      }
    },
    [handleLoadHistory],
  );

  // API-43: Tải danh sách buổi live của bài học
  const loadLessonSessions = useCallback(
    async (preferredSessionId?: string) => {
      if (!UUID_REGEX.test(lesson.id)) return;
      setSessionError("");
      setIsLoadingSessionData(true);

      try {
        const list = await getLessonLiveSessions(lesson.id);
        setLessonSessions(list);

        const target =
          (preferredSessionId
            ? list.find((s) => s.id === preferredSessionId)
            : undefined) ?? pickCurrentSession(list);

        if (target) {
          setCreatedSession(target);
          await loadSessionDetail(target.id);
        } else {
          setCreatedSession(null);
          setSessionDetail(null);
        }
      } catch (err: unknown) {
        setSessionError(errorMessage(err));
      } finally {
        setIsLoadingSessionData(false);
      }
    },
    [lesson.id, loadSessionDetail],
  );

  useEffect(() => {
    void loadLessonSessions();
  }, [loadLessonSessions]);

  // Kết nối STOMP WebSocket theo đúng hợp đồng backend (Mục 4)
  useEffect(() => {
    const wsEndpoint = sessionDetail?.websocket?.endpoint;
    if (
      !activeSessionId ||
      !wsEndpoint ||
      (sessionStatus !== "SCHEDULED" && sessionStatus !== "ONGOING")
    ) {
      stompRef.current?.disconnect();
      stompRef.current = null;
      setWsConnected(false);
      return;
    }

    let active = true;
    let buffering = false;
    let buffer: Array<() => void> = [];

    const handle = (apply: () => void) => {
      if (buffering) {
        buffer.push(apply);
      } else {
        apply();
      }
    };

    const loadAllRoomStates = async () => {
      if (!active || rooms.length === 0) return;
      buffering = true;
      buffer = [];
      try {
        const states = await Promise.all(
          rooms.map((r) => getLiveRoomState(activeSessionId, r.id)),
        );
        if (!active) return;

        setRoomNotes((prev) => {
          const next = { ...prev };
          for (const st of states) {
            next[st.roomId] = (st.notes ?? []).map((n) => ({
              id: n.id,
              content: n.content ?? "",
              posX: n.posX ?? 24,
              posY: n.posY ?? 24,
              color: resolveNoteColor(n.color),
              createdBy:
                participantNameMap.get(n.createdBy ?? "") ?? "Participant",
            }));
          }
          return next;
        });

        setRoomChats((prev) => {
          const next = { ...prev };
          for (const st of states) {
            next[st.roomId] = (st.messages ?? []).map((msg) => ({
              id: msg.id,
              roomId: st.roomId,
              author: msg.isBroadcast
                ? `${msg.senderName ?? teacherName} (Broadcast)`
                : (msg.senderName ??
                  participantNameMap.get(msg.senderId ?? "") ??
                  "Participant"),
              text: msg.content ?? "",
              time: new Date(msg.sentAt ?? Date.now()).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              }),
              isBroadcast: Boolean(msg.isBroadcast),
            }));
          }
          return next;
        });
      } catch (err: unknown) {
        if (active) setSessionError(errorMessage(err));
      } finally {
        buffering = false;
        buffer.forEach((apply) => apply());
        buffer = [];
      }
    };

    const client = createStompClient(wsEndpoint, {
      onConnect: () => {
        setWsConnected(true);
        void loadAllRoomStates();
      },
      onDisconnect: () => {
        setWsConnected(false);
      },
      onError: (msg) => {
        setSessionError(`WebSocket error: ${msg}`);
      },
    });
    stompRef.current = client;

    // 1. Bắt buộc subscribe /user/queue/errors ngay khi kết nối
    const errorSub = client.subscribe("/user/queue/errors", (body) => {
      try {
        const errPayload = JSON.parse(body) as {
          message?: string;
          errorCode?: string;
        };
        const code = errPayload.errorCode ? `[${errPayload.errorCode}] ` : "";
        setSessionError(
          `${code}${errPayload.message ?? "WebSocket operation failed."}`,
        );
      } catch {
        setSessionError(body || "WebSocket error from server.");
      }
    });

    // 2. Subscribe trạng thái buổi học: /topic/session/{sessionId}/status
    const statusSub = client.subscribe(
      `/topic/session/${activeSessionId}/status`,
      (body) => {
        try {
          const parsed = JSON.parse(body) as {
            sessionId?: string;
            status?: SessionStatus;
          };
          if (parsed.status) {
            void loadSessionDetail(activeSessionId);
          }
        } catch {
          // ignore malformed frame
        }
      },
    );

    // 3. Subscribe tách biệt cho TỪNG breakout room (/topic/room/{roomId}/chat & /notes)
    const roomSubs = rooms.flatMap((room) => [
      client.subscribe(`/topic/room/${room.id}/chat`, (body) => {
        try {
          const msg = JSON.parse(body) as {
            id?: string;
            roomId?: string;
            senderId?: string;
            senderName?: string;
            content?: string;
            isBroadcast?: boolean;
            sentAt?: string;
          };
          const msgId =
            msg.id ?? `${room.id}-${msg.sentAt ?? Date.now()}-${msg.content}`;
          const timeLabel = new Date(
            msg.sentAt ?? Date.now(),
          ).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          });
          const isBroadcast = Boolean(msg.isBroadcast);

          if (isBroadcast) {
            setLatestBroadcast({
              sender: msg.senderName ?? teacherName,
              content: msg.content ?? "",
              time: timeLabel,
            });
          }

          const formatted: ChatMessage = {
            id: msgId,
            roomId: room.id,
            author: isBroadcast
              ? `${msg.senderName ?? teacherName} (Broadcast)`
              : (msg.senderName ??
                participantNameMap.get(msg.senderId ?? "") ??
                "Participant"),
            text: msg.content ?? "",
            time: timeLabel,
            isBroadcast,
          };

          handle(() => {
            setRoomChats((prev) => {
              const list = prev[room.id] ?? [];
              if (list.some((m) => m.id === formatted.id)) return prev;
              return { ...prev, [room.id]: [...list, formatted] };
            });

            if (!isBroadcast && activeRoomIdRef.current !== room.id) {
              setUnreadByRoom((prev) => ({
                ...prev,
                [room.id]: (prev[room.id] ?? 0) + 1,
              }));
            }
          });
        } catch {
          // ignore malformed frame
        }
      }),

      client.subscribe(`/topic/room/${room.id}/notes`, (body) => {
        try {
          // Cập nhật bảng theo event nhận về từ server để mọi máy luôn đồng nhất
          const evt = JSON.parse(body) as {
            action?: "CREATE" | "UPDATE" | "DELETE";
            note?: Partial<LiveNoteDto> & { id?: string };
            by?: string;
          };
          const notePayload = evt.note;
          const noteId = notePayload?.id;
          if (!noteId) return;

          handle(() => {
            setRoomNotes((prev) => {
              const existing = prev[room.id] ?? [];
              if (evt.action === "DELETE") {
                return {
                  ...prev,
                  [room.id]: existing.filter((n) => n.id !== noteId),
                };
              }

              const idx = existing.findIndex((n) => n.id === noteId);
              const authorId = notePayload.createdBy ?? evt.by ?? "";
              const nextNote: StickyNoteItem = {
                id: noteId,
                content: notePayload.content ?? existing[idx]?.content ?? "",
                posX: notePayload.posX ?? existing[idx]?.posX ?? 24,
                posY: notePayload.posY ?? existing[idx]?.posY ?? 24,
                color: resolveNoteColor(
                  notePayload.color ?? existing[idx]?.color,
                ),
                createdBy:
                  participantNameMap.get(authorId) ??
                  existing[idx]?.createdBy ??
                  "Participant",
              };

              if (idx >= 0) {
                const updated = [...existing];
                updated[idx] = nextNote;
                return { ...prev, [room.id]: updated };
              }
              return { ...prev, [room.id]: [...existing, nextNote] };
            });
          });
        } catch {
          // ignore malformed frame
        }
      }),
    ]);

    client.connect();

    return () => {
      active = false;
      errorSub.unsubscribe();
      statusSub.unsubscribe();
      roomSubs.forEach((s) => s.unsubscribe());
      client.disconnect();
      stompRef.current = null;
      setWsConnected(false);
    };
  }, [
    activeSessionId,
    sessionStatus,
    sessionDetail?.websocket?.endpoint,
    rooms,
    loadSessionDetail,
    participantNameMap,
    teacherName,
  ]);

  useEffect(() => {
    if (!activeSessionId || sessionStatus !== "COMPLETED" || rooms.length === 0)
      return;
    let active = true;
    void Promise.all(rooms.map((r) => getLiveRoomState(activeSessionId, r.id)))
      .then((states) => {
        if (!active) return;
        setRoomNotes((prev) => {
          const next = { ...prev };
          for (const st of states) {
            next[st.roomId] = (st.notes ?? []).map((n) => ({
              id: n.id,
              content: n.content ?? "",
              posX: n.posX ?? 24,
              posY: n.posY ?? 24,
              color: resolveNoteColor(n.color),
              createdBy:
                participantNameMap.get(n.createdBy ?? "") ?? "Participant",
            }));
          }
          return next;
        });
        setRoomChats((prev) => {
          const next = { ...prev };
          for (const st of states) {
            next[st.roomId] = (st.messages ?? []).map((msg) => ({
              id: msg.id,
              roomId: st.roomId,
              author: msg.isBroadcast
                ? `${msg.senderName ?? teacherName} (Broadcast)`
                : (msg.senderName ??
                  participantNameMap.get(msg.senderId ?? "") ??
                  "Participant"),
              text: msg.content ?? "",
              time: new Date(msg.sentAt ?? Date.now()).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              }),
              isBroadcast: Boolean(msg.isBroadcast),
            }));
          }
          return next;
        });
      })
      .catch((err: unknown) => {
        if (active) setSessionError(errorMessage(err));
      });
    return () => {
      active = false;
    };
  }, [activeSessionId, sessionStatus, rooms, participantNameMap, teacherName]);

  const handleSelectExistingSession = async (sessionId: string) => {
    const selected = lessonSessions.find((s) => s.id === sessionId) ?? null;
    setCreatedSession(selected);
    setSessionDetail(null);
    setSessionHistory(null);
    setRoomChats({});
    setRoomNotes({});
    setUnreadByRoom({});
    setBroadcastNotice("");
    setLatestBroadcast(null);

    if (selected) {
      setIsLoadingSessionData(true);
      await loadSessionDetail(selected.id);
      setIsLoadingSessionData(false);
    }
  };

  const handleAddDraftRoom = () => {
    setDraftRooms((prev) => [
      ...prev,
      {
        id: `draft-${Date.now()}-${prev.length}`,
        name: `Group ${prev.length + 1}`,
        learnerIdsText: "",
      },
    ]);
  };

  const handleRemoveDraftRoom = (id: string) => {
    setDraftRooms((prev) =>
      prev.length > 1 ? prev.filter((r) => r.id !== id) : prev,
    );
  };

  // API-51: fills the bulk box with every enrolled learner; "Distribute evenly" then splits them into groups
  const handleLoadEnrolledLearners = async () => {
    setIsLoadingLearners(true);
    setSessionError("");
    try {
      const learners = await getCourseLearnersApi(course.id);
      setCourseLearners(learners);
      if (learners.length === 0) {
        setSessionError("No learners are enrolled in this course yet.");
        return;
      }
      setBulkLearnerIdsText(learners.map((l) => l.learnerId).join(", "));
    } catch {
      setSessionError("Could not load the enrolled learners. Please try again.");
    } finally {
      setIsLoadingLearners(false);
    }
  };

  const learnerNameById = useMemo(
    () => new Map(courseLearners.map((l) => [l.learnerId, l.fullName])),
    [courseLearners],
  );

  const handleAutoDistributeLearners = () => {
    const { valid, invalid } = parseLearnerUuids(bulkLearnerIdsText);
    if (invalid.length > 0) {
      setSessionError(`Invalid UUIDs: ${invalid.join(", ")}`);
      return;
    }
    const uniqueIds = Array.from(new Set(valid));
    if (uniqueIds.length === 0) {
      setSessionError(
        "Please enter at least 1 valid Learner UUID to distribute evenly across groups.",
      );
      return;
    }
    setSessionError("");
    setDraftRooms((prev) =>
      prev.map((room, roomIdx) => {
        const assigned = uniqueIds.filter(
          (_, idx) => idx % prev.length === roomIdx,
        );
        return { ...room, learnerIdsText: assigned.join(", ") };
      }),
    );
  };

  // API-42: POST /api/live (Bắt buộc chia nhóm & kiểm tra không trùng học viên)
  const handleCreateLiveSession = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSessionError("");

    if (!UUID_REGEX.test(lesson.id)) {
      setSessionError(
        "This lesson does not have a valid server UUID yet. Please reload the course.",
      );
      return;
    }

    if (!scheduledTime) {
      setSessionError("Please select a scheduled time for the live session.");
      return;
    }

    const seenLearners = new Set<string>();
    const roomsPayload: { name: string; learnerIds: string[] }[] = [];

    for (const r of draftRooms) {
      const roomName = r.name.trim();
      if (!roomName) {
        setSessionError("Group name cannot be empty.");
        return;
      }

      const { valid, invalid } = parseLearnerUuids(r.learnerIdsText);
      if (invalid.length > 0) {
        setSessionError(
          `Group "${roomName}" has invalid UUIDs: ${invalid.join(", ")}`,
        );
        return;
      }

      for (const learnerId of valid) {
        if (seenLearners.has(learnerId)) {
          setSessionError(
            `Học viên ${learnerId} bị xếp trùng ở nhiều nhóm. Mỗi học viên chỉ được ở 1 phòng.`,
          );
          return;
        }
        seenLearners.add(learnerId);
      }

      roomsPayload.push({
        name: roomName,
        learnerIds: valid,
      });
    }

    if (roomsPayload.length === 0 || seenLearners.size === 0) {
      setSessionError(
        "Vui lòng xếp ít nhất 1 học viên đã ghi danh vào nhóm (nếu để trống, học viên sẽ bị lỗi 403 NOT_IN_SESSION).",
      );
      return;
    }

    const isoDateTime =
      scheduledTime.length === 16 ? `${scheduledTime}:00` : scheduledTime;

    try {
      setIsCreatingSession(true);
      const session = await createLiveSessionApi({
        lessonId: lesson.id,
        scheduledTime: isoDateTime,
        rooms: roomsPayload,
      });
      setCreatedSession(session);
      setSessionHistory(null);
      setRoomChats({});
      setRoomNotes({});
      setUnreadByRoom({});
      await loadLessonSessions(session.id);
    } catch (err: unknown) {
      setSessionError(errorMessage(err));
    } finally {
      setIsCreatingSession(false);
    }
  };

  // API-45: PATCH /api/live-sessions/{sessionId}/status (SCHEDULED -> ONGOING -> COMPLETED)
  const handleChangeSessionStatus = async (nextStatus: SessionStatus) => {
    if (!activeSessionId) return;
    setSessionError("");

    try {
      setIsUpdatingStatus(true);
      const updated = await updateLiveSessionStatusApi(activeSessionId, {
        status: nextStatus,
      });
      setCreatedSession((prev) =>
        prev
          ? {
              ...prev,
              status: updated.status,
              sessionStatus: updated.status,
            }
          : null,
      );
      // Gọi lại API-44 để cập nhật dữ liệu đầy đủ
      await loadSessionDetail(activeSessionId);

      if (nextStatus === "COMPLETED") {
        await handleLoadHistory(activeSessionId);
      }
    } catch (err: unknown) {
      setSessionError(errorMessage(err));
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  // API-46: POST /api/live-sessions/{sessionId}/whiteboard/save
  const handleManualSaveWhiteboards = async () => {
    if (!activeSessionId) return;
    setSessionError("");
    try {
      setIsSavingWhiteboards(true);
      await saveLiveSessionWhiteboardsApi(activeSessionId);
      await handleLoadHistory(activeSessionId);
    } catch (err: unknown) {
      setSessionError(errorMessage(err));
    } finally {
      setIsSavingWhiteboards(false);
    }
  };

  // Broadcast qua WebSocket: /app/session/{sessionId}/broadcast với {"content": "..."}
  const handleBroadcastMessage = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const content = broadcastDraft.trim();
    if (!activeSessionId || !content) return;

    if (!stompRef.current?.isConnected()) {
      setSessionError(
        "WebSocket is not connected. Please wait for the connection before broadcasting.",
      );
      return;
    }

    setSessionError("");
    stompRef.current.publish(`/app/session/${activeSessionId}/broadcast`, {
      content,
    });
    setBroadcastDraft("");
    setBroadcastNotice("Broadcast announcement sent to all rooms.");
  };

  // Sticky Note STOMP actions (Mục 4)
  const handleAddNote = () => {
    if (!isBoardInteractive || !currentRoom?.id) return;
    const existing = roomNotes[currentRoom.id] ?? [];
    const newNote = {
      id: crypto.randomUUID(),
      content: "New idea...",
      posX: 24 + (existing.length % 3) * 190,
      posY: 24 + Math.floor(existing.length / 3) * 140,
      color: selectedNoteColor,
    };
    stompRef.current?.publish(`/app/room/${currentRoom.id}/notes`, {
      action: "CREATE",
      note: newNote,
    });
  };

  // UPDATE phải gửi lại ĐỦ toàn bộ note (id, content, posX, posY, color)
  const handleSendNoteUpdate = (
    note: StickyNoteItem,
    patch: Partial<Pick<StickyNoteItem, "content" | "posX" | "posY" | "color">>,
  ) => {
    if (!isBoardInteractive || !currentRoom?.id) return;
    const content = (patch.content ?? note.content).slice(0, 500);
    stompRef.current?.publish(`/app/room/${currentRoom.id}/notes`, {
      action: "UPDATE",
      note: {
        id: note.id,
        content,
        posX: Math.round(patch.posX ?? note.posX),
        posY: Math.round(patch.posY ?? note.posY),
        color: patch.color ?? note.color,
      },
    });
  };

  const handleDeleteNote = (noteId: string) => {
    if (!isBoardInteractive || !currentRoom?.id) return;
    stompRef.current?.publish(`/app/room/${currentRoom.id}/notes`, {
      action: "DELETE",
      note: { id: noteId },
    });
  };

  // Chat phòng qua WebSocket: /app/room/{roomId}/chat với {"content": "..."}
  const sendMessage = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const content = draft.trim();
    if (!content || !currentRoom?.id) return;

    if (!stompRef.current?.isConnected()) {
      setSessionError("WebSocket is not connected. Cannot send message.");
      return;
    }

    stompRef.current.publish(`/app/room/${currentRoom.id}/chat`, { content });
    setDraft("");
  };

  const activeMessages = resolvedRoomId
    ? (roomChats[resolvedRoomId] ?? [])
    : [];
  const activeNotes = resolvedRoomId ? (roomNotes[resolvedRoomId] ?? []) : [];
  const allParticipants = rooms.flatMap((room) =>
    room.participants.map((participant) => ({
      ...participant,
      roomId: room.id,
      roomName: room.name,
    })),
  );

  return (
    <main className="td-main td-main--course td-live-page">
      <nav className="td-breadcrumb" aria-label="Breadcrumb">
        <button
          type="button"
          className="td-breadcrumb__link"
          onClick={onGoToCourses}
        >
          My Courses
        </button>
        <ChevronRightIcon size={14} className="td-breadcrumb__sep" />
        <button type="button" className="td-breadcrumb__link" onClick={onBack}>
          {course.title}
        </button>
        <ChevronRightIcon size={14} className="td-breadcrumb__sep" />
        <span className="td-breadcrumb__current">{lesson.title}</span>
      </nav>

      <header className="td-live-header">
        <div>
          <div className="td-live-status">
            <span className="td-live-status__dot" />
            LIVE PRACTICE · {sessionStatus}
            {(sessionStatus === "SCHEDULED" || sessionStatus === "ONGOING") &&
              activeSessionId && (
                <span style={{ marginLeft: 8, fontSize: 12 }}>
                  ({wsConnected ? "STOMP Connected" : "Connecting WS..."})
                </span>
              )}
          </div>
          <h1 className="td-h1">{lesson.title}</h1>
          <p className="td-subtitle">
            {course.title} · Breakout Rooms & Whiteboard Coordinator
          </p>
        </div>

        <button
          type="button"
          className="td-btn td-btn--outline"
          onClick={onBack}
        >
          Leave room
        </button>
      </header>

      {/* Quản lý Live Session: API-42 (Tạo & chia nhóm), API-43/44, API-45 (Bắt đầu/Kết thúc), Broadcast, API-46/48 */}
      <section
        className="td-card td-card--padded"
        style={{ marginBottom: 16 }}
        aria-label="Live session management"
      >
        <form
          onSubmit={handleCreateLiveSession}
          style={{ display: "grid", gap: 12 }}
        >
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "flex-end",
              gap: 12,
            }}
          >
            <label style={{ display: "grid", gap: 4 }}>
              <span>Scheduled time *</span>
              <input
                type="datetime-local"
                className="td-lesson-form__input"
                value={scheduledTime}
                onChange={(e) => setScheduledTime(e.target.value)}
                required
              />
            </label>

            <button
              type="button"
              className="td-btn td-btn--outline"
              onClick={handleAddDraftRoom}
            >
              + Add group
            </button>

            <button
              type="submit"
              className="td-btn td-btn--primary"
              disabled={isCreatingSession}
            >
              {isCreatingSession ? "Creating..." : "Create live session & assign groups"}
            </button>

            <button
              type="button"
              className="td-btn td-btn--outline"
              disabled={isLoadingSessionData}
              onClick={() =>
                void loadLessonSessions(activeSessionId || undefined)
              }
            >
              {isLoadingSessionData ? "Syncing..." : "Refresh"}
            </button>
          </div>

          {/* Công cụ chia nhanh học viên vào các nhóm */}
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 8,
              alignItems: "center",
            }}
          >
            <input
              type="text"
              className="td-lesson-form__input"
              style={{ flex: 1, minWidth: 260 }}
              value={bulkLearnerIdsText}
              onChange={(e) => setBulkLearnerIdsText(e.target.value)}
              placeholder="Paste the list of enrolled student UUIDs (separated by commas or newlines) to distribute them equally..."
            />
            <button
              type="button"
              className="td-btn td-btn--outline"
              onClick={handleLoadEnrolledLearners}
              disabled={isLoadingLearners}
            >
              {isLoadingLearners
                ? "Loading..."
                : courseLearners.length > 0
                  ? `Reload enrolled learners (${courseLearners.length})`
                  : "Load enrolled learners"}
            </button>
            <button
              type="button"
              className="td-btn td-btn--outline"
              onClick={handleAutoDistributeLearners}
            >
              Distribute evenly across {draftRooms.length} groups
            </button>
          </div>

          {/* Cấu hình từng nhóm (Mục 2: Bắt buộc xếp học viên vào phòng khi tạo buổi) */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
              gap: 10,
            }}
          >
            {draftRooms.map((r, index) => (
              <div
                key={r.id}
                style={{
                  padding: 10,
                  borderRadius: 8,
                  border: "1px solid #e2e8f0",
                  background: "#f8fafc",
                  display: "grid",
                  gap: 6,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                  }}
                >
                  <strong style={{ fontSize: 13 }}>Group #{index + 1}</strong>
                  {draftRooms.length > 1 && (
                    <button
                      type="button"
                      className="td-btn td-btn--outline"
                      style={{ padding: "2px 8px", fontSize: 12 }}
                      onClick={() => handleRemoveDraftRoom(r.id)}
                    >
                      Xoá
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  className="td-lesson-form__input"
                  value={r.name}
                  placeholder="Tên nhóm (VD: Nhóm 1)"
                  onChange={(e) =>
                    setDraftRooms((prev) =>
                      prev.map((item) =>
                        item.id === r.id
                          ? { ...item, name: e.target.value }
                          : item,
                      ),
                    )
                  }
                />
                <input
                  type="text"
                  className="td-lesson-form__input"
                  value={r.learnerIdsText}
                  placeholder="Learner UUID List (Separated by comma) *"
                  onChange={(e) =>
                    setDraftRooms((prev) =>
                      prev.map((item) =>
                        item.id === r.id
                          ? { ...item, learnerIdsText: e.target.value }
                          : item,
                      ),
                    )
                  }
                />
                {courseLearners.length > 0 && r.learnerIdsText.trim() && (
                  <span style={{ fontSize: 12, color: "#475569" }}>
                    {parseLearnerUuids(r.learnerIdsText)
                      .valid.map((id) => learnerNameById.get(id) ?? "Unknown learner")
                      .join(", ")}
                  </span>
                )}
              </div>
            ))}
          </div>
        </form>

        {/* API-43: Chọn buổi live nếu bài học có nhiều session */}
        {lessonSessions.length > 1 && (
          <div style={{ marginTop: 12 }}>
            <label style={{ display: "inline-grid", gap: 4 }}>
              <span>Lesson live sessions ({lessonSessions.length})</span>
              <select
                className="td-lesson-form__input"
                value={activeSessionId}
                onChange={(e) =>
                  void handleSelectExistingSession(e.target.value)
                }
              >
                {lessonSessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {new Date(s.scheduledTime).toLocaleString()} ·{" "}
                    {getSummaryStatus(s)} ({s.id.slice(0, 8)})
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}

        {createdSession && (
          <div
            style={{
              marginTop: 12,
              paddingTop: 12,
              borderTop: "1px solid #e2e8f0",
              display: "grid",
              gap: 12,
            }}
          >
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
              }}
            >
              <p
                className="td-subtitle"
                style={{ margin: 0, color: "#15803d" }}
              >
                Session ID: <strong>{createdSession.id}</strong> · Status:{" "}
                <strong>{sessionStatus}</strong> · Time:{" "}
                <strong>
                  {new Date(
                    sessionDetail?.scheduledTime ??
                      createdSession.scheduledTime,
                  ).toLocaleString()}
                </strong>
              </p>

              {/* API-45: Bắt đầu (ONGOING) / Kết thúc (COMPLETED) & API-46 / API-48 */}
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {sessionStatus === "SCHEDULED" && (
                  <button
                    type="button"
                    className="td-btn td-btn--primary"
                    disabled={isUpdatingStatus}
                    onClick={() => void handleChangeSessionStatus("ONGOING")}
                  >
                    {isUpdatingStatus ? "Starting..." : "Start"}
                  </button>
                )}
                {sessionStatus === "ONGOING" && (
                  <button
                    type="button"
                    className="td-btn td-btn--outline"
                    disabled={isUpdatingStatus}
                    onClick={() => void handleChangeSessionStatus("COMPLETED")}
                  >
                    {isUpdatingStatus ? "Ending..." : "End"}
                  </button>
                )}
                {sessionStatus === "COMPLETED" && (
                  <>
                    <button
                      type="button"
                      className="td-btn td-btn--outline"
                      disabled={isSavingWhiteboards}
                      onClick={() => void handleManualSaveWhiteboards()}
                    >
                      {isSavingWhiteboards
                        ? "Saving JSON..."
                        : "Save whiteboard (API-46)"}
                    </button>
                    <button
                      type="button"
                      className="td-btn td-btn--primary"
                      disabled={isLoadingHistory}
                      onClick={() => void handleLoadHistory()}
                    >
                      {isLoadingHistory
                        ? "Loading history..."
                        : "View history & Feedback"}
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Giảng viên nhìn thấy TẤT CẢ các phòng & chọn phòng để giám sát */}
            {rooms.length > 0 && (
              <div style={{ display: "grid", gap: 8 }}>
                <strong>
                  All Breakout Rooms ({rooms.length}) ·{" "}
                  {allParticipants.length} learners — Select a room to view its board &
                  private chat:
                </strong>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                    gap: 8,
                  }}
                >
                  {rooms.map((room) => {
                    const isSelected = room.id === resolvedRoomId;
                    const noteCount = (roomNotes[room.id] ?? []).length;
                    const unread = unreadByRoom[room.id] ?? 0;

                    return (
                      <button
                        type="button"
                        key={room.id}
                        onClick={() => setActiveRoomId(room.id)}
                        style={{
                          textAlign: "left",
                          padding: "8px 12px",
                          borderRadius: 8,
                          background: isSelected ? "#eff6ff" : "#f8fafc",
                          border: isSelected
                            ? "2px solid #2563eb"
                            : "1px solid #e2e8f0",
                          cursor: "pointer",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            fontSize: 13,
                          }}
                        >
                          <strong>{room.name}</strong>
                          <span style={{ fontSize: 12 }}>
                            {noteCount} notes · {room.participants.length} learners
                            {unread > 0 && (
                              <span
                                style={{
                                  marginLeft: 6,
                                  padding: "1px 6px",
                                  borderRadius: 999,
                                  background: "#dc2626",
                                  color: "#fff",
                                  fontWeight: 600,
                                }}
                              >
                                +{unread}
                              </span>
                            )}
                          </span>
                        </div>
                        {room.participants.length === 0 ? (
                          <p
                            className="td-subtitle"
                            style={{ margin: "4px 0 0", fontSize: 12 }}
                          >
                            No learners in this room yet
                          </p>
                        ) : (
                          <ul
                            style={{
                              margin: "6px 0 0",
                              paddingLeft: 18,
                              fontSize: 12,
                            }}
                          >
                            {room.participants.map((p) => (
                              <li key={p.userId}>{p.fullName}</li>
                            ))}
                          </ul>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Giảng viên Broadcast qua WebSocket /app/session/{sessionId}/broadcast */}
            {sessionStatus === "ONGOING" && (
              <form
                onSubmit={handleBroadcastMessage}
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <input
                  type="text"
                  className="td-lesson-form__input"
                  style={{ flex: 1, minWidth: 240 }}
                  value={broadcastDraft}
                  onChange={(e) => setBroadcastDraft(e.target.value)}
                  placeholder="Send a broadcast announcement to all rooms..."
                />
                <button
                  type="submit"
                  className="td-btn td-btn--primary"
                  disabled={!broadcastDraft.trim() || !wsConnected}
                >
                  Broadcast to all rooms
                </button>
              </form>
            )}

            {latestBroadcast && (
              <div
                style={{
                  padding: "8px 12px",
                  borderRadius: 8,
                  background: "#fef3c7",
                  border: "1px solid #fcd34d",
                  color: "#92400e",
                  fontSize: 13,
                }}
              >
                <strong>Broadcast ({latestBroadcast.time}):</strong>{" "}
                {latestBroadcast.content}
              </div>
            )}

            {broadcastNotice && (
              <p
                className="td-subtitle"
                style={{ margin: 0, color: "#0369a1" }}
              >
                {broadcastNotice}
              </p>
            )}

            {/* API-48: Xem lại lịch sử sau khi COMPLETED (MinIO JSON, Sticky notes, Chat log, Feedbacks) */}
            {sessionStatus === "COMPLETED" && sessionHistory && (
              <div
                style={{
                  padding: 12,
                  borderRadius: 8,
                  background: "#f8fafc",
                  border: "1px solid #cbd5e1",
                  display: "grid",
                  gap: 12,
                }}
              >
                <strong>
                  Saved session history ({sessionHistory.rooms.length} rooms)
                </strong>

                {sessionHistory.rooms.map((hr) => (
                  <div
                    key={hr.id}
                    style={{
                      padding: 10,
                      borderRadius: 8,
                      background: "#ffffff",
                      border: "1px solid #e2e8f0",
                      display: "grid",
                      gap: 8,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                      }}
                    >
                      <strong>{hr.name}</strong>
                      {hr.finalWhiteboardUrl ? (
                        <a
                          href={hr.finalWhiteboardUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="td-btn td-btn--outline"
                          style={{ padding: "2px 8px", fontSize: 12 }}
                        >
                          Open JSON file on MinIO
                        </a>
                      ) : (
                        <span style={{ fontSize: 12, color: "#64748b" }}>
                          No MinIO JSON link yet
                        </span>
                      )}
                    </div>

                    <p
                      className="td-subtitle"
                      style={{ margin: 0, fontSize: 12 }}
                    >
                      {hr.notes.length} sticky note(s) · {hr.messages.length}
                      message(s)
                    </p>

                    {hr.notes.length > 0 && (
                      <div
                        style={{ display: "flex", flexWrap: "wrap", gap: 6 }}
                      >
                        {hr.notes.map((n) => (
                          <div
                            key={n.id}
                            style={{
                              padding: "6px 10px",
                              borderRadius: 6,
                              background: resolveNoteColor(n.color),
                              fontSize: 12,
                              maxWidth: 200,
                            }}
                          >
                            <div>{n.content}</div>
                            <small style={{ color: "#475569" }}>
                              ({Math.round(n.posX)}, {Math.round(n.posY)})
                            </small>
                          </div>
                        ))}
                      </div>
                    )}

                    {hr.messages.length > 0 && (
                      <div
                        style={{
                          maxHeight: 140,
                          overflowY: "auto",
                          padding: 8,
                          borderRadius: 6,
                          background: "#f1f5f9",
                          fontSize: 12,
                          display: "grid",
                          gap: 4,
                        }}
                      >
                        {hr.messages.map((m, idx) => (
                          <div key={`${hr.id}-msg-${idx}`}>
                            <strong>
                              {participantNameMap.get(m.senderId) ?? m.senderId}
                              {m.isBroadcast ? " [Broadcast]" : ""}:
                            </strong>{" "}
                            <span>{m.content}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}

                {/* Đánh giá từ học viên (API-47 -> trả về trong API-48 feedbacks) */}
                <div style={{ display: "grid", gap: 8 }}>
                  <strong>
                    Learner session feedback (
                    {sessionHistory.feedbacks?.length ?? 0})
                  </strong>
                  {!sessionHistory.feedbacks ||
                  sessionHistory.feedbacks.length === 0 ? (
                    <p className="td-subtitle" style={{ margin: 0 }}>
                      No learners have submitted feedback yet.
                    </p>
                  ) : (
                    <ul
                      style={{
                        listStyle: "none",
                        margin: 0,
                        padding: 0,
                        display: "grid",
                        gap: 6,
                      }}
                    >
                      {sessionHistory.feedbacks.map((fb, idx) => (
                        <li
                          key={`${fb.learnerId}-${idx}`}
                          style={{
                            padding: "8px 12px",
                            borderRadius: 8,
                            background: "#ffffff",
                            border: "1px solid #e2e8f0",
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              fontSize: 13,
                            }}
                          >
                            <strong>
                              {participantNameMap.get(fb.learnerId) ??
                                fb.learnerId}
                            </strong>
                            <span>Rating: {fb.rating}/5 ★</span>
                          </div>
                          {fb.comment && (
                            <p style={{ margin: "4px 0 0", fontSize: 13 }}>
                              {fb.comment}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {sessionError && (
          <p
            className="td-course-action-error"
            role="alert"
            style={{ marginTop: 8 }}
          >
            {sessionError}
          </p>
        )}
      </section>

      {/* Bảng Whiteboard & Chat tách biệt cho phòng đang chọn */}
      <div
        className={`td-live-layout ${
          chatOpen ? "" : "td-live-layout--chat-closed"
        }`}
      >
        <section className="td-live-stage">
          <div className="td-live-stage__topbar">
            <span>
              Shared board ·{" "}
              <strong>{currentRoom?.name ?? "No room selected"}</strong>
              {sessionStatus === "COMPLETED" && (
                <span style={{ marginLeft: 8, fontSize: 12, color: "#64748b" }}>
                  (Locked)
                </span>
              )}
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              {NOTE_PALETTE.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  aria-label={`${c.label} note`}
                  disabled={!isBoardInteractive}
                  onClick={() => setSelectedNoteColor(c.hex)}
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: "50%",
                    background: c.hex,
                    border:
                      selectedNoteColor === c.hex
                        ? "2px solid #0f172a"
                        : "1px solid #cbd5e1",
                    cursor: isBoardInteractive ? "pointer" : "not-allowed",
                  }}
                />
              ))}
              <button
                type="button"
                className="td-btn td-btn--primary"
                style={{ padding: "4px 10px", fontSize: 13 }}
                disabled={!isBoardInteractive || !currentRoom}
                onClick={handleAddNote}
              >
                + Sticky note
              </button>
              <button
                type="button"
                className="td-btn td-btn--outline"
                style={{ padding: "4px 10px", fontSize: 13 }}
                onClick={() => setChatOpen((v) => !v)}
              >
                {chatOpen ? "Hide chat" : "Show chat"}
              </button>
            </div>
          </div>

          <div
            style={{
              position: "relative",
              minHeight: 380,
              background: "#ffffff",
              borderRadius: 12,
              border: "1px solid #e2e8f0",
              overflow: "auto",
            }}
          >
            {activeNotes.length === 0 ? (
              <p
                className="td-subtitle"
                style={{ padding: 24, margin: 0, textAlign: "center" }}
              >
                {sessionStatus !== "ONGOING"
                  ? "The notes board only functions while a lesson is in progress. (ONGOING)."
                  : `There are no sticky notes in ${currentRoom?.name ?? "this room"}. Click "+ Sticky note" to create new.`}
              </p>
            ) : (
              activeNotes.map((note) => {
                const isDragging = dragPreviewRef.current?.noteId === note.id;
                const displayX = isDragging
                  ? dragPreviewRef.current!.currX
                  : note.posX;
                const displayY = isDragging
                  ? dragPreviewRef.current!.currY
                  : note.posY;
                const draftValue = noteDrafts[note.id] ?? note.content;

                return (
                  <div
                    key={note.id}
                    style={{
                      position: "absolute",
                      left: displayX,
                      top: displayY,
                      width: 184,
                      minHeight: 132,
                      padding: 10,
                      borderRadius: 8,
                      background: resolveNoteColor(note.color),
                      boxShadow: "0 2px 6px rgba(0,0,0,0.08)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        cursor: isBoardInteractive ? "grab" : "default",
                        fontSize: 11,
                        fontWeight: 600,
                        color: "#334155",
                        userSelect: "none",
                      }}
                      onPointerDown={(e) => {
                        if (!isBoardInteractive) return;
                        e.currentTarget.setPointerCapture(e.pointerId);
                        dragPreviewRef.current = {
                          noteId: note.id,
                          startX: e.clientX,
                          startY: e.clientY,
                          origX: note.posX,
                          origY: note.posY,
                          currX: note.posX,
                          currY: note.posY,
                        };
                        setDragTick((t) => t + 1);
                      }}
                      onPointerMove={(e) => {
                        if (
                          !dragPreviewRef.current ||
                          dragPreviewRef.current.noteId !== note.id
                        ) {
                          return;
                        }
                        dragPreviewRef.current.currX = Math.max(
                          0,
                          dragPreviewRef.current.origX +
                            e.clientX -
                            dragPreviewRef.current.startX,
                        );
                        dragPreviewRef.current.currY = Math.max(
                          0,
                          dragPreviewRef.current.origY +
                            e.clientY -
                            dragPreviewRef.current.startY,
                        );
                        setDragTick((t) => t + 1);
                      }}
                      onPointerUp={() => {
                        const drag = dragPreviewRef.current;
                        if (drag && drag.noteId === note.id) {
                          dragPreviewRef.current = null;
                          setDragTick((t) => t + 1);
                          if (
                            drag.currX !== drag.origX ||
                            drag.currY !== drag.origY
                          ) {
                            handleSendNoteUpdate(note, {
                              content: draftValue,
                              posX: drag.currX,
                              posY: drag.currY,
                            });
                          }
                        }
                      }}
                    >
                      <span>⋮⋮ {note.createdBy}</span>
                      {isBoardInteractive && (
                        <button
                          type="button"
                          aria-label="Delete sticky note"
                          onClick={() => handleDeleteNote(note.id)}
                          style={{
                            border: "none",
                            background: "transparent",
                            cursor: "pointer",
                            fontWeight: 700,
                            color: "#334155",
                          }}
                        >
                          ×
                        </button>
                      )}
                    </div>
                    <textarea
                      aria-label="Sticky note content"
                      value={draftValue}
                      maxLength={500}
                      disabled={!isBoardInteractive}
                      onChange={(e) =>
                        setNoteDrafts((prev) => ({
                          ...prev,
                          [note.id]: e.target.value,
                        }))
                      }
                      onBlur={() => {
                        const nextText = (
                          noteDrafts[note.id] ?? note.content
                        ).trim();
                        if (nextText && nextText !== note.content) {
                          handleSendNoteUpdate(note, { content: nextText });
                        }
                        setNoteDrafts((prev) => {
                          const copy = { ...prev };
                          delete copy[note.id];
                          return copy;
                        });
                      }}
                      rows={3}
                      style={{
                        width: "100%",
                        border: "none",
                        background: "transparent",
                        resize: "none",
                        fontSize: 13,
                        color: "#0f172a",
                        outline: "none",
                      }}
                    />
                  </div>
                );
              })
            )}
          </div>
        </section>

        {chatOpen && (
          <aside className="td-live-chat">
            <header className="td-live-chat__header">
              <div>
                <h2>Chat · {currentRoom?.name ?? "Room"}</h2>
                <p>Tin message(s) tách biệt chỉ trong phòng này</p>
              </div>
              <button
                type="button"
                className="td-live-chat__close"
                aria-label="Close chat"
                onClick={() => setChatOpen(false)}
              >
                ×
              </button>
            </header>

            <div className="td-live-chat__messages">
              <p className="td-live-chat__notice">
                This room is completely independent from other rooms (it only receives
                broadcast announcements from the instructor).
              </p>

              {activeMessages.map((message) => (
                <article
                  className="td-live-message"
                  key={message.id}
                  style={
                    message.isBroadcast
                      ? {
                          background: "#fef3c7",
                          borderRadius: 8,
                          padding: "6px 8px",
                        }
                      : undefined
                  }
                >
                  <div className="td-live-message__meta">
                    <strong>{message.author}</strong>
                    <time>{message.time}</time>
                  </div>
                  <p>{message.text}</p>
                </article>
              ))}
            </div>

            <form className="td-live-chat__form" onSubmit={sendMessage}>
              <label className="td-sr-only" htmlFor="td-live-chat-input">
                Viết tin message(s)
              </label>
              <textarea
                id="td-live-chat-input"
                value={draft}
                disabled={!isBoardInteractive || !currentRoom}
                onChange={(event) => setDraft(event.target.value)}
                placeholder={
                  isBoardInteractive
                    ? `Message ${currentRoom?.name ?? "room"}...`
                    : "Chỉ gửi được tin message(s) khi buổi học ONGOING..."
                }
                rows={2}
              />
              <button
                type="submit"
                className="td-btn td-btn--primary"
                disabled={!draft.trim() || !isBoardInteractive || !currentRoom}
              >
                Gửi
              </button>
            </form>
          </aside>
        )}
      </div>
    </main>
  );
}
