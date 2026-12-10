# Database Approach

Schema definition (JSON): [database-schema.json](database-schema.json)

## Overview

- SQLite (WAL mode), one file at `data/app.db` (the Docker volume `./data:/app/data`, so data survives restarts).
- Created automatically on startup if missing, then seeded with the user `user` / `password` and the default board. Additional accounts can be created via `POST /api/auth/register`.
- Three tables: `users`, `boards`, `sessions`.

## Tables

| Table | Purpose | Key columns |
|-------|---------|-------------|
| `users` | Accounts (multi-user ready) | `id`, `username` (unique), `password_hash` |
| `boards` | One board per user, stored as JSON | `user_id` (unique), `data`, `updated_at` |
| `sessions` | Cookie login sessions | `token` (primary key), `user_id` |

## Key Decisions

1. **Whole board as one JSON document.** `boards.data` holds the same `{ columns, cards }` structure the frontend already uses. The API just reads and writes it, and the AI later receives and returns that same JSON. No conversion layer.
2. **One board per user for now.** Enforced by `UNIQUE(user_id)`. Supporting several boards later means dropping that constraint and adding a `name` column.
3. **Multiple users supported.** Every board and session belongs to a `user_id`. Users can register new accounts via `POST /api/auth/register` (each receives their own initial 5-column board), while `user` / `password` is seeded by default.
4. **Hashed passwords.** Salted scrypt from Python's standard library, so no extra dependency.
5. **Expiring sessions in the database.** Login and registration create a random token, store it in `sessions`, and set it as an HTTP-only cookie (`max_age` 7 days). Expired sessions are pruned automatically; logout deletes the row.
6. **Chat history is not stored.** It stays in memory per session, as decided for the MVP.

## Trade-offs

- Saving replaces the whole board JSON. Simple and fine for one user; there is no per-card history or concurrent-edit merging.
- No migration tool. If the schema changes during the MVP, delete `data/app.db` and it is recreated.

## Startup Behavior

1. Create `data/` and `app.db` if missing.
2. Create the tables if they do not exist.
3. If there are no users, insert `user` (hashed `password`) and the default board.

## Board JSON Rules

- Exactly 5 fixed columns, only their titles change.
- Order of `cardIds` is the card order within a column.
- Every id in `cardIds` exists in `cards`, and each card is in exactly one column. The backend validates this on save.

## Sign-off

Approved by the user. Implemented in Part 6.
