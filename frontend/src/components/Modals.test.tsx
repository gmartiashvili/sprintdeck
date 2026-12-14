import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BoardActivityModal } from "@/components/BoardActivityModal";
import { BoardManagerModal } from "@/components/BoardManagerModal";
import { BoardShareModal } from "@/components/BoardShareModal";
import { KanbanCardPreview } from "@/components/KanbanCardPreview";
import { ProfileModal } from "@/components/ProfileModal";
import { UserManagementModal } from "@/components/UserManagementModal";
import {
  addBoardMember,
  adminCreateUser,
  adminDeleteUser,
  adminUpdateUser,
  changeMyPassword,
  getBoardActivity,
  listAdminUsers,
  removeBoardMember,
  updateMyProfile,
  type AdminUser,
  type BoardDetail,
  type BoardSummary,
  type UserProfile,
} from "@/lib/api";
import { initialData } from "@/lib/kanban";

vi.mock("@/lib/api", () => ({
  updateMyProfile: vi.fn(),
  changeMyPassword: vi.fn(),
  listAdminUsers: vi.fn(),
  adminCreateUser: vi.fn(),
  adminUpdateUser: vi.fn(),
  adminDeleteUser: vi.fn(),
  addBoardMember: vi.fn(),
  removeBoardMember: vi.fn(),
  getBoardActivity: vi.fn(),
}));

const sampleAdmin: UserProfile = {
  id: 1,
  username: "user",
  display_name: "Default Admin",
  email: "admin@example.com",
  role: "admin",
  is_active: true,
  created_at: "2026-12-14T00:00:00Z",
};

describe("Workspace Modals and Previews", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("renders KanbanCardPreview cleanly", () => {
    render(
      <KanbanCardPreview
        card={{ id: "c1", title: "Preview Title", details: "Preview Notes" }}
      />
    );
    expect(screen.getByText("Preview Title")).toBeInTheDocument();
    expect(screen.getByText("Preview Notes")).toBeInTheDocument();
  });

  it("ProfileModal updates profile details and validates/changes password", async () => {
    const onUserUpdated = vi.fn();
    vi.mocked(updateMyProfile).mockResolvedValue({
      ...sampleAdmin,
      display_name: "Lead PM",
    });
    vi.mocked(changeMyPassword).mockResolvedValue(undefined);

    render(
      <ProfileModal
        user={sampleAdmin}
        onUserUpdated={onUserUpdated}
        onClose={vi.fn()}
      />
    );

    const dnInput = screen.getByLabelText(/display name/i);
    await userEvent.clear(dnInput);
    await userEvent.type(dnInput, "Lead PM");
    await userEvent.click(
      screen.getByRole("button", { name: /save profile/i })
    );
    expect(await screen.findByText(/profile updated/i)).toBeInTheDocument();
    expect(onUserUpdated).toHaveBeenCalled();

    // Password mismatch validation
    await userEvent.type(screen.getByLabelText(/current password/i), "old123");
    await userEvent.type(screen.getByLabelText(/^new password$/i), "new1234");
    await userEvent.type(
      screen.getByLabelText(/confirm new password/i),
      "different"
    );
    await userEvent.click(
      screen.getByRole("button", { name: /update password/i })
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /do not match/i
    );

    await userEvent.clear(screen.getByLabelText(/confirm new password/i));
    await userEvent.type(
      screen.getByLabelText(/confirm new password/i),
      "new1234"
    );
    await userEvent.click(
      screen.getByRole("button", { name: /update password/i })
    );
    expect(await screen.findByText(/password updated/i)).toBeInTheDocument();
  });

  it("UserManagementModal lists, filters, creates, promotes, deactivates, resets password, and deletes users", async () => {
    const initialUsers: AdminUser[] = [
      { ...sampleAdmin, board_count: 2 },
      {
        id: 2,
        username: "sam",
        display_name: "Sam Carter",
        email: "sam@example.com",
        role: "member",
        is_active: true,
        created_at: "2026-12-14T00:00:00Z",
        board_count: 1,
      },
    ];
    vi.mocked(listAdminUsers).mockResolvedValue(initialUsers);
    vi.mocked(adminCreateUser).mockResolvedValue({
      id: 3,
      username: "daniel",
      display_name: "Daniel",
      email: "",
      role: "member",
      is_active: true,
      created_at: "2026-12-14T00:00:00Z",
      board_count: 1,
    });
    vi.mocked(adminUpdateUser)
      .mockResolvedValueOnce({
        ...initialUsers[1],
        role: "admin",
      })
      .mockResolvedValueOnce({
        ...initialUsers[1],
        role: "admin",
        is_active: false,
      })
      .mockResolvedValueOnce({
        ...initialUsers[1],
        role: "admin",
        is_active: false,
      });
    vi.mocked(adminDeleteUser).mockResolvedValue(undefined);

    const onDirectoryChanged = vi.fn();
    render(
      <UserManagementModal
        currentUserId={1}
        onDirectoryChanged={onDirectoryChanged}
        onClose={vi.fn()}
      />
    );

    expect(await screen.findByText("Sam Carter")).toBeInTheDocument();

    // Filter users
    await userEvent.type(screen.getByLabelText(/filter users/i), "sam");
    expect(screen.queryByText("Default Admin")).not.toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText(/filter users/i));

    // Create user
    await userEvent.type(
      screen.getByLabelText(/new user username/i),
      "daniel"
    );
    await userEvent.type(
      screen.getByLabelText(/new user password/i),
      "pass1234"
    );
    await userEvent.click(screen.getByRole("button", { name: /^add$/i }));
    expect(await screen.findByText(/created user @daniel/i)).toBeInTheDocument();
    expect(onDirectoryChanged).toHaveBeenCalled();

    // Promote sam, deactivate sam, reset password, delete sam
    const samRow = screen.getByTestId("admin-user-row-sam");
    await userEvent.click(
      within(samRow).getByRole("button", { name: /make sam admin/i })
    );
    expect(await screen.findByText(/role to admin/i)).toBeInTheDocument();

    await userEvent.click(
      within(samRow).getByRole("button", { name: /deactivate sam/i })
    );
    expect(await screen.findByText(/deactivated @sam/i)).toBeInTheDocument();

    await userEvent.click(
      within(samRow).getByRole("button", { name: /reset password/i })
    );
    await userEvent.type(
      within(samRow).getByLabelText(/reset password for sam/i),
      "reset123"
    );
    await userEvent.click(
      within(samRow).getByRole("button", { name: /^save$/i })
    );
    expect(await screen.findByText(/password reset complete/i)).toBeInTheDocument();

    await userEvent.click(
      within(samRow).getByRole("button", { name: /delete user sam/i })
    );
    expect(await screen.findByText(/deleted @sam/i)).toBeInTheDocument();
  });

  it("BoardManagerModal creates, edits, switches, duplicates, archives, and deletes boards", async () => {
    const boards: BoardSummary[] = [
      {
        id: 1,
        name: "Product Launch",
        description: "Main",
        archived: false,
        owner_id: 1,
        owner_username: "user",
        access_role: "owner",
        member_count: 2,
        card_count: 8,
        done_count: 2,
        overdue_count: 1,
        created_at: "2026-12-14T00:00:00Z",
        updated_at: "2026-12-14T00:00:00Z",
      },
      {
        id: 2,
        name: "Sprint 10",
        description: "",
        archived: false,
        owner_id: 1,
        owner_username: "user",
        access_role: "owner",
        member_count: 1,
        card_count: 3,
        done_count: 0,
        overdue_count: 0,
        created_at: "2026-12-14T00:00:00Z",
        updated_at: "2026-12-14T00:00:00Z",
      },
      {
        id: 3,
        name: "Old Q1",
        description: "",
        archived: true,
        owner_id: 1,
        owner_username: "user",
        access_role: "owner",
        member_count: 1,
        card_count: 0,
        done_count: 0,
        overdue_count: 0,
        created_at: "2026-12-14T00:00:00Z",
        updated_at: "2026-12-14T00:00:00Z",
      },
    ];
    const activeBoard: BoardDetail = {
      id: 1,
      name: "Product Launch",
      description: "Main",
      archived: false,
      owner_id: 1,
      owner_username: "user",
      access_role: "owner",
      members: [],
      data: initialData,
      created_at: "2026-12-14T00:00:00Z",
      updated_at: "2026-12-14T00:00:00Z",
    };

    const onSelectBoard = vi.fn().mockResolvedValue(undefined);
    const onCreateBoard = vi.fn().mockResolvedValue(undefined);
    const onUpdateBoard = vi.fn().mockResolvedValue(undefined);
    const onDuplicateBoard = vi.fn().mockResolvedValue(undefined);
    const onDeleteBoard = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    render(
      <BoardManagerModal
        boards={boards}
        activeBoard={activeBoard}
        onSelectBoard={onSelectBoard}
        onCreateBoard={onCreateBoard}
        onUpdateBoard={onUpdateBoard}
        onDuplicateBoard={onDuplicateBoard}
        onDeleteBoard={onDeleteBoard}
        onClose={onClose}
      />
    );

    // Show archived toggle
    await userEvent.click(
      screen.getByRole("button", { name: /show archived/i })
    );
    expect(screen.getByText("Old Q1")).toBeInTheDocument();

    // Update current board settings
    const editNameInput = screen.getByLabelText(/^board name$/i);
    await userEvent.clear(editNameInput);
    await userEvent.type(editNameInput, "Product Launch v2");
    await userEvent.click(
      screen.getByRole("button", { name: /update board info/i })
    );
    expect(onUpdateBoard).toHaveBeenCalledWith(1, {
      name: "Product Launch v2",
      description: "Main",
    });

    // Archive, duplicate, open, delete on board 2
    const row2 = screen.getByTestId("board-item-2");
    await userEvent.click(within(row2).getByRole("button", { name: /archive/i }));
    expect(onUpdateBoard).toHaveBeenCalledWith(2, { archived: true });

    await userEvent.click(
      within(row2).getByRole("button", { name: /delete board sprint 10/i })
    );
    expect(onDeleteBoard).toHaveBeenCalledWith(2);

    await userEvent.click(within(row2).getByRole("button", { name: /^open$/i }));
    expect(onSelectBoard).toHaveBeenCalledWith(2);

    await userEvent.click(
      within(row2).getByRole("button", { name: /duplicate sprint 10/i })
    );
    expect(onDuplicateBoard).toHaveBeenCalledWith(2);

    // Create new board
    await userEvent.type(
      screen.getByLabelText(/new board name/i),
      "Bug Triage"
    );
    await userEvent.selectOptions(
      screen.getByLabelText(/board template/i),
      "bug_tracker"
    );
    await userEvent.click(
      screen.getByRole("button", { name: /create board/i })
    );
    expect(onCreateBoard).toHaveBeenCalledWith({
      name: "Bug Triage",
      description: "",
      template: "bug_tracker",
    });
  });

  it("BoardShareModal invites, updates role, and removes members", async () => {
    const members = [
      {
        user_id: 1,
        username: "user",
        display_name: "Admin",
        role: "owner" as const,
        created_at: "2026-12-14T00:00:00Z",
      },
      {
        user_id: 2,
        username: "alice",
        display_name: "Alice",
        role: "editor" as const,
        created_at: "2026-12-14T00:00:00Z",
      },
    ];
    vi.mocked(addBoardMember).mockResolvedValue([
      ...members,
      {
        user_id: 3,
        username: "bob",
        display_name: "Bob",
        role: "viewer",
        created_at: "2026-12-14T00:00:00Z",
      },
    ]);
    vi.mocked(removeBoardMember).mockResolvedValue([members[0]]);

    const onMembersChanged = vi.fn();
    render(
      <BoardShareModal
        boardId={10}
        boardName="Roadmap"
        accessRole="owner"
        currentUserId={1}
        members={members}
        directoryUsers={[
          { id: 1, username: "user", display_name: "Admin" },
          { id: 2, username: "alice", display_name: "Alice" },
          { id: 3, username: "bob", display_name: "Bob" },
        ]}
        onMembersChanged={onMembersChanged}
        onLeftBoard={vi.fn()}
        onClose={vi.fn()}
      />
    );

    await userEvent.selectOptions(screen.getByLabelText(/member role/i), "viewer");
    await userEvent.click(screen.getByRole("button", { name: /^share$/i }));
    expect(addBoardMember).toHaveBeenCalledWith(10, "bob", "viewer");
    expect(onMembersChanged).toHaveBeenCalled();

    await userEvent.selectOptions(
      screen.getByLabelText(/role for alice/i),
      "viewer"
    );
    expect(addBoardMember).toHaveBeenCalledWith(10, "alice", "viewer");

    await userEvent.click(
      screen.getByRole("button", { name: /remove alice/i })
    );
    expect(removeBoardMember).toHaveBeenCalledWith(10, 2);
  });

  it("BoardActivityModal loads and renders board activity items", async () => {
    vi.mocked(getBoardActivity).mockResolvedValue([
      {
        id: 1,
        board_id: 1,
        user_id: 1,
        username: "user",
        action: "board_created",
        details: 'Created board "Product Launch"',
        created_at: "2026-12-14T09:00:00Z",
      },
    ]);

    render(
      <BoardActivityModal
        boardId={1}
        boardName="Product Launch"
        onClose={vi.fn()}
      />
    );

    expect(
      await screen.findByText('Created board "Product Launch"')
    ).toBeInTheDocument();
  });
});
