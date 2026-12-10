import type { Card } from "@/lib/kanban";

type KanbanCardPreviewProps = {
  card: Card;
};

export const KanbanCardPreview = ({ card }: KanbanCardPreviewProps) => (
  <article className="rounded-xl border-2 border-[var(--accent-yellow)] bg-white p-3.5 shadow-[0_18px_36px_rgba(3,33,71,0.18)]">
    <h4 className="font-display text-[15px] font-semibold leading-5 text-[var(--navy-dark)]">
      {card.title}
    </h4>
    {card.details && (
      <p className="mt-1.5 text-[13px] leading-5 text-[var(--gray-text)]">
        {card.details}
      </p>
    )}
  </article>
);
