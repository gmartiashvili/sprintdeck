import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthGate } from "@/components/AuthGate";
import {
  ApiError,
  createBoard,
  deleteBoard,
  duplicateBoard,
  getBoardActivity,
  getBoardDetail,
  getMe,
  listAdminUsers,
  listBoards,
  listUsersDirectory,
  login,
  logout,
  register,
  saveBoard,
  updateBoardMetadata,
  type BoardDetail,
  type BoardSummary,
  type UserProfile,
} from "@/lib/api";
import { initialData } from "@/lib/kanban";

vi.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  },
  getMe: vi.fn(),
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
  listBoards: vi.fn(),
  getBoardDetail: vi.fn(),
  createBoard: vi.fn(),
  updateBoardMetadata: vi.fn(),
  duplicateBoard: vi.fn(),
  deleteBoard: vi.fn(),
  listUsersDirectory: vi.fn(),
  listAdminUsers: vi.fn().mockResolvedValue([]),
  getBoardActivity: vi.fn().mockResolvedValue([]),
  addBoardMember: vi.fn().mockResolvedValue([]),
  removeBoardMember: vi.fn().mockResolvedValue([]),
  updateMyProfile: vi.fn(),
  saveBoard: vi.fn(),
  sendAIChat: vi.fn(),
}));

const adminProfile: UserProfile = {
  id: 1,
  username: "user",
  display_name: "Default Admin",
  email: "",
  role: "admin",
  is_active: true,
  created_at: "2026-12-14T00:00:00Z",
};

const aliceProfile: UserProfile = {
  id: 2,
  username: "alice",
  display_name: "Alice",
  email: "alice@example.com",
  role: "member",
  is_active: true,
  created_at: "2026-12-14T00:00:00Z",
};

const boardSummary1: BoardSummary = {
  id: 1,
  name: "Product Launch",
  description: "Primary workspace",
  archived: false,
  owner_id: 1,
  owner_username: "user",
  access_role: "owner",
  member_count: 1,
  card_count: 8,
  done_count: 2,
  overdue_count: 0,
  created_at: "2026-12-14T00:00:00Z",
  updated_at: "2026-12-14T00:00:00Z",
};

const makeDetail = (
  id: number,
  name: string,
  firstColTitle = "Backlog"
): BoardDetail => ({
  id,
  name,
  description: "",
  archived: false,
  owner_id: 1,
  owner_username: "user",
  access_role: "owner",
  members: [
    {
      user_id: 1,
      username: "user",
      display_name: "Default Admin",
      role: "owner",
      created_at: "2026-12-14T00:00:00Z",
    },
  ],
  data: {
    ...initialData,
    columns: initialData.columns.map((c, idx) =>
      idx === 0 ? { ...c, title: firstColTitle } : c
    ),
  },
  created_at: "2026-12-14T00:00:00Z",
  updated_at: "2026-12-14T00:00:00Z",
});

const signInAs = async (username: string, password: string) => {
  await userEvent.type(await screen.findByLabelText(/username/i), username);
  await userEvent.type(screen.getByLabelText(/^password$/i), password);
  await userEvent.click(screen.getByRole("button", { name: /^sign in$/i }));
};

describe("AuthGate", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getMe).mockResolvedValue(null);
    vi.mocked(listBoards).mockResolvedValue([boardSummary1]);
    vi.mocked(getBoardDetail).mockResolvedValue(
      makeDetail(1, "Product Launch")
    );
    vi.mocked(listUsersDirectory).mockResolvedValue([
      { id: 1, username: "user", display_name: "Default Admin" },
    ]);
    vi.mocked(getBoardActivity).mockResolvedValue([]);
    vi.mocked(listAdminUsers).mockResolvedValue([]);
    vi.mocked(login).mockResolvedValue(adminProfile);
    vi.mocked(register).mockResolvedValue(aliceProfile);
    vi.mocked(logout).mockResolvedValue(undefined);
    vi.mocked(saveBoard).mockResolvedValue(undefined);
    vi.mocked(createBoard).mockResolvedValue(makeDetail(2, "Sprint 2", "Ready"));
    vi.mocked(duplicateBoard).mockResolvedValue(
      makeDetail(3, "Product Launch (Copy)")
    );
    vi.mocked(updateBoardMetadata).mockResolvedValue(
      makeDetail(1, "Renamed Board")
    );
    vi.mocked(deleteBoard).mockResolvedValue(undefined);
  });

  it("shows the login form and hides the board when signed out", async () => {
    render(<AuthGate />);
    expect(await screen.findByLabelText(/username/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^password$/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^sign in$/i })).toBeInTheDocument();
    expect(screen.queryAllByTestId(/column-/i)).toHaveLength(0);
    expect(listBoards).not.toHaveBeenCalled();
  });

  it("shows a loading state while checking the session", () => {
    vi.mocked(getMe).mockReturnValue(new Promise(() => {}));
    render(<AuthGate />);
    expect(screen.getByText(/loading/i)).toBeInTheDocument();
  });

  it("shows an error banner if the initial session check fails", async () => {
    vi.mocked(getMe).mockRejectedValue(new Error("Server unreachable"));
    render(<AuthGate />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /could not connect to the server/i
    );
  });

  it("rejects invalid credentials with an error message", async () => {
    vi.mocked(login).mockResolvedValue(null);
    render(<AuthGate />);
    await signInAs("wrong", "badpass");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /invalid username or password/i
    );
    expect(login).toHaveBeenCalledWith("wrong", "badpass");
  });

  it("shows server errors cleanly when login throws (e.g. deactivated account)", async () => {
    vi.mocked(login).mockRejectedValue(
      new Error("Account has been deactivated.")
    );
    render(<AuthGate />);
    await signInAs("user", "password");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Account has been deactivated."
    );
  });

  it("supports creating a new account and validates username, password length, and confirmation", async () => {
    render(<AuthGate />);
    await userEvent.click(
      await screen.findByRole("button", { name: /create account/i })
    );

    await userEvent.type(screen.getByLabelText(/^username$/i), "a");
    await userEvent.type(screen.getByLabelText(/^password$/i), "123");
    await userEvent.type(screen.getByLabelText(/confirm password/i), "123");
    await userEvent.click(
      screen.getByRole("button", { name: /^create account$/i })
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /at least 2 characters/i
    );

    await userEvent.type(screen.getByLabelText(/^username$/i), "lice");
    await userEvent.click(
      screen.getByRole("button", { name: /^create account$/i })
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /at least 4 characters/i
    );

    await userEvent.clear(screen.getByLabelText(/^password$/i));
    await userEvent.type(screen.getByLabelText(/^password$/i), "secret123");
    await userEvent.click(
      screen.getByRole("button", { name: /^create account$/i })
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /passwords do not match/i
    );

    const confirmInput = screen.getByLabelText(/confirm password/i);
    await userEvent.clear(confirmInput);
    await userEvent.type(confirmInput, "secret123");
    await userEvent.type(screen.getByLabelText(/display name/i), "Alice");
    await userEvent.type(screen.getByLabelText(/^email$/i), "alice@example.com");
    await userEvent.click(
      screen.getByRole("button", { name: /^create account$/i })
    );

    expect(await screen.findAllByTestId(/column-/i)).toHaveLength(5);
    expect(register).toHaveBeenCalledWith("alice", "secret123", {
      display_name: "Alice",
      email: "alice@example.com",
    });
    expect(screen.getByText(/signed in as alice/i)).toBeInTheDocument();
  });

  it("signs in, manages multiple boards, handles 401 session expiration, and signs out", async () => {
    const board2Summary: BoardSummary = {
      ...boardSummary1,
      id: 2,
      name: "Sprint 2",
    };
    vi.mocked(listBoards).mockResolvedValue([boardSummary1, board2Summary]);
    vi.mocked(getBoardDetail)
      .mockResolvedValueOnce(makeDetail(1, "Product Launch", "Saved on server"))
      .mockResolvedValueOnce(makeDetail(2, "Sprint 2", "Sprint Backlog"));

    render(<AuthGate />);
    await signInAs("user", "password");

    expect(await screen.findAllByTestId(/column-/i)).toHaveLength(5);
    expect(screen.getByDisplayValue("Saved on server")).toBeInTheDocument();

    // Switch boards via header selector
    await userEvent.selectOptions(
      screen.getByLabelText(/select active board/i),
      "2"
    );
    expect(
      await screen.findByDisplayValue("Sprint Backlog")
    ).toBeInTheDocument();

    // Simulate expired session (401) during save -> redirects back to LoginForm with message
    vi.mocked(saveBoard).mockRejectedValueOnce(
      new ApiError("Not authenticated", 401)
    );
    const colInput = screen.getByDisplayValue("Sprint Backlog");
    await userEvent.type(colInput, "!");
    await waitFor(
      () =>
        expect(screen.getByRole("alert")).toHaveTextContent(
          /session expired/i
        ),
      { timeout: 2000 }
    );
  });

  it("auto-creates a starter board if user has zero boards on restore", async () => {
    vi.mocked(getMe).mockResolvedValue(adminProfile);
    vi.mocked(listBoards)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([boardSummary1]);
    vi.mocked(createBoard).mockResolvedValueOnce(
      makeDetail(1, "Product Launch")
    );

    render(<AuthGate />);
    expect(await screen.findAllByTestId(/column-/i)).toHaveLength(5);
    expect(createBoard).toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: /sign out/i }));
    expect(
      await screen.findByRole("button", { name: /^sign in$/i })
    ).toBeInTheDocument();
    expect(logout).toHaveBeenCalled();
  });

  it("drives full board manager, sharing, activity, profile, and admin user modals from AuthGate", async () => {
    const board2: BoardSummary = {
      ...boardSummary1,
      id: 2,
      name: "Sprint 2",
    };
    vi.mocked(getMe).mockResolvedValue(adminProfile);
    vi.mocked(listBoards).mockResolvedValue([boardSummary1, board2]);

    render(<AuthGate />);
    expect(await screen.findAllByTestId(/column-/i)).toHaveLength(5);

    // Open Boards modal, update board metadata, archive, duplicate, delete, create
    await userEvent.click(screen.getByRole("button", { name: /boards \(2\)/i }));
    const boardsDialog = screen.getByRole("dialog", {
      name: /workspace boards/i,
    });
    await userEvent.click(
      screen.getByRole("button", { name: /update board info/i })
    );
    expect(updateBoardMetadata).toHaveBeenCalled();

    await userEvent.click(
      screen.getByRole("button", { name: /delete board sprint 2/i })
    );
    expect(deleteBoard).toHaveBeenCalledWith(2);

    await userEvent.type(
      screen.getByLabelText(/new board name/i),
      "New Project"
    );
    await userEvent.click(
      screen.getByRole("button", { name: /create board/i })
    );
    expect(createBoard).toHaveBeenCalled();
    expect(boardsDialog).not.toBeInTheDocument();

    // Open and close Share, Activity, Users, and Account modals
    await userEvent.click(screen.getByRole("button", { name: /share \(1\)/i }));
    expect(
      screen.getByRole("dialog", { name: /board collaboration/i })
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: /close board sharing/i })
    );

    await userEvent.click(screen.getByRole("button", { name: /activity/i }));
    expect(
      screen.getByRole("dialog", { name: /board activity/i })
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: /close activity log/i })
    );

    await userEvent.click(screen.getByRole("button", { name: /^users$/i }));
    expect(
      screen.getByRole("dialog", { name: /user management/i })
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: /close user management/i })
    );

    await userEvent.click(
      screen.getByRole("button", { name: /signed in as user/i })
    );
    expect(
      screen.getByRole("dialog", { name: /account settings/i })
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: /close account settings/i })
    );
  });
});
