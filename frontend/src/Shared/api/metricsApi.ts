import { apiClient, unwrap } from "./client";
import type { CourseMetricsItem, PageResponse } from "./types";

export interface CourseMetricsQuery {
  courseId?: string;
  page?: number;
  size?: number;
}

export function getCourseMetrics(
  query: CourseMetricsQuery = {},
): Promise<PageResponse<CourseMetricsItem>> {
  return unwrap(
    apiClient.get("/metrics/courses", {
      params: {
        courseId: query.courseId || undefined,
        page: query.page ?? 0,
        size: query.size ?? 20,
      },
    }),
  );
}
