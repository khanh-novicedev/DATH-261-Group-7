import React from 'react';
import {
  ArrowLeft,
  Calendar,
  Mail,
  Shield,
  Hash,
  UserX,
  UserCheck,
  Loader2,
} from 'lucide-react';
import { User } from '../types';
import { StatusBadge } from './StatusBadge';
import defaultAvatar from '../../../Shared/assets/avatar.png';

interface UserDetailProps {
  user: User;
  isLoading?: boolean;
  onBack: () => void;
  onToggleStatus: (user: User) => void;
}

function formatCreatedAt(dateStr?: string): string {
  if (!dateStr) return '—';
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const UserDetail: React.FC<UserDetailProps> = ({
  user,
  isLoading = false,
  onBack,
  onToggleStatus,
}) => {
  const isSuspended = user.status === 'SUSPENDED';

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Back to Users Button */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-800 shadow-2xs hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 text-slate-600" />
          <span>Back to Users</span>
        </button>

        {isLoading && (
          <div className="inline-flex items-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
            <span>Refreshing details...</span>
          </div>
        )}
      </div>

      {/* Profile Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 py-2">
        <div className="flex items-center gap-4">
          <img
            src={user.avatarUrl || defaultAvatar}
            alt={user.fullName}
            className="w-20 h-20 rounded-full object-cover border-2 border-slate-200 shadow-2xs shrink-0"
          />
          <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              {user.fullName}
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">{user.email}</p>
            <div className="mt-2 flex items-center gap-2">
              <span className="inline-block px-3 py-0.5 bg-blue-50 text-blue-600 rounded-full text-xs font-medium">
                {user.role}
              </span>
              <StatusBadge status={user.status} />
            </div>
          </div>
        </div>

        {/* Action Button: Suspend / Activate Account */}
        <button
          type="button"
          onClick={() => onToggleStatus(user)}
          className={`px-5 py-2.5 rounded-lg text-sm font-medium transition-colors shadow-2xs flex items-center gap-2 cursor-pointer ${
            isSuspended
              ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
              : 'bg-[#EF4444] hover:bg-[#DC2626] text-white'
          }`}
        >
          {isSuspended ? (
            <>
              <UserCheck className="w-4 h-4" />
              <span>Activate Account</span>
            </>
          ) : (
            <>
              <UserX className="w-4 h-4" />
              <span>Suspend Account</span>
            </>
          )}
        </button>
      </div>

      {/* Account Information Card (API-49 fields) */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-2xs">
        <h2 className="text-lg font-semibold text-slate-900 mb-4">
          Account Details
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 divide-y md:divide-y-0">
          <div className="flex items-start gap-3 py-2">
            <Hash className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
            <div>
              <span className="block text-xs text-slate-500">User ID</span>
              <span className="text-sm font-mono text-slate-900 break-all">
                {user.id}
              </span>
            </div>
          </div>

          <div className="flex items-start gap-3 py-2">
            <Mail className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
            <div>
              <span className="block text-xs text-slate-500">Email Address</span>
              <span className="text-sm font-medium text-slate-900">
                {user.email}
              </span>
            </div>
          </div>

          <div className="flex items-start gap-3 py-2">
            <Shield className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
            <div>
              <span className="block text-xs text-slate-500">Role</span>
              <span className="text-sm font-medium text-slate-900">
                {user.role}
              </span>
            </div>
          </div>

          <div className="flex items-start gap-3 py-2">
            <Calendar className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
            <div>
              <span className="block text-xs text-slate-500">Created At</span>
              <span className="text-sm font-medium text-slate-900">
                {formatCreatedAt(user.createdAt)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
