"use client";

import { useState, type FormEvent } from "react";
import { CloseIcon, ShieldIcon, UserIcon } from "@/components/icons";
import {
  changeMyPassword,
  updateMyProfile,
  type UserProfile,
} from "@/lib/api";

type ProfileModalProps = {
  user: UserProfile;
  onUserUpdated: (updated: UserProfile) => void;
  onClose: () => void;
};

export const ProfileModal = ({
  user,
  onUserUpdated,
  onClose,
}: ProfileModalProps) => {
  const [displayName, setDisplayName] = useState(user.display_name);
  const [email, setEmail] = useState(user.email);
  const [profileStatus, setProfileStatus] = useState("");
  const [profileError, setProfileError] = useState("");
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwStatus, setPwStatus] = useState("");
  const [pwError, setPwError] = useState("");
  const [isSavingPw, setIsSavingPw] = useState(false);

  const handleSaveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setProfileError("");
    setProfileStatus("");
    setIsSavingProfile(true);
    try {
      const updated = await updateMyProfile({
        display_name: displayName.trim(),
        email: email.trim(),
      });
      onUserUpdated(updated);
      setProfileStatus("Profile updated.");
    } catch (err) {
      setProfileError(
        err instanceof Error ? err.message : "Failed to update profile."
      );
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleChangePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPwError("");
    setPwStatus("");
    if (newPassword.length < 4) {
      setPwError("New password must be at least 4 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError("New passwords do not match.");
      return;
    }
    setIsSavingPw(true);
    try {
      await changeMyPassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPwStatus("Password updated.");
    } catch (err) {
      setPwError(
        err instanceof Error ? err.message : "Failed to change password."
      );
    } finally {
      setIsSavingPw(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Account Settings"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#032147]/45 p-4 backdrop-blur-xs"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[var(--purple-border)] bg-white shadow-[var(--shadow)]">
        <div className="h-1.5 w-full bg-gradient-to-r from-[var(--accent-yellow)] via-[var(--primary-blue)] to-[var(--secondary-purple)]" />

        <div className="flex items-center justify-between border-b border-[var(--purple-border)] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <UserIcon className="h-5 w-5 text-[var(--secondary-purple)]" />
            <div>
              <h2 className="font-display text-lg font-semibold text-[var(--navy-dark)]">
                Account Settings
              </h2>
              <p className="text-xs text-[var(--gray-text)]">
                @{user.username}
              </p>
            </div>
            <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-[var(--purple-soft)] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--secondary-purple)]">
              {user.role === "admin" && <ShieldIcon className="h-3 w-3" />}
              {user.role}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close account settings"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--gray-text)] transition hover:bg-[var(--purple-soft)] hover:text-[var(--navy-dark)]"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-6 p-6">
          <form
            onSubmit={handleSaveProfile}
            autoComplete="off"
            className="space-y-3.5"
          >
            <h3 className="font-display text-sm font-semibold uppercase tracking-wider text-[var(--navy-dark)]">
              Profile Details
            </h3>
            <div>
              <label
                htmlFor="profile-display-name"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--gray-text)]"
              >
                Display name
              </label>
              <input
                id="profile-display-name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--purple-border)] bg-[var(--purple-surface)]/50 px-3.5 py-2.5 text-sm font-medium text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)] focus:bg-white"
              />
            </div>
            <div>
              <label
                htmlFor="profile-email"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--gray-text)]"
              >
                Email
              </label>
              <input
                id="profile-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="mt-1 w-full rounded-xl border border-[var(--purple-border)] bg-[var(--purple-surface)]/50 px-3.5 py-2.5 text-sm font-medium text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)] focus:bg-white"
              />
            </div>
            {profileError && (
              <p role="alert" className="text-xs font-medium text-red-600">
                {profileError}
              </p>
            )}
            {profileStatus && (
              <p className="text-xs font-semibold text-[var(--primary-blue)]">
                {profileStatus}
              </p>
            )}
            <button
              type="submit"
              disabled={isSavingProfile}
              className="rounded-full bg-[var(--secondary-purple)] px-4 py-2 text-xs font-semibold uppercase tracking-wider text-white transition hover:bg-[var(--purple-deep)] disabled:opacity-50"
            >
              {isSavingProfile ? "Saving..." : "Save profile"}
            </button>
          </form>

          <hr className="border-[var(--purple-border)]" />

          <form
            onSubmit={handleChangePassword}
            autoComplete="off"
            className="space-y-3.5"
          >
            <input
              type="text"
              name="username"
              autoComplete="username"
              value={user.username}
              readOnly
              tabIndex={-1}
              aria-hidden="true"
              className="sr-only"
            />
            <h3 className="font-display text-sm font-semibold uppercase tracking-wider text-[var(--navy-dark)]">
              Change Password
            </h3>
            <div>
              <label
                htmlFor="current-password"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--gray-text)]"
              >
                Current password
              </label>
              <input
                id="current-password"
                name="current-password"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
                className="mt-1 w-full rounded-xl border border-[var(--purple-border)] bg-[var(--purple-surface)]/50 px-3.5 py-2.5 text-sm font-medium text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)] focus:bg-white"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="new-password"
                  className="block text-xs font-semibold uppercase tracking-wider text-[var(--gray-text)]"
                >
                  New password
                </label>
                <input
                  id="new-password"
                  name="new-password"
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  className="mt-1 w-full rounded-xl border border-[var(--purple-border)] bg-[var(--purple-surface)]/50 px-3.5 py-2.5 text-sm font-medium text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)] focus:bg-white"
                />
              </div>
              <div>
                <label
                  htmlFor="confirm-new-password"
                  className="block text-xs font-semibold uppercase tracking-wider text-[var(--gray-text)]"
                >
                  Confirm new password
                </label>
                <input
                  id="confirm-new-password"
                  name="confirm-new-password"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  className="mt-1 w-full rounded-xl border border-[var(--purple-border)] bg-[var(--purple-surface)]/50 px-3.5 py-2.5 text-sm font-medium text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)] focus:bg-white"
                />
              </div>
            </div>
            {pwError && (
              <p role="alert" className="text-xs font-medium text-red-600">
                {pwError}
              </p>
            )}
            {pwStatus && (
              <p className="text-xs font-semibold text-[var(--primary-blue)]">
                {pwStatus}
              </p>
            )}
            <button
              type="submit"
              disabled={isSavingPw}
              className="rounded-full bg-[var(--secondary-purple)] px-4 py-2 text-xs font-semibold uppercase tracking-wider text-white transition hover:bg-[var(--purple-deep)] disabled:opacity-50"
            >
              {isSavingPw ? "Updating..." : "Update password"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
