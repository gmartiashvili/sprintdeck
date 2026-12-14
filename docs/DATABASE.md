# Database Architecture

Schema definition (JSON): [database-schema.json](database-schema.json)

## Overview

- SQLite (WAL mode, `PRAGMA foreign_keys = ON`) stored at `data/app.db` (`./data:/app/data` in Docker).
- Initialized automatically on startup (`db.init_db`), including seamless forward migration from legacy single-board databases and default admin seeding (`user` / `password`, role `admin`).

## Tables

| Table | Purpose | Key columns |
|-------|---------|-------------|
| `users` | Workspace accounts and roles | `id`, `username` (`UNIQUE COLLATE NOCASE`), `password_hash`, `display_name`, `email`, `role` (`admin`\|`member`), `is_active` (`0`\|`1`), `created_at` |
| `boards` | Multiple Kanban boards per user | `id`, `owner_id`, `name`, `description`, `archived`, `data` (JSON), `created_at`, `updated_at` |
| `board_members` | Multi-user board collaboration | `(board_id, user_id)` PK, `role` (`editor`\|`viewer`), `created_at` |
| `board_activity` | Per-board audit log (capped at 100 entries/board) | `id`, `board_id`, `user_id`, `username`, `action`, `details`, `created_at` |
| `sessions` | Expiring login sessions (7-day TTL) | `token_hash` (SHA-256 PK), `user_id`, `created_at` |

## Key Design Decisions

1. **Multiple boards per user + explicit sharing**: `boards.owner_id` allows unlimited boards per account, while `board_members` grants `editor` or `viewer` access to invited teammates without compromising private board isolation.
2. **Rich board JSON document**: `boards.data` stores `{ columns, cards }` directly matching the frontend `BoardData` schema, keeping all 5 fixed column IDs in order (`col-backlog`, `col-discovery`, `col-progress`, `col-review`, `col-done`) with optional `wipLimit` per column and rich card metadata (`priority`, `due_date`, `assignee`, `labels`, `subtasks`, `comments`).
3. **Security**: Passwords use salted `scrypt`; session cookies are HTTP-only and stored in SQLite solely as SHA-256 digests (`token_hash`). Deactivating a user or resetting their password immediately invalidates active sessions.
4. **Automatic forward migration**: Existing MVP databases (`boards.user_id UNIQUE`, `sessions.token`, and `users` without role/profile columns) are migrated transactionally on startup without data loss.
