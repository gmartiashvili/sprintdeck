"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import clsx from "clsx";
import {
  CloseIcon,
  PlusIcon,
  SearchIcon,
  ShieldIcon,
  TrashIcon,
  UsersIcon,
} from "@/components/icons";
import {
  adminCreateUser,
  adminDeleteUser,
  adminUpdateUser,
  listAdminUsers,
  type AdminUser,
  type UserRole,
} from "@/lib/api";

type UserManagementModalProps = {
  currentUserId: number;
  onDirectoryChanged: () => void;
  onClose: () => void;
};

export const UserManagementModal = ({
  currentUserId,
  onDirectoryChanged,
  onClose,
}: UserManagementModalProps) => {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [statusMsg, setStatusMsg] = useState("");

  const [newUsername, setNewUsername] = useState("");
  const [newDisplayName, setNewDisplayName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState<UserRole>("member");
  const [isCreating, setIsCreating] = useState(false);

  const [resetUserId, setResetUserId] = useState<number | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState("");
  const [showResetPw, setShowResetPw] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  const refreshUsers = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await listAdminUsers();
      setUsers(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load users.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUsers();
  }, [refreshUsers]);

  const handleCreateUser = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!newUsername.trim() || !newPassword) {
      return;
    }
    if (newPassword.length < 4) {
      setError("Password must be at least 4 characters.");
      return;
    }
    setError("");
    setStatusMsg("");
    setIsCreating(true);
    try {
      const created = await adminCreateUser({
        username: newUsername.trim(),
        password: newPassword,
        display_name: newDisplayName.trim(),
        email: newEmail.trim(),
        role: newRole,
      });
      setUsers((prev) => [...prev, created]);
      setNewUsername("");
      setNewDisplayName("");
      setNewEmail("");
      setNewPassword("");
      setNewRole("member");
      setStatusMsg(`Created user @${created.username}.`);
      onDirectoryChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create user.");
    } finally {
      setIsCreating(false);
    }
  };

  const handleToggleRole = async (target: AdminUser) => {
    setError("");
    setStatusMsg("");
    const nextRole: UserRole = target.role === "admin" ? "member" : "admin";
    try {
      const updated = await adminUpdateUser(target.id, { role: nextRole });
      setUsers((prev) => prev.map((u) => (u.id === target.id ? updated : u)));
      setStatusMsg(`Updated @${target.username} role to ${nextRole}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update role.");
    }
  };

  const handleToggleActive = async (target: AdminUser) => {
    setError("");
    setStatusMsg("");
    try {
      const updated = await adminUpdateUser(target.id, {
        is_active: !target.is_active,
      });
      setUsers((prev) => prev.map((u) => (u.id === target.id ? updated : u)));
      setStatusMsg(
        `${updated.is_active ? "Activated" : "Deactivated"} @${target.username}.`
      );
      onDirectoryChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update status.");
    }
  };

  const handleResetPassword = async (target: AdminUser) => {
    if (resetPasswordValue.length < 4) {
      setError("Password must be at least 4 characters.");
      return;
    }
    setError("");
    setStatusMsg("");
    setIsResetting(true);
    try {
      await adminUpdateUser(target.id, { password: resetPasswordValue });
      setResetUserId(null);
      setResetPasswordValue("");
      setShowResetPw(false);
      setStatusMsg(`Password reset complete for @${target.username}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reset password.");
    } finally {
      setIsResetting(false);
    }
  };

  const handleDelete = async (target: AdminUser) => {
    setError("");
    setStatusMsg("");
    try {
      await adminDeleteUser(target.id);
      setUsers((prev) => prev.filter((u) => u.id !== target.id));
      setStatusMsg(`Deleted @${target.username}.`);
      onDirectoryChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete user.");
    }
  };

  const filteredUsers = users.filter((u) => {
    if (u.id === resetUserId) return true;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      u.username.toLowerCase().includes(q) ||
      u.display_name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q)
    );
  });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="User Management"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#032147]/45 p-4 backdrop-blur-xs"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[var(--purple-border)] bg-white shadow-[var(--shadow)]">
        <div className="h-1.5 w-full bg-gradient-to-r from-[var(--accent-yellow)] via-[var(--primary-blue)] to-[var(--secondary-purple)]" />

        <div className="flex items-center justify-between border-b border-[var(--purple-border)] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <UsersIcon className="h-5 w-5 text-[var(--primary-blue)]" />
            <div>
              <h2 className="font-display text-lg font-semibold text-[var(--navy-dark)]">
                User Management
              </h2>
              <p className="text-xs text-[var(--gray-text)]">
                Manage workspace accounts, roles, and access status
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close user management"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--gray-text)] transition hover:bg-[var(--purple-soft)] hover:text-[var(--navy-dark)]"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto p-6">
          <form
            onSubmit={handleCreateUser}
            autoComplete="off"
            className="rounded-2xl border border-[var(--purple-border)] bg-[var(--purple-surface)]/50 p-4"
          >
            <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-[var(--navy-dark)]">
              Create Workspace User
            </h3>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <input
                name="create_member_login"
                autoComplete="off"
                data-lpignore="true"
                data-1p-ignore="true"
                data-form-type="other"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                placeholder="Username *"
                aria-label="New user username"
                required
                className="rounded-xl border border-[var(--purple-border)] bg-white px-3 py-2 text-sm text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
              />
              <input
                name="create_member_display"
                autoComplete="off"
                data-lpignore="true"
                data-1p-ignore="true"
                value={newDisplayName}
                onChange={(e) => setNewDisplayName(e.target.value)}
                placeholder="Display name"
                aria-label="New user display name"
                className="rounded-xl border border-[var(--purple-border)] bg-white px-3 py-2 text-sm text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
              />
              <input
                type="email"
                name="create_member_email"
                autoComplete="off"
                data-lpignore="true"
                data-1p-ignore="true"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="Email"
                aria-label="New user email"
                className="rounded-xl border border-[var(--purple-border)] bg-white px-3 py-2 text-sm text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
              />
              <input
                type="password"
                name="create_member_secret"
                autoComplete="new-password"
                data-lpignore="true"
                data-1p-ignore="true"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Password *"
                aria-label="New user password"
                required
                className="rounded-xl border border-[var(--purple-border)] bg-white px-3 py-2 text-sm text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
              />
              <div className="flex items-center gap-2">
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as UserRole)}
                  aria-label="New user role"
                  className="min-w-0 flex-1 rounded-xl border border-[var(--purple-border)] bg-white px-2.5 py-2 text-sm text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
                >
                  <option value="member">Member</option>
                  <option value="admin">Admin</option>
                </select>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--secondary-purple)] px-3.5 py-2 text-xs font-semibold uppercase tracking-wider text-white transition hover:bg-[var(--purple-deep)] disabled:opacity-50"
                >
                  <PlusIcon className="h-3.5 w-3.5" />
                  Add
                </button>
              </div>
            </div>
          </form>

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700"
            >
              {error}
            </p>
          )}
          {statusMsg && (
            <p className="rounded-xl border border-[#209dd7]/30 bg-[#209dd7]/10 px-4 py-2.5 text-xs font-semibold text-[var(--primary-blue)]">
              {statusMsg}
            </p>
          )}

          <div className="space-y-3">
            <form
              role="search"
              autoComplete="off"
              onSubmit={(e) => e.preventDefault()}
              className="flex flex-wrap items-center justify-between gap-3"
            >
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--gray-text)]">
                Accounts ({filteredUsers.length})
              </span>
              <div className="relative w-full sm:w-64">
                <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--gray-text)]" />
                <input
                  type="search"
                  name="admin_directory_filter_query"
                  autoComplete="off"
                  spellCheck={false}
                  data-lpignore="true"
                  data-1p-ignore="true"
                  data-form-type="other"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter users..."
                  aria-label="Filter users"
                  className="w-full rounded-full border border-[var(--purple-border)] bg-[var(--purple-surface)]/50 py-1.5 pl-9 pr-8 text-xs font-medium text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)] focus:bg-white"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    aria-label="Clear user filter"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--gray-text)] hover:text-[var(--navy-dark)]"
                  >
                    <CloseIcon className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </form>

            {isLoading ? (
              <p className="py-6 text-center text-sm text-[var(--gray-text)]">
                Loading users...
              </p>
            ) : (
              <div className="divide-y divide-[var(--purple-border)] rounded-2xl border border-[var(--purple-border)]">
                {filteredUsers.map((u) => {
                  const isSelf = u.id === currentUserId;
                  return (
                    <div
                      key={u.id}
                      data-testid={`admin-user-row-${u.username}`}
                      className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display text-sm font-semibold text-[var(--navy-dark)]">
                            {u.display_name}
                          </span>
                          <span className="text-xs text-[var(--gray-text)]">
                            @{u.username}
                          </span>
                          <span
                            className={clsx(
                              "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide",
                              u.role === "admin"
                                ? "bg-[var(--purple-soft)] text-[var(--secondary-purple)]"
                                : "bg-[#209dd7]/10 text-[var(--primary-blue)]"
                            )}
                          >
                            {u.role === "admin" && (
                              <ShieldIcon className="h-3 w-3" />
                            )}
                            {u.role}
                          </span>
                          <span
                            className={clsx(
                              "rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide",
                              u.is_active
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-red-50 text-red-700"
                            )}
                          >
                            {u.is_active ? "Active" : "Deactivated"}
                          </span>
                          {isSelf && (
                            <span className="rounded-full bg-[#ecad0a]/20 px-2 py-0.5 text-[10px] font-semibold uppercase text-[var(--navy-dark)]">
                              You
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-[var(--gray-text)]">
                          {u.email ? `${u.email} · ` : ""}
                          {u.board_count} owned{" "}
                          {u.board_count === 1 ? "board" : "boards"}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {resetUserId === u.id ? (
                          <form
                            autoComplete="off"
                            onSubmit={(e) => {
                              e.preventDefault();
                              void handleResetPassword(u);
                            }}
                            className="flex flex-wrap items-center gap-1.5"
                          >
                            {/* Paired read-only username stops browser password manager from autofilling the search box above */}
                            <input
                              type="text"
                              name="username"
                              autoComplete="username"
                              value={u.username}
                              readOnly
                              tabIndex={-1}
                              aria-hidden="true"
                              className="sr-only"
                            />
                            <input
                              type={showResetPw ? "text" : "password"}
                              name="reset_member_new_password"
                              autoComplete="new-password"
                              data-lpignore="true"
                              data-1p-ignore="true"
                              value={resetPasswordValue}
                              onChange={(e) =>
                                setResetPasswordValue(e.target.value)
                              }
                              placeholder="New password"
                              aria-label={`Reset password for ${u.username}`}
                              autoFocus
                              className="w-36 rounded-lg border border-[var(--primary-blue)] bg-white px-2.5 py-1 text-xs text-[var(--navy-dark)] outline-none focus:ring-2 focus:ring-[#209dd7]/20"
                            />
                            <button
                              type="button"
                              onClick={() => setShowResetPw((v) => !v)}
                              className="rounded-full border border-[var(--purple-border)] px-2 py-1 text-[11px] font-medium text-[var(--gray-text)] hover:text-[var(--navy-dark)]"
                            >
                              {showResetPw ? "Hide" : "Show"}
                            </button>
                            <button
                              type="submit"
                              disabled={isResetting}
                              className="rounded-full bg-[var(--secondary-purple)] px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-[var(--purple-deep)] disabled:opacity-50"
                            >
                              {isResetting ? "Saving..." : "Save"}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setResetUserId(null);
                                setResetPasswordValue("");
                                setShowResetPw(false);
                              }}
                              className="rounded-full border border-[var(--purple-border)] px-2 py-1 text-[11px] text-[var(--gray-text)] hover:text-[var(--navy-dark)]"
                            >
                              Cancel
                            </button>
                          </form>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setError("");
                              setStatusMsg("");
                              setResetUserId(u.id);
                              setResetPasswordValue("");
                              setShowResetPw(false);
                            }}
                            className="rounded-full border border-[var(--purple-border)] px-3 py-1 text-xs font-semibold text-[var(--navy-dark)] transition hover:border-[var(--primary-blue)] hover:text-[var(--primary-blue)]"
                          >
                            Reset password
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={isSelf}
                          onClick={() => handleToggleRole(u)}
                          aria-label={
                            u.role === "admin"
                              ? `Make ${u.username} member`
                              : `Make ${u.username} admin`
                          }
                          className="rounded-full border border-[var(--purple-border)] px-3 py-1 text-xs font-semibold text-[var(--navy-dark)] transition hover:border-[var(--primary-blue)] hover:text-[var(--primary-blue)] disabled:opacity-40"
                        >
                          {u.role === "admin" ? "Make member" : "Make admin"}
                        </button>

                        <button
                          type="button"
                          disabled={isSelf}
                          onClick={() => handleToggleActive(u)}
                          aria-label={
                            u.is_active
                              ? `Deactivate ${u.username}`
                              : `Activate ${u.username}`
                          }
                          className="rounded-full border border-[var(--purple-border)] px-3 py-1 text-xs font-semibold text-[var(--navy-dark)] transition hover:border-[var(--accent-yellow)] disabled:opacity-40"
                        >
                          {u.is_active ? "Deactivate" : "Activate"}
                        </button>

                        <button
                          type="button"
                          disabled={isSelf}
                          onClick={() => handleDelete(u)}
                          aria-label={`Delete user ${u.username}`}
                          title="Delete user"
                          className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--gray-text)] transition hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
                        >
                          <TrashIcon className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
