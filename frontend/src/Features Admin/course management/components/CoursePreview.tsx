import React, { useEffect, useState } from 'react';
import {
  Video,
  FileText,
  HelpCircle,
  Users,
  Upload,
  BookOpen,
  User,
  Circle,
  ArrowLeft,
  ExternalLink,
  Calendar,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import type { AssignmentDto, QnaThreadDto } from '@shared/api';
import { Course, Lesson, LessonType } from '../types';

function formatDate(dateStr?: string): string {
  if (!dateStr) return '—';
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function formatDateTime(value?: string | null): string {
  if (!value) return 'Not set';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString([], {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function timeAgo(iso: string): string {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (min < 1) return 'Just now';
  if (min < 60) return `${min} min ago`;
  const hrs = Math.round(min / 60);
  if (hrs < 24) return `${hrs} h ago`;
  return new Date(iso).toLocaleDateString();
}

interface CoursePreviewProps {
  course: Course;
  onBack: () => void;
  onToggleStatus: (course: Course) => void;
  onDelete: (course: Course) => void;
  onViewMetrics?: (course: Course) => void;
  assignmentsByLessonId?: Record<string, AssignmentDto[]>;
  qnaByLessonId?: Record<string, QnaThreadDto[]>;
  loadingLessonId?: string | null;
  assignmentErrorByLessonId?: Record<string, string>;
  qnaErrorByLessonId?: Record<string, string>;
  onLoadLessonDetails?: (lessonId: string) => void;
}

export const CoursePreview: React.FC<CoursePreviewProps> = ({
  course,
  onBack,
  onToggleStatus,
  onDelete,
  onViewMetrics,
  assignmentsByLessonId = {},
  qnaByLessonId = {},
  loadingLessonId = null,
  assignmentErrorByLessonId = {},
  qnaErrorByLessonId = {},
  onLoadLessonDetails,
}) => {
  const isPublished = course.status === 'PUBLISHED';
  const lessons = course.lessons || [];
  const totalLessons = lessons.length || course.lessonCount || 0;

  const [expandedLessonId, setExpandedLessonId] = useState<string | null>(null);

  useEffect(() => {
    setExpandedLessonId(null);
  }, [course.id]);

  const handleToggleLesson = (lessonId: string) => {
    if (expandedLessonId === lessonId) {
      setExpandedLessonId(null);
      return;
    }

    setExpandedLessonId(lessonId);
    onLoadLessonDetails?.(lessonId);
  };

  const getLessonIcon = (type: LessonType) => {
    switch (type) {
      case 'Video':
        return <Video className="w-4 h-4 text-slate-700" />;
      case 'Document':
        return <FileText className="w-4 h-4 text-slate-700" />;
      case 'Quiz':
        return <HelpCircle className="w-4 h-4 text-slate-700" />;
      case 'Live Practice':
        return <Users className="w-4 h-4 text-slate-700" />;
      case 'Assignment':
        return <Upload className="w-4 h-4 text-slate-700" />;
      default:
        return <FileText className="w-4 h-4 text-slate-700" />;
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Breadcrumb */}
      {/* <nav className="flex items-center gap-2 text-sm">
        <button
          type="button"
          onClick={onBack}
          className="text-slate-500 hover:text-slate-900 transition-colors cursor-pointer"
        >
          Course Management
        </button>
        <span className="text-slate-400 font-medium">&gt;</span>
        <span className="text-slate-900 font-medium">Course Preview</span>
      </nav> */}
      {/* Back to Courses Button */}
      <div>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-800 shadow-2xs hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 text-slate-600" />
          <span>Back to Courses</span>
        </button>
      </div>

      {/* Header and Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {/* Course Info */}
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              {course.title}
            </h1>
            {course.category && (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
                {course.category}
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500 mt-1">
            {course.instructor}
          </p>
        </div>

        {/* Action Toolbar Card */}
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 shadow-2xs flex flex-wrap items-center gap-4 self-start lg:self-auto">
          {/* Status Switch */}
          <div className="flex items-center gap-2.5 text-sm">
            <span
              className={`font-medium ${
                !isPublished ? 'text-slate-900' : 'text-slate-400'
              }`}
            >
              Hidden
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={isPublished}
              onClick={() => onToggleStatus(course)}
              className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer focus:outline-none ${
                isPublished ? 'bg-slate-900' : 'bg-slate-300'
              }`}
            >
              <div
                className={`w-5 h-5 bg-white rounded-full shadow-md transition-transform duration-200 absolute top-0.5 ${
                  isPublished ? 'translate-x-5.5' : 'translate-x-0.5'
                }`}
              />
            </button>
            <span
              className={`font-medium ${
                isPublished ? 'text-slate-900' : 'text-slate-400'
              }`}
            >
              Published
            </span>
          </div>

          <div className="hidden sm:block h-5 w-px bg-slate-200" />

          {/* Enrolment Metrics Button */}
          <button
            type="button"
            onClick={() => onViewMetrics?.(course)}
            className="px-3.5 py-1.5 border border-slate-200 text-slate-900 hover:bg-slate-50 text-sm font-medium rounded-lg transition-colors cursor-pointer"
          >
            Enrolment Metrics
          </button>

          {/* Delete Course Button */}
          <button
            type="button"
            onClick={() => onDelete(course)}
            className="px-3.5 py-1.5 border border-slate-200 text-red-600 hover:bg-red-50 text-sm font-medium rounded-lg transition-colors cursor-pointer"
          >
            Delete Course
          </button>
        </div>
      </div>

      {/* Main 2-Column Body */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Syllabus & Course Details (8/12) */}
        <div className="lg:col-span-8 space-y-6">
          {/* Syllabus Card */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Syllabus</h2>
              <span className="text-sm text-slate-500 font-medium">
                {lessons.length} lessons
              </span>
            </div>

            <div className="divide-y divide-slate-100">
              {lessons.map((lesson: Lesson) => {
                const isExpanded = expandedLessonId === lesson.id;
                const lessonAssignments = assignmentsByLessonId[lesson.id];
                const lessonQna = qnaByLessonId[lesson.id];
                const isLoadingDetails = loadingLessonId === lesson.id;
                const assignmentError = assignmentErrorByLessonId[lesson.id];
                const qnaError = qnaErrorByLessonId[lesson.id];

                return (
                  <div key={lesson.id} className="transition-colors">
                    <button
                      type="button"
                      onClick={() => void handleToggleLesson(lesson.id)}
                      aria-expanded={isExpanded}
                      className="w-full px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/60 transition-colors text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <Circle className="w-4 h-4 text-slate-300 shrink-0" />
                        <div className="p-1 rounded-md bg-slate-50 shrink-0">
                          {getLessonIcon(lesson.type)}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">
                            Lesson {lesson.lessonNumber}: {lesson.title}
                          </p>
                          <p className="text-xs text-slate-500">
                            {lesson.type}
                            {lessonAssignments !== undefined && (
                              <span>
                                {' · '}
                                {lessonAssignments.length} assignment
                                {lessonAssignments.length === 1 ? '' : 's'}
                              </span>
                            )}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        {lesson.contentUrl && (
                          <a
                            href={lesson.contentUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 hover:underline"
                          >
                            <span>Content</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                        {lesson.updatedAt && (
                          <span className="text-xs text-slate-400 font-normal">
                            {formatDate(lesson.updatedAt)}
                          </span>
                        )}
                        {isExpanded ? (
                          <ChevronDown className="w-4 h-4 text-slate-400" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-slate-400" />
                        )}
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="px-6 pb-4 pt-1 bg-slate-50/50 border-t border-slate-100">
                        <div className="pl-7 space-y-2.5">
                          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                            Assignments &amp; Quizzes
                            {lessonAssignments !== undefined
                              ? ` (${lessonAssignments.length})`
                              : ''}
                          </h3>

                          {assignmentError && (
                            <p className="text-xs text-red-600" role="alert">
                              {assignmentError}
                            </p>
                          )}

                          {isLoadingDetails ? (
                            <p className="text-xs text-slate-500">
                              Loading assignments &amp; quizzes...
                            </p>
                          ) : lessonAssignments && lessonAssignments.length === 0 ? (
                            <p className="text-xs text-slate-500">
                              No assignments or quizzes attached to this lesson yet.
                            </p>
                          ) : lessonAssignments ? (
                            <ul className="space-y-2">
                              {lessonAssignments.map((item) => (
                                <li
                                  key={item.id}
                                  className="bg-white border border-slate-200 rounded-lg px-3.5 py-2.5 space-y-1"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-sm font-medium text-slate-900">
                                      {item.title}
                                    </span>
                                    <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200 shrink-0">
                                      {item.type === 'QUIZ'
                                        ? 'Quiz'
                                        : 'File Assignment'}
                                    </span>
                                  </div>
                                  <p className="text-xs text-slate-500">
                                    {item.type === 'QUIZ' && item.passScore != null
                                      ? `Pass score: ${item.passScore} · `
                                      : ''}
                                    Due: {formatDateTime(item.deadline)}
                                  </p>
                                  {item.instructions && (
                                    <p className="text-xs text-slate-600 pt-0.5">
                                      {item.instructions}
                                    </p>
                                  )}
                                </li>
                              ))}
                            </ul>
                          ) : null}

                          {/* Lesson Q&A (API-33) */}
                          <div className="pt-2 space-y-2">
                            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                              Lesson Q&amp;A
                              {lessonQna !== undefined ? ` (${lessonQna.length})` : ''}
                            </h3>

                            {qnaError && (
                              <p className="text-xs text-red-600" role="alert">
                                {qnaError}
                              </p>
                            )}

                            {isLoadingDetails ? (
                              <p className="text-xs text-slate-500">
                                Loading Q&amp;A...
                              </p>
                            ) : lessonQna && lessonQna.length === 0 ? (
                              <p className="text-xs text-slate-500">
                                No Q&amp;A threads in this lesson yet.
                              </p>
                            ) : lessonQna ? (
                              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                                {lessonQna.map((thread) => (
                                  <article
                                    key={thread.id}
                                    className="bg-white border border-slate-200 rounded-lg p-3 space-y-2"
                                  >
                                    <div>
                                      <p className="text-xs font-semibold text-slate-900">
                                        {thread.author.fullName}
                                        {thread.author.role === 'INSTRUCTOR'
                                          ? ' · Instructor'
                                          : ''}
                                      </p>
                                      <p className="text-[11px] text-slate-400">
                                        {timeAgo(thread.createdAt)}
                                      </p>
                                    </div>
                                    <p className="text-xs text-slate-700 whitespace-pre-wrap">
                                      {thread.content}
                                    </p>

                                    {thread.replies.length > 0 && (
                                      <div className="space-y-1.5 pl-3 border-l-2 border-slate-200">
                                        {thread.replies.map((reply) => (
                                          <div
                                            key={reply.id}
                                            className="bg-slate-50 border border-slate-200/80 rounded-md px-2.5 py-1.5"
                                          >
                                            <p className="text-[11px] font-semibold text-slate-800">
                                              {reply.author.fullName}
                                              {reply.author.role === 'INSTRUCTOR'
                                                ? ' · Instructor'
                                                : ''}{' '}
                                              <span className="font-normal text-slate-400">
                                                · {timeAgo(reply.createdAt)}
                                              </span>
                                            </p>
                                            <p className="text-xs text-slate-700 mt-0.5 whitespace-pre-wrap">
                                              {reply.content}
                                            </p>
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </article>
                                ))}
                              </div>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
              {lessons.length === 0 && (
                <div className="px-6 py-8 text-center text-sm text-slate-400">
                  No lessons available in this course.
                </div>
              )}
            </div>
          </div>

          {/* Description Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-2xs space-y-2.5">
            <h2 className="text-base font-bold text-slate-900">Description</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              {course.description || 'No description provided.'}
            </p>
          </div>

          {/* Prerequisites Card (only when provided) */}
          {course.prerequisites && course.prerequisites.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-2xs space-y-2.5">
              <h2 className="text-base font-bold text-slate-900">Prerequisites</h2>
              <div className="text-sm text-slate-600 space-y-1.5 leading-relaxed">
                {course.prerequisites.map((req, idx) => (
                  <p key={idx}>• {req}</p>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Aside Cards (4/12) */}
        <div className="lg:col-span-4 space-y-6">
          {/* About this course */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-2xs space-y-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                About this course
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">Description</p>
            </div>

            <div className="space-y-3 pt-1">
              <div className="flex items-center gap-3 text-sm text-slate-700">
                <BookOpen className="w-4 h-4 text-slate-500 shrink-0" />
                <span>{totalLessons} lessons</span>
              </div>
              <div className="flex items-center gap-3 text-sm text-slate-700">
                <Users className="w-4 h-4 text-slate-500 shrink-0" />
                <span>{course.livePracticesCount ?? 0} live practice</span>
              </div>
              {course.createdAt && (
                <div className="flex items-center gap-3 text-sm text-slate-700">
                  <Calendar className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>Created {formatDate(course.createdAt)}</span>
                </div>
              )}
              {course.updatedAt && (
                <div className="flex items-center gap-3 text-sm text-slate-700">
                  <Calendar className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>Updated {formatDate(course.updatedAt)}</span>
                </div>
              )}
              <div className="flex items-center gap-3 text-sm text-slate-700">
                <User className="w-4 h-4 text-slate-500 shrink-0" />
                <span>{course.enrolments || course.studentCount || 0} students</span>
              </div>
            </div>
          </div>

          {/* Course Forum Link */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-2xs space-y-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Course forum</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {course.forumThreadsCount || 0} threads  {' '}
                {course.unansweredThreadsCount || 0} unanswered
              </p>
            </div>

            <button
              type="button"
              className="w-full py-2.5 px-4 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-900 hover:bg-slate-50 transition-colors shadow-2xs cursor-pointer"
            >
              Open forum
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
