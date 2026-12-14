"use client";

import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type FormEvent,
  type SetStateAction,
} from "react";
import clsx from "clsx";
import { ApiError, sendAIChat, type ChatMessage } from "@/lib/api";
import type { BoardData } from "@/lib/kanban";
import {
  EraserIcon,
  MinusIcon,
  SendIcon,
  SparklesIcon,
} from "@/components/icons";

// Must not exceed the backend limit on AIChatRequest.history.
const MAX_HISTORY = 20;

export type DisplayMessage = ChatMessage & {
  id: string;
  boardUpdated?: boolean;
};

type AISidebarProps = {
  boardId?: number;
  onBoardUpdate: (board: BoardData) => void;
  onClose: () => void;
  messages?: DisplayMessage[];
  onMessagesChange?: Dispatch<SetStateAction<DisplayMessage[]>>;
  onBeforeSend?: () => Promise<void>;
  onUnauthorized?: () => void;
};

export const AISidebar = ({
  boardId,
  onBoardUpdate,
  onClose,
  messages: controlledMessages,
  onMessagesChange,
  onBeforeSend,
  onUnauthorized,
}: AISidebarProps) => {
  const [internalMessages, setInternalMessages] = useState<DisplayMessage[]>(
    []
  );
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState("");
  const listRef = useRef<HTMLDivElement | null>(null);

  const messages = controlledMessages ?? internalMessages;
  const setMessages = onMessagesChange ?? setInternalMessages;

  useEffect(() => {
    if (messages.length === 0 && !isSending) {
      return;
    }
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, isSending]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isSending) {
      return;
    }

    const history: ChatMessage[] = messages
      .slice(-MAX_HISTORY)
      .map(({ role, content }) => ({ role, content }));
    const userMessage: DisplayMessage = {
      id: `user-${Date.now()}-${messages.length}`,
      role: "user",
      content: trimmed,
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setError("");
    setIsSending(true);

    try {
      if (onBeforeSend) {
        await onBeforeSend();
      }
      const result =
        boardId !== undefined
          ? await sendAIChat(trimmed, history, boardId)
          : await sendAIChat(trimmed, history);
      setMessages((prev) => [
        ...prev,
        {
          id: `assistant-${Date.now()}-${prev.length}`,
          role: "assistant",
          content: result.reply,
          boardUpdated: result.board_updated,
        },
      ]);
      if (result.board_updated) {
        onBoardUpdate(result.board);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401 && onUnauthorized) {
        onUnauthorized();
        return;
      }
      setMessages((prev) => prev.filter((msg) => msg.id !== userMessage.id));
      setInput(trimmed);
      setError(
        err instanceof Error ? err.message : "Could not reach the AI assistant."
      );
    } finally {
      setIsSending(false);
    }
  };

  return (
    <aside
      aria-label="AI Assistant"
      className="flex h-[440px] w-full shrink-0 flex-col overflow-hidden rounded-2xl border border-[var(--purple-border)] bg-white/95 shadow-[var(--shadow)] backdrop-blur-xl xl:sticky xl:top-4 xl:h-[540px] xl:max-h-[calc(100vh-7rem)] xl:w-[300px] 2xl:w-[340px]"
    >
      <div className="h-1.5 w-full bg-gradient-to-r from-[var(--accent-yellow)] via-[var(--primary-blue)] to-[var(--secondary-purple)]" />

      <div className="flex items-center justify-between border-b border-[var(--purple-border)] px-4 py-3">
        <div className="flex items-center gap-2">
          <SparklesIcon className="h-4 w-4 text-[var(--primary-blue)]" />
          <h2 className="font-display text-[15px] font-semibold text-[var(--navy-dark)]">
            AI Assistant
          </h2>
        </div>
        <div className="flex items-center gap-1.5">
          {messages.length > 0 && (
            <button
              type="button"
              disabled={isSending}
              onClick={() => {
                setMessages([]);
                setError("");
              }}
              className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--gray-text)] transition hover:bg-[var(--purple-soft)] hover:text-[var(--primary-blue)] disabled:opacity-40"
              aria-label="Clear chat"
              title="Clear chat"
            >
              <EraserIcon className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Minimize AI chat"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--purple-border)] bg-[var(--purple-surface)]/70 text-[var(--gray-text)] transition hover:border-[var(--primary-blue)] hover:bg-[#209dd7]/10 hover:text-[var(--primary-blue)]"
            title="Minimize"
          >
            <MinusIcon className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div
        ref={listRef}
        className="flex-1 space-y-3 overflow-y-auto px-4 py-3.5"
      >
        {messages.length === 0 && (
          <p className="rounded-2xl border border-dashed border-[var(--purple-border-strong)] bg-[var(--purple-surface)]/70 px-4 py-4 text-[13px] leading-5 text-[var(--gray-text)]">
            Ask about your board or tell the assistant to create, prioritize,
            assign, schedule, or move cards.
          </p>
        )}

        {messages.map((msg) => (
          <div
            key={msg.id}
            className={clsx(
              "flex flex-col",
              msg.role === "user" ? "items-end" : "items-start"
            )}
          >
            <div
              className={clsx(
                "max-w-[90%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-[13px] leading-5",
                msg.role === "user"
                  ? "bg-gradient-to-br from-[var(--purple-deep)] to-[var(--secondary-purple)] text-white shadow-[0_6px_16px_rgba(117,57,145,0.2)]"
                  : "border border-[#209dd7]/20 bg-[#209dd7]/5 text-[var(--navy-dark)]"
              )}
            >
              <p>{msg.content}</p>
              {msg.boardUpdated && (
                <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--navy-dark)] shadow-sm">
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-yellow)]" />
                  Board updated
                </span>
              )}
            </div>
          </div>
        ))}

        {isSending && (
          <div className="flex items-start">
            <div className="rounded-2xl border border-[#209dd7]/25 bg-[#209dd7]/10 px-3.5 py-2 text-[13px] font-medium text-[var(--primary-blue)]">
              Thinking...
            </div>
          </div>
        )}

        {error && (
          <p
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] font-medium text-red-700"
          >
            {error}
          </p>
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="border-t border-[var(--purple-border)] bg-white/70 p-3"
      >
        <div className="flex items-center gap-2">
          <input
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="Ask or update cards..."
            aria-label="Message AI assistant"
            disabled={isSending}
            className="min-w-0 flex-1 rounded-full border border-[var(--purple-border)] bg-[var(--purple-surface)]/60 px-4 py-2.5 text-[13px] font-medium text-[var(--navy-dark)] outline-none transition focus:border-[var(--primary-blue)] focus:bg-white focus:ring-2 focus:ring-[#209dd7]/20 disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={isSending || !input.trim()}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-r from-[var(--purple-deep)] to-[var(--secondary-purple)] text-white shadow-[0_6px_14px_rgba(117,57,145,0.24)] transition hover:brightness-110 disabled:opacity-50"
            aria-label="Send"
            title="Send"
          >
            <SendIcon className="h-4 w-4" />
          </button>
        </div>
      </form>
    </aside>
  );
};
