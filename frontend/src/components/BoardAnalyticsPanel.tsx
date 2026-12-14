"use client";

import clsx from "clsx";
import { computeBoardAnalytics, type BoardData } from "@/lib/kanban";

type BoardAnalyticsPanelProps = {
  board: BoardData;
};

export const BoardAnalyticsPanel = ({ board }: BoardAnalyticsPanelProps) => {
  const stats = computeBoardAnalytics(board);

  return (
    <section
      aria-label="Board Analytics"
      className="rounded-2xl border border-[var(--purple-border)] bg-white/90 p-4 shadow-[var(--shadow)] backdrop-blur-xl lg:px-6"
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {/* Completion Progress */}
        <div className="rounded-xl border border-[var(--purple-border)] bg-[var(--purple-surface)]/50 p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--gray-text)]">
              Completion
            </span>
            <span className="font-display text-lg font-bold text-[var(--navy-dark)]">
              {stats.completionPct}%
            </span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[var(--primary-blue)] to-[var(--secondary-purple)] transition-all"
              style={{ width: `${stats.completionPct}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-[var(--gray-text)]">
            {stats.doneCards} of {stats.totalCards} cards completed
            {stats.totalSubtasks > 0
              ? ` · ${stats.completedSubtasks}/${stats.totalSubtasks} subtasks`
              : ""}
          </p>
        </div>

        {/* Schedule & Priority */}
        <div className="rounded-xl border border-[var(--purple-border)] bg-[var(--purple-surface)]/50 p-3.5">
          <span className="text-xs font-semibold uppercase tracking-wider text-[var(--gray-text)]">
            Priorities &amp; Deadlines
          </span>
          <div className="mt-2 flex flex-wrap gap-1.5 text-xs font-semibold">
            <span className="rounded-full bg-[#753991]/15 px-2.5 py-0.5 text-[var(--secondary-purple)]">
              Urgent: {stats.byPriority.urgent}
            </span>
            <span className="rounded-full bg-[#ecad0a]/25 px-2.5 py-0.5 text-[var(--navy-dark)]">
              High: {stats.byPriority.high}
            </span>
            <span className="rounded-full bg-[#209dd7]/15 px-2.5 py-0.5 text-[var(--primary-blue)]">
              Medium: {stats.byPriority.medium}
            </span>
            <span className="rounded-full bg-gray-200/80 px-2.5 py-0.5 text-gray-700">
              Low: {stats.byPriority.low}
            </span>
          </div>
          <p className="mt-2 text-xs text-[var(--gray-text)]">
            <span
              className={clsx(
                stats.overdueCards > 0 && "font-semibold text-red-600"
              )}
            >
              {stats.overdueCards} overdue
            </span>
            {" · "}
            {stats.dueSoonCards} due within 7 days
          </p>
        </div>

        {/* Column Flow & WIP */}
        <div className="rounded-xl border border-[var(--purple-border)] bg-[var(--purple-surface)]/50 p-3.5">
          <span className="text-xs font-semibold uppercase tracking-wider text-[var(--gray-text)]">
            Column Load &amp; WIP
          </span>
          <div className="mt-2 space-y-1">
            {stats.byColumn.map((col) => (
              <div
                key={col.id}
                className="flex items-center justify-between text-xs"
              >
                <span className="truncate font-medium text-[var(--navy-dark)]">
                  {col.title}
                </span>
                <span
                  className={clsx(
                    "rounded-full px-2 py-0.2 font-semibold",
                    col.overWip
                      ? "bg-[#ecad0a]/35 text-[var(--navy-dark)]"
                      : "text-[var(--gray-text)]"
                  )}
                >
                  {col.wipLimit !== null
                    ? `${col.count}/${col.wipLimit}`
                    : col.count}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Workload by Assignee */}
        <div className="rounded-xl border border-[var(--purple-border)] bg-[var(--purple-surface)]/50 p-3.5">
          <span className="text-xs font-semibold uppercase tracking-wider text-[var(--gray-text)]">
            Team Workload
          </span>
          <div className="mt-2 space-y-1">
            {stats.byAssignee.slice(0, 5).map((item) => (
              <div
                key={item.assignee}
                className="flex items-center justify-between text-xs"
              >
                <span className="truncate font-medium text-[var(--navy-dark)]">
                  {item.assignee === "Unassigned"
                    ? "Unassigned"
                    : `@${item.assignee}`}
                </span>
                <span className="text-[var(--gray-text)]">
                  {item.done}/{item.total} done
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};
