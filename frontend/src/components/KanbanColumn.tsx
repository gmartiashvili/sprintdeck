import clsx from "clsx";
import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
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
  onRename: (columnId: string, title: string) => void;
  onRestoreTitle: (columnId: string) => void;
  onAddCard: (columnId: string, title: string, details: string) => void;
  onEditCard: (cardId: string, title: string, details: string) => void;
  onDeleteCard: (columnId: string, cardId: string) => void;
};

export const KanbanColumn = ({
  column,
  cards,
  onRename,
  onRestoreTitle,
  onAddCard,
  onEditCard,
  onDeleteCard,
}: KanbanColumnProps) => {
  const { setNodeRef, isOver } = useDroppable({ id: column.id });

  return (
    <section
      ref={setNodeRef}
      className={clsx(
        "flex min-w-0 flex-col overflow-hidden rounded-2xl border border-[var(--purple-border)] bg-white/80 p-3.5 shadow-[var(--shadow)] backdrop-blur transition lg:p-4",
        isOver && "bg-[#209dd7]/8 ring-2 ring-[var(--primary-blue)]"
      )}
      data-testid={`column-${column.id}`}
    >
      <div
        className="-mx-3.5 -mt-3.5 mb-3 h-1.5 lg:-mx-4 lg:-mt-4"
        style={{ backgroundColor: columnColors[column.id] ?? "var(--primary-blue)" }}
      />
      <div className="flex items-center justify-between gap-2 pb-1">
        <div className="flex min-w-0 flex-1 items-center">
          <input
            value={column.title}
            onChange={(event) => onRename(column.id, event.target.value)}
            onBlur={() => {
              if (!column.title.trim()) {
                onRestoreTitle(column.id);
              }
            }}
            className="w-full min-w-0 rounded-lg bg-transparent px-1.5 py-1 font-display text-base font-semibold text-[var(--navy-dark)] outline-none transition focus:bg-[#209dd7]/10"
            aria-label={`Column title: ${column.title || column.id}`}
          />
        </div>
        <span className="min-w-[26px] shrink-0 rounded-full bg-[var(--purple-soft)] px-2.5 py-0.5 text-center text-xs font-semibold text-[var(--navy-dark)]">
          {cards.length}
        </span>
      </div>

      <div className="mt-3 flex flex-col gap-2.5">
        <SortableContext items={column.cardIds} strategy={verticalListSortingStrategy}>
          {cards.map((card) => (
            <KanbanCard
              key={card.id}
              card={card}
              onEdit={onEditCard}
              onDelete={(cardId) => onDeleteCard(column.id, cardId)}
            />
          ))}
        </SortableContext>
        {cards.length === 0 && (
          <div className="flex items-center justify-center rounded-xl border border-dashed border-[var(--purple-border-strong)] px-3 py-7 text-center text-[13px] font-medium text-[var(--gray-text)]">
            Drop here
          </div>
        )}
      </div>

      <NewCardForm
        onAdd={(title, details) => onAddCard(column.id, title, details)}
      />
    </section>
  );
};
