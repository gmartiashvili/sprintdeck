# Project Implementation Plan

Delivery is organized into two phases covering all 10 parts:
- **Phase 1 (Parts 1 to 4)**: Simple MVP — planning, Docker + FastAPI scaffolding, static Next.js frontend with inline card editing, and client-side fake sign-in.
- **Phase 2 (Parts 5 to 10)**: Backend & AI — SQLite schema modeling (requires user sign-off), FastAPI auth and board API, persistent frontend-backend wiring, OpenRouter connectivity, structured outputs, and AI chat sidebar.

---

## Phase 1: Simple Frontend and Docker MVP

### Part 1: Plan

**Checklist**
- [x] Inspect existing frontend codebase, tooling, and workspace structure.
- [x] Create `frontend/AGENTS.md` describing the existing frontend architecture, components, styling, and tests.
- [x] Update `AGENTS.md` with confirmed technical decisions (two-phase delivery, inline card editing, port 8000, SQLite persistence volume, in-memory chat history).
- [x] Enrich `docs/PLAN.md` with detailed checklists, tests, and success criteria for Parts 1 through 10.

**Tests and Success Criteria**
- `frontend/AGENTS.md` accurately documents all files, scripts, and conventions in `frontend/`.
- `docs/PLAN.md` defines clear checklists, tests, and success criteria for every part.
- User confirmed two-phase direction and proceeding into Phase 1.

---

### Part 2: Scaffolding

Set up Docker, FastAPI in `backend/` using `uv`, and start/stop scripts in `scripts/` for Windows, macOS, and Linux. Confirm local execution serves static HTML at `/` and responds to a backend API endpoint.

**Checklist**
- [x] Initialize Python project in `backend/` with `pyproject.toml` (`fastapi`, `uvicorn`, `pytest`, `httpx`) managed by `uv`.
- [x] Create `backend/app/main.py` serving static files at `/` (falling back to a placeholder Hello World `index.html` when static frontend is not yet built) and exposing `GET /api/health` returning JSON `{"status": "ok"}`.
- [x] Write backend unit tests in `backend/tests/test_health.py` covering `GET /api/health` and `GET /`.
- [x] Update `backend/AGENTS.md` to document the backend layout and test commands.
- [x] Create multi-stage `Dockerfile` (Node stage for static frontend build + Python/uv stage running FastAPI on port `8000`) and `docker-compose.yml` (port `8000`, mounted volume `./data:/app/data` for SQLite, optional `.env` file).
- [x] Create start and stop scripts in `scripts/` for Windows (`start-windows.ps1`, `stop-windows.ps1`), macOS (`start-mac.sh`, `stop-mac.sh`), and Linux (`start-linux.sh`, `stop-linux.sh`), plus update `scripts/AGENTS.md`.
- [x] Verify backend tests pass with `uv run pytest` and Docker container builds and serves `/` and `/api/health` on `http://localhost:8000`.

**Tests and Success Criteria**
- `uv run pytest` passes for `GET /api/health` (HTTP 200, JSON body) and `GET /` (HTTP 200, HTML response).
- `docker compose up --build -d` succeeds and `http://localhost:8000/api/health` returns `{"status": "ok"}`.
- Start and stop scripts cleanly start and stop the container.

---

### Part 3: Add in Frontend

Configure Next.js for static export, add inline card editing, integrate the static build into FastAPI and Docker so `/` serves the Kanban board, and add unit and integration tests.

**Checklist**
- [x] Enable `output: "export"` in `frontend/next.config.ts` and verify `npm run build` generates `frontend/out/`.
- [x] Add inline card editing (title and details) to `KanbanCard.tsx`, `KanbanColumn.tsx`, and `KanbanBoard.tsx` (matching the existing color scheme and drag-and-drop behavior without interfering with drag handles).
- [x] Update `Dockerfile` to build `frontend/out` and copy static assets into the FastAPI static directory served at `/`.
- [x] Update FastAPI static serving to serve `frontend/out` (or baked static directory inside Docker) cleanly at `/`.
- [x] Add unit/component tests in `frontend/src/components/KanbanBoard.test.tsx` and `frontend/src/lib/kanban.test.ts` covering card editing, adding, deleting, column renaming, and moving cards.
- [x] Add/update backend integration tests verifying `/` serves the built Kanban HTML and static assets load.

**Tests and Success Criteria**
- `npm run lint`, `npm run test:unit`, and `npm run build` succeed in `frontend/`.
- `uv run pytest` passes in `backend/`.
- Visiting `http://localhost:8000/` renders the full SprintDeck board with working drag-and-drop, column rename, card add, card edit, and card remove.

---

### Part 4: Fake User Sign-In Experience

Add a simple client-side login gate at `/` requiring hardcoded credentials (`user` / `password`) before showing the Kanban board, along with a Sign Out action.

**Checklist**
- [x] Create a clean, on-brand `LoginForm` component (`frontend/src/components/LoginForm.tsx`) using the project color scheme (`#032147`, `#209dd7`, `#753991`, `#ecad0a`, `#888888`).
- [x] Create client-side auth state wrapper (`frontend/src/components/AuthGate.tsx`) persisting simple fake session state in `sessionStorage` (validating username `"user"` and password `"password"`), displaying an inline error on invalid credentials, and passing an `onLogout` handler to `KanbanBoard`.
- [x] Add a Sign Out button in the `KanbanBoard` header.
- [x] Add unit/component tests for login validation (invalid credentials show error, valid `"user"` / `"password"` reveals Kanban board, Sign Out returns to login screen, persisted session stays signed in on remount).
- [x] Update `frontend/tests/kanban.spec.ts` E2E tests for the login gate and board flows.
- [x] Rebuild static frontend and verify the full Phase 1 experience via FastAPI on port `8000` (Docker rebuild ready once Docker Desktop is running).

**Tests and Success Criteria**
- Unauthenticated visitors at `/` see the sign-in screen and cannot view the board.
- Invalid credentials show a clear error message and keep the user signed out.
- Entering `"user"` and `"password"` signs in and renders the Kanban board.
- Clicking Sign Out clears auth state and returns to the sign-in screen.
- All frontend unit tests, backend tests, and static/Docker build checks pass.

---

## Phase 2: Backend Persistence and AI Assistant

### Part 5: Database Modeling (Requires User Sign-Off)

Design and document the SQLite schema supporting multiple users and storing each user's Kanban board as JSON.

**Checklist**
- [x] Save the proposed schema as JSON in `docs/database-schema.json`.
- [x] Document the SQLite schema in `docs/DATABASE.md` (`users` with password hashing, `boards` keyed by `user_id` storing board JSON and timestamps, `sessions` table for cookie auth).
- [x] Document database initialization behavior (auto-create database file and tables on startup, seed default `"user"` / `"password"` account and initial Kanban board if absent).
- [x] Present `docs/DATABASE.md` to the user and obtain sign-off before starting Part 6.

**Tests and Success Criteria**
- `docs/DATABASE.md` clearly defines tables, columns, constraints, JSON shape, initialization rules, and migration simplicity.
- User approves the schema before backend DB implementation begins.

---

### Part 6: Backend API and Auth

Implement SQLite persistence, cookie-based authentication, and Kanban CRUD/sync API routes in FastAPI.

**Checklist**
- [x] Implement SQLite database module (`backend/app/db.py`) that creates the database file and tables automatically if they do not exist, and seeds default user `"user"` / `"password"` with the default Kanban board.
- [x] Implement backend auth endpoints (`POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`) using HTTP-only session cookies.
- [x] Implement Kanban board endpoints scoped to the authenticated user (`GET /api/board`, `PUT /api/board`) with Pydantic schema validation for columns and cards JSON.
- [x] Write thorough backend unit and integration tests using a temporary SQLite DB (`tmp_path`) covering DB auto-creation, auth flows (401 when unauthenticated, login, logout), reading initial board, updating board, and invalid payload rejection.
- [x] Update `backend/AGENTS.md` with API contract and database details.

**Tests and Success Criteria**
- `uv run pytest` passes all database, auth, and board API tests with isolated temp SQLite files.
- Starting the app against a missing DB path creates the DB and seeds `"user"` automatically.

---

### Part 7: Frontend + Backend Integration

Replace client-side fake auth and local-only board state with live calls to the FastAPI backend so all Kanban changes persist across reloads and restarts.

**Checklist**
- [x] Add a typed frontend API client (`frontend/src/lib/api.ts`) for `/api/auth/*` and `/api/board`.
- [x] Update `AuthGate` to check `GET /api/auth/me`, submit credentials to `POST /api/auth/login`, and sign out via `POST /api/auth/logout`.
- [x] Update `KanbanBoard` to load board state via `GET /api/board` and persist all mutations (rename column, add/edit/delete/move card) via `PUT /api/board` with clean error/saving feedback.
- [x] Update frontend unit tests (mocking `fetch`) and E2E tests for persistent login and board updates.
- [x] Rebuild Docker image and verify persistence across browser reloads and container restarts.

**Tests and Success Criteria**
- Frontend unit tests and backend tests all pass.
- Edits, new cards, moved cards, and renamed columns persist after full page refresh and Docker container restart.
- Signing out and signing back in reloads the persisted board.

---

### Part 8: AI Connectivity

Connect the FastAPI backend to OpenRouter using `OPENROUTER_API_KEY` from `.env` and model `Google: Gemma 4 26B A4B`.

**Checklist**
- [x] Confirm `OPENROUTER_API_KEY` is configured in root `.env` and loaded into the backend (and passed into Docker via `docker-compose.yml`).
- [x] Create OpenRouter client module (`backend/app/ai.py`) targeting OpenRouter's chat completions API with `Google: Gemma 4 26B A4B`.
- [x] Add mocked unit tests verifying request construction, headers, error handling, and response parsing.
- [x] Run a live connectivity verification (`"2+2"`) against OpenRouter to confirm the API key and model slug work end-to-end.

**Tests and Success Criteria**
- Mocked unit tests pass offline without requiring network access.
- Live `"2+2"` connectivity test returns `"4"` from OpenRouter using `Google: Gemma 4 26B A4B`.

---

### Part 9: AI Structured Outputs

Extend the backend AI endpoint to pass the current board JSON, conversation history, and user prompt, returning a validated Structured Output containing a text reply and an optional updated Kanban board.

**Checklist**
- [x] Define Pydantic models for AI chat request (`message`, `history`) and structured response (`reply`, `board_update: BoardData | None`).
- [x] Implement `POST /api/ai/chat` (authenticated): loads the user's current board JSON from SQLite, calls OpenRouter with structured JSON schema output, validates the response, persists `board_update` to SQLite if present, and returns `{reply, board_updated, board}`.
- [x] Write thorough backend unit tests (mocking OpenRouter) covering read-only questions (no board update), card create/edit/move/delete updates, malformed model output handling, and auth protection (401).
- [x] Run live OpenRouter integration checks verifying real structured output responses for both Q&A and board-modifying prompts.

**Tests and Success Criteria**
- All mocked unit tests pass.
- Live structured output tests confirm valid JSON parsing, accurate replies, and persisted board updates in SQLite when requested.

---

### Part 10: AI Chat Sidebar UI

Add a collapsible/docked AI chat sidebar to the Kanban UI that sends messages with session conversation history and automatically refreshes the board when the AI modifies it.

**Checklist**
- [x] Create `AISidebar` component (`frontend/src/components/AISidebar.tsx`) styled with the project color scheme, supporting message input, loading state, in-memory session chat history, and visual indication when the AI updates the board.
- [x] Integrate `AISidebar` into `KanbanBoard` layout so when `/api/ai/chat` returns an updated board, the Kanban board state updates automatically without a manual page reload.
- [x] Add frontend unit/component tests for sending prompts, rendering conversation history, handling API errors, and auto-updating the board from structured responses.
- [x] Rebuild static frontend and perform full end-to-end verification (sign in, manual board operations, AI chat Q&A, AI create/edit/move cards, reload persistence, sign out; Docker image rebuild ready once Docker Desktop is running).

**Tests and Success Criteria**
- All frontend unit tests and backend tests pass.
- AI sidebar smoothly opens/closes, maintains session history, and automatically refreshes the Kanban board whenever the AI creates, edits, or moves cards.
- Changes made by the AI persist across page refreshes.
