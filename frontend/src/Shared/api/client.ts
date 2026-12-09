import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios'
import type { ApiEnvelope } from './types'

export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL ?? '/api',
  headers: { 'Content-Type': 'application/json' },
})

export interface RefreshTokenRequest {
  refreshToken: string
}

export interface RefreshTokenResponse {
  data: {
    accessToken: string
    expiresIn: number
  }
}

export async function refreshAccessTokenApi(refreshToken: string): Promise<RefreshTokenResponse> {
  const response = await apiClient.post<RefreshTokenResponse>(
    '/auth/refresh',
    { refreshToken } satisfies RefreshTokenRequest,
  )
  return response.data
}

apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const isPublicAuthRequest =
    config.url?.includes('/auth/refresh') ||
    config.url?.includes('/auth/forgot-password') ||
    config.url?.includes('/auth/reset-password')
  const token = localStorage.getItem('accessToken')
  if (token && config.headers && !isPublicAuthRequest) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

interface RetryableRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean
}

let refreshPromise: Promise<string> | null = null

function clearSessionAndNotify() {
  localStorage.removeItem('accessToken')
  localStorage.removeItem('refreshToken')
  localStorage.removeItem('user')
  window.dispatchEvent(new CustomEvent('auth:session-expired'))
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<ApiEnvelope<unknown>>) => {
    const originalRequest = error.config as RetryableRequestConfig | undefined
    const status = error.response?.status
    const errorCode = error.response?.data?.errorCode
    const requestUrl = originalRequest?.url ?? ''

    const isAuthEndpoint =
      requestUrl.includes('/auth/refresh') ||
      requestUrl.includes('/auth/login') ||
      requestUrl.includes('/auth/logout')

    if (
      status === 401 &&
      errorCode === 'TOKEN_EXPIRED' &&
      originalRequest &&
      !originalRequest._retry &&
      !isAuthEndpoint
    ) {
      const refreshToken = localStorage.getItem('refreshToken')
      if (!refreshToken) {
        clearSessionAndNotify()
        return Promise.reject(error)
      }

      originalRequest._retry = true

      try {
        if (!refreshPromise) {
          refreshPromise = refreshAccessTokenApi(refreshToken)
            .then((res) => {
              const newAccessToken = res.data.accessToken
              localStorage.setItem('accessToken', newAccessToken)
              return newAccessToken
            })
            .finally(() => {
              refreshPromise = null
            })
        }

        const newAccessToken = await refreshPromise
        if (originalRequest.headers) {
          originalRequest.headers.Authorization = `Bearer ${newAccessToken}`
        }
        return apiClient(originalRequest)
      } catch (refreshError) {
        clearSessionAndNotify()
        return Promise.reject(refreshError)
      }
    }

    return Promise.reject(error)
  },
)

export class ApiError extends Error {
  status: number
  code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

const FRIENDLY_MESSAGES: Record<string, string> = {
  ACCOUNT_SUSPENDED: 'This account has been suspended.',
  ALREADY_ENROLLED: 'You are already enrolled in this course.',
  COURSE_NOT_PUBLISHED: 'This course is not published yet.',
  FORBIDDEN: 'You do not have permission to do this.',
  UNAUTHORIZED: 'Please log in to continue.',
  TOKEN_EXPIRED: 'Your session has expired. Please log in again.',
  INVALID_REFRESH_TOKEN: 'Your session is invalid or expired. Please log in again.',
  INVALID_RESET_TOKEN: 'This password reset link is invalid, expired, or has already been used.',
  VALIDATION_ERROR: 'Some fields are invalid.',
  COURSE_NOT_FOUND: 'Course not found.',
  EMAIL_ALREADY_EXISTS: 'The provided email is already registered.',
}

function toApiError(error: AxiosError<ApiEnvelope<unknown>>): ApiError {
  if (!error.response) {
    return new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server. Is the backend running?')
  }
  const { status, data } = error.response
  const code = data?.errorCode ?? (status === 403 ? 'FORBIDDEN' : status === 401 ? 'UNAUTHORIZED' : 'INTERNAL_ERROR')
  const message = FRIENDLY_MESSAGES[code] ?? data?.message ?? 'Something went wrong. Please try again.'
  return new ApiError(status, code, message)
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message
  if (axios.isAxiosError(error)) return toApiError(error).message
  if (error instanceof Error) return error.message
  return 'Something went wrong. Please try again.'
}

export async function unwrap<T>(request: Promise<{ data: ApiEnvelope<T> }>): Promise<T> {
  try {
    const { data } = await request
    return data.data as T
  } catch (error) {
    if (axios.isAxiosError<ApiEnvelope<unknown>>(error)) throw toApiError(error)
    throw error
  }
}
