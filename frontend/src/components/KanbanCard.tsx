import { useState, type FormEvent } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import clsx from "clsx";
import {
  isCardDueSoon,
  isCardOverdue,
  PRIORITY_LABELS,
  type Card,
  type Priority,
} from "@/lib/kanban";
import {
  CheckIcon,
  ChecklistIcon,
  ClockIcon,
  CloseIcon,
  CommentIcon,
  ExpandIcon,
  PencilIcon,
  TrashIcon,
} from "@/components/icons";

const iconButton =
  "flex h-7 w-7 items-center justify-center rounded-lg text-[var(--gray-text)]/70 transition group-hover:text-[var(--gray-text)] focus-visible:outline-2 focus-visible:outline-[var(--primary-blue)]";

const priorityBadgeStyles: Record<Priority, string> = {
  urgent: "bg-[#753991]/16 text-[var(--secondary-purple)]",
  high: "bg-[#ecad0a]/28 text-[var(--navy-dark)]",
  medium: "bg-[#209dd7]/14 text-[var(--primary-blue)]",
  low: "bg-gray-100 text-[var(--gray-text)]",
};

type KanbanCardProps = {
  card: Card;
  isDoneColumn?: boolean;
  readOnly?: boolean;
  onEdit: (cardId: string, title: string, details: string) => void;
  onDelete: (cardId: string) => void;
  onOpenDetail?: (card: Card) => void;
};

export const KanbanCard = ({
  card,
  isDoneColumn = false,
  readOnly = false,
  onEdit,
  onDelete,
  onOpenDetail,
}: KanbanCardProps) => {
  const [isEditing, setIsEditing] = useState(false);
  const [title, setTitle] = useState(card.title);
  const [details, setDetails] = useState(card.details);

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: card.id, disabled: isEditing || readOnly });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const handleStartEdit = () => {
    if (readOnly) return;
    setTitle(card.title);
    setDetails(card.details);
    setIsEditing(true);
  };

  const handleCancel = () => {
    setTitle(card.title);
    setDetails(card.details);
    setIsEditing(false);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      return;
    }
    onEdit(card.id, trimmedTitle, details.trim());
    setIsEditing(false);
  };

  const priority: Priority = card.priority ?? "medium";
  const labels = card.labels ?? [];
  const subtasks = card.subtasks ?? [];
  const completedSubtasks = subtasks.filter((s) => s.completed).length;
  const commentsCount = card.comments?.length ?? 0;
  const overdue = isCardOverdue(card, isDoneColumn);
  const dueSoon = isCardDueSoon(card, isDoneColumn);

  return (
    <article
      ref={setNodeRef}
      style={style}
      className={clsx(
        "group rounded-xl border border-[var(--purple-border)] bg-white p-3.5 shadow-[0_2px_10px_rgba(3,33,71,0.05)]",
        "transition-all duration-150 hover:-translate-y-0.5 hover:border-[#209dd7]/50 hover:shadow-[0_10px_22px_rgba(90,38,115,0.11)]",
        !isEditing && !readOnly && "cursor-grab active:cursor-grabbing",
        isDragging && "opacity-60 shadow-[0_18px_32px_rgba(117,57,145,0.22)]"
      )}
      {...(isEditing || readOnly ? {} : attributes)}
      {...(isEditing || readOnly ? {} : listeners)}
      data-testid={`card-${card.id}`}
    >
      {isEditing ? (
        <form onSubmit={handleSubmit} className="space-y-3">
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            aria-label="Edit card title"
            placeholder="Card title"
            className="w-full rounded-xl border border-[var(--purple-border)] bg-[var(--purple-surface)]/40 px-3 py-2 text-sm font-medium text-[var(--navy-dark)] outline-none transition focus:border-[var(--primary-blue)] focus:bg-white focus:ring-2 focus:ring-[#209dd7]/20"
            required
          />
          <textarea
            value={details}
            onChange={(event) => setDetails(event.target.value)}
            aria-label="Edit card details"
            placeholder="Details"
            rows={3}
            className="w-full resize-none rounded-xl border border-[var(--purple-border)] bg-[var(--purple-surface)]/40 px-3 py-2 text-sm text-[var(--gray-text)] outline-none transition focus:border-[var(--primary-blue)] focus:bg-white focus:ring-2 focus:ring-[#209dd7]/20"
          />
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-full bg-[var(--secondary-purple)] px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-white transition hover:bg-[var(--purple-deep)]"
            >
              <CheckIcon className="h-3.5 w-3.5" />
              Save
            </button>
            <button
              type="button"
              onClick={handleCancel}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--purple-border)] px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--gray-text)] transition hover:text-[var(--navy-dark)]"
            >
              <CloseIcon className="h-3.5 w-3.5" />
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div>
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
            <span
              className={clsx(
                "rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider",
                priorityBadgeStyles[priority]
              )}
            >
              {PRIORITY_LABELS[priority]}
            </span>
            {card.assignee && (
              <span className="rounded-full bg-[var(--purple-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--navy-dark)]">
                @{card.assignee}
              </span>
            )}
          </div>

          <h4 className="break-words font-display text-[15px] font-semibold leading-5 text-[var(--navy-dark)]">
            {card.title}
          </h4>

          {card.details && (
            <p className="mt-1.5 line-clamp-3 break-words text-[13px] leading-5 text-[var(--gray-text)]">
              {card.details}
            </p>
          )}

          {labels.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {labels.map((label) => (
                <span
                  key={label}
                  className="rounded-md bg-[#209dd7]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--primary-blue)]"
                >
                  {label}
                </span>
              ))}
            </div>
          )}

          {(card.due_date || subtasks.length > 0 || commentsCount > 0) && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] font-medium text-[var(--gray-text)]">
              {card.due_date && (
                <span
                  className={clsx(
                    "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5",
                    overdue
                      ? "bg-red-50 font-semibold text-red-600"
                      : dueSoon
                        ? "bg-[#ecad0a]/20 font-semibold text-[var(--navy-dark)]"
                        : "bg-[var(--purple-surface)]"
                  )}
                >
                  <ClockIcon className="h-3 w-3" />
                  {card.due_date}
                </span>
              )}
              {subtasks.length > 0 && (
                <span className="inline-flex items-center gap-1">
                  <ChecklistIcon className="h-3 w-3 text-[var(--primary-blue)]" />
                  {completedSubtasks}/{subtasks.length}
                </span>
              )}
              {commentsCount > 0 && (
                <span className="inline-flex items-center gap-1">
                  <CommentIcon className="h-3 w-3 text-[var(--secondary-purple)]" />
                  {commentsCount}
                </span>
              )}
            </div>
          )}

          <div className="mt-2.5 flex items-center justify-end gap-1">
            {onOpenDetail && (
              <button
                type="button"
                onPointerDown={(event) => event.stopPropagation()}
                onClick={() => onOpenDetail(card)}
                className={clsx(
                  iconButton,
                  "hover:bg-[var(--purple-soft)] hover:text-[var(--secondary-purple)]"
                )}
                aria-label={`Open ${card.title}`}
                title="Card details"
              >
                <ExpandIcon className="h-3.5 w-3.5" />
              </button>
            )}
            {!readOnly && (
              <>
                <button
                  type="button"
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={handleStartEdit}
                  className={clsx(
                    iconButton,
                    "hover:bg-[#209dd7]/12 hover:text-[var(--primary-blue)]"
                  )}
                  aria-label={`Edit ${card.title}`}
                  title="Quick edit"
                >
                  <PencilIcon className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={() => onDelete(card.id)}
                  className={clsx(
                    iconButton,
                    "hover:bg-red-50 hover:text-red-600"
                  )}
                  aria-label={`Delete ${card.title}`}
                  title="Delete card"
                >
                  <TrashIcon className="h-4 w-4" />
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </article>
  );
};
