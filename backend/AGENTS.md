# Backend Architecture

Python FastAPI backend managed with `uv`. Serves the static frontend at `/` and the JSON API under `/api`.

## Structure

- `pyproject.toml`: dependencies (`fastapi`, `httpx`, `python-dotenv`, `uvicorn`; dev: `pytest`).
- `app/main.py`: `create_app(static_dir, db_path)` builds the FastAPI app, runs SQLite initialization/migrations on startup, enforces session authentication and RBAC (`admin` vs `member` for user management; `owner`, `editor`, `viewer` for board operations), and mounts static files at `/`.
- `app/db.py`: SQLite access via standard-library `sqlite3` (WAL mode, foreign keys enabled). Manages schema creation, automatic forward migration from single-board databases, scrypt password hashing, SHA-256 hashed 7-day expiring session tokens, user management, multi-board CRUD, templates (`starter`, `blank`, `sprint`, `bug_tracker`, `roadmap`), board sharing (`board_members`), and bounded per-board audit trails (`board_activity`).
- `app/models.py`: Pydantic v2 schemas for auth, user profiles, admin user operations, multi-board management, collaboration, strict 5-column `Board` validation with payload bounds, rich `Card` fields (`priority`, `due_date`, `assignee`, `labels`, `subtasks`, `comments`), column `wipLimit`, and AI structured outputs.
- `app/ai.py`: OpenRouter client (`chat`, `ask`, `chat_with_board`, `apply_actions`, `AIError`, `AIConfigError`) targeting `google/gemma-4-26b-a4b-it` with strict JSON schema action outputs (`create_card`, `edit_card`, `move_card`, `delete_card`, `clear_board`, `rename_column`, `set_wip_limit`).
- `tests/`: `conftest.py`, `test_health.py`, `test_db.py`, `test_api.py`, `test_users_api.py`, `test_boards_api.py`, `test_ai.py`, `test_ai_chat.py`.

## API Endpoints

| Method | Path | Auth / Role | Description |
|--------|------|-------------|-------------|
| GET | `/api/health` | Public | `{"status": "ok"}` |
| POST | `/api/auth/register` | Public | Creates account + starter board and sets HTTP-only `session` cookie. |
| POST | `/api/auth/login` | Public | Verifies credentials (`403` if deactivated, `401` if invalid) and sets `session` cookie. |
| POST | `/api/auth/logout` | Public | Deletes session row and clears cookie. |
| GET | `/api/auth/me` | Signed in | Current `UserResponse`. |
| GET / PATCH | `/api/users/me` | Signed in | Read or update own `display_name` and `email`. |
| POST | `/api/users/me/password` | Signed in | Change own password and revoke other sessions. |
| GET | `/api/users/directory` | Signed in | Active workspace users (`id`, `username`, `display_name`) for assignments and sharing. |
| GET / POST | `/api/users` | Admin | List all users with board counts or create a new user with role. |
| PATCH / DELETE | `/api/users/{user_id}` | Admin | Update user role/status/profile/password or delete user (protects self and last active admin). |
| GET / POST | `/api/boards` | Signed in | List accessible boards (owned + shared, summary metrics) or create a board from a template. |
| GET / PATCH / PUT / DELETE | `/api/boards/{board_id}` | Board member | Read detail, update metadata/archive, save board JSON (`owner`/`editor`), or delete (`owner`). |
| POST | `/api/boards/{board_id}/duplicate` | Board member | Duplicate board into current user's workspace. |
| POST / DELETE | `/api/boards/{board_id}/members[/{user_id}]` | Owner / Self | Share board (`editor`/`viewer`), change member role, remove member, or leave shared board. |
| GET | `/api/boards/{board_id}/activity` | Board member | Recent activity log for the board. |
| POST | `/api/boards/{board_id}/ai/chat` | Board member | Board-scoped AI assistant (`viewer` allowed read-only queries, `403` on mutations). |
| GET / PUT | `/api/board` | Signed in | Convenience routes targeting the user's primary board. |
| POST | `/api/ai/chat` | Signed in | AI chat accepting optional `board_id` (defaults to primary board). |

## Commands

Run from `backend/`:
- Install: `uv sync`
- Test: `uv run pytest`
- Run: `uv run uvicorn app.main:app --host 127.0.0.1 --port 8000`
