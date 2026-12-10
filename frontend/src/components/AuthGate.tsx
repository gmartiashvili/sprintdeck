"use client";

import { useEffect, useState } from "react";
import { KanbanBoard } from "@/components/KanbanBoard";
import { LoginForm } from "@/components/LoginForm";
import { getBoard, getMe, login, logout, register } from "@/lib/api";
import type { BoardData } from "@/lib/kanban";

type Session = { username: string; board: BoardData };

const openSession = async (username: string): Promise<Session> => ({
  username,
  board: await getBoard(),
});

export const AuthGate = () => {
  const [session, setSession] = useState<Session | null>(null);
  const [isChecking, setIsChecking] = useState(true);
  const [initError, setInitError] = useState("");

  useEffect(() => {
    let cancelled = false;
    getMe()
      .then((username) => (username ? openSession(username) : null))
      .then((nextSession) => {
        if (!cancelled) {
          setSession(nextSession);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setInitError("Could not connect to the server. Check that it is running.");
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
    setSession(await openSession(signedInUser));
    return true;
  };

  const handleRegister = async (username: string, password: string) => {
    const registeredUser = await register(username, password);
    setInitError("");
    setSession(await openSession(registeredUser));
  };

  const handleLogout = async () => {
    try {
      await logout();
    } catch {
      // Clear local session even if server logout fails
    } finally {
      setSession(null);
    }
  };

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
        onLogin={handleLogin}
        onRegister={handleRegister}
        initialError={initError}
      />
    );
  }

  return (
    <KanbanBoard
      initialBoard={session.board}
      username={session.username}
      onLogout={handleLogout}
    />
  );
};
