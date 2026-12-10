# Frontend Architecture

This directory contains the Next.js 16 (App Router, React 19, TypeScript 5, Tailwind CSS v4) frontend for the Project Management MVP ("SprintDeck").

## Directory Structure

- `src/app/layout.tsx`: Root layout configuring Google Fonts (`Space_Grotesk` as `--font-display`, `Manrope` as `--font-body`) and page metadata.
- `src/app/page.tsx`: Root route (`/`) rendering `AuthGate`.
- `src/components/AuthGate.tsx`: On load asks the server who is signed in (`getMe`). Shows a loading state, then `LoginForm` (supporting sign-in and account creation) or `KanbanBoard`. After login or registration it fetches the user's board and passes it to `KanbanBoard`; sign out calls the server.
- `src/components/LoginForm.tsx`: Sign-in and account creation form styled with the project color scheme, password confirmation, loading lock, and inline error feedback.
- `src/lib/api.ts`: Small `fetch` client for the backend: `getMe`, `login`, `register`, `logout`, `getBoard`, `saveBoard`, `sendAIChat`, plus `ApiError`. The session is an HTTP-only cookie, so the client never handles tokens.
- `src/components/AISidebar.tsx`: Collapsible AI chat sidebar with session history lifted to `KanbanBoard` (preserved across hide/show), calling `POST /api/ai/chat`, rolling back failed user prompts, displaying a `"Board updated"` badge, and triggering automatic board refresh on structured updates.
- `src/app/globals.css`: Tailwind v4 import and CSS custom properties for the project color scheme (`--accent-yellow`, `--primary-blue`, `--secondary-purple`, `--navy-dark`, `--gray-text`, surfaces, borders, shadows).
- `src/lib/kanban.ts`: Core data types (`Card`, `Column`, `BoardData`), `initialData` (sample board, used only by tests; the real default board is seeded by the backend), pure `moveCard()` state transition helper, and `createId()` generator.
- `src/components/KanbanBoard.tsx`: Main client component. Takes the loaded board as `initialBoard`, keeps it in state, and serializes saves via `PUT /api/board` (400ms debounce on column renames, immediate on card edits/moves/add/delete, flushed before AI chat; skips clean sign-out and never traps the user on 401/save failure). Uses `@dnd-kit/core` `DndContext` with `PointerSensor` (6px activation distance), `KeyboardSensor`, `closestCorners` collision detection, and `DragOverlay`. Handles column renaming, card creation, card editing, card deletion, drag-and-drop movement, and lifted AI chat session history.
- `src/components/KanbanColumn.tsx`: Droppable column (`useDroppable`) wrapping a `SortableContext` (`verticalListSortingStrategy`), inline column title input, card list, empty drop zone, and `NewCardForm`.
- `src/components/KanbanCard.tsx`: Sortable card (`useSortable`) displaying card title and details, with actions to edit or remove the card.
- `src/components/KanbanCardPreview.tsx`: Lightweight card preview rendered inside `DragOverlay` while dragging.
- `src/components/NewCardForm.tsx`: Collapsible inline form at the bottom of each column to add a new card.
- `src/components/icons.tsx`: Lightweight inline SVG icons used across cards, columns, header controls, and the AI sidebar.
- `src/test/setup.ts` and `src/test/vitest.d.ts`: Vitest + React Testing Library setup (`@testing-library/jest-dom`).
- `src/lib/kanban.test.ts`, `src/lib/api.test.ts`, `src/components/KanbanBoard.test.tsx`, `src/components/AuthGate.test.tsx`, and `src/components/AISidebar.test.tsx`: Unit and component tests (Vitest + jsdom). The API client is mocked, so no server is needed.
- `tests/kanban.spec.ts`: End-to-end Playwright tests (`playwright.config.ts`). They start the real FastAPI server on port 8001 with a throwaway database and the built `out/` folder, so run `npm run build` first.

## Build and Serving

- Configured for static export (`output: "export"` in `next.config.ts`) so `npm run build` emits static assets to `frontend/out/`, which the FastAPI backend serves at `/`.
- Scripts in `package.json`:
  - `npm run dev`: Local Next.js dev server. The page needs the backend API (`/api/...`), which `next dev` does not proxy, so use the FastAPI server (`npm run build`, then run the backend) to use the app.
  - `npm run build`: Production static export build.
  - `npm run lint`: ESLint check.
  - `npm run test:unit`: Run Vitest unit/component tests.
  - `npm run test:e2e`: Run Playwright E2E tests.
  - `npm run test:all`: Run unit tests then E2E tests.

## Styling Conventions

All UI elements use the CSS variables defined in `src/app/globals.css`:
- `--accent-yellow: #ecad0a` (highlights, indicators)
- `--primary-blue: #209dd7` (links, focus accents)
- `--secondary-purple: #753991` (primary submit actions)
- `--navy-dark: #032147` (headings and primary text)
- `--gray-text: #888888` (supporting text and labels)
