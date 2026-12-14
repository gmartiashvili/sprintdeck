"use client";

import { useEffect, useState } from "react";
import { ClockIcon, CloseIcon } from "@/components/icons";
import { getBoardActivity, type BoardActivityItem } from "@/lib/api";

type BoardActivityModalProps = {
  boardId: number;
  boardName: string;
  onClose: () => void;
};

export const BoardActivityModal = ({
  boardId,
  boardName,
  onClose,
}: BoardActivityModalProps) => {
  const [items, setItems] = useState<BoardActivityItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    getBoardActivity(boardId)
      .then((data) => {
        if (!cancelled) setItems(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Could not load activity."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [boardId]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Board Activity"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#032147]/45 p-4 backdrop-blur-xs"
    >
      <div className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[var(--purple-border)] bg-white shadow-[var(--shadow)]">
        <div className="h-1.5 w-full bg-gradient-to-r from-[var(--accent-yellow)] via-[var(--primary-blue)] to-[var(--secondary-purple)]" />

        <div className="flex items-center justify-between border-b border-[var(--purple-border)] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <ClockIcon className="h-5 w-5 text-[var(--primary-blue)]" />
            <div>
              <h2 className="font-display text-lg font-semibold text-[var(--navy-dark)]">
                Activity Log
              </h2>
              <p className="text-xs text-[var(--gray-text)]">{boardName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close activity log"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--gray-text)] transition hover:bg-[var(--purple-soft)] hover:text-[var(--navy-dark)]"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {error && (
            <p role="alert" className="text-xs font-medium text-red-600">
              {error}
            </p>
          )}
          {isLoading ? (
            <p className="py-6 text-center text-sm text-[var(--gray-text)]">
              Loading activity...
            </p>
          ) : items.length === 0 ? (
            <p className="py-6 text-center text-sm text-[var(--gray-text)]">
              No activity recorded yet.
            </p>
          ) : (
            <ol className="space-y-3">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="rounded-xl border border-[var(--purple-border)] bg-[var(--purple-surface)]/45 px-4 py-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--navy-dark)]">
                      @{item.username}
                    </span>
                    <span className="text-[11px] text-[var(--gray-text)]">
                      {item.created_at.slice(0, 19).replace("T", " ")} UTC
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--gray-text)]">
                    {item.details || item.action}
                  </p>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </div>
  );
};
