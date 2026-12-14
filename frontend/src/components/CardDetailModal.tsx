"use client";

import { useState, type FormEvent } from "react";
import clsx from "clsx";
import {
  ChecklistIcon,
  CloseIcon,
  CommentIcon,
  PlusIcon,
  TrashIcon,
} from "@/components/icons";
import type { DirectoryUser } from "@/lib/api";
import {
  createId,
  PRIORITY_LABELS,
  PRIORITY_ORDER,
  type Card,
  type CardComment,
  type Column,
  type Priority,
  type Subtask,
} from "@/lib/kanban";

type CardDetailModalProps = {
  card: Card;
  columnId: string;
  columns: Column[];
  directoryUsers: DirectoryUser[];
  currentUsername: string;
  readOnly?: boolean;
  onSaveCard: (
    cardId: string,
    updatedCard: Card,
    targetColumnId: string
  ) => void;
  onDeleteCard: (columnId: string, cardId: string) => void;
  onClose: () => void;
};

export const CardDetailModal = ({
  card,
  columnId,
  columns,
  directoryUsers,
  currentUsername,
  readOnly = false,
  onSaveCard,
  onDeleteCard,
  onClose,
}: CardDetailModalProps) => {
  const [title, setTitle] = useState(card.title);
  const [details, setDetails] = useState(card.details);
  const [selectedColumnId, setSelectedColumnId] = useState(columnId);
  const [priority, setPriority] = useState<Priority>(
    card.priority ?? "medium"
  );
  const [dueDate, setDueDate] = useState(card.due_date ?? "");
  const [assignee, setAssignee] = useState(card.assignee ?? "");
  const [labels, setLabels] = useState<string[]>(card.labels ?? []);
  const [newLabel, setNewLabel] = useState("");
  const [subtasks, setSubtasks] = useState<Subtask[]>(card.subtasks ?? []);
  const [newSubtask, setNewSubtask] = useState("");
  const [comments, setComments] = useState<CardComment[]>(card.comments ?? []);
  const [newComment, setNewComment] = useState("");

  const assigneeOptions = Array.from(
    new Set([
      ...directoryUsers.map((u) => u.username),
      ...(card.assignee ? [card.assignee] : []),
      ...(currentUsername ? [currentUsername] : []),
    ])
  ).sort((a, b) => a.localeCompare(b));

  const buildUpdatedCard = (
    overrides?: Partial<{
      subtasks: Subtask[];
      comments: CardComment[];
      labels: string[];
    }>
  ): Card => ({
    ...card,
    title: title.trim() || card.title,
    details: details.trim(),
    priority,
    due_date: dueDate.trim() || null,
    assignee: assignee.trim() || null,
    labels: overrides?.labels ?? labels,
    subtasks: overrides?.subtasks ?? subtasks,
    comments: overrides?.comments ?? comments,
  });

  const handleSave = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (readOnly || !title.trim()) return;
    onSaveCard(card.id, buildUpdatedCard(), selectedColumnId);
    onClose();
  };

  const handleAddLabel = () => {
    const cleaned = newLabel.trim().slice(0, 30);
    if (!cleaned || labels.length >= 10) return;
    if (!labels.some((l) => l.toLowerCase() === cleaned.toLowerCase())) {
      setLabels((prev) => [...prev, cleaned]);
    }
    setNewLabel("");
  };

  const handleRemoveLabel = (target: string) => {
    setLabels((prev) => prev.filter((l) => l !== target));
  };

  const handleAddSubtask = () => {
    const cleaned = newSubtask.trim();
    if (!cleaned) return;
    const item: Subtask = {
      id: createId("sub"),
      title: cleaned,
      completed: false,
    };
    setSubtasks((prev) => [...prev, item]);
    setNewSubtask("");
  };

  const handleToggleSubtask = (subId: string) => {
    if (readOnly) return;
    setSubtasks((prev) =>
      prev.map((s) =>
        s.id === subId ? { ...s, completed: !s.completed } : s
      )
    );
  };

  const handleRemoveSubtask = (subId: string) => {
    setSubtasks((prev) => prev.filter((s) => s.id !== subId));
  };

  const handleAddComment = () => {
    const cleaned = newComment.trim();
    if (!cleaned || readOnly) return;
    const item: CardComment = {
      id: createId("cmt"),
      author: currentUsername || "user",
      text: cleaned,
      created_at: new Date().toISOString(),
    };
    setComments((prev) => [...prev, item]);
    setNewComment("");
  };

  const handleRemoveComment = (commentId: string) => {
    setComments((prev) => prev.filter((c) => c.id !== commentId));
  };

  const completedSubtasks = subtasks.filter((s) => s.completed).length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Card Details"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#032147]/45 p-4 backdrop-blur-xs"
    >
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--purple-border)] bg-white shadow-[var(--shadow)]">
        <div className="h-1.5 w-full bg-gradient-to-r from-[var(--accent-yellow)] via-[var(--primary-blue)] to-[var(--secondary-purple)]" />

        <div className="flex items-center justify-between border-b border-[var(--purple-border)] px-6 py-4">
          <h2 className="font-display text-lg font-semibold text-[var(--navy-dark)]">
            {readOnly ? "Card Details (Read-only)" : "Card Details"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close card details"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--gray-text)] transition hover:bg-[var(--purple-soft)] hover:text-[var(--navy-dark)]"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={handleSave}
          className="flex-1 space-y-5 overflow-y-auto p-6"
        >
          {/* Title & Description */}
          <div className="space-y-3">
            <div>
              <label
                htmlFor="modal-card-title"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--gray-text)]"
              >
                Title
              </label>
              <input
                id="modal-card-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={readOnly}
                required
                className="mt-1 w-full rounded-xl border border-[var(--purple-border)] bg-[var(--purple-surface)]/45 px-3.5 py-2.5 text-sm font-semibold text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)] focus:bg-white disabled:opacity-70"
              />
            </div>

            <div>
              <label
                htmlFor="modal-card-details"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--gray-text)]"
              >
                Description
              </label>
              <textarea
                id="modal-card-details"
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                disabled={readOnly}
                rows={3}
                placeholder="Add implementation notes, acceptance criteria, or links..."
                className="mt-1 w-full resize-y rounded-xl border border-[var(--purple-border)] bg-[var(--purple-surface)]/45 px-3.5 py-2.5 text-sm text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)] focus:bg-white disabled:opacity-70"
              />
            </div>
          </div>

          {/* Metadata Grid */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label
                htmlFor="modal-card-column"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--gray-text)]"
              >
                Column
              </label>
              <select
                id="modal-card-column"
                value={selectedColumnId}
                onChange={(e) => setSelectedColumnId(e.target.value)}
                disabled={readOnly}
                className="mt-1 w-full rounded-xl border border-[var(--purple-border)] bg-[var(--purple-surface)]/45 px-3 py-2 text-xs font-semibold text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
              >
                {columns.map((col) => (
                  <option key={col.id} value={col.id}>
                    {col.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="modal-card-priority"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--gray-text)]"
              >
                Priority
              </label>
              <select
                id="modal-card-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as Priority)}
                disabled={readOnly}
                className="mt-1 w-full rounded-xl border border-[var(--purple-border)] bg-[var(--purple-surface)]/45 px-3 py-2 text-xs font-semibold text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
              >
                {PRIORITY_ORDER.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABELS[p]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="modal-card-assignee"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--gray-text)]"
              >
                Assignee
              </label>
              <select
                id="modal-card-assignee"
                value={assignee}
                onChange={(e) => setAssignee(e.target.value)}
                disabled={readOnly}
                className="mt-1 w-full rounded-xl border border-[var(--purple-border)] bg-[var(--purple-surface)]/45 px-3 py-2 text-xs font-semibold text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
              >
                <option value="">Unassigned</option>
                {assigneeOptions.map((uname) => (
                  <option key={uname} value={uname}>
                    @{uname}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="modal-card-due-date"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--gray-text)]"
              >
                Due Date
              </label>
              <input
                id="modal-card-due-date"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                disabled={readOnly}
                className="mt-1 w-full rounded-xl border border-[var(--purple-border)] bg-[var(--purple-surface)]/45 px-3 py-1.5 text-xs font-semibold text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
              />
            </div>
          </div>

          {/* Labels */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold uppercase tracking-wider text-[var(--gray-text)]">
              Labels
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {labels.map((label) => (
                <span
                  key={label}
                  className="inline-flex items-center gap-1 rounded-full bg-[#209dd7]/12 px-2.5 py-0.5 text-xs font-semibold text-[var(--primary-blue)]"
                >
                  {label}
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => handleRemoveLabel(label)}
                      aria-label={`Remove label ${label}`}
                      className="hover:text-[var(--navy-dark)]"
                    >
                      <CloseIcon className="h-3 w-3" />
                    </button>
                  )}
                </span>
              ))}
              {labels.length === 0 && (
                <span className="text-xs text-[var(--gray-text)]">
                  No labels yet
                </span>
              )}
            </div>
            {!readOnly && (
              <div className="flex items-center gap-2">
                <input
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddLabel();
                    }
                  }}
                  placeholder="Add label (e.g. frontend, q3)..."
                  aria-label="New label"
                  className="min-w-0 flex-1 rounded-xl border border-[var(--purple-border)] bg-[var(--purple-surface)]/45 px-3 py-1.5 text-xs text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)] focus:bg-white"
                />
                <button
                  type="button"
                  onClick={handleAddLabel}
                  className="rounded-full border border-[var(--purple-border)] px-3 py-1.5 text-xs font-semibold text-[var(--navy-dark)] hover:border-[var(--primary-blue)] hover:text-[var(--primary-blue)]"
                >
                  Add label
                </button>
              </div>
            )}
          </div>

          {/* Subtasks Checklist */}
          <div className="space-y-2.5 rounded-xl border border-[var(--purple-border)] bg-[var(--purple-surface)]/35 p-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <ChecklistIcon className="h-4 w-4 text-[var(--primary-blue)]" />
                <span className="text-xs font-semibold uppercase tracking-wider text-[var(--navy-dark)]">
                  Subtasks ({completedSubtasks}/{subtasks.length})
                </span>
              </div>
            </div>

            {subtasks.length > 0 && (
              <ul className="space-y-1.5">
                {subtasks.map((sub) => (
                  <li
                    key={sub.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-1.5"
                  >
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-xs font-medium text-[var(--navy-dark)]">
                      <input
                        type="checkbox"
                        checked={sub.completed}
                        disabled={readOnly}
                        onChange={() => handleToggleSubtask(sub.id)}
                        className="accent-[var(--secondary-purple)]"
                      />
                      <span
                        className={clsx(
                          "truncate",
                          sub.completed &&
                            "text-[var(--gray-text)] line-through"
                        )}
                      >
                        {sub.title}
                      </span>
                    </label>
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => handleRemoveSubtask(sub.id)}
                        aria-label={`Remove subtask ${sub.title}`}
                        className="text-[var(--gray-text)] hover:text-red-600"
                      >
                        <CloseIcon className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}

            {!readOnly && (
              <div className="flex items-center gap-2">
                <input
                  value={newSubtask}
                  onChange={(e) => setNewSubtask(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddSubtask();
                    }
                  }}
                  placeholder="Add checklist item..."
                  aria-label="New subtask"
                  className="min-w-0 flex-1 rounded-xl border border-[var(--purple-border)] bg-white px-3 py-1.5 text-xs text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
                />
                <button
                  type="button"
                  onClick={handleAddSubtask}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--purple-border)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--navy-dark)] hover:border-[var(--primary-blue)] hover:text-[var(--primary-blue)]"
                >
                  <PlusIcon className="h-3.5 w-3.5" />
                  Add item
                </button>
              </div>
            )}
          </div>

          {/* Comments */}
          <div className="space-y-2.5 rounded-xl border border-[var(--purple-border)] bg-[var(--purple-surface)]/35 p-3.5">
            <div className="flex items-center gap-1.5">
              <CommentIcon className="h-4 w-4 text-[var(--secondary-purple)]" />
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--navy-dark)]">
                Comments ({comments.length})
              </span>
            </div>

            {comments.length > 0 && (
              <ul className="space-y-2">
                {comments.map((cmt) => (
                  <li
                    key={cmt.id}
                    className="rounded-lg bg-white px-3 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--navy-dark)]">
                        @{cmt.author}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-[var(--gray-text)]">
                          {cmt.created_at.slice(0, 16).replace("T", " ")}
                        </span>
                        {!readOnly && (
                          <button
                            type="button"
                            onClick={() => handleRemoveComment(cmt.id)}
                            aria-label={`Delete comment by ${cmt.author}`}
                            className="text-[var(--gray-text)] hover:text-red-600"
                          >
                            <TrashIcon className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-[var(--gray-text)]">
                      {cmt.text}
                    </p>
                  </li>
                ))}
              </ul>
            )}

            {!readOnly && (
              <div className="flex items-center gap-2">
                <input
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddComment();
                    }
                  }}
                  placeholder="Write a comment..."
                  aria-label="New comment"
                  className="min-w-0 flex-1 rounded-xl border border-[var(--purple-border)] bg-white px-3 py-1.5 text-xs text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
                />
                <button
                  type="button"
                  onClick={handleAddComment}
                  className="rounded-full border border-[var(--purple-border)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--navy-dark)] hover:border-[var(--primary-blue)] hover:text-[var(--primary-blue)]"
                >
                  Post
                </button>
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--purple-border)] pt-4">
            {!readOnly ? (
              <button
                type="button"
                onClick={() => {
                  onDeleteCard(columnId, card.id);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-red-200 px-3.5 py-2 text-xs font-semibold uppercase tracking-wider text-red-600 transition hover:bg-red-50"
              >
                <TrashIcon className="h-3.5 w-3.5" />
                Delete card
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-[var(--purple-border)] px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[var(--gray-text)] transition hover:text-[var(--navy-dark)]"
              >
                {readOnly ? "Close" : "Cancel"}
              </button>
              {!readOnly && (
                <button
                  type="submit"
                  className="rounded-full bg-[var(--secondary-purple)] px-5 py-2 text-xs font-semibold uppercase tracking-wider text-white shadow-[0_6px_16px_rgba(117,57,145,0.24)] transition hover:bg-[var(--purple-deep)]"
                >
                  Save changes
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
