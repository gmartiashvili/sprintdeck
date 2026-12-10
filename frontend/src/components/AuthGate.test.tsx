import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthGate } from "@/components/AuthGate";
import { getBoard, getMe, login, logout, register, saveBoard } from "@/lib/api";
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
  getBoard: vi.fn(),
  saveBoard: vi.fn(),
  sendAIChat: vi.fn(),
}));

const signInAs = async (username: string, password: string) => {
  await userEvent.type(await screen.findByLabelText(/username/i), username);
  await userEvent.type(screen.getByLabelText(/^password$/i), password);
  await userEvent.click(screen.getByRole("button", { name: /^sign in$/i }));
};

describe("AuthGate", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getMe).mockResolvedValue(null);
    vi.mocked(getBoard).mockResolvedValue(initialData);
    vi.mocked(login).mockResolvedValue("user");
    vi.mocked(register).mockResolvedValue("alice");
    vi.mocked(logout).mockResolvedValue(undefined);
    vi.mocked(saveBoard).mockResolvedValue(undefined);
  });

  it("shows the login form and hides the board when signed out", async () => {
    render(<AuthGate />);
    expect(await screen.findByLabelText(/username/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^password$/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^sign in$/i })).toBeInTheDocument();
    expect(screen.queryAllByTestId(/column-/i)).toHaveLength(0);
    expect(getBoard).not.toHaveBeenCalled();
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
    expect(screen.queryAllByTestId(/column-/i)).toHaveLength(0);
  });

  it("shows server errors cleanly when login throws", async () => {
    vi.mocked(login).mockRejectedValue(new Error("Server offline"));
    render(<AuthGate />);
    await signInAs("user", "password");

    expect(await screen.findByRole("alert")).toHaveTextContent("Server offline");
  });

  it("supports creating a new account and validates password confirmation", async () => {
    render(<AuthGate />);
    await userEvent.click(
      await screen.findByRole("button", { name: /create account/i })
    );

    await userEvent.type(screen.getByLabelText(/username/i), "alice");
    await userEvent.type(screen.getByLabelText(/^password$/i), "secret123");
    await userEvent.type(screen.getByLabelText(/confirm password/i), "mismatch");
    await userEvent.click(
      screen.getByRole("button", { name: /^create account$/i })
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /passwords do not match/i
    );
    expect(register).not.toHaveBeenCalled();

    const confirmInput = screen.getByLabelText(/confirm password/i);
    await userEvent.clear(confirmInput);
    await userEvent.type(confirmInput, "secret123");
    await userEvent.click(
      screen.getByRole("button", { name: /^create account$/i })
    );

    expect(await screen.findAllByTestId(/column-/i)).toHaveLength(5);
    expect(register).toHaveBeenCalledWith("alice", "secret123");
    expect(screen.getByText(/signed in as alice/i)).toBeInTheDocument();
  });

  it("shows server error when registering a duplicate username", async () => {
    vi.mocked(register).mockRejectedValue(new Error("Username already taken"));
    render(<AuthGate />);
    await userEvent.click(
      await screen.findByRole("button", { name: /create account/i })
    );

    await userEvent.type(screen.getByLabelText(/username/i), "user");
    await userEvent.type(screen.getByLabelText(/^password$/i), "secret123");
    await userEvent.type(screen.getByLabelText(/confirm password/i), "secret123");
    await userEvent.click(
      screen.getByRole("button", { name: /^create account$/i })
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Username already taken"
    );
  });

  it("signs in, loads the saved board from the server, and signs out", async () => {
    const savedBoard = {
      ...initialData,
      columns: initialData.columns.map((column, index) =>
        index === 0 ? { ...column, title: "Saved on server" } : column
      ),
    };
    vi.mocked(getBoard).mockResolvedValue(savedBoard);

    render(<AuthGate />);
    await signInAs("user", "password");

    expect(await screen.findAllByTestId(/column-/i)).toHaveLength(5);
    expect(screen.getByDisplayValue("Saved on server")).toBeInTheDocument();
    expect(screen.getByText(/signed in as user/i)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /sign out/i }));

    expect(
      await screen.findByRole("button", { name: /^sign in$/i })
    ).toBeInTheDocument();
    expect(logout).toHaveBeenCalled();
    expect(screen.queryAllByTestId(/column-/i)).toHaveLength(0);
  });

  it("restores an existing server session on load", async () => {
    vi.mocked(getMe).mockResolvedValue("user");
    render(<AuthGate />);

    expect(await screen.findAllByTestId(/column-/i)).toHaveLength(5);
    expect(screen.getByText(/signed in as user/i)).toBeInTheDocument();
    expect(getBoard).toHaveBeenCalled();
  });
});
