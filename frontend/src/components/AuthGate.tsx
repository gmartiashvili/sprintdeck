"use client";

import { useCallback, useEffect, useState, type SetStateAction } from "react";
import type { DisplayMessage } from "@/components/AISidebar";
import { KanbanBoard } from "@/components/KanbanBoard";
import { LoginForm } from "@/components/LoginForm";
import {
  createBoard,
  deleteBoard,
  duplicateBoard,
  getBoardDetail,
  getMe,
  listBoards,
  listUsersDirectory,
  login,
  logout,
  register,
  updateBoardMetadata,
  type BoardDetail,
  type BoardMember,
  type BoardSummary,
  type BoardTemplate,
  type DirectoryUser,
  type UserProfile,
} from "@/lib/api";
import { getTodayIso, type BoardData } from "@/lib/kanban";

type WorkspaceSession = {
  user: UserProfile;
  boards: BoardSummary[];
  activeBoard: BoardDetail;
  directoryUsers: DirectoryUser[];
};

const openWorkspaceSession = async (
  user: UserProfile
): Promise<WorkspaceSession> => {
  let boards = await listBoards(true);
  let activeDetail: BoardDetail;

  const firstActive = boards.find((b) => !b.archived) ?? boards[0];
  if (firstActive) {
    activeDetail = await getBoardDetail(firstActive.id);
  } else {
    activeDetail = await createBoard({
      name: "Product Launch",
      description: "Primary project workspace",
      template: "starter",
    });
    boards = await listBoards(true);
  }

  let directoryUsers: DirectoryUser[] = [];
  try {
    directoryUsers = await listUsersDirectory();
  } catch {
    directoryUsers = [
      {
        id: user.id,
        username: user.username,
        display_name: user.display_name,
      },
    ];
  }

  return {
    user,
    boards,
    activeBoard: activeDetail,
    directoryUsers,
  };
};

export const AuthGate = () => {
  const [session, setSession] = useState<WorkspaceSession | null>(null);
  const [isChecking, setIsChecking] = useState(true);
  const [initError, setInitError] = useState("");
  const [isAIOpen, setIsAIOpen] = useState(true);
  const [chatByBoard, setChatByBoard] = useState<
    Record<number, DisplayMessage[]>
  >({});

  useEffect(() => {
    let cancelled = false;
    getMe()
      .then((user) => (user ? openWorkspaceSession(user) : null))
      .then((nextSession) => {
        if (!cancelled) {
          setSession(nextSession);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setInitError(
            "Could not connect to the server. Check that it is running."
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsChecking(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const handleLogin = async (username: string, password: string) => {
    const signedInUser = await login(username, password);
    if (!signedInUser) {
      return false;
    }
    setInitError("");
    setSession(await openWorkspaceSession(signedInUser));
    return true;
  };

  const handleRegister = async (
    username: string,
    password: string,
    options?: { display_name?: string; email?: string }
  ) => {
    const registeredUser = await register(username, password, options);
    setInitError("");
    setSession(await openWorkspaceSession(registeredUser));
  };

  const handleLogout = async () => {
    try {
      await logout();
    } catch {
      // Clear local session even if server logout fails
    } finally {
      setSession(null);
      setChatByBoard({});
    }
  };

  const handleUnauthorized = useCallback(() => {
    setSession(null);
    setChatByBoard({});
    setInitError("Your session expired. Please sign in again.");
  }, []);

  const refreshBoardsList = useCallback(async () => {
    const nextBoards = await listBoards(true);
    setSession((prev) => (prev ? { ...prev, boards: nextBoards } : null));
    return nextBoards;
  }, []);

  const handleSelectBoard = useCallback(async (boardId: number) => {
    const [detail, nextBoards] = await Promise.all([
      getBoardDetail(boardId),
      listBoards(true),
    ]);
    setSession((prev) =>
      prev ? { ...prev, activeBoard: detail, boards: nextBoards } : null
    );
  }, []);

  const handleCreateBoard = useCallback(
    async (payload: {
      name: string;
      description: string;
      template: BoardTemplate;
    }) => {
      const created = await createBoard(payload);
      const nextBoards = await listBoards(true);
      setSession((prev) =>
        prev ? { ...prev, activeBoard: created, boards: nextBoards } : null
      );
    },
    []
  );

  const handleUpdateBoardMetadata = useCallback(
    async (
      boardId: number,
      payload: { name?: string; description?: string; archived?: boolean }
    ) => {
      const updated = await updateBoardMetadata(boardId, payload);
      const nextBoards = await listBoards(true);
      setSession((prev) => {
        if (!prev) return null;
        let nextActive =
          prev.activeBoard.id === boardId ? updated : prev.activeBoard;
        if (payload.archived && prev.activeBoard.id === boardId) {
          const fallback = nextBoards.find((b) => !b.archived);
          if (fallback && fallback.id !== boardId) {
            void getBoardDetail(fallback.id).then((detail) => {
              setSession((curr) =>
                curr ? { ...curr, activeBoard: detail } : null
              );
            });
          } else {
            nextActive = updated;
          }
        }
        return { ...prev, activeBoard: nextActive, boards: nextBoards };
      });
    },
    []
  );

  const handleDuplicateBoard = useCallback(async (boardId: number) => {
    const duplicated = await duplicateBoard(boardId);
    const nextBoards = await listBoards(true);
    setSession((prev) =>
      prev ? { ...prev, activeBoard: duplicated, boards: nextBoards } : null
    );
  }, []);

  const handleDeleteBoard = useCallback(
    async (boardId: number) => {
      await deleteBoard(boardId);
      const nextBoards = await refreshBoardsList();
      setSession((prev) => {
        if (!prev) return null;
        if (prev.activeBoard.id !== boardId) {
          return { ...prev, boards: nextBoards };
        }
        return prev;
      });
      if (session?.activeBoard.id === boardId) {
        const nextTarget =
          nextBoards.find((b) => !b.archived) ?? nextBoards[0];
        if (nextTarget) {
          const detail = await getBoardDetail(nextTarget.id);
          setSession((prev) =>
            prev ? { ...prev, activeBoard: detail, boards: nextBoards } : null
          );
        }
      }
    },
    [refreshBoardsList, session?.activeBoard.id]
  );

  const handleBoardSaved = useCallback((boardId: number, data: BoardData) => {
    const cards = Object.values(data.cards);
    const doneCol = data.columns.find((c) => c.id === "col-done");
    const doneIds = new Set(doneCol ? doneCol.cardIds : []);
    const today = getTodayIso();
    const overdueCount = cards.filter(
      (c) => c.due_date && !doneIds.has(c.id) && c.due_date < today
    ).length;

    setSession((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        activeBoard:
          prev.activeBoard.id === boardId
            ? { ...prev, activeBoard: { ...prev.activeBoard, data } }.activeBoard
            : prev.activeBoard,
        boards: prev.boards.map((b) =>
          b.id === boardId
            ? {
                ...b,
                card_count: cards.length,
                done_count: doneIds.size,
                overdue_count: overdueCount,
              }
            : b
        ),
      };
    });
  }, []);

  const handleMembersChanged = useCallback((members: BoardMember[]) => {
    setSession((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        activeBoard: { ...prev.activeBoard, members },
        boards: prev.boards.map((b) =>
          b.id === prev.activeBoard.id
            ? { ...b, member_count: members.length }
            : b
        ),
      };
    });
  }, []);

  const handleUserUpdated = useCallback((updated: UserProfile) => {
    setSession((prev) => (prev ? { ...prev, user: updated } : null));
  }, []);

  const handleRefreshDirectory = useCallback(async () => {
    try {
      const directoryUsers = await listUsersDirectory();
      setSession((prev) => (prev ? { ...prev, directoryUsers } : null));
    } catch {
      // ignore transient directory refresh errors
    }
  }, []);

  if (isChecking) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm font-semibold uppercase tracking-[0.2em] text-[var(--primary-blue)]">
        Loading...
      </div>
    );
  }

  if (!session) {
    return (
      <LoginForm
        key={initError || "login"}
        onLogin={handleLogin}
        onRegister={handleRegister}
        initialError={initError}
      />
    );
  }

  const activeBoardId = session.activeBoard.id;
  const activeChatMessages = chatByBoard[activeBoardId] ?? [];
  const handleActiveChatChange = (action: SetStateAction<DisplayMessage[]>) => {
    setChatByBoard((prev) => {
      const current = prev[activeBoardId] ?? [];
      const next = typeof action === "function" ? action(current) : action;
      return { ...prev, [activeBoardId]: next };
    });
  };

  return (
    <KanbanBoard
      key={activeBoardId}
      initialBoard={session.activeBoard.data}
      username={session.user.username}
      user={session.user}
      boardDetail={session.activeBoard}
      boards={session.boards}
      directoryUsers={session.directoryUsers}
      onSelectBoard={handleSelectBoard}
      onCreateBoard={handleCreateBoard}
      onUpdateBoardMetadata={handleUpdateBoardMetadata}
      onDuplicateBoard={handleDuplicateBoard}
      onDeleteBoard={handleDeleteBoard}
      onBoardSaved={handleBoardSaved}
      onMembersChanged={handleMembersChanged}
      onUserUpdated={handleUserUpdated}
      onRefreshDirectory={handleRefreshDirectory}
      onUnauthorized={handleUnauthorized}
      onLogout={handleLogout}
      isAIOpen={isAIOpen}
      onAIOpenChange={setIsAIOpen}
      chatMessages={activeChatMessages}
      onChatMessagesChange={handleActiveChatChange}
    />
  );
};
