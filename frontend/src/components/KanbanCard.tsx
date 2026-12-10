import { useState, type FormEvent } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import clsx from "clsx";
import type { Card } from "@/lib/kanban";
import { CheckIcon, CloseIcon, PencilIcon, TrashIcon } from "@/components/icons";

const iconButton =
  "flex h-7 w-7 items-center justify-center rounded-lg text-[var(--gray-text)]/70 transition group-hover:text-[var(--gray-text)] focus-visible:outline-2 focus-visible:outline-[var(--primary-blue)]";

type KanbanCardProps = {
  card: Card;
  onEdit: (cardId: string, title: string, details: string) => void;
  onDelete: (cardId: string) => void;
};

export const KanbanCard = ({ card, onEdit, onDelete }: KanbanCardProps) => {
  const [isEditing, setIsEditing] = useState(false);
  const [title, setTitle] = useState(card.title);
  const [details, setDetails] = useState(card.details);

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: card.id, disabled: isEditing });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const handleStartEdit = () => {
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

  return (
    <article
      ref={setNodeRef}
      style={style}
      className={clsx(
        "group rounded-xl border border-[var(--purple-border)] bg-white p-3.5 shadow-[0_2px_10px_rgba(3,33,71,0.05)]",
        "transition-all duration-150 hover:-translate-y-0.5 hover:border-[#209dd7]/50 hover:shadow-[0_10px_22px_rgba(90,38,115,0.11)]",
        !isEditing && "cursor-grab active:cursor-grabbing",
        isDragging && "opacity-60 shadow-[0_18px_32px_rgba(117,57,145,0.22)]"
      )}
      {...(isEditing ? {} : attributes)}
      {...(isEditing ? {} : listeners)}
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
          <h4 className="break-words font-display text-[15px] font-semibold leading-5 text-[var(--navy-dark)]">
            {card.title}
          </h4>
          {card.details && (
            <p className="mt-1.5 break-words text-[13px] leading-5 text-[var(--gray-text)]">
              {card.details}
            </p>
          )}
          <div className="mt-2.5 flex items-center justify-end gap-1">
            <button
              type="button"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={handleStartEdit}
              className={clsx(
                iconButton,
                "hover:bg-[#209dd7]/12 hover:text-[var(--primary-blue)]"
              )}
              aria-label={`Edit ${card.title}`}
              title="Edit card"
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
          </div>
        </div>
      )}
    </article>
  );
};
