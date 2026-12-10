import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { KanbanBoard } from "@/components/KanbanBoard";
import { ApiError, saveBoard, sendAIChat } from "@/lib/api";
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

  it("renames a column and restores title if left blank on blur", async () => {
    renderBoard();
    const column = getFirstColumn();
    const input = within(column).getByLabelText(/column title/i);
    await userEvent.clear(input);
    await userEvent.tab();
    expect(input).toHaveValue("Backlog");

    await userEvent.clear(input);
    await userEvent.type(input, "New Name");
    expect(input).toHaveValue("New Name");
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

    await userEvent.click(within(column).getByRole("button", { name: /add card/i }));

    expect(within(column).getByText("New card")).toBeInTheDocument();

    const deleteButton = within(column).getByRole("button", {
      name: /delete new card/i,
    });
    expect(deleteButton.querySelector("svg")).toBeInTheDocument();
    expect(deleteButton).toHaveTextContent("");
    await userEvent.click(deleteButton);

    expect(within(column).queryByText("New card")).not.toBeInTheDocument();
  });

  it("edits a card and cancels an edit without changing it", async () => {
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
    await userEvent.click(within(column).getByRole("button", { name: /^save$/i }));

    expect(within(column).getByText("Updated roadmap")).toBeInTheDocument();
    expect(within(column).getByText("Refined metrics.")).toBeInTheDocument();

    await userEvent.click(
      within(column).getByRole("button", { name: /edit updated roadmap/i })
    );
    const nextTitleInput = within(column).getByLabelText("Edit card title");
    await userEvent.clear(nextTitleInput);
    await userEvent.type(nextTitleInput, "Discarded title");
    await userEvent.click(within(column).getByRole("button", { name: /cancel/i }));

    expect(within(column).getByText("Updated roadmap")).toBeInTheDocument();
    expect(within(column).queryByText("Discarded title")).not.toBeInTheDocument();
  });

  it("does not save when nothing has changed", async () => {
    renderBoard();
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(saveBoard).not.toHaveBeenCalled();
  });

  it("saves the board after a change", async () => {
    renderBoard();
    const input = within(getFirstColumn()).getByLabelText(/column title/i);
    await userEvent.clear(input);
    await userEvent.type(input, "Ideas");

    await waitFor(() => expect(saveBoard).toHaveBeenCalled(), { timeout: 2000 });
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

    expect(await screen.findByRole("alert", {}, { timeout: 2000 })).toHaveTextContent(
      /could not save/i
    );
  });

  it("signs out immediately when clean, saves when dirty, and does not trap user on 401 or second click", async () => {
    const onLogoutClean = vi.fn();
    const { unmount } = renderBoard(onLogoutClean);
    await userEvent.click(screen.getByRole("button", { name: /sign out/i }));
    expect(saveBoard).not.toHaveBeenCalled();
    expect(onLogoutClean).toHaveBeenCalled();
    unmount();

    // Dirty board with 401 still signs out
    vi.mocked(saveBoard).mockRejectedValueOnce(new ApiError("Unauthorized", 401));
    const onLogoutExpired = vi.fn();
    const expiredRender = renderBoard(onLogoutExpired);
    await userEvent.type(
      within(getFirstColumn()).getByLabelText(/column title/i),
      "1"
    );
    await userEvent.click(screen.getByRole("button", { name: /sign out/i }));
    await waitFor(() => expect(onLogoutExpired).toHaveBeenCalled());
    expiredRender.unmount();

    // Dirty board with 500 warns on first click, allows leaving on second click
    vi.mocked(saveBoard).mockRejectedValue(new ApiError("Server down", 500));
    const onLogoutDirty = vi.fn();
    renderBoard(onLogoutDirty);
    await userEvent.type(
      within(getFirstColumn()).getByLabelText(/column title/i),
      "2"
    );
    await userEvent.click(screen.getByRole("button", { name: /sign out/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/sign out again/i);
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
          ? { ...column, title: "Ideas", cardIds: [...column.cardIds, "card-99"] }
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

    // Trigger a debounced column rename then immediately send an AI prompt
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

    // Hiding and reopening the sidebar must preserve session chat history
    await userEvent.click(screen.getByRole("button", { name: /hide ai/i }));
    expect(screen.queryByLabelText(/message ai assistant/i)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /ai assistant/i }));
    expect(screen.getByLabelText(/message ai assistant/i)).toBeInTheDocument();
    expect(screen.getByText("Added Launch webinar to Ideas.")).toBeInTheDocument();
    expect(screen.getByText("Add Launch webinar")).toBeInTheDocument();

    // Minimizing via the circle button and reopening via the floating circle button
    await userEvent.click(screen.getByRole("button", { name: /minimize ai chat/i }));
    expect(screen.queryByLabelText(/message ai assistant/i)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /open ai chat/i }));
    expect(screen.getByLabelText(/message ai assistant/i)).toBeInTheDocument();
    expect(screen.getByText("Added Launch webinar to Ideas.")).toBeInTheDocument();
  });
});
