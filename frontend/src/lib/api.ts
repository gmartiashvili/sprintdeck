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

export type UserRole = "admin" | "member";
export type BoardAccessRole = "owner" | "editor" | "viewer";
export type BoardMemberRole = "editor" | "viewer";
export type BoardTemplate =
  | "starter"
  | "blank"
  | "sprint"
  | "bug_tracker"
  | "roadmap";

export type UserProfile = {
  id: number;
  username: string;
  display_name: string;
  email: string;
  role: UserRole;
  is_active: boolean;
  created_at: string;
};

export type AdminUser = UserProfile & {
  board_count: number;
};

export type DirectoryUser = {
  id: number;
  username: string;
  display_name: string;
};

export type BoardMember = {
  user_id: number;
  username: string;
  display_name: string;
  role: BoardAccessRole;
  created_at: string;
};

export type BoardSummary = {
  id: number;
  name: string;
  description: string;
  archived: boolean;
  owner_id: number;
  owner_username: string;
  access_role: BoardAccessRole;
  member_count: number;
  card_count: number;
  done_count: number;
  overdue_count: number;
  created_at: string;
  updated_at: string;
};

export type BoardDetail = {
  id: number;
  name: string;
  description: string;
  archived: boolean;
  owner_id: number;
  owner_username: string;
  access_role: BoardAccessRole;
  members: BoardMember[];
  data: BoardData;
  created_at: string;
  updated_at: string;
};

export type BoardActivityItem = {
  id: number;
  board_id: number;
  user_id: number | null;
  username: string;
  action: string;
  details: string;
  created_at: string;
};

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

// --- Authentication ---

export const getMe = async (): Promise<UserProfile | null> => {
  const response = await fetch("/api/auth/me");
  if (response.status === 401) {
    return null;
  }
  await assertOk(response, "Session check");
  return response.json();
};

export const login = async (
  username: string,
  password: string
): Promise<UserProfile | null> => {
  const response = await fetch("/api/auth/login", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ username, password }),
  });
  if (response.status === 401) {
    return null;
  }
  await assertOk(response, "Login");
  return response.json();
};

export const register = async (
  username: string,
  password: string,
  options?: { display_name?: string; email?: string }
): Promise<UserProfile> => {
  const response = await fetch("/api/auth/register", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({
      username,
      password,
      display_name: options?.display_name ?? "",
      email: options?.email ?? "",
    }),
  });
  await assertOk(response, "Account creation");
  return response.json();
};

export const logout = async (): Promise<void> => {
  const response = await fetch("/api/auth/logout", { method: "POST" });
  await assertOk(response, "Logout");
};

// --- User Profile & Directory ---

export const updateMyProfile = async (payload: {
  display_name?: string;
  email?: string;
}): Promise<UserProfile> => {
  const response = await fetch("/api/users/me", {
    method: "PATCH",
    headers: JSON_HEADERS,
    body: JSON.stringify(payload),
  });
  await assertOk(response, "Updating profile");
  return response.json();
};

export const changeMyPassword = async (
  currentPassword: string,
  newPassword: string
): Promise<void> => {
  const response = await fetch("/api/users/me/password", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({
      current_password: currentPassword,
      new_password: newPassword,
    }),
  });
  await assertOk(response, "Changing password");
};

export const listUsersDirectory = async (): Promise<DirectoryUser[]> => {
  const response = await fetch("/api/users/directory");
  await assertOk(response, "Loading users directory");
  return response.json();
};

// --- Admin User Management ---

export const listAdminUsers = async (): Promise<AdminUser[]> => {
  const response = await fetch("/api/users");
  await assertOk(response, "Loading users");
  return response.json();
};

export const adminCreateUser = async (payload: {
  username: string;
  password: string;
  display_name?: string;
  email?: string;
  role?: UserRole;
}): Promise<AdminUser> => {
  const response = await fetch("/api/users", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify(payload),
  });
  await assertOk(response, "Creating user");
  return response.json();
};

export const adminUpdateUser = async (
  userId: number,
  payload: {
    display_name?: string;
    email?: string;
    role?: UserRole;
    is_active?: boolean;
    password?: string;
  }
): Promise<AdminUser> => {
  const response = await fetch(`/api/users/${userId}`, {
    method: "PATCH",
    headers: JSON_HEADERS,
    body: JSON.stringify(payload),
  });
  await assertOk(response, "Updating user");
  return response.json();
};

export const adminDeleteUser = async (userId: number): Promise<void> => {
  const response = await fetch(`/api/users/${userId}`, {
    method: "DELETE",
  });
  await assertOk(response, "Deleting user");
};

// --- Multi-Board & Collaboration ---

export const listBoards = async (
  includeArchived: boolean = false
): Promise<BoardSummary[]> => {
  const suffix = includeArchived ? "?include_archived=true" : "";
  const response = await fetch(`/api/boards${suffix}`);
  await assertOk(response, "Loading boards");
  return response.json();
};

export const createBoard = async (payload: {
  name: string;
  description?: string;
  template?: BoardTemplate;
}): Promise<BoardDetail> => {
  const response = await fetch("/api/boards", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify(payload),
  });
  await assertOk(response, "Creating board");
  return response.json();
};

export const getBoardDetail = async (boardId: number): Promise<BoardDetail> => {
  const response = await fetch(`/api/boards/${boardId}`);
  await assertOk(response, "Loading board");
  return response.json();
};

export const updateBoardMetadata = async (
  boardId: number,
  payload: {
    name?: string;
    description?: string;
    archived?: boolean;
  }
): Promise<BoardDetail> => {
  const response = await fetch(`/api/boards/${boardId}`, {
    method: "PATCH",
    headers: JSON_HEADERS,
    body: JSON.stringify(payload),
  });
  await assertOk(response, "Updating board settings");
  return response.json();
};

export const saveBoardById = async (
  boardId: number,
  board: BoardData
): Promise<void> => {
  const response = await fetch(`/api/boards/${boardId}`, {
    method: "PUT",
    headers: JSON_HEADERS,
    body: JSON.stringify(board),
  });
  await assertOk(response, "Saving the board");
};

export const duplicateBoard = async (
  boardId: number,
  name?: string
): Promise<BoardDetail> => {
  const response = await fetch(`/api/boards/${boardId}/duplicate`, {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify(name ? { name } : {}),
  });
  await assertOk(response, "Duplicating board");
  return response.json();
};

export const deleteBoard = async (boardId: number): Promise<void> => {
  const response = await fetch(`/api/boards/${boardId}`, {
    method: "DELETE",
  });
  await assertOk(response, "Deleting board");
};

export const addBoardMember = async (
  boardId: number,
  username: string,
  role: BoardMemberRole
): Promise<BoardMember[]> => {
  const response = await fetch(`/api/boards/${boardId}/members`, {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ username, role }),
  });
  await assertOk(response, "Sharing board");
  return response.json();
};

export const removeBoardMember = async (
  boardId: number,
  memberUserId: number
): Promise<BoardMember[]> => {
  const response = await fetch(
    `/api/boards/${boardId}/members/${memberUserId}`,
    {
      method: "DELETE",
    }
  );
  await assertOk(response, "Removing board member");
  return response.json();
};

export const getBoardActivity = async (
  boardId: number
): Promise<BoardActivityItem[]> => {
  const response = await fetch(`/api/boards/${boardId}/activity`);
  await assertOk(response, "Loading board activity");
  return response.json();
};

// --- Primary Board Convenience ---

export const getBoard = async (): Promise<BoardData> => {
  const response = await fetch("/api/board");
  await assertOk(response, "Loading the board");
  return response.json();
};

export const saveBoard = async (
  board: BoardData,
  boardId?: number
): Promise<void> => {
  if (boardId !== undefined) {
    await saveBoardById(boardId, board);
    return;
  }
  const response = await fetch("/api/board", {
    method: "PUT",
    headers: JSON_HEADERS,
    body: JSON.stringify(board),
  });
  await assertOk(response, "Saving the board");
};

export const sendAIChat = async (
  message: string,
  history: ChatMessage[],
  boardId?: number
): Promise<AIChatResponse> => {
  const url =
    boardId !== undefined ? `/api/boards/${boardId}/ai/chat` : "/api/ai/chat";
  const response = await fetch(url, {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ message, history, board_id: boardId ?? null }),
  });
  await assertOk(response, "AI request");
  return response.json();
};
