export type Priority = "low" | "medium" | "high" | "urgent";

export type Subtask = {
  id: string;
  title: string;
  completed: boolean;
};

export type CardComment = {
  id: string;
  author: string;
  text: string;
  created_at: string;
};

export type Card = {
  id: string;
  title: string;
  details: string;
  priority?: Priority;
  due_date?: string | null;
  assignee?: string | null;
  labels?: string[];
  subtasks?: Subtask[];
  comments?: CardComment[];
};

export type Column = {
  id: string;
  title: string;
  cardIds: string[];
  wipLimit?: number | null;
};

export type BoardData = {
  columns: Column[];
  cards: Record<string, Card>;
};

export type DueFilter = "all" | "overdue" | "due_soon" | "no_date";

export type BoardFilters = {
  query: string;
  priority: Priority | "all";
  assignee: string;
  label: string;
  due: DueFilter;
};

export const DEFAULT_FILTERS: BoardFilters = {
  query: "",
  priority: "all",
  assignee: "all",
  label: "all",
  due: "all",
};

export const PRIORITY_ORDER: Priority[] = ["urgent", "high", "medium", "low"];

export const PRIORITY_LABELS: Record<Priority, string> = {
  urgent: "Urgent",
  high: "High",
  medium: "Medium",
  low: "Low",
};

export const initialData: BoardData = {
  columns: [
    {
      id: "col-backlog",
      title: "Backlog",
      cardIds: ["card-1", "card-2"],
      wipLimit: null,
    },
    {
      id: "col-discovery",
      title: "Discovery",
      cardIds: ["card-3"],
      wipLimit: null,
    },
    {
      id: "col-progress",
      title: "In Progress",
      cardIds: ["card-4", "card-5"],
      wipLimit: 4,
    },
    {
      id: "col-review",
      title: "Review",
      cardIds: ["card-6"],
      wipLimit: 3,
    },
    {
      id: "col-done",
      title: "Done",
      cardIds: ["card-7", "card-8"],
      wipLimit: null,
    },
  ],
  cards: {
    "card-1": {
      id: "card-1",
      title: "Align roadmap themes",
      details: "Draft quarterly themes with impact statements and metrics.",
      priority: "high",
      due_date: null,
      assignee: null,
      labels: ["strategy", "planning"],
      subtasks: [
        { id: "sub-1", title: "Review Q2 outcomes", completed: true },
        { id: "sub-2", title: "Finalize Q3 KPI targets", completed: false },
      ],
      comments: [],
    },
    "card-2": {
      id: "card-2",
      title: "Gather customer signals",
      details: "Review support tags, sales notes, and churn feedback.",
      priority: "medium",
      due_date: null,
      assignee: null,
      labels: ["research"],
      subtasks: [],
      comments: [],
    },
    "card-3": {
      id: "card-3",
      title: "Prototype analytics view",
      details: "Sketch initial dashboard layout and key drill-downs.",
      priority: "high",
      due_date: null,
      assignee: null,
      labels: ["design", "analytics"],
      subtasks: [],
      comments: [],
    },
    "card-4": {
      id: "card-4",
      title: "Refine status language",
      details: "Standardize column labels and tone across the board.",
      priority: "low",
      due_date: null,
      assignee: null,
      labels: ["ux"],
      subtasks: [],
      comments: [],
    },
    "card-5": {
      id: "card-5",
      title: "Design card layout",
      details: "Add hierarchy and spacing for scanning dense lists.",
      priority: "medium",
      due_date: null,
      assignee: null,
      labels: ["design", "frontend"],
      subtasks: [],
      comments: [],
    },
    "card-6": {
      id: "card-6",
      title: "QA micro-interactions",
      details: "Verify hover, focus, and loading states.",
      priority: "high",
      due_date: null,
      assignee: null,
      labels: ["qa"],
      subtasks: [],
      comments: [],
    },
    "card-7": {
      id: "card-7",
      title: "Ship marketing page",
      details: "Final copy approved and asset pack delivered.",
      priority: "medium",
      due_date: null,
      assignee: null,
      labels: ["launch"],
      subtasks: [],
      comments: [],
    },
    "card-8": {
      id: "card-8",
      title: "Close onboarding sprint",
      details: "Document release notes and share internally.",
      priority: "low",
      due_date: null,
      assignee: null,
      labels: ["docs"],
      subtasks: [],
      comments: [],
    },
  },
};

const isColumnId = (columns: Column[], id: string) =>
  columns.some((column) => column.id === id);

const findColumnId = (columns: Column[], id: string) => {
  if (isColumnId(columns, id)) {
    return id;
  }
  return columns.find((column) => column.cardIds.includes(id))?.id;
};

export const moveCard = (
  columns: Column[],
  activeId: string,
  overId: string
): Column[] => {
  const activeColumnId = findColumnId(columns, activeId);
  const overColumnId = findColumnId(columns, overId);

  if (!activeColumnId || !overColumnId) {
    return columns;
  }

  const activeColumn = columns.find((column) => column.id === activeColumnId);
  const overColumn = columns.find((column) => column.id === overColumnId);

  if (!activeColumn || !overColumn) {
    return columns;
  }

  const isOverColumn = isColumnId(columns, overId);

  if (activeColumnId === overColumnId) {
    if (isOverColumn) {
      const nextCardIds = activeColumn.cardIds.filter(
        (cardId) => cardId !== activeId
      );
      nextCardIds.push(activeId);
      return columns.map((column) =>
        column.id === activeColumnId
          ? { ...column, cardIds: nextCardIds }
          : column
      );
    }

    const oldIndex = activeColumn.cardIds.indexOf(activeId);
    const newIndex = activeColumn.cardIds.indexOf(overId);

    if (oldIndex === -1 || newIndex === -1 || oldIndex === newIndex) {
      return columns;
    }

    const nextCardIds = [...activeColumn.cardIds];
    nextCardIds.splice(oldIndex, 1);
    nextCardIds.splice(newIndex, 0, activeId);

    return columns.map((column) =>
      column.id === activeColumnId
        ? { ...column, cardIds: nextCardIds }
        : column
    );
  }

  const activeIndex = activeColumn.cardIds.indexOf(activeId);
  if (activeIndex === -1) {
    return columns;
  }

  const nextActiveCardIds = [...activeColumn.cardIds];
  nextActiveCardIds.splice(activeIndex, 1);

  const nextOverCardIds = [...overColumn.cardIds];
  if (isOverColumn) {
    nextOverCardIds.push(activeId);
  } else {
    const overIndex = overColumn.cardIds.indexOf(overId);
    const insertIndex = overIndex === -1 ? nextOverCardIds.length : overIndex;
    nextOverCardIds.splice(insertIndex, 0, activeId);
  }

  return columns.map((column) => {
    if (column.id === activeColumnId) {
      return { ...column, cardIds: nextActiveCardIds };
    }
    if (column.id === overColumnId) {
      return { ...column, cardIds: nextOverCardIds };
    }
    return column;
  });
};

export const createId = (prefix: string) => {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  const randomPart = Math.random().toString(36).slice(2, 8);
  const timePart = Date.now().toString(36);
  return `${prefix}-${randomPart}${timePart}`;
};

export const getTodayIso = (): string => {
  const d = new Date();
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const addDaysIso = (isoDate: string, days: number): string => {
  const [y, m, d] = isoDate.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + days));
  const year = next.getUTCFullYear();
  const month = String(next.getUTCMonth() + 1).padStart(2, "0");
  const day = String(next.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

export const isCardOverdue = (
  card: Card,
  isDone: boolean,
  todayIso: string = getTodayIso()
): boolean => {
  if (isDone || !card.due_date) {
    return false;
  }
  return card.due_date < todayIso;
};

export const isCardDueSoon = (
  card: Card,
  isDone: boolean,
  todayIso: string = getTodayIso(),
  days: number = 7
): boolean => {
  if (isDone || !card.due_date) {
    return false;
  }
  const horizon = addDaysIso(todayIso, days);
  return card.due_date >= todayIso && card.due_date <= horizon;
};

export const hasActiveFilters = (filters: BoardFilters): boolean =>
  Boolean(filters.query.trim()) ||
  filters.priority !== "all" ||
  filters.assignee !== "all" ||
  filters.label !== "all" ||
  filters.due !== "all";

export const matchesCardFilter = (
  card: Card,
  isDone: boolean,
  filters: BoardFilters,
  currentUsername?: string,
  todayIso: string = getTodayIso()
): boolean => {
  const q = filters.query.trim().toLowerCase();
  if (q) {
    const inTitle = card.title.toLowerCase().includes(q);
    const inDetails = (card.details || "").toLowerCase().includes(q);
    const inAssignee = (card.assignee || "").toLowerCase().includes(q);
    const inLabels = (card.labels || []).some((l) =>
      l.toLowerCase().includes(q)
    );
    if (!inTitle && !inDetails && !inAssignee && !inLabels) {
      return false;
    }
  }

  const cardPriority = card.priority ?? "medium";
  if (filters.priority !== "all" && cardPriority !== filters.priority) {
    return false;
  }

  if (filters.assignee === "unassigned") {
    if (card.assignee) {
      return false;
    }
  } else if (filters.assignee === "me") {
    if (
      !currentUsername ||
      (card.assignee || "").toLowerCase() !== currentUsername.toLowerCase()
    ) {
      return false;
    }
  } else if (filters.assignee !== "all") {
    if ((card.assignee || "").toLowerCase() !== filters.assignee.toLowerCase()) {
      return false;
    }
  }

  if (filters.label !== "all") {
    const hasLabel = (card.labels || []).some(
      (l) => l.toLowerCase() === filters.label.toLowerCase()
    );
    if (!hasLabel) {
      return false;
    }
  }

  if (filters.due === "overdue") {
    if (!isCardOverdue(card, isDone, todayIso)) {
      return false;
    }
  } else if (filters.due === "due_soon") {
    if (!isCardDueSoon(card, isDone, todayIso)) {
      return false;
    }
  } else if (filters.due === "no_date") {
    if (card.due_date) {
      return false;
    }
  }

  return true;
};

export const collectBoardLabels = (board: BoardData): string[] => {
  const seen = new Map<string, string>();
  for (const card of Object.values(board.cards)) {
    for (const label of card.labels || []) {
      const key = label.toLowerCase();
      if (!seen.has(key)) {
        seen.set(key, label);
      }
    }
  }
  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
};

export type BoardAnalytics = {
  totalCards: number;
  doneCards: number;
  completionPct: number;
  overdueCards: number;
  dueSoonCards: number;
  totalSubtasks: number;
  completedSubtasks: number;
  subtaskPct: number;
  byPriority: Record<Priority, number>;
  byColumn: {
    id: string;
    title: string;
    count: number;
    wipLimit: number | null;
    overWip: boolean;
  }[];
  byAssignee: {
    assignee: string;
    total: number;
    done: number;
  }[];
};

export const computeBoardAnalytics = (
  board: BoardData,
  todayIso: string = getTodayIso()
): BoardAnalytics => {
  const cards = Object.values(board.cards);
  const doneCol = board.columns.find((col) => col.id === "col-done");
  const doneIds = new Set(doneCol ? doneCol.cardIds : []);

  const totalCards = cards.length;
  const doneCards = doneIds.size;
  const completionPct =
    totalCards > 0 ? Math.round((doneCards / totalCards) * 100) : 0;

  let overdueCards = 0;
  let dueSoonCards = 0;
  let totalSubtasks = 0;
  let completedSubtasks = 0;

  const byPriority: Record<Priority, number> = {
    urgent: 0,
    high: 0,
    medium: 0,
    low: 0,
  };

  const assigneeMap = new Map<string, { assignee: string; total: number; done: number }>();

  for (const card of cards) {
    const isDone = doneIds.has(card.id);
    if (isCardOverdue(card, isDone, todayIso)) {
      overdueCards += 1;
    } else if (isCardDueSoon(card, isDone, todayIso)) {
      dueSoonCards += 1;
    }

    const p = card.priority ?? "medium";
    byPriority[p] += 1;

    for (const sub of card.subtasks || []) {
      totalSubtasks += 1;
      if (sub.completed) {
        completedSubtasks += 1;
      }
    }

    const assigneeKey = card.assignee?.trim() || "Unassigned";
    const entry = assigneeMap.get(assigneeKey) ?? {
      assignee: assigneeKey,
      total: 0,
      done: 0,
    };
    entry.total += 1;
    if (isDone) {
      entry.done += 1;
    }
    assigneeMap.set(assigneeKey, entry);
  }

  const subtaskPct =
    totalSubtasks > 0 ? Math.round((completedSubtasks / totalSubtasks) * 100) : 0;

  const byColumn = board.columns.map((col) => {
    const count = col.cardIds.length;
    const wipLimit = col.wipLimit ?? null;
    return {
      id: col.id,
      title: col.title,
      count,
      wipLimit,
      overWip: wipLimit !== null && count > wipLimit,
    };
  });

  const byAssignee = Array.from(assigneeMap.values()).sort(
    (a, b) => b.total - a.total || a.assignee.localeCompare(b.assignee)
  );

  return {
    totalCards,
    doneCards,
    completionPct,
    overdueCards,
    dueSoonCards,
    totalSubtasks,
    completedSubtasks,
    subtaskPct,
    byPriority,
    byColumn,
    byAssignee,
  };
};
