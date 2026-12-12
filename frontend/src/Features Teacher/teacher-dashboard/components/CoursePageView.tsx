import { useMemo, useState } from "react";
import {
  errorMessage,
  getCourseProgress,
  type CourseProgressDto,
} from "@shared/api";
import { BookIcon, ChevronRightIcon, UserIcon, UsersIcon } from "./Icons";
import { LessonRow } from "./LessonRow";
import type { Course, Lesson, TeacherCourseStatus } from "../types/course";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

interface CoursePageViewProps {
  course: Course;
  onBack: () => void;
  onEditCourse: () => void;
  onDeleteCourse: () => void;
  onChangeStatus: (status: TeacherCourseStatus) => void;
  isUpdatingStatus?: boolean;
  actionError?: string;
  hasForum: boolean;
  onCreateForum: () => void;
  onOpenForum: () => void;
  onNewLesson: () => void;
  onOpenLesson: (lessonId: string) => void;
  onEditLesson: (lesson: Lesson) => void;
  onDeleteLesson: (lessonId: string) => void;
}

export function CoursePageView({
  course,
  onBack,
  onEditCourse,
  onDeleteCourse,
  onChangeStatus,
  isUpdatingStatus,
  actionError,
  onNewLesson,
  onOpenLesson,
  onEditLesson,
  onDeleteLesson,
  hasForum,
  onCreateForum,
  onOpenForum,
}: CoursePageViewProps) {
  const [query, setQuery] = useState("");
  const [learnerIdInput, setLearnerIdInput] = useState("");
  const [learnerProgress, setLearnerProgress] =
    useState<CourseProgressDto | null>(null);
  const [progressLoading, setProgressLoading] = useState(false);
  const [progressError, setProgressError] = useState("");

  const handleCheckLearnerProgress = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    const trimmed = learnerIdInput.trim();
    if (!trimmed) {
      setProgressError("Enter a learner user ID.");
      return;
    }
    setProgressLoading(true);
    setProgressError("");
    setLearnerProgress(null);
    try {
      const progress = await getCourseProgress(course.id, trimmed);
      setLearnerProgress(progress);
    } catch (err: unknown) {
      setProgressError(errorMessage(err));
    } finally {
      setProgressLoading(false);
    }
  };

  const lessonCount = course.lessons.length;
  const liveCount = course.lessons.filter((l) => l.type === "live").length;

  const q = query.trim().toLowerCase();
  // Keep the original lesson number even when the list is filtered.
  const rows = useMemo(
    () =>
      course.lessons
        .map((lesson, i) => ({ lesson, number: i + 1 }))
        .filter(({ lesson }) => !q || lesson.title.toLowerCase().includes(q)),
    [course.lessons, q],
  );

  return (
    <main className="td-main td-main--course">
      <nav className="td-breadcrumb" aria-label="Breadcrumb">
        <button type="button" className="td-breadcrumb__link" onClick={onBack}>
          My courses
        </button>
        <ChevronRightIcon size={14} className="td-breadcrumb__sep" />
        <span className="td-breadcrumb__current" aria-current="page">
          {course.title}
        </span>
      </nav>

      <div className="td-topbar">
        <div>
          <h1 className="td-h1">{course.title}</h1>
          <p className="td-subtitle">
            {course.instructor} · {plural(lessonCount, "lesson")} · {liveCount}{" "}
            live practice
          </p>
          <span
            className={`td-course-status td-course-status--${(course.status ?? "DRAFT").toLowerCase()}`}
          >
            {(course.status ?? "DRAFT").toLowerCase()}
          </span>
        </div>
        <div className="td-topbar__actions">
          <label className="td-course-status-control">
            <span>Course status</span>
            <select
              className="td-course-status-select"
              value={course.status ?? "DRAFT"}
              disabled={isUpdatingStatus}
              onChange={(event) =>
                onChangeStatus(event.target.value as TeacherCourseStatus)
              }
            >
              <option value="DRAFT">Draft</option>
              <option value="PUBLISHED">Published</option>
              <option value="HIDDEN">Hidden</option>
            </select>
          </label>
          <button
            type="button"
            className="td-btn td-btn--outline"
            onClick={onEditCourse}
          >
            Edit course
          </button>
          <button
            type="button"
            className="td-btn td-btn--danger"
            onClick={onDeleteCourse}
          >
            Delete course
          </button>
          <button
            type="button"
            className="td-btn td-btn--primary"
            onClick={onNewLesson}
          >
            + New lesson
          </button>
          <input
            type="search"
            className="td-search"
            placeholder="Search lesson..."
            aria-label="Search lessons"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>

      {actionError && (
        <p className="td-course-action-error" role="alert">
          {actionError}
        </p>
      )}

      <div className="td-course-body">
        <section
          className="td-card td-lessons"
          aria-labelledby="td-course-content"
        >
          <div className="td-lessons__header">
            <h2 id="td-course-content" className="td-h3">
              Course content
            </h2>
            <span className="td-subtitle">{plural(lessonCount, "lesson")}</span>
          </div>
          {rows.length > 0 ? (
            <ul className="td-lessons__list">
              {rows.map(({ lesson, number }) => (
                <LessonRow
                  key={lesson.id}
                  lesson={lesson}
                  number={number}
                  onOpen={() => onOpenLesson(lesson.id)}
                  onEdit={() => onEditLesson(lesson)}
                  onDelete={() => onDeleteLesson(lesson.id)}
                />
              ))}
            </ul>
          ) : (
            <p className="td-empty td-empty--inset">
              {lessonCount === 0
                ? "No lessons yet. Lessons you add will appear here."
                : `No lessons match “${query.trim()}”.`}
            </p>
          )}
        </section>

        <aside className="td-aside">
          <section
            className="td-card td-card--padded"
            aria-labelledby="td-about"
          >
            <h2 id="td-about" className="td-h3">
              About this course
            </h2>
            <p className="td-about__text">
              {course.description || "No description yet."}
            </p>
            <p className="td-stat">
              <BookIcon size={16} /> {plural(lessonCount, "lesson")}
            </p>
            <p className="td-stat">
              <UsersIcon size={16} /> {liveCount} live practice
            </p>
            <p className="td-stat">
              <UserIcon size={16} /> {plural(course.students, "student")}
            </p>
            {course.completionRate !== undefined && (
              <p className="td-stat">
                Completion: {Math.round(course.completionRate * 100)}% (
                {course.completedStudents ?? 0} completed)
              </p>
            )}
          </section>

          <section
            className="td-card td-card--padded"
            aria-labelledby="td-forum"
          >
            <h2 id="td-forum" className="td-h3">
              Course forum
            </h2>

            <p className="td-subtitle">
              {hasForum
                ? "Discuss questions and share ideas with your students."
                : "Create a forum for questions and discussions in this course."}
            </p>

            <button
              type="button"
              className={
                hasForum
                  ? "td-btn td-btn--outline td-btn--block"
                  : "td-btn td-btn--primary td-btn--block"
              }
              onClick={hasForum ? onOpenForum : onCreateForum}
            >
              {hasForum ? "Open forum" : "+ Create forum"}
            </button>
          </section>

          <section
            className="td-card td-card--padded"
            aria-labelledby="td-learner-progress"
          >
            <h2 id="td-learner-progress" className="td-h3">
              Learner progress
            </h2>
            <p className="td-subtitle">
              Look up a learner&apos;s progress in this course by user ID.
            </p>
            <form
              onSubmit={(e) => void handleCheckLearnerProgress(e)}
              style={{ display: "flex", flexDirection: "column", gap: 8 }}
            >
              <input
                type="text"
                className="td-search"
                placeholder="Learner UUID..."
                aria-label="Learner user ID"
                value={learnerIdInput}
                onChange={(e) => setLearnerIdInput(e.target.value)}
              />
              <button
                type="submit"
                className="td-btn td-btn--outline td-btn--block"
                disabled={progressLoading}
              >
                {progressLoading ? "Checking..." : "Check progress"}
              </button>
            </form>
            {progressError && (
              <p className="td-course-action-error" role="alert" style={{ marginTop: 8 }}>
                {progressError}
              </p>
            )}
            {learnerProgress && (
              <div style={{ marginTop: 10, fontSize: "0.9rem" }}>
                <p className="td-stat">
                  Status: <strong>{learnerProgress.completionStatus}</strong>
                </p>
                <p className="td-stat">
                  Completed: <strong>{learnerProgress.completedLessons}</strong> /{" "}
                  {learnerProgress.totalLessons} ({learnerProgress.progressPercent}%)
                </p>
              </div>
            )}
          </section>
        </aside>
      </div>
    </main>
  );
}
