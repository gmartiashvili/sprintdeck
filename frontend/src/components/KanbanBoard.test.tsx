import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { KanbanBoard } from "@/components/KanbanBoard";
import {
  ApiError,
  saveBoard,
  sendAIChat,
  type BoardDetail,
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
  saveBoard: vi.fn(),
  sendAIChat: vi.fn(),
  getBoardActivity: vi.fn().mockResolvedValue([]),
  listAdminUsers: vi.fn().mockResolvedValue([]),
}));

const getFirstColumn = () => screen.getAllByTestId(/column-/i)[0];

const renderBoard = (onLogout?: () => void) =>
  render(<KanbanBoard initialBoard={initialData} onLogout={onLogout} />);

describe("KanbanBoard", () => {
  beforeEach(() => {
    vi.mocked(saveBoard).mockReset();
    vi.mocked(saveBoard).mockResolvedValue(undefined);
    vi.mocked(sendAIChat).mockReset();
  });

  it("renders five columns", () => {
    renderBoard();
    expect(screen.getAllByTestId(/column-/i)).toHaveLength(5);
  });

  it("renames a column, sets a WIP limit, and restores title if left blank on blur", async () => {
    renderBoard();
    const column = getFirstColumn();
    const input = within(column).getByLabelText(/column title/i);
    await userEvent.clear(input);
    await userEvent.tab();
    expect(input).toHaveValue("Backlog");

    await userEvent.clear(input);
    await userEvent.type(input, "New Name");
    expect(input).toHaveValue("New Name");

    // Set WIP limit on first column to 1 (2 cards > 1 triggers over-WIP state)
    await userEvent.click(
      within(column).getByLabelText(/column count and wip limit for new name/i)
    );
    const wipInput = within(column).getByLabelText(/wip limit for new name/i);
    await userEvent.type(wipInput, "1{Enter}");
    expect(within(column).getByText("2/1")).toBeInTheDocument();
  });

  it("adds and removes a card", async () => {
    renderBoard();
    const column = getFirstColumn();
    const addButton = within(column).getByRole("button", {
      name: /add a card/i,
    });
    await userEvent.click(addButton);

    const titleInput = within(column).getByPlaceholderText(/card title/i);
    await userEvent.type(titleInput, "New card");
    const detailsInput = within(column).getByPlaceholderText(/details/i);
    await userEvent.type(detailsInput, "Notes");

    await userEvent.click(
      within(column).getByRole("button", { name: /add card/i })
    );

    expect(within(column).getByText("New card")).toBeInTheDocument();

    const deleteButton = within(column).getByRole("button", {
      name: /delete new card/i,
    });
    expect(deleteButton.querySelector("svg")).toBeInTheDocument();
    expect(deleteButton).toHaveTextContent("");
    await userEvent.click(deleteButton);

    expect(within(column).queryByText("New card")).not.toBeInTheDocument();
  });

  it("edits a card inline and cancels an edit without changing it", async () => {
    renderBoard();
    const column = getFirstColumn();

    await userEvent.click(
      within(column).getByRole("button", { name: /edit align roadmap themes/i })
    );
    const titleInput = within(column).getByLabelText("Edit card title");
    const detailsInput = within(column).getByLabelText("Edit card details");

    await userEvent.clear(titleInput);
    await userEvent.type(titleInput, "Updated roadmap");
    await userEvent.clear(detailsInput);
    await userEvent.type(detailsInput, "Refined metrics.");
    await userEvent.click(
      within(column).getByRole("button", { name: /^save$/i })
    );

    expect(within(column).getByText("Updated roadmap")).toBeInTheDocument();
    expect(within(column).getByText("Refined metrics.")).toBeInTheDocument();

    await userEvent.click(
      within(column).getByRole("button", { name: /edit updated roadmap/i })
    );
    const nextTitleInput = within(column).getByLabelText("Edit card title");
    await userEvent.clear(nextTitleInput);
    await userEvent.type(nextTitleInput, "Discarded title");
    await userEvent.click(
      within(column).getByRole("button", { name: /cancel/i })
    );

    expect(within(column).getByText("Updated roadmap")).toBeInTheDocument();
    expect(
      within(column).queryByText("Discarded title")
    ).not.toBeInTheDocument();
  });

  it("opens CardDetailModal to manage priority, assignee, due date, labels, subtasks, comments, and column move", async () => {
    render(
      <KanbanBoard
        initialBoard={initialData}
        username="user"
        directoryUsers={[
          { id: 1, username: "user", display_name: "Default Admin" },
          { id: 2, username: "alice", display_name: "Alice" },
        ]}
      />
    );

    const firstCol = getFirstColumn();
    await userEvent.click(
      within(firstCol).getByRole("button", {
        name: /open align roadmap themes/i,
      })
    );

    const dialog = screen.getByRole("dialog", { name: /card details/i });
    await userEvent.selectOptions(
      within(dialog).getByLabelText(/priority/i),
      "urgent"
    );
    await userEvent.selectOptions(
      within(dialog).getByLabelText(/assignee/i),
      "alice"
    );
    await userEvent.selectOptions(
      within(dialog).getByLabelText(/column/i),
      "col-progress"
    );

    const dueDateInput = within(dialog).getByLabelText(/due date/i);
    await userEvent.type(dueDateInput, "2027-04-10");

    // Add and remove labels
    await userEvent.type(
      within(dialog).getByLabelText(/new label/i),
      "milestone{Enter}"
    );
    expect(within(dialog).getByText("milestone")).toBeInTheDocument();
    await userEvent.click(
      within(dialog).getByRole("button", { name: /remove label planning/i })
    );

    // Add subtask and toggle first subtask
    await userEvent.type(
      within(dialog).getByLabelText(/new subtask/i),
      "Publish OKRs{Enter}"
    );
    expect(within(dialog).getByText("Publish OKRs")).toBeInTheDocument();

    // Post comment
    await userEvent.type(
      within(dialog).getByLabelText(/new comment/i),
      "Looks ready for Q3.{Enter}"
    );
    expect(within(dialog).getByText("Looks ready for Q3.")).toBeInTheDocument();

    await userEvent.click(
      within(dialog).getByRole("button", { name: /save changes/i })
    );

    // Card moved to In Progress column with new badges
    const progressCol = screen.getByTestId("column-col-progress");
    expect(
      within(progressCol).getByText("Align roadmap themes")
    ).toBeInTheDocument();
    expect(within(progressCol).getByText("@alice")).toBeInTheDocument();
    expect(within(progressCol).getByText("milestone")).toBeInTheDocument();
    expect(within(progressCol).getByText("2027-04-10")).toBeInTheDocument();
  });

  it("supports search, filters, clear filters, and analytics overview toggle", async () => {
    renderBoard();

    // Toggle analytics panel
    await userEvent.click(
      screen.getByRole("button", { name: /^analytics$/i })
    );
    expect(
      screen.getByRole("region", { name: /board analytics/i })
    ).toBeInTheDocument();

    // Filter by search query
    await userEvent.type(
      screen.getByLabelText(/search cards/i),
      "micro-interactions"
    );
    expect(screen.getByText("QA micro-interactions")).toBeInTheDocument();
    expect(screen.queryByText("Align roadmap themes")).not.toBeInTheDocument();
    expect(screen.getAllByText(/no matching cards/i).length).toBeGreaterThan(0);

    // Clear filters restores all cards
    await userEvent.click(
      screen.getByRole("button", { name: /clear filters/i })
    );
    expect(screen.getByText("Align roadmap themes")).toBeInTheDocument();
  });

  it("enforces read-only UI when access_role is viewer", async () => {
    const viewerUser: UserProfile = {
      id: 2,
      username: "bob",
      display_name: "Bob",
      email: "",
      role: "member",
      is_active: true,
      created_at: "2026-12-14T00:00:00Z",
    };
    const viewerBoardDetail: BoardDetail = {
      id: 5,
      name: "Shared Roadmap",
      description: "",
      archived: false,
      owner_id: 1,
      owner_username: "user",
      access_role: "viewer",
      members: [],
      data: initialData,
      created_at: "2026-12-14T00:00:00Z",
      updated_at: "2026-12-14T00:00:00Z",
    };

    render(
      <KanbanBoard
        initialBoard={initialData}
        user={viewerUser}
        boardDetail={viewerBoardDetail}
      />
    );

    expect(screen.getByText(/read-only viewer access/i)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /add a card/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /delete align roadmap themes/i })
    ).not.toBeInTheDocument();

    // Viewer can still open card details in read-only mode
    await userEvent.click(
      screen.getByRole("button", { name: /open align roadmap themes/i })
    );
    expect(
      screen.getByText(/card details \(read-only\)/i)
    ).toBeInTheDocument();
  });

  it("does not save when nothing has changed", async () => {
    renderBoard();
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(saveBoard).not.toHaveBeenCalled();
  });

  it("saves the board after a change", async () => {
    renderBoard();
    const input = within(getFirstColumn()).getByLabelText(/column title/i);
    await userEvent.clear(input);
    await userEvent.type(input, "Ideas");

    await waitFor(() => expect(saveBoard).toHaveBeenCalled(), {
      timeout: 2000,
    });
    const saved = vi.mocked(saveBoard).mock.calls.at(-1)![0];
    expect(saved.columns[0].title).toBe("Ideas");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows an error when saving fails", async () => {
    vi.mocked(saveBoard).mockRejectedValue(new Error("down"));
    renderBoard();
    await userEvent.type(
      within(getFirstColumn()).getByLabelText(/column title/i),
      "x"
    );

    expect(
      await screen.findByRole("alert", {}, { timeout: 2000 })
    ).toHaveTextContent(/could not save/i);
  });

  it("signs out immediately when clean, saves when dirty, and does not trap user on 401 or second click", async () => {
    const onLogoutClean = vi.fn();
    const { unmount } = renderBoard(onLogoutClean);
    await userEvent.click(screen.getByRole("button", { name: /sign out/i }));
    expect(saveBoard).not.toHaveBeenCalled();
    expect(onLogoutClean).toHaveBeenCalled();
    unmount();

    vi.mocked(saveBoard).mockRejectedValueOnce(
      new ApiError("Unauthorized", 401)
    );
    const onLogoutExpired = vi.fn();
    const expiredRender = renderBoard(onLogoutExpired);
    await userEvent.type(
      within(getFirstColumn()).getByLabelText(/column title/i),
      "1"
    );
    await userEvent.click(screen.getByRole("button", { name: /sign out/i }));
    await waitFor(() => expect(onLogoutExpired).toHaveBeenCalled());
    expiredRender.unmount();

    vi.mocked(saveBoard).mockRejectedValue(new ApiError("Server down", 500));
    const onLogoutDirty = vi.fn();
    renderBoard(onLogoutDirty);
    await userEvent.type(
      within(getFirstColumn()).getByLabelText(/column title/i),
      "2"
    );
    await userEvent.click(screen.getByRole("button", { name: /sign out/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /sign out again/i
    );
    expect(onLogoutDirty).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: /sign out/i }));
    expect(onLogoutDirty).toHaveBeenCalled();
  });

  it("flushes pending board saves before AI chat, updates without redundant save, and preserves history when hidden", async () => {
    const updatedBoard = {
      ...initialData,
      cards: {
        ...initialData.cards,
        "card-99": {
          id: "card-99",
          title: "Launch webinar",
          details: "Plan slides and invite customers.",
        },
      },
      columns: initialData.columns.map((column, index) =>
        index === 0
          ? {
              ...column,
              title: "Ideas",
              cardIds: [...column.cardIds, "card-99"],
            }
          : column
      ),
    };
    const callOrder: string[] = [];
    vi.mocked(saveBoard).mockImplementation(async () => {
      callOrder.push("saveBoard");
    });
    vi.mocked(sendAIChat).mockImplementationOnce(async () => {
      callOrder.push("sendAIChat");
      return {
        reply: "Added Launch webinar to Ideas.",
        board_updated: true,
        board: updatedBoard,
      };
    });

    renderBoard();

    const colInput = within(getFirstColumn()).getByLabelText(/column title/i);
    await userEvent.clear(colInput);
    await userEvent.type(colInput, "Ideas");

    await userEvent.type(
      screen.getByLabelText(/message ai assistant/i),
      "Add Launch webinar"
    );
    await userEvent.click(screen.getByRole("button", { name: /^send$/i }));

    expect(await screen.findByText("Launch webinar")).toBeInTheDocument();
    expect(screen.getByText(/board updated/i)).toBeInTheDocument();
    expect(callOrder).toEqual(["saveBoard", "sendAIChat"]);

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(saveBoard).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByRole("button", { name: /hide ai/i }));
    expect(
      screen.queryByLabelText(/message ai assistant/i)
    ).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /ai assistant/i }));
    expect(screen.getByLabelText(/message ai assistant/i)).toBeInTheDocument();
    expect(
      screen.getByText("Added Launch webinar to Ideas.")
    ).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: /minimize ai chat/i })
    );
    await userEvent.click(screen.getByRole("button", { name: /open ai chat/i }));
    expect(
      screen.getByText("Added Launch webinar to Ideas.")
    ).toBeInTheDocument();
  });
});
