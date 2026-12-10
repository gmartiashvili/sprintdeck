# Backend Architecture

Python FastAPI backend managed with `uv`. Serves the static frontend at `/` and the API under `/api`.

## Structure

- `pyproject.toml`: dependencies (`fastapi`, `httpx`, `python-dotenv`, `uvicorn`; dev: `pytest`).
- `app/main.py`: `create_app(static_dir, db_path)` builds the app, creates the database on startup (lifespan), defines all routes, and mounts static files last at `/`. Static dir is resolved from `STATIC_DIR`, `../frontend/out`, or `backend/static`.
- `app/ai.py`: OpenRouter client (`chat`, `ask`, `chat_with_board`, `apply_actions`, `AIError`) loading `OPENROUTER_API_KEY` from `.env` and targeting `google/gemma-4-26b-a4b-it` (`Google: Gemma 4 26B A4B`) with strict JSON schema action outputs (`create_card`, `edit_card`, `move_card`, `delete_card`, `clear_board`, `rename_column`) applied deterministically to the board. `clear_board` requires an explicit `column_id` (`"board"` clears everything; blank is rejected). Board JSON is sent inside `<board>` tags and marked as data, not instructions.
- `app/db.py`: SQLite access with the standard library `sqlite3` (WAL mode). Schema, seeding, password hashing (scrypt), 7-day expiring sessions, and board read/save with optional `updated_at` optimistic concurrency checks. Database path is `DB_PATH` or `<repo>/data/app.db`.
- `app/models.py`: Pydantic models for auth (`LoginRequest`, `RegisterRequest`), strict `Board` validation (5 fixed column IDs in order, trimmed non-empty titles, every card in exactly one column), and AI chat structured action outputs (`AIChatRequest`, `AIAction`, `AIStructuredReply`, `AIChatResponse`).
- `static/index.html`: fallback page used when the frontend is not built.
- `tests/`: `conftest.py` (temp database fixtures), `test_health.py`, `test_db.py`, `test_api.py`, `test_ai.py`, `test_ai_chat.py`.

## API

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/api/health` | no | `{"status": "ok"}` |
| POST | `/api/auth/register` | no | Body `{username, password}`. Creates user + default board and sets HTTP-only `session` cookie. 201 on success, 409 if username taken, 422 if invalid. |
| POST | `/api/auth/login` | no | Body `{username, password}`. Sets HTTP-only `session` cookie. 401 if wrong. |
| POST | `/api/auth/logout` | no | Deletes the session and cookie. |
| GET | `/api/auth/me` | yes | `{username}` |
| GET | `/api/board` | yes | The user's board JSON. |
| PUT | `/api/board` | yes | Replaces the board. 422 if the board is invalid. |
| POST | `/api/ai/chat` | yes | Body `{message, history}` (history max 30 entries; the frontend sends the last 20). Sends board JSON + history to OpenRouter with structured action outputs, applies actions deterministically, saves to SQLite with concurrency check, returns `{reply, board_updated, board}`. 409 on concurrent board edit, 502 on AI/schema failure. |

Protected routes return 401 without a valid session cookie. Schema details: `docs/DATABASE.md`.

## Commands

Run from `backend/`:
- Install: `uv sync`
- Test: `uv run pytest`
- Run: `uv run uvicorn app.main:app --host 127.0.0.1 --port 8000`
