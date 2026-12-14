import { describe, expect, it } from "vitest";
import {
  collectBoardLabels,
  computeBoardAnalytics,
  createId,
  DEFAULT_FILTERS,
  hasActiveFilters,
  initialData,
  isCardDueSoon,
  isCardOverdue,
  matchesCardFilter,
  moveCard,
  type BoardData,
  type Card,
  type Column,
} from "@/lib/kanban";

describe("moveCard", () => {
  const baseColumns: Column[] = [
    { id: "col-a", title: "A", cardIds: ["card-1", "card-2"] },
    { id: "col-b", title: "B", cardIds: ["card-3"] },
  ];

  it("reorders cards in the same column and handles dropping over the same column container", () => {
    const result = moveCard(baseColumns, "card-2", "card-1");
    expect(result[0].cardIds).toEqual(["card-2", "card-1"]);

    const sameContainer = moveCard(baseColumns, "card-1", "col-a");
    expect(sameContainer[0].cardIds).toEqual(["card-2", "card-1"]);

    // Same card onto itself is a no-op
    expect(moveCard(baseColumns, "card-1", "card-1")).toBe(baseColumns);
  });

  it("moves cards to another column or returns original when ids are missing", () => {
    const result = moveCard(baseColumns, "card-2", "card-3");
    expect(result[0].cardIds).toEqual(["card-1"]);
    expect(result[1].cardIds).toEqual(["card-2", "card-3"]);

    expect(moveCard(baseColumns, "unknown", "col-b")).toBe(baseColumns);
    expect(moveCard(baseColumns, "card-1", "unknown")).toBe(baseColumns);
  });

  it("drops cards to the end of a column", () => {
    const result = moveCard(baseColumns, "card-1", "col-b");
    expect(result[0].cardIds).toEqual(["card-2"]);
    expect(result[1].cardIds).toEqual(["card-3", "card-1"]);
  });
});

describe("kanban helpers, filtering, and analytics", () => {
  const today = "2026-12-14";

  it("generates prefixed ids", () => {
    const id1 = createId("card");
    const id2 = createId("card");
    expect(id1.startsWith("card-")).toBe(true);
    expect(id1).not.toBe(id2);
  });

  it("computes overdue and due-soon states accurately", () => {
    const overdueCard: Card = {
      id: "c1",
      title: "Past",
      details: "",
      due_date: "2026-12-10",
    };
    const dueSoonCard: Card = {
      id: "c2",
      title: "Upcoming",
      details: "",
      due_date: "2026-12-18",
    };
    const farFutureCard: Card = {
      id: "c3",
      title: "Later",
      details: "",
      due_date: "2027-02-01",
    };

    expect(isCardOverdue(overdueCard, false, today)).toBe(true);
    expect(isCardOverdue(overdueCard, true, today)).toBe(false);
    expect(isCardDueSoon(dueSoonCard, false, today)).toBe(true);
    expect(isCardDueSoon(dueSoonCard, true, today)).toBe(false);
    expect(isCardDueSoon(farFutureCard, false, today)).toBe(false);
  });

  it("filters cards across search query, priority, assignee, label, and due dates", () => {
    const card: Card = {
      id: "c1",
      title: "Implement OAuth",
      details: "Support token refresh",
      priority: "urgent",
      assignee: "alice",
      labels: ["security", "backend"],
      due_date: "2026-12-10",
    };

    expect(hasActiveFilters(DEFAULT_FILTERS)).toBe(false);
    expect(
      hasActiveFilters({ ...DEFAULT_FILTERS, priority: "urgent" })
    ).toBe(true);

    expect(matchesCardFilter(card, false, DEFAULT_FILTERS, "alice", today)).toBe(
      true
    );
    expect(
      matchesCardFilter(
        card,
        false,
        { ...DEFAULT_FILTERS, query: "token" },
        "alice",
        today
      )
    ).toBe(true);
    expect(
      matchesCardFilter(
        card,
        false,
        { ...DEFAULT_FILTERS, query: "nonexistent" },
        "alice",
        today
      )
    ).toBe(false);
    expect(
      matchesCardFilter(
        card,
        false,
        { ...DEFAULT_FILTERS, priority: "low" },
        "alice",
        today
      )
    ).toBe(false);
    expect(
      matchesCardFilter(
        card,
        false,
        { ...DEFAULT_FILTERS, assignee: "me" },
        "alice",
        today
      )
    ).toBe(true);
    expect(
      matchesCardFilter(
        card,
        false,
        { ...DEFAULT_FILTERS, assignee: "me" },
        "bob",
        today
      )
    ).toBe(false);
    expect(
      matchesCardFilter(
        card,
        false,
        { ...DEFAULT_FILTERS, assignee: "unassigned" },
        "alice",
        today
      )
    ).toBe(false);
    expect(
      matchesCardFilter(
        card,
        false,
        { ...DEFAULT_FILTERS, assignee: "alice" },
        "bob",
        today
      )
    ).toBe(true);
    expect(
      matchesCardFilter(
        card,
        false,
        { ...DEFAULT_FILTERS, label: "SECURITY" },
        "alice",
        today
      )
    ).toBe(true);
    expect(
      matchesCardFilter(
        card,
        false,
        { ...DEFAULT_FILTERS, label: "frontend" },
        "alice",
        today
      )
    ).toBe(false);
    expect(
      matchesCardFilter(
        card,
        false,
        { ...DEFAULT_FILTERS, due: "overdue" },
        "alice",
        today
      )
    ).toBe(true);
    expect(
      matchesCardFilter(
        card,
        false,
        { ...DEFAULT_FILTERS, due: "due_soon" },
        "alice",
        today
      )
    ).toBe(false);
    expect(
      matchesCardFilter(
        card,
        false,
        { ...DEFAULT_FILTERS, due: "no_date" },
        "alice",
        today
      )
    ).toBe(false);
  });

  it("collects unique sorted board labels and computes comprehensive analytics", () => {
    const customBoard: BoardData = {
      ...initialData,
      columns: initialData.columns.map((c) =>
        c.id === "col-progress" ? { ...c, wipLimit: 1 } : c
      ),
      cards: {
        ...initialData.cards,
        "card-1": {
          ...initialData.cards["card-1"],
          priority: "urgent",
          due_date: "2026-12-01",
          assignee: "alice",
          labels: ["Strategy", "planning"],
        },
        "card-2": {
          ...initialData.cards["card-2"],
          due_date: "2026-12-16",
          assignee: "alice",
          labels: ["strategy", "ux"],
        },
      },
    };

    const labels = collectBoardLabels(customBoard);
    expect(labels).toContain("Strategy");
    expect(labels.filter((l) => l.toLowerCase() === "strategy")).toHaveLength(1);

    const stats = computeBoardAnalytics(customBoard, today);
    expect(stats.totalCards).toBe(8);
    expect(stats.doneCards).toBe(2);
    expect(stats.completionPct).toBe(25);
    expect(stats.overdueCards).toBe(1);
    expect(stats.dueSoonCards).toBe(1);
    expect(stats.totalSubtasks).toBe(2);
    expect(stats.completedSubtasks).toBe(1);
    expect(stats.subtaskPct).toBe(50);
    expect(stats.byPriority.urgent).toBe(1);

    const progressCol = stats.byColumn.find((c) => c.id === "col-progress");
    expect(progressCol?.overWip).toBe(true);
    expect(
      stats.byAssignee.find((a) => a.assignee === "alice")?.total
    ).toBe(2);
  });
});
