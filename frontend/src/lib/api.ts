import type { BoardData } from "@/lib/kanban";

const JSON_HEADERS = { "Content-Type": "application/json" };

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

export type AIChatResponse = {
  reply: string;
  board_updated: boolean;
  board: BoardData;
};

const readErrorDetail = async (
  response: Response,
  fallback: string
): Promise<string> => {
  try {
    const data = await response.json();
    if (typeof data?.detail === "string" && data.detail) {
      return data.detail;
    }
    if (Array.isArray(data?.detail) && typeof data.detail[0]?.msg === "string") {
      return data.detail[0].msg;
    }
  } catch {
    // keep default message
  }
  return fallback;
};

const assertOk = async (response: Response, action: string) => {
  if (!response.ok) {
    const detail = await readErrorDetail(
      response,
      `${action} failed with status ${response.status}`
    );
    throw new ApiError(detail, response.status);
  }
};

export const getMe = async (): Promise<string | null> => {
  const response = await fetch("/api/auth/me");
  if (response.status === 401) {
    return null;
  }
  await assertOk(response, "Session check");
  return (await response.json()).username;
};

export const login = async (
  username: string,
  password: string
): Promise<string | null> => {
  const response = await fetch("/api/auth/login", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ username, password }),
  });
  if (response.status === 401) {
    return null;
  }
  await assertOk(response, "Login");
  return (await response.json()).username;
};

export const register = async (
  username: string,
  password: string
): Promise<string> => {
  const response = await fetch("/api/auth/register", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ username, password }),
  });
  await assertOk(response, "Account creation");
  return (await response.json()).username;
};

export const logout = async (): Promise<void> => {
  const response = await fetch("/api/auth/logout", { method: "POST" });
  await assertOk(response, "Logout");
};

export const getBoard = async (): Promise<BoardData> => {
  const response = await fetch("/api/board");
  await assertOk(response, "Loading the board");
  return response.json();
};

export const saveBoard = async (board: BoardData): Promise<void> => {
  const response = await fetch("/api/board", {
    method: "PUT",
    headers: JSON_HEADERS,
    body: JSON.stringify(board),
  });
  await assertOk(response, "Saving the board");
};

export const sendAIChat = async (
  message: string,
  history: ChatMessage[]
): Promise<AIChatResponse> => {
  const response = await fetch("/api/ai/chat", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ message, history }),
  });
  await assertOk(response, "AI request");
  return response.json();
};
