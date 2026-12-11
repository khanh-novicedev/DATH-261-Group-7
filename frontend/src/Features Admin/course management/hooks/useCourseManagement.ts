import { useState, useMemo, useEffect, useCallback } from 'react';
import axios from 'axios';
import { Course, CourseMetricsData, LessonType } from '../types';
import { CourseStatus } from '@shared/types';
// import { initialMetrics } from '../api/mockData';
import { updateCourseStatus, getCatalog, getCourse, CatalogQuery } from '@shared/api/courseApi';
import {
  getCourseMetrics,
  deleteCourse,
  getLessonAssignments,
  getLessonQna,
  errorMessage,
  type AssignmentDto,
  type QnaThreadDto,
} from '@shared/api';
import type { CourseCatalogItem, CourseMetricsItem } from '@shared/api/types';


function mapCatalogItemToCourse(item: CourseCatalogItem): Course {
  return {
    id: item.id,
    title: item.title,
    instructor: item.instructor?.fullName ?? 'Unknown Instructor',
    instructorId: item.instructor?.id,
    category: item.category,
    lessonCount: item.lessonCount,
    enrolments: 0,
    completionRate: 0,
    status: item.status,
    description: item.description ?? '',
    lessons: [],
    prerequisites: [],
    livePracticesCount: 0,
    studentCount: 0,
    forumThreadsCount: 0,
    unansweredThreadsCount: 0,
  };
}

export const useCourseManagement = () => {
  // Get courses
  const [filters, setFilters] = useState<CatalogQuery>({
    keyword: undefined,
    status: undefined,
    category: undefined,
  });
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(10);
  const [totalPages, setTotalPages] = useState(0);
  const [courses, setCourses] = useState<Course[]>([]);
  
  // Get courses details
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
  
  // Hide course
  const [courseToChangeStatus, setCourseToChangeStatus] = useState<Course | null>(null);
  const [courseNewStatus, setCourseNewStatus] = useState<CourseStatus>('HIDDEN');
  const [isChangeStatusModalOpen, setIsChangeStatusModalOpen] = useState(false);
  
  // Metrics
  const [totalElements, setTotalElements] = useState(0);
  const [courseMetricsList, setCourseMetricsList] = useState<CourseMetricsItem[]>([]);
  const [metricsTotalCourses, setMetricsTotalCourses] = useState(0);
  
  // Add course
  // const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  
  // Call API
  const [isLoading, setIsLoading] = useState(false);

  // Error
  const [error, setError] = useState<string | null>(null);

  // ========================== Functions ==========================
  // Get courses
  const handleFilterChange = (newFilters: Partial<CatalogQuery>) => {
    setFilters((prev) => ({ ...prev, ...newFilters }));
    setPage(0);
  };

  const handleSizeChange = (newSize: number) => {
    setSize(newSize);
    setPage(0);
  };


  const loadCourses = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    const activeStatus = filters.status ? filters.status : undefined;
    const activeCategory = filters.category ? filters.category : undefined;

    try {
      const response = await getCatalog({
        keyword: filters.keyword?.trim() || undefined,
        status: activeStatus,
        category: activeCategory,
        page,
        size,
      });

      if (response && Array.isArray(response.items)) {
        const mapped = response.items.map(mapCatalogItemToCourse);
        setCourses(mapped);
        setTotalElements(response.totalElements ?? mapped.length);
        setTotalPages(response.totalPages ?? 1);
      }
    } catch (err: unknown) {
      console.warn('[useCourseManagement] Could not fetch catalog from API, falling back to initial data:', err);
      if (axios.isAxiosError(err) && err.response) {
        const status = err.response.status;
        if (status === 403) {
          setError('You do not have permission to view the course catalog.');
        } else {
          setError(`Error loading course catalog (HTTP ${status}).`);
        }
      }
    } finally {
      setIsLoading(false);
    }
  }, [filters.keyword, filters.status, filters.category, page, size]);

  const loadCourseMetrics = useCallback(async () => {
    try {
      const pageSize = 100;
      const firstPage = await getCourseMetrics({ page: 0, size: pageSize });
      let allItems = firstPage.items ?? [];

      if (firstPage.totalPages > 1) {
        const remainingPages = Array.from(
          { length: firstPage.totalPages - 1 },
          (_, idx) => getCourseMetrics({ page: idx + 1, size: pageSize }),
        );
        const results = await Promise.all(remainingPages);
        allItems = allItems.concat(results.flatMap((res) => res.items ?? []));
      }

      setCourseMetricsList(allItems);
      setMetricsTotalCourses(firstPage.totalElements ?? allItems.length);
    } catch (err: unknown) {
      console.warn('[useCourseManagement] Could not fetch course metrics from API:', err);
      setError((prev) => prev ?? errorMessage(err));
    }
  }, []);

  useEffect(() => {
    loadCourses();
  }, [loadCourses]);

  useEffect(() => {
    loadCourseMetrics();
  }, [loadCourseMetrics]);

  /*const filteredCourses = useMemo(() => {
    return courses.filter((course) => {
      // Search
      const matchesSearch =
        filters.keyword?.trim() === '' ||
        course.title.toLowerCase().includes(filters.keyword ? filters.keyword.toLowerCase() : "") ||
        course.instructor.toLowerCase().includes(filters.keyword ? filters.keyword.toLowerCase() : "");

      // Status
      const matchesStatus =
        filters.status || course.status === filters.status;

      // Visibility
      const matchesVisibility =
        filters.visibility === 'All' || course.status === filters.visibility;

      return matchesSearch && matchesStatus && matchesVisibility;
    });
  }, [courses, filters]);*/

  // Lesson details (assignments & Q&A)
  const [assignmentsByLessonId, setAssignmentsByLessonId] = useState<Record<string, AssignmentDto[]>>({});
  const [qnaByLessonId, setQnaByLessonId] = useState<Record<string, QnaThreadDto[]>>({});
  const [loadingLessonId, setLoadingLessonId] = useState<string | null>(null);
  const [assignmentErrorByLessonId, setAssignmentErrorByLessonId] = useState<Record<string, string>>({});
  const [qnaErrorByLessonId, setQnaErrorByLessonId] = useState<Record<string, string>>({});

  // Get courses details
  const handleSelectCourse = async (course: Course | null) => {
    setSelectedCourse(course);
    setAssignmentsByLessonId({});
    setQnaByLessonId({});
    setLoadingLessonId(null);
    setAssignmentErrorByLessonId({});
    setQnaErrorByLessonId({});
    if (!course) return;

    setError(null);
    try {
      const [detailedResult, metricsResult] = await Promise.allSettled([
        getCourse(course.id),
        getCourseMetrics({ courseId: course.id }),
      ]);

      if (detailedResult.status === 'rejected') {
        throw detailedResult.reason;
      }

      const detailed = detailedResult.value;
      const courseMetric =
        metricsResult.status === 'fulfilled'
          ? metricsResult.value.items?.[0]
          : undefined;
      const mappedLessons = (detailed.lessons ?? [])
        .slice()
        .sort((a, b) => a.sequenceNumber - b.sequenceNumber)
        .map((l) => ({
          id: l.id,
          lessonNumber: l.sequenceNumber,
          title: l.title,
          type: (l.type === 'VIDEO'
            ? 'Video'
            : l.type === 'LIVE_PRACTICE'
              ? 'Live Practice'
              : 'Document') as LessonType,
          contentUrl: l.contentUrl ?? null,
          createdAt: l.createdAt,
          updatedAt: l.updatedAt,
          isUnlocked: true,
        }));

      const parsedPrerequisites = detailed.prerequisites
        ? detailed.prerequisites
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter(Boolean)
        : [];

      const liveCount = (detailed.lessons ?? []).filter(
        (l) => l.type === 'LIVE_PRACTICE',
      ).length;

      setSelectedCourse((prev) => {
        if (!prev || prev.id !== course.id) return prev;
        return {
          ...prev,
          title: detailed.title ?? prev.title,
          description: detailed.description ?? '',
          status: detailed.status ?? prev.status,
          category: detailed.category ?? prev.category,
          instructor: detailed.instructor?.fullName ?? prev.instructor,
          instructorId: detailed.instructor?.id ?? detailed.instructorId ?? prev.instructorId,
          prerequisites: parsedPrerequisites,
          lessons: mappedLessons,
          lessonCount: mappedLessons.length,
          livePracticesCount: liveCount,
          enrolments: courseMetric?.enrolledCount ?? prev.enrolments,
          studentCount: courseMetric?.enrolledCount ?? prev.studentCount,
          completionRate: courseMetric
            ? Math.round(courseMetric.completionRate * 100)
            : prev.completionRate,
          createdAt: detailed.createdAt ?? prev.createdAt,
          updatedAt: detailed.updatedAt ?? prev.updatedAt,
        };
      });
    } catch (err: unknown) {
      if (axios.isAxiosError(err) && err.response) {
        const status = err.response.status;
        if (status === 401) {
          setError('Your session has expired. Please log in again.');
        } else if (status === 404) {
          setError('Course not found.');
        } else {
          setError(`Failed to load course details (HTTP ${status}).`);
        }
      } else {
        setError('Unable to load course details. Please check your network.');
      }
    }
  };

  const loadLessonDetails = useCallback(
    async (lessonId: string) => {
      const hasAssignments = assignmentsByLessonId[lessonId] !== undefined;
      const hasQna = qnaByLessonId[lessonId] !== undefined;
      if (hasAssignments && hasQna) return;

      setLoadingLessonId(lessonId);
      if (!hasAssignments) {
        setAssignmentErrorByLessonId((prev) => {
          const next = { ...prev };
          delete next[lessonId];
          return next;
        });
      }
      if (!hasQna) {
        setQnaErrorByLessonId((prev) => {
          const next = { ...prev };
          delete next[lessonId];
          return next;
        });
      }

      const [assignmentsResult, qnaResult] = await Promise.allSettled([
        hasAssignments
          ? Promise.resolve(assignmentsByLessonId[lessonId])
          : getLessonAssignments(lessonId),
        hasQna
          ? Promise.resolve(qnaByLessonId[lessonId])
          : getLessonQna(lessonId),
      ]);

      if (!hasAssignments) {
        if (assignmentsResult.status === 'fulfilled') {
          setAssignmentsByLessonId((prev) => ({
            ...prev,
            [lessonId]: assignmentsResult.value ?? [],
          }));
        } else {
          setAssignmentErrorByLessonId((prev) => ({
            ...prev,
            [lessonId]: errorMessage(assignmentsResult.reason),
          }));
        }
      }

      if (!hasQna) {
        if (qnaResult.status === 'fulfilled') {
          setQnaByLessonId((prev) => ({
            ...prev,
            [lessonId]: qnaResult.value ?? [],
          }));
        } else {
          setQnaErrorByLessonId((prev) => ({
            ...prev,
            [lessonId]: errorMessage(qnaResult.reason),
          }));
        }
      }

      setLoadingLessonId((prev) => (prev === lessonId ? null : prev));
    },
    [assignmentsByLessonId, qnaByLessonId],
  );

  // Change course status
  // PUBLISHED / DRAFT
  const handleToggleStatus = async (course: Course) => {
    const updatedStatus: CourseStatus = (course.status === 'PUBLISHED' ? 'DRAFT' : 'PUBLISHED');
    setIsLoading(true);
    setError(null);

    try {
      const result = await updateCourseStatus(course.id, updatedStatus);
      const newStatus = result.status;

      setCourses((prev) =>
        prev.map((c) =>
          c.id === course.id ? { ...c, status: newStatus } : c
        )
      );

      if (selectedCourse?.id === course.id) {
        setSelectedCourse((prev) =>
          prev ? { ...prev, status: newStatus } : null
        );
      }
    } catch (err: unknown) {
      handleApiError(err);
    } finally {
      setIsLoading(false);
    }
  };

  // HIDDEN
  const promptDeleteCourse = (course: Course, targetStatus: CourseStatus = 'HIDDEN') => {
    setCourseToChangeStatus(course);
    setCourseNewStatus(targetStatus);
    setIsChangeStatusModalOpen(true);
  };

  const confirmChangeCourseStatus = async () => {
    if (!courseToChangeStatus) return;

    setIsLoading(true);
    setError(null);

    try {
      await deleteCourse(courseToChangeStatus.id);

      setCourses((prev) => prev.filter((c) => c.id !== courseToChangeStatus.id));

      if (selectedCourse?.id === courseToChangeStatus.id) {
        setSelectedCourse(null);
      }
    } catch (err: unknown) {
      setError(errorMessage(err));
    } finally {
      setIsLoading(false);
      setIsChangeStatusModalOpen(false);
      setCourseToChangeStatus(null);
    }
  };

  // Add course
  /*const handleAddCourse = (
    newCourseData: Omit<Course, 'id' | 'enrolments' | 'completionRate'>
  ) => {
    const newCourse: Course = {
      ...newCourseData,
      id: `course-${Date.now()}`,
      enrolments: 0,
      completionRate: 0,
    };
    setCourses((prev) => [newCourse, ...prev]);
  };*/

  // Metrics
  const metricsByCourseId = useMemo(() => {
    const map = new Map<string, CourseMetricsItem>();
    for (const item of courseMetricsList) {
      map.set(item.courseId, item);
    }
    return map;
  }, [courseMetricsList]);

  const enrichedCourses = useMemo(() => {
    return courses.map((course) => {
      const metric = metricsByCourseId.get(course.id);
      if (!metric) return course;
      return {
        ...course,
        enrolments: metric.enrolledCount,
        studentCount: metric.enrolledCount,
        completedCount: metric.completedCount,
        completionRate: Math.round(metric.completionRate * 100),
      };
    });
  }, [courses, metricsByCourseId]);

  const metrics: CourseMetricsData = useMemo(() => {
    const totalCount = metricsTotalCourses || totalElements;
    if (courseMetricsList.length === 0) {
      return { totalEnrolments: 0, completionRate: 0, totalCourses: totalCount };
    }
    const totalEnrolments = courseMetricsList.reduce(
      (acc, m) => acc + (m.enrolledCount ?? 0),
      0,
    );
    const totalCompleted = courseMetricsList.reduce(
      (acc, m) => acc + (m.completedCount ?? 0),
      0,
    );
    const avgCompletion =
      totalEnrolments > 0
        ? Math.round((totalCompleted / totalEnrolments) * 100)
        : 0;

    return {
      totalEnrolments,
      completionRate: avgCompletion,
      totalCourses: totalCount,
    };
  }, [courseMetricsList, metricsTotalCourses, totalElements]);

  // Error
  const handleApiError = (err: unknown) => {
    if (axios.isAxiosError(err) && err.response) {
      const status = err.response.status;
      switch (status) {
        case 400:
          console.error(
            '[CourseManagement] 400 VALIDATION_ERROR – Invalid status value or request body.',
            err.response.data,
          );
          setError('Validation error: Invalid course status provided.');
          break;
        case 403:
          console.error(
            '[CourseManagement] 403 FORBIDDEN – Not course owner or Admin.',
            err.response.data,
          );
          setError('You do not have permission to change this course status.');
          break;
        case 404:
          console.error(
            '[CourseManagement] 404 COURSE_NOT_FOUND – Course ID does not exist.',
            err.response.data,
          );
          setError('Course not found.');
          break;
        default:
          console.error(
            `[CourseManagement] Unexpected HTTP ${status}`,
            err.response.data,
          );
          setError(`An unexpected error occurred (HTTP ${status}).`);
      }
    } else {
      console.error('[CourseManagement] Network / unknown error', err);
      setError('Unable to connect to the server. Please check your network.');
    }
  };

  return {
    courses: enrichedCourses,
    metrics,
    filters,
    selectedCourse,
    courseToChangeStatus,
    courseNewStatus,
    isChangeStatusModalOpen,
    // isAddModalOpen,
    isLoading,
    error,
    page,
    setPage,
    size,
    setSize: handleSizeChange,
    totalPages,
    totalElements,
    loadCourses,
    handleFilterChange,
    setSelectedCourse: handleSelectCourse,
    assignmentsByLessonId,
    qnaByLessonId,
    loadingLessonId,
    assignmentErrorByLessonId,
    qnaErrorByLessonId,
    loadLessonDetails,
    handleToggleStatus,
    promptDeleteCourse,
    confirmChangeCourseStatus,
    // handleAddCourse,
    setIsChangeStatusModalOpen,
    // setIsAddModalOpen,
    setError,
  };
};
