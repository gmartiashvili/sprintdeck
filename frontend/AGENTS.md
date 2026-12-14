# Frontend Architecture

Next.js 16 (App Router, React 19, TypeScript 5, Tailwind CSS v4, `@dnd-kit`) static-export frontend for SprintDeck.

## Directory Structure

- `src/app/layout.tsx` & `src/app/fonts/`: Root layout loading vendored local `Space Grotesk` (`--font-display`) and `Manrope` (`--font-body`) variable `.woff2` fonts via `next/font/local` for deterministic offline builds.
- `src/app/page.tsx`: Root route (`/`) rendering `AuthGate`.
- `src/app/globals.css`: Tailwind v4 configuration and CSS custom properties for the SprintDeck color scheme.
- `src/lib/kanban.ts`: Core types (`Card`, `Column`, `BoardData`, `Priority`, `Subtask`, `CardComment`, `BoardFilters`), `moveCard()`, `createId()`, due-date helpers, multi-faceted card filtering (`matchesCardFilter`), and project analytics calculations (`computeBoardAnalytics`).
- `src/lib/api.ts`: Typed `fetch` client for authentication, profile & password management, admin user management, multi-board CRUD & duplication, board sharing, activity logs, and board-scoped AI chat.
- `src/components/AuthGate.tsx`: Session lifecycle manager loading `UserProfile`, accessible boards, active `BoardDetail`, and workspace user directory, lifting per-board AI chat histories, and handling `401` session expiry redirects.
- `src/components/LoginForm.tsx`: Sign-in and account registration form with optional display name and email.
- `src/components/KanbanBoard.tsx`: Main workspace view with header board switcher, search and filter toolbar (`priority`, `assignee`, `label`, `due_date`), toggleable `BoardAnalyticsPanel`, read-only viewer enforcement, `@dnd-kit` drag-and-drop columns, serialized debounced saves, and workspace modals.
- `src/components/KanbanColumn.tsx` & `src/components/KanbanCard.tsx` & `src/components/NewCardForm.tsx`: Droppable 5-stage columns with inline WIP limit editing and over-limit indicators, sortable cards displaying priorities, assignees, labels, due dates, subtask counters, and comment counts, plus quick inline editing.
- `src/components/CardDetailModal.tsx`: Comprehensive card dialog for editing title, description, column stage, priority, assignee, due date, labels, interactive subtask checklists, and comments.
- `src/components/BoardManagerModal.tsx`: Create boards from templates (`starter`, `blank`, `sprint`, `bug_tracker`, `roadmap`), edit board metadata, switch, duplicate, archive/restore, or delete boards.
- `src/components/BoardShareModal.tsx` & `src/components/BoardActivityModal.tsx`: Team member invitations (`editor` / `viewer`), role changes, leaving shared boards, and chronological board activity feed.
- `src/components/ProfileModal.tsx` & `src/components/UserManagementModal.tsx`: Self-service profile/password modal and admin user management modal (search, create users, change roles, activate/deactivate accounts, reset passwords, delete users) hardened against browser credential autofill collisions.
- `src/components/AISidebar.tsx`: Collapsible board-scoped AI assistant sidebar.
- `src/**/*.test.{ts,tsx}` & `tests/kanban.spec.ts`: Vitest unit/component tests with v8 coverage and Playwright E2E integration tests running against the real FastAPI + SQLite server.

## Commands

Run from `frontend/`:
- `npm run lint`: ESLint check
- `npx tsc --noEmit`: TypeScript check
- `npm run test:unit` (or `npx vitest run --coverage`): Unit & component tests
- `npm run build`: Static export into `frontend/out/`
- `npm run test:e2e`: Playwright E2E suite (run `npm run build` first)
