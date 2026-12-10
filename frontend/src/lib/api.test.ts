import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  getBoard,
  getMe,
  login,
  logout,
  register,
  saveBoard,
  sendAIChat,
} from "@/lib/api";
import { initialData } from "@/lib/kanban";

const mockFetch = (status: number, body: unknown = {}) => {
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(JSON.stringify(body), { status })
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
};

describe("api client", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("getMe returns the username, or null when signed out", async () => {
    mockFetch(200, { username: "user" });
    expect(await getMe()).toBe("user");

    mockFetch(401);
    expect(await getMe()).toBeNull();

    mockFetch(500);
    await expect(getMe()).rejects.toBeInstanceOf(ApiError);
  });

  it("login posts credentials and returns username or null on 401", async () => {
    const fetchMock = mockFetch(200, { username: "user" });
    expect(await login("user", "password")).toBe("user");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/login",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ username: "user", password: "password" }),
      })
    );

    mockFetch(401);
    expect(await login("user", "wrong")).toBeNull();

    mockFetch(500);
    await expect(login("user", "password")).rejects.toBeInstanceOf(ApiError);
  });

  it("register creates an account and surfaces duplicate username errors", async () => {
    const fetchMock = mockFetch(201, { username: "alice" });
    expect(await register("alice", "secret123")).toBe("alice");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/register",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ username: "alice", password: "secret123" }),
      })
    );

    mockFetch(409, { detail: "Username already taken" });
    await expect(register("alice", "secret123")).rejects.toThrow(
      "Username already taken"
    );
  });

  it("logout posts to the server", async () => {
    const fetchMock = mockFetch(200);
    await logout();
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/logout", { method: "POST" });
  });

  it("getBoard returns the board JSON", async () => {
    mockFetch(200, initialData);
    expect(await getBoard()).toEqual(initialData);

    mockFetch(401);
    await expect(getBoard()).rejects.toBeInstanceOf(ApiError);
  });

  it("saveBoard puts the board and throws ApiError with status on failure", async () => {
    const fetchMock = mockFetch(200, initialData);
    await saveBoard(initialData);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/board",
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify(initialData),
      })
    );

    mockFetch(422);
    await expect(saveBoard(initialData)).rejects.toMatchObject({ status: 422 });
  });

  it("sendAIChat posts message and history and surfaces server error detail", async () => {
    const replyPayload = {
      reply: "Backlog has 2 cards.",
      board_updated: false,
      board: initialData,
    };
    const fetchMock = mockFetch(200, replyPayload);
    const history = [{ role: "user" as const, content: "Hi" }];

    expect(await sendAIChat("How many cards?", history)).toEqual(replyPayload);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/ai/chat",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ message: "How many cards?", history }),
      })
    );

    mockFetch(502, { detail: "AI assistant could not process that request." });
    await expect(sendAIChat("Hi", [])).rejects.toThrow(
      "AI assistant could not process that request."
    );
  });
});
