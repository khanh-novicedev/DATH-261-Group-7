import { useCallback, useEffect, useState } from "react";
import { errorMessage, getLessonQna, replyQuestion } from "@shared/api";
import type { AssignmentDto } from "@shared/api";
import { useAuth } from "@shared/context";
import { useLocation, useNavigate } from "react-router-dom";
import { MOCK_ANNOUNCEMENTS, MOCK_USER } from "../api/mockCourses";
import { useCourses } from "../hooks/useCourses";
import type {
  ForumAnswer,
  ForumQuestion,
  Course,
  Lesson,
  NewCourseInput,
  NewLessonInput,
  QuizData,
  TeacherCourseStatus,
  QnaReply,
  QnaReportItem,
} from "../types/course";
import { AppHeader } from "./AppHeader";
import { CoursePageView } from "./CoursePageView";
import { CreateCourseModal } from "./CreateCourseModal";
import { DashboardView } from "./DashboardView";
import { MyCoursesView } from "./MyCoursesView";
import { CourseForumView } from "./CourseForumView";
import { AssignmentDetailView } from "./AssignmentDetailView";
import { QuizBuilderView } from "./QuizBuilderView";
import { LessonDetailView } from "./LessonDetailView";
import { NewLessonModal } from "./NewLessonModal";
import { LivePracticeView } from "./LivePracticeView";
import { QnaReportView } from "./QnAReportView";
import "../assets/teacherDashboard.css";

type View =
  | { name: "dashboard" }
  | { name: "courses" }
  | { name: "course"; courseId: string }
  | { name: "forum"; courseId: string }
  | { name: "lesson"; courseId: string; lessonId: string }
  | { name: "qa-reports" };

function getViewFromPath(pathname: string): View {
  const segments = pathname
    .split("/")
    .filter(Boolean)
    .map((segment) => decodeURIComponent(segment));

  if (segments[0] !== "teacher") {
    return { name: "dashboard" };
  }

  if (segments[1] === "dashboard") {
    return { name: "dashboard" };
  }

  if (segments[1] === "qa-reports") {
    return { name: "qa-reports" };
  }

  if (segments[1] !== "courses") {
    return { name: "dashboard" };
  }

  if (segments.length === 2) {
    return { name: "courses" };
  }

  const courseId = segments[2];

  if (!courseId) {
    return { name: "dashboard" };
  }

  if (segments.length === 3) {
    return { name: "course", courseId };
  }

  if (segments.length === 4 && segments[3] === "forum") {
    return { name: "forum", courseId };
  }

  if (segments.length === 5 && segments[3] === "lessons" && segments[4]) {
    return {
      name: "lesson",
      courseId,
      lessonId: segments[4],
    };
  }

  return { name: "dashboard" };
}

function getPathFromView(view: View): string {
  switch (view.name) {
    case "dashboard":
      return "/teacher/dashboard";

    case "courses":
      return "/teacher/courses";

    case "course":
      return `/teacher/courses/${encodeURIComponent(view.courseId)}`;

    case "forum":
      return `/teacher/courses/${encodeURIComponent(view.courseId)}/forum`;

    case "lesson":
      return `/teacher/courses/${encodeURIComponent(view.courseId)}/lessons/${encodeURIComponent(view.lessonId)}`;

    case "qa-reports":
      return "/teacher/qa-reports";
  }
}

const makeId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function TeacherDashboardPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [selectedAssignment, setSelectedAssignment] =
    useState<AssignmentDto | null>(null);
  const [quizBuilderState, setQuizBuilderState] = useState<{
    open: boolean;
    assignment?: AssignmentDto;
  }>({ open: false });

  const view = getViewFromPath(location.pathname);

  const setView = (nextView: View) => {
    setSelectedAssignment(null);
    setQuizBuilderState({ open: false });
    navigate(getPathFromView(nextView));
  };

  const { user } = useAuth();
  const currentUserName = user?.fullName || MOCK_USER.name;
  const {
    courses,
    isLoading: isLoadingCourses,
    loadError: coursesLoadError,
    addCourse,
    loadCourseDetails,
    updateCourse,
    changeCourseStatus,
    removeCourse,
    hideCourse,
    addLesson,
    updateLesson,
    deleteLesson,
  } = useCourses();
  const [creating, setCreating] = useState(false);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [courseActionError, setCourseActionError] = useState("");
  const [forumCreatedFor, setForumCreatedFor] = useState<string[]>([]);
  const [forumQuestions, setForumQuestions] = useState<ForumQuestion[]>([]);
  const [creatingLessonFor, setCreatingLessonFor] = useState<string | null>(
    null,
  );

  const [editingLessonFor, setEditingLessonFor] = useState<{
    courseId: string;
    lesson: Lesson;
  } | null>(null);

  const [quizDataByLesson, setQuizDataByLesson] = useState<
    Record<string, QuizData>
  >({});

  const course =
    view.name === "course" || view.name === "forum" || view.name === "lesson"
      ? courses.find((c) => c.id === view.courseId)
      : undefined;

  const selectedLesson =
    view.name === "lesson" && course
      ? course.lessons.find((lesson) => lesson.id === view.lessonId)
      : undefined;

  const showCourse = view.name === "course" && course !== undefined;

  const goToDashboard = () => setView({ name: "dashboard" });
  const goToCourses = () => setView({ name: "courses" });

  const activeCourseId =
    view.name === "course" || view.name === "forum" || view.name === "lesson"
      ? view.courseId
      : undefined;

  useEffect(() => {
    if (!activeCourseId) return;
    void loadCourseDetails(activeCourseId).catch((error: unknown) => {
      setCourseActionError(errorMessage(error));
    });
  }, [activeCourseId, loadCourseDetails]);

  const handleSaveCourse = async (input: NewCourseInput) => {
    if (editingCourse) {
      await updateCourse(editingCourse, input);
      setEditingCourse(null);
      setCourseActionError("");
      return;
    }

    const created = await addCourse(input);
    setCreating(false);
    setView({ name: "course", courseId: created.id });
  };

  const handleOpenCourse = (courseId: string) => {
    setCourseActionError("");
    setView({ name: "course", courseId });
    void loadCourseDetails(courseId).catch((error: unknown) => {
      setCourseActionError(errorMessage(error));
    });
  };

  const handleEditCourse = async (courseId: string) => {
    try {
      setCourseActionError("");
      const loadedCourse = await loadCourseDetails(courseId);
      setEditingCourse(loadedCourse);
    } catch (error: unknown) {
      setCourseActionError(errorMessage(error));
    }
  };

  const handleDeleteCourse = async (courseId: string) => {
    const confirmed = window.confirm(
      "Delete this course? This action cannot be undone.",
    );
    if (!confirmed) return;

    try {
      setCourseActionError("");
      const result = await removeCourse(courseId);
      if (result.deleted) {
        goToCourses();
        return;
      }
      if (result.requiresHide) {
        const shouldHide = window.confirm(
          `${result.message ?? "This course has enrolled learners and cannot be deleted."} Hide it instead?`,
        );
        if (shouldHide) {
          await hideCourse(courseId);
        } else if (result.message) {
          setCourseActionError(result.message);
        }
      }
    } catch (error: unknown) {
      setCourseActionError(errorMessage(error));
    }
  };

  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);

  const handleChangeCourseStatus = async (
    courseId: string,
    status: TeacherCourseStatus,
  ) => {
    try {
      setIsUpdatingStatus(true);
      setCourseActionError("");
      await changeCourseStatus(courseId, status);
    } catch (error: unknown) {
      setCourseActionError(errorMessage(error));
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleCreateForum = (courseId: string) => {
    setForumCreatedFor((previous) =>
      previous.includes(courseId) ? previous : [...previous, courseId],
    );

    setForumQuestions((previous) => {
      if (previous.some((q) => q.courseId === courseId)) {
        return previous;
      }

      const now = new Date().toISOString();

      return [
        {
          id: makeId(),
          courseId,
          title: "What should I focus on in this course?",
          author: "Alex Nguyen",
          createdAt: now,
          answers: [
            {
              id: makeId(),
              author: "Taylor",
              body: "Start with the core lessons, then practise with the assignments.",
              createdAt: now,
            },
          ],
        },
        {
          id: makeId(),
          courseId,
          title: "Can someone explain the last lesson?",
          author: "Minh Tran",
          createdAt: now,
          answers: [],
        },
      ];
    });

    setView({ name: "forum", courseId });
  };

  const handleSaveLesson = async (input: NewLessonInput) => {
    if (editingLessonFor) {
      const { courseId, lesson: oldLesson } = editingLessonFor;

      await updateLesson(courseId, oldLesson.id, {
        ...oldLesson,
        title: input.title,
        type: input.type,
        detail: input.type,
        description: input.description,
        openAt: input.openAt,
        closeAt: input.closeAt,
        fileName: input.fileName,
        fileUrl: input.fileUrl,
        accessibleClassIds: input.accessibleClassIds,
      });

      setEditingLessonFor(null);
      setView({ name: "course", courseId });
      return;
    }

    if (!creatingLessonFor) return;

    const courseId = creatingLessonFor;

    await addLesson(courseId, {
      id: makeId(),
      title: input.title,
      type: input.type,
      detail: input.type,
      status: "not-started",
      description: input.description,
      openAt: input.openAt,
      closeAt: input.closeAt,
      fileName: input.fileName,
      fileUrl: input.fileUrl,
      accessibleClassIds: input.accessibleClassIds,
    });

    setCreatingLessonFor(null);
    setView({ name: "course", courseId });
  };

  const handleDeleteLesson = async (courseId: string, lessonId: string) => {
    const confirmed = window.confirm(
      "Remove this lesson? This action cannot be undone.",
    );

    if (!confirmed) return;

    try {
      setCourseActionError("");
      await deleteLesson(courseId, lessonId);

      setQuizDataByLesson((previous) => {
        const next = { ...previous };
        delete next[lessonId];
        return next;
      });
    } catch (error: unknown) {
      setCourseActionError(errorMessage(error));
    }
  };

  const handleAddAnswer = (questionId: string, body: string) => {
    const now = new Date().toISOString();

    const answer: ForumAnswer = {
      id: makeId(),
      author: MOCK_USER.name,
      body: body.trim(),
      createdAt: now,
    };

    setForumQuestions((previous) =>
      previous.map((question) =>
        question.id === questionId
          ? { ...question, answers: [...question.answers, answer] }
          : question,
      ),
    );
  };

  const handleEditAnswer = (
    questionId: string,
    answerId: string,
    body: string,
  ) => {
    setForumQuestions((previous) =>
      previous.map((question) =>
        question.id !== questionId
          ? question
          : {
              ...question,
              answers: question.answers.map((answer) =>
                answer.id === answerId && answer.author === MOCK_USER.name
                  ? {
                      ...answer,
                      body: body.trim(),
                      updatedAt: new Date().toISOString(),
                    }
                  : answer,
              ),
            },
      ),
    );
  };

  const handleDeleteAnswer = (questionId: string, answerId: string) => {
    setForumQuestions((previous) =>
      previous.map((question) =>
        question.id !== questionId
          ? question
          : {
              ...question,
              answers: question.answers.filter(
                (answer) =>
                  answer.id !== answerId || answer.author !== MOCK_USER.name,
              ),
            },
      ),
    );
  };

  // Không dùng mock data cho Q&A / Report
  const [qaItems, setQaItems] = useState<QnaReportItem[]>([]);

  const refreshRealQnaItems = useCallback(async () => {
    if (courses.length === 0) {
      setQaItems([]);
      return;
    }

    const hydratedCourses = await Promise.all(
      courses.map(async (c) => {
        if (c.lessons.length > 0 || !UUID_REGEX.test(c.id)) return c;
        try {
          return await loadCourseDetails(c.id);
        } catch {
          return c;
        }
      }),
    );

    const realLessons = hydratedCourses.flatMap((c) =>
      c.lessons
        .filter((l) => UUID_REGEX.test(l.id))
        .map((l) => ({ course: c, lesson: l })),
    );

    if (realLessons.length === 0) {
      setQaItems([]);
      return;
    }

    const nested = await Promise.all(
      realLessons.map(async ({ course: c, lesson: l }) => {
        try {
          const threads = await getLessonQna(l.id);
          return threads.map(
            (t): QnaReportItem => ({
              id: t.id,
              kind: "question",
              title:
                t.content.length > 60
                  ? `${t.content.slice(0, 60)}...`
                  : t.content,
              status: t.replies.length > 0 ? "resolved" : "unresolved",
              author: t.author.fullName,
              anonymous: false,
              className: "All classes",
              courseTitle: c.title,
              lessonTitle: l.title,
              content: t.content,
              createdAt: t.createdAt,
              replies: t.replies.map((r) => ({
                id: r.id,
                author: r.author.fullName,
                message: r.content,
                createdAt: r.createdAt,
              })),
            }),
          );
        } catch {
          return [];
        }
      }),
    );

    setQaItems(nested.flat());
  }, [courses, loadCourseDetails]);

  useEffect(() => {
    if (view.name !== "qa-reports") return;
    void refreshRealQnaItems();
  }, [view.name, refreshRealQnaItems]);

  // API-35: POST /api/qna/{qnaId}/replies
  const handleQnaReply = async (
    itemId: string,
    message: string,
    file: File | null,
  ) => {
    if (!UUID_REGEX.test(itemId)) return;

    const created = await replyQuestion(itemId, message);
    const reply: QnaReply = {
      id: created.id,
      author: created.author.fullName || currentUserName,
      message: created.content,
      createdAt: created.createdAt,
      fileName: file?.name,
      fileUrl: file ? URL.createObjectURL(file) : undefined,
    };

    setQaItems((previous) =>
      previous.map((item) =>
        item.id === itemId
          ? {
              ...item,
              status: "resolved",
              replies: [...item.replies, reply],
            }
          : item,
      ),
    );
  };

  const handleToggleQnaStatus = (itemId: string) => {
    setQaItems((previous) =>
      previous.map((item) =>
        item.id !== itemId
          ? item
          : {
              ...item,
              status: item.status === "resolved" ? "unresolved" : "resolved",
            },
      ),
    );
  };

  const quizKey = selectedLesson
    ? `${selectedLesson.id}:${quizBuilderState.assignment?.id ?? "new"}`
    : "";

  return (
    <div className="td-root">
      <AppHeader
        active={
          view.name === "dashboard"
            ? "dashboard"
            : view.name === "qa-reports"
              ? "qa-reports"
              : "courses"
        }
        userName={currentUserName}
        onDashboard={goToDashboard}
        onMyCourses={goToCourses}
        onQAReports={() => setView({ name: "qa-reports" })}
      />

      {view.name === "forum" && course ? (
        <CourseForumView
          course={course}
          questions={forumQuestions.filter(
            (question) => question.courseId === course.id,
          )}
          currentUser={currentUserName}
          onBack={() => setView({ name: "course", courseId: course.id })}
          onAddAnswer={handleAddAnswer}
          onEditAnswer={handleEditAnswer}
          onDeleteAnswer={handleDeleteAnswer}
        />
      ) : view.name === "lesson" && course && selectedLesson ? (
        selectedAssignment || selectedLesson.type === "assignment" ? (
          <AssignmentDetailView
            course={course}
            lesson={selectedLesson}
            initialAssignment={selectedAssignment ?? undefined}
            onBackToCourse={() =>
              setView({ name: "course", courseId: course.id })
            }
            onBack={() => {
              if (selectedAssignment) {
                setSelectedAssignment(null);
              } else {
                setView({ name: "course", courseId: course.id });
              }
            }}
            onGoToCourses={goToCourses}
          />
        ) : quizBuilderState.open || selectedLesson.type === "quiz" ? (
          <QuizBuilderView
            course={course}
            lesson={selectedLesson}
            initialAssignment={quizBuilderState.assignment}
            quizData={
              quizDataByLesson[quizKey] ?? {
                durationMinutes: 30,
                questions: [],
              }
            }
            onChange={(data) =>
              setQuizDataByLesson((previous) => ({
                ...previous,
                [quizKey]: data,
              }))
            }
            onQuizSaved={(created) =>
              setQuizBuilderState({ open: true, assignment: created })
            }
            onBackToCourse={() =>
              setView({ name: "course", courseId: course.id })
            }
            onBack={() => {
              if (quizBuilderState.open) {
                setQuizBuilderState({ open: false });
              } else {
                setView({ name: "course", courseId: course.id });
              }
            }}
            onGoToCourses={goToCourses}
          />
        ) : selectedLesson.type === "live" ? (
          <LivePracticeView
            course={course}
            lesson={selectedLesson}
            onBack={() => setView({ name: "course", courseId: course.id })}
            onGoToCourses={goToCourses}
          />
        ) : (
          <LessonDetailView
            course={course}
            lesson={selectedLesson}
            onSelectAssignment={(item) => setSelectedAssignment(item)}
            onOpenQuizBuilder={(quizAssignment) =>
              setQuizBuilderState({ open: true, assignment: quizAssignment })
            }
            onQnaMutated={() => void refreshRealQnaItems()}
            onBack={() => setView({ name: "course", courseId: course.id })}
            onGoToCourses={goToCourses}
          />
        )
      ) : view.name === "lesson" && isLoadingCourses ? (
        <main className="td-main td-main--course">
          <p className="td-subtitle">Loading lesson...</p>
        </main>
      ) : showCourse && course ? (
        <CoursePageView
          course={course}
          onBack={goToCourses}
          onEditCourse={() => void handleEditCourse(course.id)}
          onDeleteCourse={() => void handleDeleteCourse(course.id)}
          onChangeStatus={(status) =>
            void handleChangeCourseStatus(course.id, status)
          }
          isUpdatingStatus={isUpdatingStatus}
          actionError={courseActionError}
          hasForum={forumCreatedFor.includes(course.id)}
          onCreateForum={() => handleCreateForum(course.id)}
          onOpenForum={() => setView({ name: "forum", courseId: course.id })}
          onNewLesson={() => setCreatingLessonFor(course.id)}
          onOpenLesson={(lessonId) =>
            setView({
              name: "lesson",
              courseId: course.id,
              lessonId,
            })
          }
          onEditLesson={(lesson) =>
            setEditingLessonFor({ courseId: course.id, lesson })
          }
          onDeleteLesson={(lessonId) => handleDeleteLesson(course.id, lessonId)}
        />
      ) : view.name === "courses" ? (
        <MyCoursesView
          courses={courses}
          userName={currentUserName}
          isLoading={isLoadingCourses}
          loadError={coursesLoadError}
          onNewCourse={() => setCreating(true)}
          onOpenCourse={handleOpenCourse}
        />
      ) : view.name === "qa-reports" ? (
        <QnaReportView
          items={qaItems}
          currentUser={currentUserName}
          onToggleStatus={handleToggleQnaStatus}
          onReply={handleQnaReply}
        />
      ) : (
        <DashboardView
          announcements={MOCK_ANNOUNCEMENTS}
          userName={currentUserName}
          courses={courses}
          unresolvedQaReports={
            qaItems.filter((item) => item.status === "unresolved").length
          }
          onOpenMyCourses={goToCourses}
          onOpenQaReports={() => setView({ name: "qa-reports" })}
          onOpenCourse={handleOpenCourse}
          onOpenLesson={(courseId, lessonId) =>
            setView({ name: "lesson", courseId, lessonId })
          }
        />
      )}

      {creating && (
        <CreateCourseModal
          onClose={() => setCreating(false)}
          onSave={handleSaveCourse}
        />
      )}

      {editingCourse && (
        <CreateCourseModal
          initialCourse={editingCourse}
          onClose={() => setEditingCourse(null)}
          onSave={handleSaveCourse}
        />
      )}

      {(creatingLessonFor || editingLessonFor) && (
        <NewLessonModal
          courseTitle={
            courses.find(
              (item) =>
                item.id === (editingLessonFor?.courseId ?? creatingLessonFor),
            )?.title ?? "Course"
          }
          initialLesson={editingLessonFor?.lesson}
          onClose={() => {
            setCreatingLessonFor(null);
            setEditingLessonFor(null);
          }}
          onSave={handleSaveLesson}
        />
      )}
    </div>
  );
}
