# Project Management MVP (SprintDeck)

Local single-board Project Management web app with cookie-based auth, SQLite persistence, and an OpenRouter AI chat sidebar, packaged in a single Docker container.

## Business Requirements & MVP Scope

- User sign-in and account creation (`POST /api/auth/register` + `POST /api/auth/login`, seeding default `user` / `password`; each user gets their own isolated board).
- One Kanban board per signed-in user with 5 fixed columns whose titles can be renamed (`col-backlog`, `col-discovery`, `col-progress`, `col-review`, `col-done`).
- Cards support drag-and-drop movement, creation, inline editing (title and details), and deletion.
- Collapsible AI chat sidebar with in-memory session history (not stored in SQLite) that can answer questions and create, edit, move, or delete cards via structured outputs.
- Runs locally in Docker on port `8000` with `./data:/app/data` mounted for SQLite persistence.

## Implemented Architecture

- **Frontend (`frontend/`)**: Next.js 16 (App Router, React 19, TypeScript 5, Tailwind CSS v4, `@dnd-kit`). Built as a static export (`output: "export"`) into `frontend/out/`. Details in `frontend/AGENTS.md`.
- **Backend (`backend/`)**: Python 3.12+ FastAPI app managed with `uv`. Serves static frontend at `/` and JSON API under `/api/*` (`/api/health`, `/api/auth/register`, `/api/auth/login`, `/api/auth/logout`, `/api/auth/me`, `/api/board`, `/api/ai/chat`). Details in `backend/AGENTS.md`.
- **Database (`data/app.db`)**: Local SQLite via standard-library `sqlite3`, auto-created and seeded on startup (`users`, `boards`, `sessions`). Schema in `docs/DATABASE.md` and `docs/database-schema.json`.
- **AI Integration (`backend/app/ai.py`)**: OpenRouter chat completions using `OPENROUTER_API_KEY` from root `.env` and model `google/gemma-4-26b-a4b-it` (`Google: Gemma 4 26B A4B`) with JSON schema structured outputs.
- **Docker & Scripts**: Multi-stage `Dockerfile`, `docker-compose.yml`, and OS start/stop scripts in `scripts/` (`scripts/AGENTS.md`).

## Key Invariants & Gotchas

- Board JSON must keep all 5 fixed column IDs in order; every card in `cards` must appear in exactly one column's `cardIds`.
- `npm run dev` in `frontend/` does NOT proxy `/api/*`. Build static assets (`npm run build`) and serve via FastAPI or Docker to run the full app or Playwright E2E tests.
- Never commit `.env`, `data/`, `frontend/test-results/`, or `frontend/debug.log`.
- Preserve LF line endings and executable permissions (`chmod +x`) on `scripts/*.sh`.

## Color Scheme

- Accent Yellow: `#ecad0a` - accent lines, highlights
- Blue Primary: `#209dd7` - links, key sections
- Purple Secondary: `#753991` - submit buttons, important actions
- Dark Navy: `#032147` - main headings
- Gray Text: `#888888` - supporting text, labels

## Coding Standards

1. Use latest versions of libraries and idiomatic approaches.
2. Keep it simple - NEVER over-engineer, ALWAYS simplify, NO unnecessary defensive programming. No extra features - focus on simplicity.
3. Be concise. Keep README minimal. IMPORTANT: no emojis ever.
4. When hitting issues, always identify root cause before trying a fix. Do not guess. Prove with evidence, then fix the root cause.

## Commands

- Backend tests (from `backend/`): `uv run pytest`
- Frontend checks (from `frontend/`): `npm run lint`, `npx tsc --noEmit`, `npm run test:unit`, `npm run build`, `npm run test:e2e`
- Docker start/stop (from repo root): `.\scripts\start-windows.ps1` / `.\scripts\stop-windows.ps1` (or `start-mac.sh` / `start-linux.sh`)

## Working Documentation

All planning, architecture, and review documents live in `docs/`:
- `docs/PLAN.md`: Two-phase implementation plan (Parts 1-10)
- `docs/DATABASE.md` & `docs/database-schema.json`: SQLite schema and rules
- `docs/review.md`: Prioritized code review findings
