"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  closestCorners,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { AISidebar, type DisplayMessage } from "@/components/AISidebar";
import { KanbanColumn } from "@/components/KanbanColumn";
import { KanbanCardPreview } from "@/components/KanbanCardPreview";
import { LogOutIcon, SparklesIcon, UserIcon } from "@/components/icons";
import { ApiError, saveBoard } from "@/lib/api";
import { createId, moveCard, type BoardData } from "@/lib/kanban";

const SAVE_DELAY_MS = 400;

const hasBlankColumnTitle = (data: BoardData) =>
  data.columns.some((column) => !column.title.trim());

type KanbanBoardProps = {
  initialBoard: BoardData;
  username?: string;
  onLogout?: () => void;
};

export const KanbanBoard = ({
  initialBoard,
  username,
  onLogout,
}: KanbanBoardProps) => {
  const [board, setBoard] = useState<BoardData>(initialBoard);
  const [activeCardId, setActiveCardId] = useState<string | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [signOutWarning, setSignOutWarning] = useState(false);
  const [isAIOpen, setIsAIOpen] = useState(true);
  const [chatMessages, setChatMessages] = useState<DisplayMessage[]>([]);

  const boardRef = useRef<BoardData>(initialBoard);
  const lastSavedBoardRef = useRef<BoardData>(initialBoard);
  const pendingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const saveDelayRef = useRef(0);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const cardsById = useMemo(() => board.cards, [board.cards]);

  const clearPendingTimer = useCallback(() => {
    if (pendingTimerRef.current !== null) {
      clearTimeout(pendingTimerRef.current);
      pendingTimerRef.current = null;
    }
  }, []);

  const runSave = useCallback((snapshot: BoardData): Promise<void> => {
    const next = saveQueueRef.current
      .catch(() => {})
      .then(async () => {
        if (
          snapshot === lastSavedBoardRef.current ||
          hasBlankColumnTitle(snapshot)
        ) {
          return;
        }
        await saveBoard(snapshot);
        lastSavedBoardRef.current = snapshot;
        setSaveFailed(false);
        setSignOutWarning(false);
      });
    saveQueueRef.current = next;
    return next;
  }, []);

  useEffect(() => {
    boardRef.current = board;
    if (board === lastSavedBoardRef.current || hasBlankColumnTitle(board)) {
      return;
    }

    clearPendingTimer();
    pendingTimerRef.current = setTimeout(() => {
      pendingTimerRef.current = null;
      runSave(board).catch(() => setSaveFailed(true));
    }, saveDelayRef.current);

    return clearPendingTimer;
  }, [board, clearPendingTimer, runSave]);

  const flushPendingSave = useCallback(async () => {
    clearPendingTimer();
    const latest = boardRef.current;
    if (latest !== lastSavedBoardRef.current && !hasBlankColumnTitle(latest)) {
      await runSave(latest);
      return;
    }
    await saveQueueRef.current.catch(() => {});
  }, [clearPendingTimer, runSave]);

  const handleAIBoardUpdate = useCallback(
    (nextBoard: BoardData) => {
      clearPendingTimer();
      lastSavedBoardRef.current = nextBoard;
      boardRef.current = nextBoard;
      setBoard(nextBoard);
      setSaveFailed(false);
      setSignOutWarning(false);
    },
    [clearPendingTimer]
  );

  const handleSignOut = async () => {
    clearPendingTimer();
    const latest = boardRef.current;
    const hasUnsaved =
      latest !== lastSavedBoardRef.current && !hasBlankColumnTitle(latest);

    if (hasUnsaved && !signOutWarning) {
      try {
        await runSave(latest);
      } catch (err) {
        if (!(err instanceof ApiError && err.status === 401)) {
          setSaveFailed(true);
          setSignOutWarning(true);
          return;
        }
      }
    }
    onLogout?.();
  };

  const handleDragStart = (event: DragStartEvent) => {
    setActiveCardId(event.active.id as string);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveCardId(null);

    if (!over || active.id === over.id) {
      return;
    }

    saveDelayRef.current = 0;
    setBoard((prev) => {
      const nextColumns = moveCard(
        prev.columns,
        active.id as string,
        over.id as string
      );
      if (nextColumns === prev.columns) {
        return prev;
      }
      return {
        ...prev,
        columns: nextColumns,
      };
    });
  };

  const handleRenameColumn = (columnId: string, title: string) => {
    saveDelayRef.current = SAVE_DELAY_MS;
    setBoard((prev) => ({
      ...prev,
      columns: prev.columns.map((column) =>
        column.id === columnId ? { ...column, title } : column
      ),
    }));
  };

  const handleRestoreColumnTitle = (columnId: string) => {
    const fallbackTitle =
      lastSavedBoardRef.current.columns.find((col) => col.id === columnId)
        ?.title || "Untitled";
    setBoard((prev) => ({
      ...prev,
      columns: prev.columns.map((column) =>
        column.id === columnId ? { ...column, title: fallbackTitle } : column
      ),
    }));
  };

  const handleAddCard = (columnId: string, title: string, details: string) => {
    saveDelayRef.current = 0;
    const id = createId("card");
    setBoard((prev) => ({
      ...prev,
      cards: {
        ...prev.cards,
        [id]: { id, title, details },
      },
      columns: prev.columns.map((column) =>
        column.id === columnId
          ? { ...column, cardIds: [...column.cardIds, id] }
          : column
      ),
    }));
  };

  const handleEditCard = (cardId: string, title: string, details: string) => {
    saveDelayRef.current = 0;
    setBoard((prev) => {
      const existing = prev.cards[cardId];
      if (!existing) {
        return prev;
      }
      return {
        ...prev,
        cards: {
          ...prev.cards,
          [cardId]: {
            ...existing,
            title,
            details,
          },
        },
      };
    });
  };

  const handleDeleteCard = (columnId: string, cardId: string) => {
    saveDelayRef.current = 0;
    setBoard((prev) => ({
      ...prev,
      cards: Object.fromEntries(
        Object.entries(prev.cards).filter(([id]) => id !== cardId)
      ),
      columns: prev.columns.map((column) =>
        column.id === columnId
          ? {
              ...column,
              cardIds: column.cardIds.filter((id) => id !== cardId),
            }
          : column
      ),
    }));
  };

  const activeCard = activeCardId ? cardsById[activeCardId] : null;

  return (
    <div className="relative min-h-screen overflow-x-clip">
      <div className="pointer-events-none absolute left-0 top-0 h-[480px] w-[480px] -translate-x-1/3 -translate-y-1/3 rounded-full bg-[radial-gradient(circle,_rgba(32,157,215,0.16)_0%,_rgba(117,57,145,0.07)_55%,_transparent_72%)]" />
      <div className="pointer-events-none absolute bottom-0 right-0 h-[560px] w-[560px] translate-x-1/4 translate-y-1/4 rounded-full bg-[radial-gradient(circle,_rgba(117,57,145,0.2)_0%,_rgba(236,173,10,0.06)_55%,_transparent_75%)]" />

      <main className="relative flex min-h-screen w-full flex-col gap-4 px-4 pb-6 pt-4 sm:px-5 lg:px-6">
        <header className="relative overflow-hidden rounded-2xl border border-[var(--purple-border)] bg-white/90 shadow-[var(--shadow)] backdrop-blur-xl">
          <div className="h-1.5 w-full bg-gradient-to-r from-[var(--accent-yellow)] via-[var(--primary-blue)] to-[var(--secondary-purple)]" />
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 lg:px-6">
            <div className="flex items-center gap-3">
              <span className="h-7 w-1.5 rounded-full bg-[var(--accent-yellow)]" />
              <h1 className="font-display text-2xl font-semibold tracking-tight text-[var(--navy-dark)]">
                SprintDeck
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setIsAIOpen((open) => !open)}
                className="flex items-center gap-2 rounded-full border border-[#209dd7]/40 bg-[#209dd7]/10 px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--primary-blue)] transition hover:border-[var(--primary-blue)] hover:bg-[var(--primary-blue)] hover:text-white"
              >
                <SparklesIcon className="h-4 w-4" />
                {isAIOpen ? "Hide AI" : "AI Assistant"}
              </button>

              {onLogout && (
                <>
                  {username && (
                    <span className="inline-flex items-center gap-2 rounded-full bg-[var(--purple-soft)] px-3.5 py-2 text-[13px] font-semibold text-[var(--navy-dark)]">
                      <UserIcon className="h-4 w-4 text-[var(--secondary-purple)]" />
                      Signed in as {username}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="flex items-center gap-2 rounded-full bg-[var(--secondary-purple)] px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-white shadow-[0_6px_16px_rgba(117,57,145,0.24)] transition hover:bg-[var(--purple-deep)]"
                  >
                    <LogOutIcon className="h-4 w-4" />
                    Sign out
                  </button>
                </>
              )}
            </div>
          </div>
        </header>

        {saveFailed && (
          <p
            role="alert"
            className="rounded-2xl border border-red-200 bg-red-50 px-5 py-3 text-sm font-medium text-red-700"
          >
            {signOutWarning
              ? "Could not save your changes. Click Sign out again to leave without saving."
              : "Could not save your changes. Check that the server is running."}
          </p>
        )}

        <div className="flex flex-1 flex-col items-stretch gap-4 xl:flex-row xl:items-start">
          <div className="-mx-1 -mb-2 min-w-0 flex-1 overflow-x-auto px-1 pb-3">
            <DndContext
              sensors={sensors}
              collisionDetection={closestCorners}
              onDragStart={handleDragStart}
              onDragEnd={handleDragEnd}
            >
              <section className="grid min-w-[880px] grid-cols-5 items-start gap-3.5 2xl:gap-4">
                {board.columns.map((column) => (
                  <KanbanColumn
                    key={column.id}
                    column={column}
                    cards={column.cardIds.map((cardId) => board.cards[cardId])}
                    onRename={handleRenameColumn}
                    onRestoreTitle={handleRestoreColumnTitle}
                    onAddCard={handleAddCard}
                    onEditCard={handleEditCard}
                    onDeleteCard={handleDeleteCard}
                  />
                ))}
              </section>
              <DragOverlay>
                {activeCard ? (
                  <div className="w-[250px]">
                    <KanbanCardPreview card={activeCard} />
                  </div>
                ) : null}
              </DragOverlay>
            </DndContext>
          </div>

          {isAIOpen ? (
            <AISidebar
              messages={chatMessages}
              onMessagesChange={setChatMessages}
              onBeforeSend={flushPendingSave}
              onBoardUpdate={handleAIBoardUpdate}
              onClose={() => setIsAIOpen(false)}
            />
          ) : (
            <button
              type="button"
              onClick={() => setIsAIOpen(true)}
              aria-label="Open AI chat"
              title="Open AI chat"
              className="fixed bottom-5 right-5 z-20 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-[var(--purple-deep)] to-[var(--secondary-purple)] text-white shadow-[0_10px_24px_rgba(117,57,145,0.32)] transition hover:scale-105 hover:brightness-110"
            >
              <SparklesIcon className="h-6 w-6" />
            </button>
          )}
        </div>
      </main>
    </div>
  );
};
