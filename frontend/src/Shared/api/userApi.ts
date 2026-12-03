import { apiClient, unwrap } from './client'
import type { UserRole } from '@shared/types'

export interface UserProfileDto {
  id: string
  fullName: string
  email: string
  role: UserRole | string
  status: string
  createdAt: string
}

export interface UpdateProfileRequest {
  fullName: string
}

export async function getMeApi(): Promise<UserProfileDto> {
  return unwrap<UserProfileDto>(apiClient.get('/users/me'))
}

export async function updateMeApi(payload: UpdateProfileRequest): Promise<UserProfileDto> {
  return unwrap<UserProfileDto>(apiClient.put('/users/me', payload))
}
