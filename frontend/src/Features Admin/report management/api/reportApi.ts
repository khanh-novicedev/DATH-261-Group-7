import { apiClient } from '@shared/api';
import type { ReportItemDto, ReportListInfo, ReportStatus, ReportAction } from '../types';

export interface ReportResponse {
  success?: boolean;
  message?: string;
  data?: ReportItemDto[] | ReportListInfo;
  items?: ReportItemDto[];
  page?: number;
  size?: number;
  totalElements?: number;
  totalPages?: number;
}

export interface GetReportsParams {
  status?: ReportStatus | 'ALL';
  page?: number;
  size?: number;
}

export async function fetchReports(params: GetReportsParams = {}): Promise<ReportListInfo> {
  const query: Record<string, string | number> = {};

  if (params.page !== undefined) query.page = params.page;
  if (params.size !== undefined) query.size = params.size;
  if (params.status && params.status !== 'ALL') {
    query.status = params.status;
  }

  const response = await apiClient.get<ReportResponse>('/reports', {
    params: query,
  });

  const res = response.data;
  if (!res || !res.data) 
    return {
      items: [],
      page: 0,
      size: 0,
      totalElements: 0,
      totalPages: 0,
    }

  const pageObj = res.data as ReportListInfo;
  const items = Array.isArray(pageObj.items) ? pageObj.items : [];
  return {
    items,
    page: pageObj.page ?? 0,
    size: pageObj.size ?? 20,
    totalElements: pageObj.totalElements ?? items.length,
    totalPages: pageObj.totalPages ?? 1,
  };
}

export interface UpdateReportsParams {
  action: ReportAction,
  note?: string
}

export interface UpdateReportsResponse {
  data?: {
    id: string;
    status: ReportStatus;
    resolvedBy: string;
    resolvedAt: string;
  };
}

export async function updateReport(
  reportId: string,
  params: UpdateReportsParams
): Promise<UpdateReportsResponse> {
  const response = await apiClient.put<UpdateReportsResponse>(
    `/reports/${reportId}/resolve`,
    params
  );
  return response.data ?? {};
}