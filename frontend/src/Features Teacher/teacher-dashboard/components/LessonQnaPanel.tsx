import { useCallback, useEffect, useState } from "react";
import {
  askQuestion,
  errorMessage,
  getLessonQna,
  replyQuestion,
  type QnaThreadDto,
} from "@shared/api";
import { ReportDialog, type ReportTarget } from "@shared/components";

interface LessonQnaPanelProps {
  lessonId: string;
  onQnaMutated?: () => void;
}

function timeAgo(iso: string): string {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (min < 1) return "Just now";
  if (min < 60) return `${min} min ago`;
  const hrs = Math.round(min / 60);
  if (hrs < 24) return `${hrs} h ago`;
  return new Date(iso).toLocaleDateString();
}

export function LessonQnaPanel({
  lessonId,
  onQnaMutated,
}: LessonQnaPanelProps) {
  const [threads, setThreads] = useState<QnaThreadDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [newMessage, setNewMessage] = useState("");
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);
  const [reportingTarget, setReportingTarget] = useState<ReportTarget | null>(
    null,
  );

  const loadThreads = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const list = await getLessonQna(lessonId);
      setThreads(list);
    } catch (err: unknown) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [lessonId]);

  useEffect(() => {
    void loadThreads();
  }, [loadThreads]);

  const handlePostMessage = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const content = newMessage.trim();
    if (!content || sending) return;

    setSending(true);
    setError("");
    try {
      const created = await askQuestion(lessonId, content);
      setThreads((prev) => [created, ...prev]);
      setNewMessage("");
      onQnaMutated?.();
    } catch (err: unknown) {
      setError(errorMessage(err));
    } finally {
      setSending(false);
    }
  };

  const handlePostReply = async (
    event: React.FormEvent<HTMLFormElement>,
    qnaId: string,
  ) => {
    event.preventDefault();
    const content = replyText.trim();
    if (!content || sending) return;

    setSending(true);
    setError("");
    try {
      const createdReply = await replyQuestion(qnaId, content);
      setThreads((prev) =>
        prev.map((thread) =>
          thread.id === qnaId
            ? { ...thread, replies: [...thread.replies, createdReply] }
            : thread,
        ),
      );
      setReplyingTo(null);
      setReplyText("");
      onQnaMutated?.();
    } catch (err: unknown) {
      setError(errorMessage(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <section
      className="td-card td-lesson-detail__card"
      aria-label="Lesson Q&A chat"
      style={{ display: "flex", flexDirection: "column", gap: 12 }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <div>
          <h2 className="td-h3" style={{ margin: 0 }}>
            Lesson Q&amp;A ({threads.length})
          </h2>
          <p className="td-subtitle" style={{ margin: "2px 0 0" }}>
            Chat with students and moderate messages in this lesson
          </p>
        </div>

        <button
          type="button"
          className="td-btn td-btn--outline"
          disabled={loading}
          onClick={() => void loadThreads()}
        >
          {loading ? "Loading..." : "Refresh"}
        </button>
      </div>

      {error && (
        <p className="td-course-action-error" role="alert">
          {error}
        </p>
      )}

      <div
        style={{
          display: "grid",
          gap: 12,
          maxHeight: 420,
          overflowY: "auto",
          paddingRight: 4,
        }}
      >
        {!loading && threads.length === 0 && (
          <p className="td-empty">
            No messages yet. Start a discussion with your students below.
          </p>
        )}

        {threads.map((thread) => (
          <article
            key={thread.id}
            style={{
              padding: 12,
              borderRadius: 10,
              border: "1px solid #e2e8f0",
              background: "#ffffff",
              display: "grid",
              gap: 8,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                gap: 8,
              }}
            >
              <div>
                <strong style={{ fontSize: 14 }}>
                  {thread.author.fullName}
                  {thread.author.role === "INSTRUCTOR" ? " · Instructor" : ""}
                </strong>
                <div style={{ fontSize: 12, color: "#64748b" }}>
                  {timeAgo(thread.createdAt)}
                </div>
              </div>

              <button
                type="button"
                className="td-forum-text-action td-forum-text-action--danger"
                onClick={() =>
                  setReportingTarget({
                    type: "QNA",
                    id: thread.id,
                    preview: thread.content,
                  })
                }
              >
                Report
              </button>
            </div>

            <p style={{ margin: 0, fontSize: 14, whiteSpace: "pre-wrap" }}>
              {thread.content}
            </p>

            {thread.replies.length > 0 && (
              <div style={{ display: "grid", gap: 6, paddingLeft: 12 }}>
                {thread.replies.map((reply) => (
                  <div
                    key={reply.id}
                    style={{
                      padding: "8px 10px",
                      borderRadius: 8,
                      background: "#f8fafc",
                      border: "1px solid #e2e8f0",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <span style={{ fontSize: 12, fontWeight: 600 }}>
                        {reply.author.fullName}
                        {reply.author.role === "INSTRUCTOR"
                          ? " · Instructor"
                          : ""}{" "}
                        <span style={{ fontWeight: 400, color: "#64748b" }}>
                          · {timeAgo(reply.createdAt)}
                        </span>
                      </span>

                      <button
                        type="button"
                        className="td-forum-text-action td-forum-text-action--danger"
                        onClick={() =>
                          setReportingTarget({
                            type: "QNA",
                            id: reply.id,
                            preview: reply.content,
                          })
                        }
                      >
                        Report
                      </button>
                    </div>
                    <p
                      style={{
                        margin: "4px 0 0",
                        fontSize: 13,
                        whiteSpace: "pre-wrap",
                      }}
                    >
                      {reply.content}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {replyingTo === thread.id ? (
              <form
                onSubmit={(e) => void handlePostReply(e, thread.id)}
                style={{ display: "flex", gap: 8, alignItems: "center" }}
              >
                <input
                  type="text"
                  className="td-lesson-form__input"
                  style={{ flex: 1 }}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Write a reply..."
                  disabled={sending}
                  autoFocus
                />
                <button
                  type="submit"
                  className="td-btn td-btn--primary"
                  disabled={!replyText.trim() || sending}
                >
                  Reply
                </button>
                <button
                  type="button"
                  className="td-btn td-btn--outline"
                  disabled={sending}
                  onClick={() => {
                    setReplyingTo(null);
                    setReplyText("");
                  }}
                >
                  Cancel
                </button>
              </form>
            ) : (
              <div>
                <button
                  type="button"
                  className="td-forum-text-action"
                  onClick={() => {
                    setReplyingTo(thread.id);
                    setReplyText("");
                  }}
                >
                  Reply
                </button>
              </div>
            )}
          </article>
        ))}
      </div>

      <form
        onSubmit={(e) => void handlePostMessage(e)}
        style={{
          display: "flex",
          gap: 8,
          alignItems: "center",
          paddingTop: 8,
          borderTop: "1px solid #e2e8f0",
        }}
      >
        <input
          type="text"
          className="td-lesson-form__input"
          style={{ flex: 1 }}
          value={newMessage}
          onChange={(e) => setNewMessage(e.target.value)}
          placeholder="Post a message or announcement in this lesson..."
          disabled={sending}
        />
        <button
          type="submit"
          className="td-btn td-btn--primary"
          disabled={!newMessage.trim() || sending}
        >
          Send
        </button>
      </form>

      <ReportDialog
        title="Report Q&A message"
        target={reportingTarget}
        onClose={() => setReportingTarget(null)}
      />
    </section>
  );
}
