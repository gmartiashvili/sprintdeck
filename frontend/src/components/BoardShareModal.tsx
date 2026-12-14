"use client";

import { useState, type FormEvent } from "react";
import { CloseIcon, PlusIcon, ShareIcon, TrashIcon } from "@/components/icons";
import {
  addBoardMember,
  removeBoardMember,
  type BoardAccessRole,
  type BoardMember,
  type BoardMemberRole,
  type DirectoryUser,
} from "@/lib/api";

type BoardShareModalProps = {
  boardId: number;
  boardName: string;
  accessRole: BoardAccessRole;
  currentUserId: number;
  members: BoardMember[];
  directoryUsers: DirectoryUser[];
  onMembersChanged: (members: BoardMember[]) => void;
  onLeftBoard: () => void;
  onClose: () => void;
};

export const BoardShareModal = ({
  boardId,
  boardName,
  accessRole,
  currentUserId,
  members,
  directoryUsers,
  onMembersChanged,
  onLeftBoard,
  onClose,
}: BoardShareModalProps) => {
  const isOwner = accessRole === "owner";
  const existingUserIds = new Set(members.map((m) => m.user_id));
  const availableUsers = directoryUsers.filter(
    (u) => !existingUserIds.has(u.id)
  );

  const [selectedUsername, setSelectedUsername] = useState(
    availableUsers[0]?.username ?? ""
  );
  const [selectedRole, setSelectedRole] = useState<BoardMemberRole>("editor");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleAddMember = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const targetUsername = selectedUsername.trim();
    if (!targetUsername) return;
    setError("");
    setIsSubmitting(true);
    try {
      const updated = await addBoardMember(boardId, targetUsername, selectedRole);
      onMembersChanged(updated);
      const nextAvailable = directoryUsers.filter(
        (u) => !updated.some((m) => m.user_id === u.id)
      );
      setSelectedUsername(nextAvailable[0]?.username ?? "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to share board.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleChangeRole = async (username: string, role: BoardMemberRole) => {
    setError("");
    try {
      const updated = await addBoardMember(boardId, username, role);
      onMembersChanged(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update member.");
    }
  };

  const handleRemove = async (userId: number) => {
    setError("");
    try {
      const updated = await removeBoardMember(boardId, userId);
      if (userId === currentUserId) {
        onLeftBoard();
        onClose();
      } else {
        onMembersChanged(updated);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove member.");
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Board Collaboration"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#032147]/45 p-4 backdrop-blur-xs"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[var(--purple-border)] bg-white shadow-[var(--shadow)]">
        <div className="h-1.5 w-full bg-gradient-to-r from-[var(--accent-yellow)] via-[var(--primary-blue)] to-[var(--secondary-purple)]" />

        <div className="flex items-center justify-between border-b border-[var(--purple-border)] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <ShareIcon className="h-5 w-5 text-[var(--primary-blue)]" />
            <div>
              <h2 className="font-display text-lg font-semibold text-[var(--navy-dark)]">
                Share &quot;{boardName}&quot;
              </h2>
              <p className="text-xs text-[var(--gray-text)]">
                Collaborate with workspace members
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close board sharing"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--gray-text)] transition hover:bg-[var(--purple-soft)] hover:text-[var(--navy-dark)]"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 p-6">
          {error && (
            <p
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-700"
            >
              {error}
            </p>
          )}

          {isOwner && (
            <form onSubmit={handleAddMember} className="space-y-2.5">
              <label
                htmlFor="share-username"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--gray-text)]"
              >
                Invite Workspace User
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {availableUsers.length > 0 ? (
                  <select
                    id="share-username"
                    value={selectedUsername}
                    onChange={(e) => setSelectedUsername(e.target.value)}
                    className="min-w-0 flex-1 rounded-xl border border-[var(--purple-border)] bg-[var(--purple-surface)]/50 px-3 py-2 text-sm font-medium text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
                  >
                    {availableUsers.map((u) => (
                      <option key={u.id} value={u.username}>
                        {u.display_name} (@{u.username})
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id="share-username"
                    value={selectedUsername}
                    onChange={(e) => setSelectedUsername(e.target.value)}
                    placeholder="Enter username"
                    className="min-w-0 flex-1 rounded-xl border border-[var(--purple-border)] bg-[var(--purple-surface)]/50 px-3 py-2 text-sm font-medium text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
                  />
                )}
                <select
                  value={selectedRole}
                  onChange={(e) =>
                    setSelectedRole(e.target.value as BoardMemberRole)
                  }
                  aria-label="Member role"
                  className="rounded-xl border border-[var(--purple-border)] bg-[var(--purple-surface)]/50 px-3 py-2 text-sm font-medium text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
                >
                  <option value="editor">Editor</option>
                  <option value="viewer">Viewer</option>
                </select>
                <button
                  type="submit"
                  disabled={isSubmitting || !selectedUsername.trim()}
                  className="inline-flex items-center gap-1 rounded-full bg-[var(--secondary-purple)] px-4 py-2 text-xs font-semibold uppercase tracking-wider text-white transition hover:bg-[var(--purple-deep)] disabled:opacity-50"
                >
                  <PlusIcon className="h-3.5 w-3.5" />
                  Share
                </button>
              </div>
            </form>
          )}

          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--gray-text)]">
              Board Members ({members.length})
            </h3>
            <div className="divide-y divide-[var(--purple-border)] rounded-2xl border border-[var(--purple-border)]">
              {members.map((m) => (
                <div
                  key={m.user_id}
                  className="flex items-center justify-between gap-2 px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate font-display text-sm font-semibold text-[var(--navy-dark)]">
                      {m.display_name}{" "}
                      <span className="font-normal text-[var(--gray-text)]">
                        (@{m.username})
                      </span>
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {m.role === "owner" ? (
                      <span className="rounded-full bg-[#ecad0a]/25 px-2.5 py-0.5 text-[11px] font-semibold uppercase text-[var(--navy-dark)]">
                        Owner
                      </span>
                    ) : isOwner ? (
                      <>
                        <select
                          value={m.role}
                          onChange={(e) =>
                            handleChangeRole(
                              m.username,
                              e.target.value as BoardMemberRole
                            )
                          }
                          aria-label={`Role for ${m.username}`}
                          className="rounded-lg border border-[var(--purple-border)] px-2 py-1 text-xs font-semibold text-[var(--navy-dark)]"
                        >
                          <option value="editor">Editor</option>
                          <option value="viewer">Viewer</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => handleRemove(m.user_id)}
                          aria-label={`Remove ${m.username}`}
                          className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--gray-text)] transition hover:bg-red-50 hover:text-red-600"
                        >
                          <TrashIcon className="h-3.5 w-3.5" />
                        </button>
                      </>
                    ) : (
                      <>
                        <span className="rounded-full bg-[var(--purple-soft)] px-2.5 py-0.5 text-[11px] font-semibold uppercase text-[var(--secondary-purple)]">
                          {m.role}
                        </span>
                        {m.user_id === currentUserId && (
                          <button
                            type="button"
                            onClick={() => handleRemove(m.user_id)}
                            className="rounded-full border border-red-200 px-2.5 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50"
                          >
                            Leave
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
