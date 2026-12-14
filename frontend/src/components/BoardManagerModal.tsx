"use client";

import { useState, type FormEvent } from "react";
import clsx from "clsx";
import {
  ArchiveIcon,
  BoardIcon,
  CloseIcon,
  CopyIcon,
  PlusIcon,
  TrashIcon,
} from "@/components/icons";
import type {
  BoardDetail,
  BoardSummary,
  BoardTemplate,
} from "@/lib/api";

const TEMPLATE_OPTIONS: {
  value: BoardTemplate;
  label: string;
  summary: string;
}[] = [
  {
    value: "starter",
    label: "Starter Workspace",
    summary: "Balanced 5-stage product workflow with sample tasks.",
  },
  {
    value: "blank",
    label: "Blank Board",
    summary: "Clean 5-column Kanban board with zero cards.",
  },
  {
    value: "sprint",
    label: "Agile Sprint",
    summary: "Sprint Backlog, Ready, In Progress, Code Review, and Done.",
  },
  {
    value: "bug_tracker",
    label: "Bug Tracker",
    summary: "Reported, Triaged, Fixing, QA Verification, and Resolved.",
  },
  {
    value: "roadmap",
    label: "Product Roadmap",
    summary: "Ideas, Discovery, Building, Beta, and Launched.",
  },
];

type BoardManagerModalProps = {
  boards: BoardSummary[];
  activeBoard: BoardDetail;
  onSelectBoard: (boardId: number) => Promise<void>;
  onCreateBoard: (payload: {
    name: string;
    description: string;
    template: BoardTemplate;
  }) => Promise<void>;
  onUpdateBoard: (
    boardId: number,
    payload: { name?: string; description?: string; archived?: boolean }
  ) => Promise<void>;
  onDuplicateBoard: (boardId: number) => Promise<void>;
  onDeleteBoard: (boardId: number) => Promise<void>;
  onClose: () => void;
};

export const BoardManagerModal = ({
  boards,
  activeBoard,
  onSelectBoard,
  onCreateBoard,
  onUpdateBoard,
  onDuplicateBoard,
  onDeleteBoard,
  onClose,
}: BoardManagerModalProps) => {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [template, setTemplate] = useState<BoardTemplate>("blank");
  const [isCreating, setIsCreating] = useState(false);

  const [editName, setEditName] = useState(activeBoard.name);
  const [editDesc, setEditDesc] = useState(activeBoard.description);
  const [isUpdating, setIsUpdating] = useState(false);

  const [showArchived, setShowArchived] = useState(false);
  const [error, setError] = useState("");

  const canEditCurrent = activeBoard.access_role !== "viewer";

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim()) return;
    setError("");
    setIsCreating(true);
    try {
      await onCreateBoard({
        name: name.trim(),
        description: description.trim(),
        template,
      });
      setName("");
      setDescription("");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create board.");
    } finally {
      setIsCreating(false);
    }
  };

  const handleSaveCurrentSettings = async (
    event: FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();
    if (!editName.trim()) return;
    setError("");
    setIsUpdating(true);
    try {
      await onUpdateBoard(activeBoard.id, {
        name: editName.trim(),
        description: editDesc.trim(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update board.");
    } finally {
      setIsUpdating(false);
    }
  };

  const visibleBoards = boards.filter((b) =>
    showArchived ? true : !b.archived
  );
  const archivedCount = boards.filter((b) => b.archived).length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Workspace Boards"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#032147]/45 p-4 backdrop-blur-xs"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[var(--purple-border)] bg-white shadow-[var(--shadow)]">
        <div className="h-1.5 w-full bg-gradient-to-r from-[var(--accent-yellow)] via-[var(--primary-blue)] to-[var(--secondary-purple)]" />

        <div className="flex items-center justify-between border-b border-[var(--purple-border)] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <BoardIcon className="h-5 w-5 text-[var(--primary-blue)]" />
            <div>
              <h2 className="font-display text-lg font-semibold text-[var(--navy-dark)]">
                Workspace Boards
              </h2>
              <p className="text-xs text-[var(--gray-text)]">
                Switch boards, create from templates, duplicate, or archive
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close workspace boards"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--gray-text)] transition hover:bg-[var(--purple-soft)] hover:text-[var(--navy-dark)]"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto p-6">
          {error && (
            <p
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700"
            >
              {error}
            </p>
          )}

          {/* Create New Board */}
          <form
            onSubmit={handleCreate}
            className="rounded-2xl border border-[var(--purple-border)] bg-[var(--purple-surface)]/55 p-4"
          >
            <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-[var(--navy-dark)]">
              Create New Board
            </h3>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Board name *"
                aria-label="New board name"
                required
                className="rounded-xl border border-[var(--purple-border)] bg-white px-3.5 py-2 text-sm font-medium text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
              />
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Project description"
                aria-label="New board description"
                className="rounded-xl border border-[var(--purple-border)] bg-white px-3.5 py-2 text-sm text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
              />
              <select
                value={template}
                onChange={(e) => setTemplate(e.target.value as BoardTemplate)}
                aria-label="Board template"
                className="rounded-xl border border-[var(--purple-border)] bg-white px-3 py-2 text-sm font-medium text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
              >
                {TEMPLATE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-[var(--gray-text)]">
                {
                  TEMPLATE_OPTIONS.find((t) => t.value === template)?.summary
                }
              </p>
              <button
                type="submit"
                disabled={isCreating || !name.trim()}
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--secondary-purple)] px-4 py-2 text-xs font-semibold uppercase tracking-wider text-white transition hover:bg-[var(--purple-deep)] disabled:opacity-50"
              >
                <PlusIcon className="h-3.5 w-3.5" />
                {isCreating ? "Creating..." : "Create board"}
              </button>
            </div>
          </form>

          {/* Current Board Metadata */}
          {canEditCurrent && (
            <form
              onSubmit={handleSaveCurrentSettings}
              className="rounded-2xl border border-[var(--purple-border)] p-4"
            >
              <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-[var(--navy-dark)]">
                Current Board Settings
              </h3>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="edit-board-name"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--gray-text)]"
                  >
                    Board name
                  </label>
                  <input
                    id="edit-board-name"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    required
                    className="mt-1 w-full rounded-xl border border-[var(--purple-border)] bg-[var(--purple-surface)]/40 px-3.5 py-2 text-sm font-medium text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)] focus:bg-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor="edit-board-desc"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--gray-text)]"
                  >
                    Description
                  </label>
                  <input
                    id="edit-board-desc"
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                    placeholder="Optional summary"
                    className="mt-1 w-full rounded-xl border border-[var(--purple-border)] bg-[var(--purple-surface)]/40 px-3.5 py-2 text-sm text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)] focus:bg-white"
                  />
                </div>
              </div>
              <div className="mt-3 flex justify-end">
                <button
                  type="submit"
                  disabled={isUpdating}
                  className="rounded-full bg-[#209dd7] px-4 py-1.5 text-xs font-semibold uppercase tracking-wider text-white transition hover:brightness-95 disabled:opacity-50"
                >
                  {isUpdating ? "Saving..." : "Update board info"}
                </button>
              </div>
            </form>
          )}

          {/* Board Directory */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--gray-text)]">
                Your Boards ({visibleBoards.length})
              </span>
              {archivedCount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowArchived((v) => !v)}
                  className="text-xs font-semibold text-[var(--primary-blue)] hover:underline"
                >
                  {showArchived
                    ? "Hide archived"
                    : `Show archived (${archivedCount})`}
                </button>
              )}
            </div>

            <div className="divide-y divide-[var(--purple-border)] rounded-2xl border border-[var(--purple-border)]">
              {visibleBoards.map((b) => {
                const isCurrent = b.id === activeBoard.id;
                const isOwner = b.access_role === "owner";
                return (
                  <div
                    key={b.id}
                    data-testid={`board-item-${b.id}`}
                    className={clsx(
                      "flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between",
                      isCurrent && "bg-[var(--purple-surface)]/60"
                    )}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-sm font-semibold text-[var(--navy-dark)]">
                          {b.name}
                        </span>
                        {isCurrent && (
                          <span className="rounded-full bg-[#ecad0a]/25 px-2 py-0.5 text-[10px] font-semibold uppercase text-[var(--navy-dark)]">
                            Active
                          </span>
                        )}
                        {b.archived && (
                          <span className="rounded-full bg-gray-200 px-2 py-0.5 text-[10px] font-semibold uppercase text-gray-700">
                            Archived
                          </span>
                        )}
                        <span className="rounded-full bg-[var(--purple-soft)] px-2 py-0.5 text-[10px] font-semibold uppercase text-[var(--secondary-purple)]">
                          {b.access_role}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-[var(--gray-text)]">
                        {b.description ? `${b.description} · ` : ""}
                        {b.done_count}/{b.card_count} done
                        {b.overdue_count > 0
                          ? ` · ${b.overdue_count} overdue`
                          : ""}
                        {b.member_count > 1
                          ? ` · ${b.member_count} members`
                          : ""}
                        {!isOwner ? ` · Owner: @${b.owner_username}` : ""}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {!isCurrent && (
                        <button
                          type="button"
                          onClick={async () => {
                            await onSelectBoard(b.id);
                            onClose();
                          }}
                          className="rounded-full bg-[var(--primary-blue)] px-3 py-1 text-xs font-semibold text-white transition hover:brightness-95"
                        >
                          Open
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await onDuplicateBoard(b.id);
                            onClose();
                          } catch (err) {
                            setError(
                              err instanceof Error
                                ? err.message
                                : "Failed to duplicate board."
                            );
                          }
                        }}
                        aria-label={`Duplicate ${b.name}`}
                        title="Duplicate board"
                        className="inline-flex items-center gap-1 rounded-full border border-[var(--purple-border)] px-2.5 py-1 text-xs font-semibold text-[var(--navy-dark)] transition hover:border-[var(--primary-blue)] hover:text-[var(--primary-blue)]"
                      >
                        <CopyIcon className="h-3.5 w-3.5" />
                        Duplicate
                      </button>

                      {isOwner && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await onUpdateBoard(b.id, {
                                archived: !b.archived,
                              });
                            } catch (err) {
                              setError(
                                err instanceof Error
                                  ? err.message
                                  : "Failed to archive board."
                              );
                            }
                          }}
                          aria-label={
                            b.archived ? `Restore ${b.name}` : `Archive ${b.name}`
                          }
                          className="inline-flex items-center gap-1 rounded-full border border-[var(--purple-border)] px-2.5 py-1 text-xs font-semibold text-[var(--navy-dark)] transition hover:border-[var(--accent-yellow)]"
                        >
                          <ArchiveIcon className="h-3.5 w-3.5" />
                          {b.archived ? "Restore" : "Archive"}
                        </button>
                      )}

                      {isOwner && boards.length > 1 && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await onDeleteBoard(b.id);
                            } catch (err) {
                              setError(
                                err instanceof Error
                                  ? err.message
                                  : "Failed to delete board."
                              );
                            }
                          }}
                          aria-label={`Delete board ${b.name}`}
                          title="Delete board"
                          className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--gray-text)] transition hover:bg-red-50 hover:text-red-600"
                        >
                          <TrashIcon className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
