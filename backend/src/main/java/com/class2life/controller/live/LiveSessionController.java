package com.class2life.controller.live;

import com.class2life.common.ApiResponse;
import com.class2life.dto.live.CreateFeedbackRequest;
import com.class2life.dto.live.CreateLiveSessionRequest;
import com.class2life.dto.live.FeedbackResponse;
import com.class2life.dto.live.SessionHistoryResponse;
import com.class2life.dto.live.LiveSessionDetailResponse;
import com.class2life.dto.live.LiveSessionResponse;
import com.class2life.dto.live.LiveSessionSummaryResponse;
import com.class2life.dto.live.RoomStateResponse;
import com.class2life.dto.live.SessionStatusResponse;
import com.class2life.dto.live.UpdateSessionStatusRequest;
import com.class2life.dto.live.WhiteboardSaveResponse;
import com.class2life.entity.live.SessionStatus;
import com.class2life.service.live.LiveSessionService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class LiveSessionController {
    private final LiveSessionService liveSessionService;
    @PostMapping("/live")
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<LiveSessionResponse> createLiveSession(@Valid @RequestBody CreateLiveSessionRequest createLiveSessionRequest) {
        return new  ApiResponse<>(true, "Live Session Created", liveSessionService.createLiveSession(createLiveSessionRequest));
    }

    @GetMapping("/live-sessions/{sessionId}")
    public ApiResponse<LiveSessionDetailResponse> getLiveSession(@PathVariable("sessionId") UUID sessionId) {
        return new ApiResponse<>(true, "Live session detail", liveSessionService.getSessionDetail(sessionId));
    }

    @GetMapping("/lessons/{lessonId}/live-sessions")
    public ApiResponse<List<LiveSessionSummaryResponse>> getLiveSessionsByLessonId(@PathVariable("lessonId") UUID lessonId, @RequestParam(name = "status", required = false) SessionStatus sessionStatus) {
        return new ApiResponse<>(true, "Live sessions", liveSessionService.getLessonSessions(lessonId, sessionStatus));
    }

    // API-45: host moves the session SCHEDULED -> ONGOING -> COMPLETED; rules live in the service
    @PatchMapping("/live-sessions/{sessionId}/status")
    public ApiResponse<SessionStatusResponse> updateSessionStatus(@PathVariable("sessionId") UUID sessionId,
                                                                  @Valid @RequestBody UpdateSessionStatusRequest request) {
        return new ApiResponse<>(true, "Session status updated", liveSessionService.updateSessionStatus(sessionId, request));
    }

    // API-46: host saves every room's final whiteboard (also done automatically on COMPLETED)
    @PostMapping("/live-sessions/{sessionId}/whiteboard/save")
    public ApiResponse<WhiteboardSaveResponse> saveWhiteboards(@PathVariable("sessionId") UUID sessionId) {
        return new ApiResponse<>(true, "Whiteboards saved", liveSessionService.saveWhiteboards(sessionId));
    }

    // API-47: a learner who took part rates the session's host (once, after COMPLETED)
    @PostMapping("/live-sessions/{sessionId}/feedbacks")
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<FeedbackResponse> createFeedback(@PathVariable("sessionId") UUID sessionId,
                                                        @Valid @RequestBody CreateFeedbackRequest request) {
        return new ApiResponse<>(true, "Feedback submitted", liveSessionService.createFeedback(sessionId, request));
    }

    // API-48: rooms (notes + chat) and feedback; learners see only their own room and feedback
    @GetMapping("/live-sessions/{sessionId}/history")
    public ApiResponse<SessionHistoryResponse> getSessionHistory(@PathVariable("sessionId") UUID sessionId) {
        return new ApiResponse<>(true, "Session history", liveSessionService.getSessionHistory(sessionId));
    }

    // Room state: current board + chat of one room, to redraw after a reload or reconnect
    @GetMapping("/live-sessions/{sessionId}/rooms/{roomId}/state")
    public ApiResponse<RoomStateResponse> getRoomState(@PathVariable("sessionId") UUID sessionId,
                                                       @PathVariable("roomId") UUID roomId) {
        return new ApiResponse<>(true, "Room state", liveSessionService.getRoomState(sessionId, roomId));
    }
}
