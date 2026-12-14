"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import clsx from "clsx";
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
import { BoardActivityModal } from "@/components/BoardActivityModal";
import { BoardAnalyticsPanel } from "@/components/BoardAnalyticsPanel";
import { BoardManagerModal } from "@/components/BoardManagerModal";
import { BoardShareModal } from "@/components/BoardShareModal";
import { CardDetailModal } from "@/components/CardDetailModal";
import { KanbanCardPreview } from "@/components/KanbanCardPreview";
import { KanbanColumn } from "@/components/KanbanColumn";
import { ProfileModal } from "@/components/ProfileModal";
import { UserManagementModal } from "@/components/UserManagementModal";
import {
  BoardIcon,
  ChartIcon,
  ClockIcon,
  LogOutIcon,
  SearchIcon,
  ShareIcon,
  SparklesIcon,
  UserIcon,
  UsersIcon,
} from "@/components/icons";
import {
  ApiError,
  saveBoard,
  type BoardDetail,
  type BoardMember,
  type BoardSummary,
  type BoardTemplate,
  type DirectoryUser,
  type UserProfile,
} from "@/lib/api";
import {
  collectBoardLabels,
  createId,
  DEFAULT_FILTERS,
  hasActiveFilters,
  matchesCardFilter,
  moveCard,
  type BoardData,
  type BoardFilters,
  type Card,
  type DueFilter,
  type Priority,
} from "@/lib/kanban";

const SAVE_DELAY_MS = 400;

const hasBlankColumnTitle = (data: BoardData) =>
  data.columns.some((column) => !column.title.trim());

type KanbanBoardProps = {
  initialBoard: BoardData;
  username?: string;
  user?: UserProfile;
  boardDetail?: BoardDetail;
  boards?: BoardSummary[];
  directoryUsers?: DirectoryUser[];
  onSelectBoard?: (boardId: number) => Promise<void>;
  onCreateBoard?: (payload: {
    name: string;
    description: string;
    template: BoardTemplate;
  }) => Promise<void>;
  onUpdateBoardMetadata?: (
    boardId: number,
    payload: { name?: string; description?: string; archived?: boolean }
  ) => Promise<void>;
  onDuplicateBoard?: (boardId: number) => Promise<void>;
  onDeleteBoard?: (boardId: number) => Promise<void>;
  onBoardSaved?: (boardId: number, data: BoardData) => void;
  onMembersChanged?: (members: BoardMember[]) => void;
  onUserUpdated?: (updated: UserProfile) => void;
  onRefreshDirectory?: () => void;
  onUnauthorized?: () => void;
  onLogout?: () => void;
  isAIOpen?: boolean;
  onAIOpenChange?: Dispatch<SetStateAction<boolean>>;
  chatMessages?: DisplayMessage[];
  onChatMessagesChange?: Dispatch<SetStateAction<DisplayMessage[]>>;
};

export const KanbanBoard = ({
  initialBoard,
  username,
  user,
  boardDetail,
  boards = [],
  directoryUsers = [],
  onSelectBoard,
  onCreateBoard,
  onUpdateBoardMetadata,
  onDuplicateBoard,
  onDeleteBoard,
  onBoardSaved,
  onMembersChanged,
  onUserUpdated,
  onRefreshDirectory,
  onUnauthorized,
  onLogout,
  isAIOpen: controlledAIOpen,
  onAIOpenChange,
  chatMessages: controlledChatMessages,
  onChatMessagesChange,
}: KanbanBoardProps) => {
  const activeBoardId = boardDetail?.id;
  const accessRole = boardDetail?.access_role ?? "owner";
  const readOnly = accessRole === "viewer";
  const effectiveUsername = user?.username ?? username ?? "";

  const [board, setBoard] = useState<BoardData>(initialBoard);
  const [activeCardId, setActiveCardId] = useState<string | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [signOutWarning, setSignOutWarning] = useState(false);
  const [internalAIOpen, setInternalAIOpen] = useState(true);
  const [internalChatMessages, setInternalChatMessages] = useState<
    DisplayMessage[]
  >([]);

  const isAIOpen = controlledAIOpen ?? internalAIOpen;
  const setIsAIOpen = onAIOpenChange ?? setInternalAIOpen;
  const currentChatMessages = controlledChatMessages ?? internalChatMessages;
  const setCurrentChatMessages =
    onChatMessagesChange ?? setInternalChatMessages;

  const [filters, setFilters] = useState<BoardFilters>(DEFAULT_FILTERS);
  const [showAnalytics, setShowAnalytics] = useState(false);
  const [detailCardState, setDetailCardState] = useState<{
    cardId: string;
    columnId: string;
  } | null>(null);
  const [showBoardModal, setShowBoardModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showActivityModal, setShowActivityModal] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showUsersModal, setShowUsersModal] = useState(false);

  const boardRef = useRef<BoardData>(initialBoard);
  const boardIdRef = useRef<number | undefined>(activeBoardId);
  const lastSavedBoardRef = useRef<BoardData>(initialBoard);
  const pendingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const saveDelayRef = useRef(0);

  const clearPendingTimer = useCallback(() => {
    if (pendingTimerRef.current !== null) {
      clearTimeout(pendingTimerRef.current);
      pendingTimerRef.current = null;
    }
  }, []);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const cardsById = useMemo(() => board.cards, [board.cards]);
  const allLabels = useMemo(() => collectBoardLabels(board), [board]);
  const assigneeChoices = useMemo(() => {
    const names = new Set<string>();
    for (const u of directoryUsers) names.add(u.username);
    for (const c of Object.values(board.cards)) {
      if (c.assignee) names.add(c.assignee);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [board.cards, directoryUsers]);

  const runSave = useCallback(
    (snapshot: BoardData, targetBoardId?: number): Promise<void> => {
      const next = saveQueueRef.current
        .catch(() => {})
        .then(async () => {
          if (
            readOnly ||
            snapshot === lastSavedBoardRef.current ||
            hasBlankColumnTitle(snapshot)
          ) {
            return;
          }
          if (targetBoardId !== undefined) {
            await saveBoard(snapshot, targetBoardId);
          } else {
            await saveBoard(snapshot);
          }
          lastSavedBoardRef.current = snapshot;
          setSaveFailed(false);
          setSignOutWarning(false);
          if (targetBoardId !== undefined) {
            onBoardSaved?.(targetBoardId, snapshot);
          }
        });
      saveQueueRef.current = next;
      return next;
    },
    [onBoardSaved, readOnly]
  );

  useEffect(() => {
    boardRef.current = board;
    if (
      readOnly ||
      board === lastSavedBoardRef.current ||
      hasBlankColumnTitle(board)
    ) {
      return;
    }

    const targetId = boardIdRef.current;
    clearPendingTimer();
    pendingTimerRef.current = setTimeout(() => {
      pendingTimerRef.current = null;
      runSave(board, targetId).catch((err) => {
        if (err instanceof ApiError && err.status === 401 && onUnauthorized) {
          onUnauthorized();
          return;
        }
        setSaveFailed(true);
      });
    }, saveDelayRef.current);

    return clearPendingTimer;
  }, [board, clearPendingTimer, onUnauthorized, readOnly, runSave]);

  const flushPendingSave = useCallback(async () => {
    clearPendingTimer();
    const latest = boardRef.current;
    const targetId = boardIdRef.current;
    if (
      !readOnly &&
      latest !== lastSavedBoardRef.current &&
      !hasBlankColumnTitle(latest)
    ) {
      await runSave(latest, targetId);
      return;
    }
    await saveQueueRef.current.catch(() => {});
  }, [clearPendingTimer, readOnly, runSave]);

  const handleAIBoardUpdate = useCallback(
    (nextBoard: BoardData) => {
      clearPendingTimer();
      lastSavedBoardRef.current = nextBoard;
      boardRef.current = nextBoard;
      setBoard(nextBoard);
      setSaveFailed(false);
      setSignOutWarning(false);
      if (boardIdRef.current !== undefined) {
        onBoardSaved?.(boardIdRef.current, nextBoard);
      }
    },
    [clearPendingTimer, onBoardSaved]
  );

  const handleSwitchBoard = async (nextBoardId: number) => {
    if (!onSelectBoard || nextBoardId === activeBoardId) return;
    try {
      await flushPendingSave();
    } catch {
      // allow switching even if flush fails
    }
    await onSelectBoard(nextBoardId);
  };

  const handleSignOut = async () => {
    clearPendingTimer();
    const latest = boardRef.current;
    const hasUnsaved =
      !readOnly &&
      latest !== lastSavedBoardRef.current &&
      !hasBlankColumnTitle(latest);

    if (hasUnsaved && !signOutWarning) {
      try {
        await runSave(latest, boardIdRef.current);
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
    if (readOnly) return;
    setActiveCardId(event.active.id as string);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveCardId(null);

    if (readOnly || !over || active.id === over.id) {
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
    if (readOnly) return;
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

  const handleSetWipLimit = (columnId: string, wipLimit: number | null) => {
    if (readOnly) return;
    saveDelayRef.current = 0;
    setBoard((prev) => ({
      ...prev,
      columns: prev.columns.map((column) =>
        column.id === columnId ? { ...column, wipLimit } : column
      ),
    }));
  };

  const handleAddCard = (columnId: string, title: string, details: string) => {
    if (readOnly) return;
    saveDelayRef.current = 0;
    const id = createId("card");
    setBoard((prev) => ({
      ...prev,
      cards: {
        ...prev.cards,
        [id]: {
          id,
          title,
          details,
          priority: "medium",
          due_date: null,
          assignee: null,
          labels: [],
          subtasks: [],
          comments: [],
        },
      },
      columns: prev.columns.map((column) =>
        column.id === columnId
          ? { ...column, cardIds: [...column.cardIds, id] }
          : column
      ),
    }));
  };

  const handleEditCard = (cardId: string, title: string, details: string) => {
    if (readOnly) return;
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

  const handleSaveCardDetail = (
    cardId: string,
    updatedCard: Card,
    targetColumnId: string
  ) => {
    if (readOnly) return;
    saveDelayRef.current = 0;
    setBoard((prev) => {
      if (!prev.cards[cardId]) return prev;
      const nextColumns = prev.columns.map((col) => {
        const hasCard = col.cardIds.includes(cardId);
        if (col.id === targetColumnId) {
          return hasCard
            ? col
            : { ...col, cardIds: [...col.cardIds, cardId] };
        }
        return hasCard
          ? { ...col, cardIds: col.cardIds.filter((id) => id !== cardId) }
          : col;
      });
      return {
        ...prev,
        cards: {
          ...prev.cards,
          [cardId]: updatedCard,
        },
        columns: nextColumns,
      };
    });
  };

  const handleDeleteCard = (columnId: string, cardId: string) => {
    if (readOnly) return;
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
  const filteringActive = hasActiveFilters(filters);
  const activeBoardsList = boards.filter(
    (b) => !b.archived || b.id === activeBoardId
  );

  const detailCard = detailCardState
    ? board.cards[detailCardState.cardId]
    : null;

  return (
    <div className="relative min-h-screen overflow-x-clip">
      <div className="pointer-events-none absolute left-0 top-0 h-[480px] w-[480px] -translate-x-1/3 -translate-y-1/3 rounded-full bg-[radial-gradient(circle,_rgba(32,157,215,0.16)_0%,_rgba(117,57,145,0.07)_55%,_transparent_72%)]" />
      <div className="pointer-events-none absolute bottom-0 right-0 h-[560px] w-[560px] translate-x-1/4 translate-y-1/4 rounded-full bg-[radial-gradient(circle,_rgba(117,57,145,0.2)_0%,_rgba(236,173,10,0.06)_55%,_transparent_75%)]" />

      <main className="relative flex min-h-screen w-full flex-col gap-3.5 px-4 pb-6 pt-4 sm:px-5 lg:px-6">
        {/* Top Workspace Header */}
        <header className="relative overflow-hidden rounded-2xl border border-[var(--purple-border)] bg-white/90 shadow-[var(--shadow)] backdrop-blur-xl">
          <div className="h-1.5 w-full bg-gradient-to-r from-[var(--accent-yellow)] via-[var(--primary-blue)] to-[var(--secondary-purple)]" />
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 lg:px-6">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2.5">
                <span className="h-7 w-1.5 rounded-full bg-[var(--accent-yellow)]" />
                <h1 className="font-display text-2xl font-semibold tracking-tight text-[var(--navy-dark)]">
                  SprintDeck
                </h1>
              </div>

              {boardDetail && (
                <div className="flex flex-wrap items-center gap-2 border-l border-[var(--purple-border)] pl-3">
                  {activeBoardsList.length > 0 && onSelectBoard && (
                    <select
                      aria-label="Select active board"
                      value={boardDetail.id}
                      onChange={(e) =>
                        void handleSwitchBoard(Number(e.target.value))
                      }
                      className="max-w-[210px] rounded-xl border border-[var(--purple-border)] bg-[var(--purple-surface)]/70 px-3 py-1.5 font-display text-sm font-semibold text-[var(--navy-dark)] outline-none transition focus:border-[var(--primary-blue)]"
                    >
                      {activeBoardsList.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                          {b.archived ? " (Archived)" : ""}
                        </option>
                      ))}
                    </select>
                  )}

                  {onCreateBoard && (
                    <button
                      type="button"
                      onClick={() => setShowBoardModal(true)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--purple-border)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--navy-dark)] transition hover:border-[var(--primary-blue)] hover:text-[var(--primary-blue)]"
                    >
                      <BoardIcon className="h-3.5 w-3.5 text-[var(--primary-blue)]" />
                      Boards ({boards.filter((b) => !b.archived).length})
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowShareModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--purple-border)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--navy-dark)] transition hover:border-[var(--primary-blue)] hover:text-[var(--primary-blue)]"
                  >
                    <ShareIcon className="h-3.5 w-3.5 text-[var(--secondary-purple)]" />
                    Share ({boardDetail.members.length})
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowActivityModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--purple-border)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--navy-dark)] transition hover:border-[var(--primary-blue)] hover:text-[var(--primary-blue)]"
                  >
                    <ClockIcon className="h-3.5 w-3.5 text-[var(--gray-text)]" />
                    Activity
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setShowAnalytics((v) => !v)}
                className={clsx(
                  "flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold uppercase tracking-[0.12em] transition",
                  showAnalytics
                    ? "border-[var(--navy-dark)] bg-[var(--navy-dark)] text-white"
                    : "border-[var(--purple-border)] bg-white text-[var(--navy-dark)] hover:border-[var(--primary-blue)] hover:text-[var(--primary-blue)]"
                )}
              >
                <ChartIcon className="h-3.5 w-3.5" />
                Analytics
              </button>

              <button
                type="button"
                onClick={() => setIsAIOpen((open) => !open)}
                className="flex items-center gap-2 rounded-full border border-[#209dd7]/40 bg-[#209dd7]/10 px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--primary-blue)] transition hover:border-[var(--primary-blue)] hover:bg-[var(--primary-blue)] hover:text-white"
              >
                <SparklesIcon className="h-4 w-4" />
                {isAIOpen ? "Hide AI" : "AI Assistant"}
              </button>

              {user?.role === "admin" && (
                <button
                  type="button"
                  onClick={() => setShowUsersModal(true)}
                  className="flex items-center gap-1.5 rounded-full border border-[var(--purple-border)] bg-[var(--purple-soft)]/70 px-3.5 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--secondary-purple)] transition hover:bg-[var(--secondary-purple)] hover:text-white"
                >
                  <UsersIcon className="h-3.5 w-3.5" />
                  Users
                </button>
              )}

              {onLogout && (
                <>
                  {effectiveUsername &&
                    (user && onUserUpdated ? (
                      <button
                        type="button"
                        onClick={() => setShowProfileModal(true)}
                        className="inline-flex items-center gap-2 rounded-full bg-[var(--purple-soft)] px-3.5 py-2 text-[13px] font-semibold text-[var(--navy-dark)] transition hover:ring-2 hover:ring-[var(--secondary-purple)]/30"
                      >
                        <UserIcon className="h-4 w-4 text-[var(--secondary-purple)]" />
                        Signed in as {effectiveUsername}
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-2 rounded-full bg-[var(--purple-soft)] px-3.5 py-2 text-[13px] font-semibold text-[var(--navy-dark)]">
                        <UserIcon className="h-4 w-4 text-[var(--secondary-purple)]" />
                        Signed in as {effectiveUsername}
                      </span>
                    ))}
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

          {/* Filter & Search Bar */}
          <div className="flex flex-wrap items-center gap-2.5 border-t border-[var(--purple-border)] bg-[var(--purple-surface)]/45 px-5 py-2.5 lg:px-6">
            <div className="relative min-w-[180px] flex-1 sm:max-w-xs">
              <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--gray-text)]" />
              <input
                value={filters.query}
                onChange={(e) =>
                  setFilters((prev) => ({ ...prev, query: e.target.value }))
                }
                placeholder="Search cards..."
                aria-label="Search cards"
                className="w-full rounded-full border border-[var(--purple-border)] bg-white py-1.5 pl-8 pr-3 text-xs font-medium text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
              />
            </div>

            <select
              aria-label="Filter by priority"
              value={filters.priority}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  priority: e.target.value as Priority | "all",
                }))
              }
              className="rounded-full border border-[var(--purple-border)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
            >
              <option value="all">All priorities</option>
              <option value="urgent">Urgent</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>

            <select
              aria-label="Filter by assignee"
              value={filters.assignee}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, assignee: e.target.value }))
              }
              className="rounded-full border border-[var(--purple-border)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
            >
              <option value="all">All assignees</option>
              {effectiveUsername && (
                <option value="me">Assigned to me</option>
              )}
              <option value="unassigned">Unassigned</option>
              {assigneeChoices.map((uname) => (
                <option key={uname} value={uname}>
                  @{uname}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by label"
              value={filters.label}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, label: e.target.value }))
              }
              className="rounded-full border border-[var(--purple-border)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
            >
              <option value="all">All labels</option>
              {allLabels.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by due date"
              value={filters.due}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  due: e.target.value as DueFilter,
                }))
              }
              className="rounded-full border border-[var(--purple-border)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
            >
              <option value="all">All dates</option>
              <option value="overdue">Overdue</option>
              <option value="due_soon">Due in 7 days</option>
              <option value="no_date">No due date</option>
            </select>

            {filteringActive && (
              <button
                type="button"
                onClick={() => setFilters(DEFAULT_FILTERS)}
                className="rounded-full bg-[#209dd7]/15 px-3 py-1.5 text-xs font-semibold text-[var(--primary-blue)] transition hover:bg-[var(--primary-blue)] hover:text-white"
              >
                Clear filters
              </button>
            )}
          </div>
        </header>

        {readOnly && (
          <p
            role="status"
            className="rounded-2xl border border-[#209dd7]/30 bg-[#209dd7]/10 px-5 py-2.5 text-xs font-semibold text-[var(--navy-dark)]"
          >
            Read-only viewer access on this shared board. Ask the board owner
            for Editor access to modify cards.
          </p>
        )}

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

        {showAnalytics && <BoardAnalyticsPanel board={board} />}

        <div className="flex flex-1 flex-col items-stretch gap-4 xl:flex-row xl:items-start">
          <div className="-mx-1 -mb-2 min-w-0 flex-1 overflow-x-auto px-1 pb-3">
            <DndContext
              sensors={sensors}
              collisionDetection={closestCorners}
              onDragStart={handleDragStart}
              onDragEnd={handleDragEnd}
            >
              <section className="grid min-w-[880px] grid-cols-5 items-start gap-3.5 2xl:gap-4">
                {board.columns.map((column) => {
                  const isDoneCol = column.id === "col-done";
                  const allColumnCards = column.cardIds
                    .map((cardId) => board.cards[cardId])
                    .filter(Boolean);
                  const visibleCards = filteringActive
                    ? allColumnCards.filter((card) =>
                        matchesCardFilter(
                          card,
                          isDoneCol,
                          filters,
                          effectiveUsername
                        )
                      )
                    : allColumnCards;

                  return (
                    <KanbanColumn
                      key={column.id}
                      column={column}
                      cards={visibleCards}
                      totalCount={allColumnCards.length}
                      readOnly={readOnly}
                      onRename={handleRenameColumn}
                      onRestoreTitle={handleRestoreColumnTitle}
                      onSetWipLimit={handleSetWipLimit}
                      onAddCard={handleAddCard}
                      onEditCard={handleEditCard}
                      onDeleteCard={handleDeleteCard}
                      onOpenCardDetail={(card, colId) =>
                        setDetailCardState({ cardId: card.id, columnId: colId })
                      }
                    />
                  );
                })}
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
              boardId={activeBoardId}
              messages={currentChatMessages}
              onMessagesChange={setCurrentChatMessages}
              onBeforeSend={flushPendingSave}
              onBoardUpdate={handleAIBoardUpdate}
              onUnauthorized={onUnauthorized}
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

      {/* Modals */}
      {detailCard && detailCardState && (
        <CardDetailModal
          card={detailCard}
          columnId={detailCardState.columnId}
          columns={board.columns}
          directoryUsers={directoryUsers}
          currentUsername={effectiveUsername}
          readOnly={readOnly}
          onSaveCard={handleSaveCardDetail}
          onDeleteCard={handleDeleteCard}
          onClose={() => setDetailCardState(null)}
        />
      )}

      {showBoardModal &&
        boardDetail &&
        onSelectBoard &&
        onCreateBoard &&
        onUpdateBoardMetadata &&
        onDuplicateBoard &&
        onDeleteBoard && (
          <BoardManagerModal
            boards={boards}
            activeBoard={boardDetail}
            onSelectBoard={handleSwitchBoard}
            onCreateBoard={onCreateBoard}
            onUpdateBoard={onUpdateBoardMetadata}
            onDuplicateBoard={onDuplicateBoard}
            onDeleteBoard={onDeleteBoard}
            onClose={() => setShowBoardModal(false)}
          />
        )}

      {showShareModal && boardDetail && user && (
        <BoardShareModal
          boardId={boardDetail.id}
          boardName={boardDetail.name}
          accessRole={boardDetail.access_role}
          currentUserId={user.id}
          members={boardDetail.members}
          directoryUsers={directoryUsers}
          onMembersChanged={(members) => onMembersChanged?.(members)}
          onLeftBoard={() => {
            const remaining = boards.filter((b) => b.id !== boardDetail.id);
            if (remaining[0] && onSelectBoard) {
              void onSelectBoard(remaining[0].id);
            }
          }}
          onClose={() => setShowShareModal(false)}
        />
      )}

      {showActivityModal && boardDetail && (
        <BoardActivityModal
          boardId={boardDetail.id}
          boardName={boardDetail.name}
          onClose={() => setShowActivityModal(false)}
        />
      )}

      {showProfileModal && user && onUserUpdated && (
        <ProfileModal
          user={user}
          onUserUpdated={onUserUpdated}
          onClose={() => setShowProfileModal(false)}
        />
      )}

      {showUsersModal && user?.role === "admin" && (
        <UserManagementModal
          currentUserId={user.id}
          onDirectoryChanged={() => onRefreshDirectory?.()}
          onClose={() => setShowUsersModal(false)}
        />
      )}
    </div>
  );
};
