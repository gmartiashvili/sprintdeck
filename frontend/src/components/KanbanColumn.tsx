import { useState } from "react";
import clsx from "clsx";
import { useDroppable } from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import type { Card, Column } from "@/lib/kanban";
import { KanbanCard } from "@/components/KanbanCard";
import { NewCardForm } from "@/components/NewCardForm";

const columnColors: Record<string, string> = {
  "col-backlog": "#888888",
  "col-discovery": "#209dd7",
  "col-progress": "#ecad0a",
  "col-review": "#753991",
  "col-done": "#032147",
};

type KanbanColumnProps = {
  column: Column;
  cards: Card[];
  totalCount?: number;
  readOnly?: boolean;
  onRename: (columnId: string, title: string) => void;
  onRestoreTitle: (columnId: string) => void;
  onSetWipLimit?: (columnId: string, wipLimit: number | null) => void;
  onAddCard: (columnId: string, title: string, details: string) => void;
  onEditCard: (cardId: string, title: string, details: string) => void;
  onDeleteCard: (columnId: string, cardId: string) => void;
  onOpenCardDetail?: (card: Card, columnId: string) => void;
};

export const KanbanColumn = ({
  column,
  cards,
  totalCount,
  readOnly = false,
  onRename,
  onRestoreTitle,
  onSetWipLimit,
  onAddCard,
  onEditCard,
  onDeleteCard,
  onOpenCardDetail,
}: KanbanColumnProps) => {
  const { setNodeRef, isOver } = useDroppable({
    id: column.id,
    disabled: readOnly,
  });
  const [editingWip, setEditingWip] = useState(false);
  const [wipInput, setWipInput] = useState(
    column.wipLimit ? String(column.wipLimit) : ""
  );

  const actualCount = totalCount ?? cards.length;
  const wipLimit = column.wipLimit ?? null;
  const isOverWip = wipLimit !== null && actualCount > wipLimit;

  const commitWip = () => {
    setEditingWip(false);
    if (!onSetWipLimit) return;
    const trimmed = wipInput.trim();
    if (!trimmed) {
      onSetWipLimit(column.id, null);
      return;
    }
    const parsed = Number.parseInt(trimmed, 10);
    if (Number.isNaN(parsed) || parsed <= 0) {
      onSetWipLimit(column.id, null);
    } else {
      onSetWipLimit(column.id, Math.min(parsed, 100));
    }
  };

  return (
    <section
      ref={setNodeRef}
      className={clsx(
        "flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-white/80 p-3.5 shadow-[var(--shadow)] backdrop-blur transition lg:p-4",
        isOverWip
          ? "border-[#ecad0a] ring-1 ring-[#ecad0a]/50"
          : "border-[var(--purple-border)]",
        isOver && !readOnly && "bg-[#209dd7]/8 ring-2 ring-[var(--primary-blue)]"
      )}
      data-testid={`column-${column.id}`}
    >
      <div
        className="-mx-3.5 -mt-3.5 mb-3 h-1.5 lg:-mx-4 lg:-mt-4"
        style={{
          backgroundColor: columnColors[column.id] ?? "var(--primary-blue)",
        }}
      />
      <div className="flex items-center justify-between gap-2 pb-1">
        <div className="flex min-w-0 flex-1 items-center">
          <input
            value={column.title}
            disabled={readOnly}
            onChange={(event) => onRename(column.id, event.target.value)}
            onBlur={() => {
              if (!column.title.trim()) {
                onRestoreTitle(column.id);
              }
            }}
            className="w-full min-w-0 rounded-lg bg-transparent px-1.5 py-1 font-display text-base font-semibold text-[var(--navy-dark)] outline-none transition focus:bg-[#209dd7]/10 disabled:opacity-90"
            aria-label={`Column title: ${column.title || column.id}`}
          />
        </div>

        {editingWip && !readOnly ? (
          <input
            type="number"
            min={0}
            max={100}
            value={wipInput}
            onChange={(e) => setWipInput(e.target.value)}
            onBlur={commitWip}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commitWip();
              } else if (e.key === "Escape") {
                setEditingWip(false);
              }
            }}
            autoFocus
            aria-label={`WIP limit for ${column.title}`}
            placeholder="WIP"
            className="w-14 rounded-lg border border-[var(--primary-blue)] bg-white px-2 py-0.5 text-center text-xs font-semibold text-[var(--navy-dark)] outline-none"
          />
        ) : (
          <button
            type="button"
            disabled={readOnly || !onSetWipLimit}
            onClick={() => {
              setWipInput(wipLimit ? String(wipLimit) : "");
              setEditingWip(true);
            }}
            title={
              readOnly
                ? "Card count"
                : "Click to set or clear column WIP limit"
            }
            aria-label={`Column count and WIP limit for ${column.title}`}
            className={clsx(
              "min-w-[26px] shrink-0 rounded-full px-2.5 py-0.5 text-center text-xs font-semibold transition",
              isOverWip
                ? "bg-[#ecad0a]/35 text-[var(--navy-dark)]"
                : "bg-[var(--purple-soft)] text-[var(--navy-dark)]",
              !readOnly && onSetWipLimit && "hover:ring-1 hover:ring-[var(--primary-blue)]"
            )}
          >
            {wipLimit !== null ? `${actualCount}/${wipLimit}` : actualCount}
          </button>
        )}
      </div>

      <div className="mt-3 flex flex-col gap-2.5">
        <SortableContext
          items={cards.map((c) => c.id)}
          strategy={verticalListSortingStrategy}
        >
          {cards.map((card) => (
            <KanbanCard
              key={card.id}
              card={card}
              isDoneColumn={column.id === "col-done"}
              readOnly={readOnly}
              onEdit={onEditCard}
              onDelete={(cardId) => onDeleteCard(column.id, cardId)}
              onOpenDetail={
                onOpenCardDetail
                  ? (target) => onOpenCardDetail(target, column.id)
                  : undefined
              }
            />
          ))}
        </SortableContext>
        {cards.length === 0 && (
          <div className="flex items-center justify-center rounded-xl border border-dashed border-[var(--purple-border-strong)] px-3 py-7 text-center text-[13px] font-medium text-[var(--gray-text)]">
            {actualCount > 0 ? "No matching cards" : "Drop here"}
          </div>
        )}
      </div>

      {!readOnly && (
        <NewCardForm
          onAdd={(title, details) => onAddCard(column.id, title, details)}
        />
      )}
    </section>
  );
};
