import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { ApiError, errorMessage, logoutApi } from "../api";
import { getMeApi, updateMeApi, type UserProfileDto } from "../api/userApi";
import { useAuth } from "../context";
import type { UserRole } from "../types";

function formatDate(dateStr?: string): string {
  if (!dateStr) return "—";
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function formatRoleLabel(role?: string): string {
  switch (role) {
    case "ADMIN":
      return "Admin";
    case "INSTRUCTOR":
    case "TEACHER":
      return "Instructor";
    case "LEARNER":
    case "STUDENT":
      return "Learner";
    default:
      return role || "Account member";
  }
}

export function ProfilePage() {
  const navigate = useNavigate();
  const { user, updateUser, logout } = useAuth();

  const [profile, setProfile] = useState<UserProfileDto | null>(null);
  const [fullNameInput, setFullNameInput] = useState(user?.fullName ?? "");
  const [isLoading, setIsLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadProfile() {
      setIsLoading(true);
      setError(null);
      try {
        const data = await getMeApi();
        if (!active) return;
        setProfile(data);
        setFullNameInput(data.fullName);
        updateUser({
          id: data.id,
          fullName: data.fullName,
          role: data.role as UserRole,
        });
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          setError(errorMessage(err));
        } else {
          setError(errorMessage(err));
        }
      } finally {
        if (active) setIsLoading(false);
      }
    }

    void loadProfile();
    return () => {
      active = false;
    };
  }, [updateUser]);

  const handleSave = async () => {
    const trimmedName = fullNameInput.trim();
    if (!trimmedName) {
      setError("Full name is required.");
      return;
    }

    setIsSaving(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const updated = await updateMeApi({ fullName: trimmedName });
      setProfile(updated);
      setFullNameInput(updated.fullName);
      setIsEditing(false);
      setSuccessMessage("Your profile has been updated.");
      updateUser({
        id: updated.id,
        fullName: updated.fullName,
        role: updated.role as UserRole,
      });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancel = () => {
    setFullNameInput(profile?.fullName ?? user?.fullName ?? "");
    setIsEditing(false);
    setError(null);
    setSuccessMessage(null);
  };

  const handleLogout = () => {
    const refreshToken = localStorage.getItem("refreshToken");
    logout();
    navigate("/landing", { replace: true });

    if (refreshToken) {
      void logoutApi(refreshToken).catch((err: unknown) => {
        console.error(
          "Could not revoke the server refresh token during logout.",
          err,
        );
      });
    }
  };

  const handleGoBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
      return;
    }

    const role = profile?.role ?? user?.role;
    if (role === "ADMIN") {
      navigate("/admin/users");
    } else if (role === "INSTRUCTOR" || role === "TEACHER") {
      navigate("/teacher/dashboard");
    } else {
      navigate("/student/dashboard");
    }
  };

  const displayName = profile?.fullName ?? user?.fullName ?? "User";
  const displayEmail = profile?.email ?? "—";
  const displayRole = profile?.role ?? user?.role;
  const displayStatus = profile?.status ?? "—";
  const displayCreatedAt = formatDate(profile?.createdAt);
  const initial = displayName.trim().charAt(0).toUpperCase() || "U";

  return (
    <main className="min-h-screen bg-slate-50/60 px-4 py-8 text-slate-800 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Back Button */}
        <div>
          <button
            type="button"
            onClick={handleGoBack}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-2xs transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Go back</span>
          </button>
        </div>

        {/* Heading */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <p className="mb-1.5 text-xs font-bold tracking-widest text-slate-500 uppercase">
              ACCOUNT SETTINGS
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              My Profile
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              View your account details and update your display name.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            {!isEditing && (
              <button
                className="min-h-10 cursor-pointer rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
                type="button"
                disabled={isLoading || !profile}
                onClick={() => {
                  setIsEditing(true);
                  setError(null);
                  setSuccessMessage(null);
                }}
              >
                Edit profile
              </button>
            )}
            <button
              className="min-h-10 cursor-pointer rounded-lg border border-red-200 bg-white px-4 py-2 text-sm font-semibold text-red-700 transition-colors hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-400"
              type="button"
              onClick={handleLogout}
            >
              Log out
            </button>
          </div>
        </div>

        {error && (
          <div
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            role="alert"
          >
            {error}
          </div>
        )}

        {successMessage && (
          <div
            className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700"
            role="status"
          >
            {successMessage}
          </div>
        )}

        {isLoading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500 shadow-2xs">
            Loading profile...
          </div>
        ) : (
          <div className="grid grid-cols-1 items-start gap-6 md:grid-cols-[280px_minmax(0,1fr)]">
            {/* Left Summary Card */}
            <aside className="flex flex-col items-center rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-2xs">
              <div
                className="mb-4 grid h-22 w-22 place-items-center rounded-full bg-indigo-600 text-3xl font-bold text-white"
                aria-hidden="true"
              >
                {initial}
              </div>

              <h2 className="text-lg font-semibold break-words text-slate-900">
                {displayName}
              </h2>
              <p className="mt-1.5 mb-3.5 text-xs break-all text-slate-500">
                {displayEmail}
              </p>
              <span className="inline-flex rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                {formatRoleLabel(displayRole)}
              </span>

              <div className="my-5 h-px w-full bg-slate-200" />

              <div className="flex w-full flex-col gap-1 text-left">
                <span className="text-xs text-slate-500">Account status</span>
                <span className="text-sm font-semibold text-slate-900">
                  {displayStatus}
                </span>
              </div>

              <div className="my-5 h-px w-full bg-slate-200" />

              <div className="flex w-full flex-col gap-1 text-left">
                <span className="text-xs text-slate-500">Member since</span>
                <span className="text-sm font-semibold text-slate-900">
                  {displayCreatedAt}
                </span>
              </div>

              <p className="mt-6 text-xs leading-relaxed text-slate-500">
                Your profile is shared across the learning platform.
              </p>
            </aside>

            {/* Right Personal Information Card */}
            <div className="flex min-w-0 flex-col gap-6">
              <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
                <div className="mb-6">
                  <h2 className="text-base font-semibold text-slate-900">
                    Personal information
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500">
                    Only your full name can be modified. Email, role, and status
                    are managed by the system.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                  <label className="flex min-w-0 flex-col gap-2 text-xs font-semibold text-slate-700">
                    <span>Full name</span>
                    <input
                      type="text"
                      value={fullNameInput}
                      placeholder="Enter your full name"
                      disabled={!isEditing || isSaving}
                      onChange={(event) => {
                        setFullNameInput(event.target.value);
                        setError(null);
                      }}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-900 transition-colors focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none disabled:cursor-default disabled:bg-slate-50 disabled:text-slate-600"
                    />
                  </label>

                  <label className="flex min-w-0 flex-col gap-2 text-xs font-semibold text-slate-700">
                    <span>Email address</span>
                    <input
                      type="email"
                      value={displayEmail}
                      readOnly
                      aria-describedby="profile-email-help"
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-normal text-slate-500 focus:outline-none"
                    />
                    <small
                      id="profile-email-help"
                      className="text-[11px] font-normal text-slate-500"
                    >
                      Email address cannot be modified.
                    </small>
                  </label>

                  <label className="flex min-w-0 flex-col gap-2 text-xs font-semibold text-slate-700">
                    <span>Role</span>
                    <input
                      type="text"
                      value={formatRoleLabel(displayRole)}
                      readOnly
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-normal text-slate-500 focus:outline-none"
                    />
                  </label>

                  <label className="flex min-w-0 flex-col gap-2 text-xs font-semibold text-slate-700">
                    <span>Account status</span>
                    <input
                      type="text"
                      value={displayStatus}
                      readOnly
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-normal text-slate-500 focus:outline-none"
                    />
                  </label>
                </div>
              </section>

              {isEditing && (
                <div className="flex justify-end gap-3 pb-4">
                  <button
                    className="min-h-10 cursor-pointer rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                    type="button"
                    disabled={isSaving}
                    onClick={handleCancel}
                  >
                    Cancel
                  </button>

                  <button
                    className="min-h-10 cursor-pointer rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
                    type="button"
                    disabled={isSaving}
                    onClick={handleSave}
                  >
                    {isSaving ? "Saving..." : "Save changes"}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
