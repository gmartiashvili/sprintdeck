import { afterEach, describe, expect, it, vi } from "vitest";
import {
  addBoardMember,
  adminCreateUser,
  adminDeleteUser,
  adminUpdateUser,
  ApiError,
  changeMyPassword,
  createBoard,
  deleteBoard,
  duplicateBoard,
  getBoard,
  getBoardActivity,
  getBoardDetail,
  getMe,
  listAdminUsers,
  listBoards,
  listUsersDirectory,
  login,
  logout,
  register,
  removeBoardMember,
  saveBoard,
  saveBoardById,
  sendAIChat,
  updateBoardMetadata,
  updateMyProfile,
  type UserProfile,
} from "@/lib/api";
import { initialData } from "@/lib/kanban";

const sampleUser: UserProfile = {
  id: 1,
  username: "user",
  display_name: "Default Admin",
  email: "admin@example.com",
  role: "admin",
  is_active: true,
  created_at: "2026-12-14T00:00:00Z",
};

const mockFetch = (status: number, body: unknown = {}) => {
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(
      typeof body === "string" ? body : JSON.stringify(body),
      { status }
    )
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
};

describe("api client", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("getMe returns user profile, null on 401, or throws ApiError", async () => {
    mockFetch(200, sampleUser);
    expect(await getMe()).toEqual(sampleUser);

    mockFetch(401);
    expect(await getMe()).toBeNull();

    mockFetch(500, "not-json");
    await expect(getMe()).rejects.toBeInstanceOf(ApiError);
  });

  it("login, register, and logout work and surface server validation details", async () => {
    const fetchMock = mockFetch(200, sampleUser);
    expect(await login("user", "password")).toEqual(sampleUser);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/login",
      expect.objectContaining({ method: "POST" })
    );

    mockFetch(401);
    expect(await login("user", "wrong")).toBeNull();

    mockFetch(403, { detail: "Account has been deactivated." });
    await expect(login("user", "password")).rejects.toThrow(
      "Account has been deactivated."
    );

    mockFetch(201, { ...sampleUser, username: "alice" });
    expect(
      (
        await register("alice", "secret123", {
          display_name: "Alice",
          email: "alice@example.com",
        })
      ).username
    ).toBe("alice");

    mockFetch(422, { detail: [{ msg: "Invalid email address" }] });
    await expect(register("alice", "secret123")).rejects.toThrow(
      "Invalid email address"
    );

    const logoutMock = mockFetch(200);
    await logout();
    expect(logoutMock).toHaveBeenCalledWith("/api/auth/logout", {
      method: "POST",
    });
  });

  it("supports profile, password, directory, and admin user management endpoints", async () => {
    mockFetch(200, { ...sampleUser, display_name: "Updated" });
    expect(
      (await updateMyProfile({ display_name: "Updated" })).display_name
    ).toBe("Updated");

    const pwMock = mockFetch(200, { status: "ok" });
    await changeMyPassword("old", "new123");
    expect(pwMock).toHaveBeenCalledWith(
      "/api/users/me/password",
      expect.objectContaining({ method: "POST" })
    );

    mockFetch(200, [{ id: 1, username: "user", display_name: "Default Admin" }]);
    expect(await listUsersDirectory()).toHaveLength(1);

    mockFetch(200, [{ ...sampleUser, board_count: 2 }]);
    expect((await listAdminUsers())[0].board_count).toBe(2);

    mockFetch(201, { ...sampleUser, id: 2, username: "sam", board_count: 1 });
    expect(
      (await adminCreateUser({ username: "sam", password: "secret" })).username
    ).toBe("sam");

    mockFetch(200, { ...sampleUser, id: 2, role: "admin", board_count: 1 });
    expect((await adminUpdateUser(2, { role: "admin" })).role).toBe("admin");

    const delMock = mockFetch(200, { status: "ok" });
    await adminDeleteUser(2);
    expect(delMock).toHaveBeenCalledWith("/api/users/2", { method: "DELETE" });
  });

  it("supports multi-board CRUD, sharing, activity, primary board, and AI chat endpoints", async () => {
    let fm = mockFetch(200, []);
    await listBoards();
    expect(fm).toHaveBeenCalledWith("/api/boards");

    fm = mockFetch(200, []);
    await listBoards(true);
    expect(fm).toHaveBeenCalledWith("/api/boards?include_archived=true");

    const sampleDetail = {
      id: 10,
      name: "Sprint 1",
      description: "",
      archived: false,
      owner_id: 1,
      owner_username: "user",
      access_role: "owner" as const,
      members: [],
      data: initialData,
      created_at: "2026-12-14T00:00:00Z",
      updated_at: "2026-12-14T00:00:00Z",
    };

    mockFetch(201, sampleDetail);
    expect((await createBoard({ name: "Sprint 1", template: "sprint" })).id).toBe(
      10
    );

    mockFetch(200, sampleDetail);
    expect((await getBoardDetail(10)).name).toBe("Sprint 1");

    mockFetch(200, { ...sampleDetail, archived: true });
    expect((await updateBoardMetadata(10, { archived: true })).archived).toBe(
      true
    );

    fm = mockFetch(200, initialData);
    await saveBoardById(10, initialData);
    expect(fm).toHaveBeenCalledWith(
      "/api/boards/10",
      expect.objectContaining({ method: "PUT" })
    );

    mockFetch(201, { ...sampleDetail, id: 11, name: "Sprint 1 (Copy)" });
    expect((await duplicateBoard(10)).id).toBe(11);
    mockFetch(201, { ...sampleDetail, id: 12, name: "Custom Copy" });
    expect((await duplicateBoard(10, "Custom Copy")).name).toBe("Custom Copy");

    fm = mockFetch(200, { status: "ok" });
    await deleteBoard(11);
    expect(fm).toHaveBeenCalledWith("/api/boards/11", { method: "DELETE" });

    mockFetch(200, [
      {
        user_id: 2,
        username: "alice",
        display_name: "Alice",
        role: "editor",
        created_at: "2026-12-14T00:00:00Z",
      },
    ]);
    expect(await addBoardMember(10, "alice", "editor")).toHaveLength(1);

    mockFetch(200, []);
    expect(await removeBoardMember(10, 2)).toEqual([]);

    mockFetch(200, [
      {
        id: 1,
        board_id: 10,
        user_id: 1,
        username: "user",
        action: "board_created",
        details: "Created board",
        created_at: "2026-12-14T00:00:00Z",
      },
    ]);
    expect(await getBoardActivity(10)).toHaveLength(1);

    mockFetch(200, initialData);
    expect(await getBoard()).toEqual(initialData);

    fm = mockFetch(200, initialData);
    await saveBoard(initialData);
    expect(fm).toHaveBeenCalledWith(
      "/api/board",
      expect.objectContaining({ method: "PUT" })
    );

    fm = mockFetch(200, initialData);
    await saveBoard(initialData, 10);
    expect(fm).toHaveBeenCalledWith(
      "/api/boards/10",
      expect.objectContaining({ method: "PUT" })
    );

    const replyPayload = {
      reply: "Backlog has 2 cards.",
      board_updated: false,
      board: initialData,
    };
    fm = mockFetch(200, replyPayload);
    await sendAIChat("How many cards?", []);
    expect(fm).toHaveBeenCalledWith(
      "/api/ai/chat",
      expect.objectContaining({ method: "POST" })
    );

    fm = mockFetch(200, replyPayload);
    await sendAIChat("How many cards?", [], 10);
    expect(fm).toHaveBeenCalledWith(
      "/api/boards/10/ai/chat",
      expect.objectContaining({ method: "POST" })
    );
  });
});
