import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AISidebar } from "@/components/AISidebar";
import { ApiError, sendAIChat } from "@/lib/api";
import { initialData } from "@/lib/kanban";

vi.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  },
  sendAIChat: vi.fn(),
}));

describe("AISidebar", () => {
  beforeEach(() => {
    vi.mocked(sendAIChat).mockReset();
  });

  it("sends messages with conversation history and optional boardId", async () => {
    const onBoardUpdate = vi.fn();
    vi.mocked(sendAIChat)
      .mockResolvedValueOnce({
        reply: "Backlog has 2 cards.",
        board_updated: false,
        board: initialData,
      })
      .mockResolvedValueOnce({
        reply: "Done has 2 cards.",
        board_updated: false,
        board: initialData,
      });

    render(
      <AISidebar boardId={7} onBoardUpdate={onBoardUpdate} onClose={vi.fn()} />
    );

    const input = screen.getByLabelText(/message ai assistant/i);
    await userEvent.type(input, "How many in Backlog?");
    await userEvent.click(screen.getByRole("button", { name: /^send$/i }));

    expect(await screen.findByText("Backlog has 2 cards.")).toBeInTheDocument();
    expect(sendAIChat).toHaveBeenNthCalledWith(
      1,
      "How many in Backlog?",
      [],
      7
    );
    expect(onBoardUpdate).not.toHaveBeenCalled();

    await userEvent.type(input, "And in Done?");
    await userEvent.click(screen.getByRole("button", { name: /^send$/i }));

    expect(await screen.findByText("Done has 2 cards.")).toBeInTheDocument();
    expect(sendAIChat).toHaveBeenNthCalledWith(
      2,
      "And in Done?",
      [
        { role: "user", content: "How many in Backlog?" },
        { role: "assistant", content: "Backlog has 2 cards." },
      ],
      7
    );
  });

  it("sends at most the last 20 messages as history", async () => {
    vi.mocked(sendAIChat).mockResolvedValue({
      reply: "ok",
      board_updated: false,
      board: initialData,
    });

    render(<AISidebar onBoardUpdate={vi.fn()} onClose={vi.fn()} />);

    const input = screen.getByLabelText(/message ai assistant/i);
    for (let i = 0; i < 13; i += 1) {
      await userEvent.type(input, `q${i}`);
      await userEvent.click(screen.getByRole("button", { name: /^send$/i }));
      await screen.findAllByText("ok");
      await waitFor(() => expect(sendAIChat).toHaveBeenCalledTimes(i + 1));
      await waitFor(() => expect(input).not.toBeDisabled());
    }

    const lastCall = vi.mocked(sendAIChat).mock.calls[12];
    expect(lastCall[1]).toHaveLength(20);
  });

  it("calls onBoardUpdate and shows badge when the AI updates the board", async () => {
    const onBoardUpdate = vi.fn();
    const updatedBoard = {
      ...initialData,
      cards: {
        ...initialData.cards,
        "card-9": { id: "card-9", title: "AI Card", details: "Created by AI." },
      },
      columns: initialData.columns.map((column, index) =>
        index === 0
          ? { ...column, cardIds: [...column.cardIds, "card-9"] }
          : column
      ),
    };

    vi.mocked(sendAIChat).mockResolvedValueOnce({
      reply: "Added AI Card to Backlog.",
      board_updated: true,
      board: updatedBoard,
    });

    render(<AISidebar onBoardUpdate={onBoardUpdate} onClose={vi.fn()} />);

    await userEvent.type(
      screen.getByLabelText(/message ai assistant/i),
      "Add AI Card"
    );
    await userEvent.click(screen.getByRole("button", { name: /^send$/i }));

    expect(
      await screen.findByText("Added AI Card to Backlog.")
    ).toBeInTheDocument();
    expect(screen.getByText(/board updated/i)).toBeInTheDocument();
    expect(onBoardUpdate).toHaveBeenCalledWith(updatedBoard);
  });

  it("disables Clear while waiting, rolls back failed user message, and invokes onUnauthorized on 401", async () => {
    const onUnauthorized = vi.fn();
    let rejectPending: ((reason: Error) => void) | undefined;
    vi.mocked(sendAIChat)
      .mockImplementationOnce(
        () =>
          new Promise((_resolve, reject) => {
            rejectPending = reject;
          })
      )
      .mockResolvedValueOnce({
        reply: "Recovered reply.",
        board_updated: false,
        board: initialData,
      })
      .mockRejectedValueOnce(new ApiError("Expired", 401));

    render(
      <AISidebar
        onBoardUpdate={vi.fn()}
        onClose={vi.fn()}
        onUnauthorized={onUnauthorized}
      />
    );

    const input = screen.getByLabelText(/message ai assistant/i);
    await userEvent.type(input, "Hello");
    await userEvent.click(screen.getByRole("button", { name: /^send$/i }));

    expect(screen.getByText(/thinking/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /clear/i })).toBeDisabled();

    rejectPending?.(new Error("AI service unavailable"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "AI service unavailable"
    );
    expect(input).toHaveValue("Hello");

    await userEvent.click(screen.getByRole("button", { name: /^send$/i }));
    expect(await screen.findByText("Recovered reply.")).toBeInTheDocument();

    await userEvent.type(input, "Trigger 401");
    await userEvent.click(screen.getByRole("button", { name: /^send$/i }));
    await waitFor(() => expect(onUnauthorized).toHaveBeenCalled());
  });
});
