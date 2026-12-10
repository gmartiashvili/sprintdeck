import hashlib
import hmac
import json
import os
import secrets
import sqlite3
from datetime import UTC, datetime, timedelta
from pathlib import Path

DEFAULT_DB_PATH = Path(__file__).resolve().parent.parent.parent / "data" / "app.db"
FIXED_COLUMN_IDS = (
    "col-backlog",
    "col-discovery",
    "col-progress",
    "col-review",
    "col-done",
)
SESSION_TTL_DAYS = 7
SESSION_MAX_AGE_SECONDS = SESSION_TTL_DAYS * 24 * 60 * 60

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS boards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    data TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL
);
"""

DEFAULT_BOARD = {
    "columns": [
        {"id": "col-backlog", "title": "Backlog", "cardIds": ["card-1", "card-2"]},
        {"id": "col-discovery", "title": "Discovery", "cardIds": ["card-3"]},
        {"id": "col-progress", "title": "In Progress", "cardIds": ["card-4", "card-5"]},
        {"id": "col-review", "title": "Review", "cardIds": ["card-6"]},
        {"id": "col-done", "title": "Done", "cardIds": ["card-7", "card-8"]},
    ],
    "cards": {
        "card-1": {
            "id": "card-1",
            "title": "Align roadmap themes",
            "details": "Draft quarterly themes with impact statements and metrics.",
        },
        "card-2": {
            "id": "card-2",
            "title": "Gather customer signals",
            "details": "Review support tags, sales notes, and churn feedback.",
        },
        "card-3": {
            "id": "card-3",
            "title": "Prototype analytics view",
            "details": "Sketch initial dashboard layout and key drill-downs.",
        },
        "card-4": {
            "id": "card-4",
            "title": "Refine status language",
            "details": "Standardize column labels and tone across the board.",
        },
        "card-5": {
            "id": "card-5",
            "title": "Design card layout",
            "details": "Add hierarchy and spacing for scanning dense lists.",
        },
        "card-6": {
            "id": "card-6",
            "title": "QA micro-interactions",
            "details": "Verify hover, focus, and loading states.",
        },
        "card-7": {
            "id": "card-7",
            "title": "Ship marketing page",
            "details": "Final copy approved and asset pack delivered.",
        },
        "card-8": {
            "id": "card-8",
            "title": "Close onboarding sprint",
            "details": "Document release notes and share internally.",
        },
    },
}


def get_db_path() -> Path:
    return Path(os.getenv("DB_PATH", DEFAULT_DB_PATH))


def now() -> str:
    return datetime.now(UTC).isoformat()


def connect(db_path: Path) -> sqlite3.Connection:
    conn = sqlite3.connect(db_path, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1)
    return f"scrypt${salt.hex()}${digest.hex()}"


def check_password(password: str, stored: str) -> bool:
    _, salt_hex, digest_hex = stored.split("$")
    digest = hashlib.scrypt(
        password.encode(), salt=bytes.fromhex(salt_hex), n=2**14, r=8, p=1
    )
    return hmac.compare_digest(digest, bytes.fromhex(digest_hex))


def create_user(conn: sqlite3.Connection, username: str, password: str) -> int:
    with conn:
        cursor = conn.execute(
            "INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)",
            (username, hash_password(password), now()),
        )
        user_id = cursor.lastrowid
        conn.execute(
            "INSERT INTO boards (user_id, data, updated_at) VALUES (?, ?, ?)",
            (user_id, json.dumps(DEFAULT_BOARD), now()),
        )
    return user_id


def init_db(db_path: Path) -> None:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = connect(db_path)
    try:
        conn.execute("PRAGMA journal_mode = WAL")
        conn.executescript(SCHEMA)
        if conn.execute("SELECT 1 FROM users LIMIT 1").fetchone() is None:
            create_user(conn, "user", "password")
    finally:
        conn.close()


def verify_login(conn: sqlite3.Connection, username: str, password: str):
    user = conn.execute(
        "SELECT id, username, password_hash FROM users WHERE username = ?",
        (username,),
    ).fetchone()
    if user is None or not check_password(password, user["password_hash"]):
        return None
    return user


def _session_cutoff() -> str:
    return (datetime.now(UTC) - timedelta(days=SESSION_TTL_DAYS)).isoformat()


def create_session(conn: sqlite3.Connection, user_id: int) -> str:
    token = secrets.token_urlsafe(32)
    with conn:
        conn.execute("DELETE FROM sessions WHERE created_at < ?", (_session_cutoff(),))
        conn.execute(
            "INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)",
            (token, user_id, now()),
        )
    return token


def get_session_user(conn: sqlite3.Connection, token: str):
    row = conn.execute(
        "SELECT users.id, users.username, sessions.created_at FROM sessions "
        "JOIN users ON users.id = sessions.user_id WHERE sessions.token = ?",
        (token,),
    ).fetchone()
    if row is None:
        return None
    if datetime.fromisoformat(row["created_at"]) < datetime.now(UTC) - timedelta(
        days=SESSION_TTL_DAYS
    ):
        delete_session(conn, token)
        return None
    return row


def delete_session(conn: sqlite3.Connection, token: str) -> None:
    with conn:
        conn.execute("DELETE FROM sessions WHERE token = ?", (token,))


def get_board_record(conn: sqlite3.Connection, user_id: int) -> tuple[dict, str]:
    row = conn.execute(
        "SELECT data, updated_at FROM boards WHERE user_id = ?", (user_id,)
    ).fetchone()
    return json.loads(row["data"]), row["updated_at"]


def get_board(conn: sqlite3.Connection, user_id: int) -> dict:
    board, _ = get_board_record(conn, user_id)
    return board


def save_board(
    conn: sqlite3.Connection,
    user_id: int,
    board: dict,
    expected_updated_at: str | None = None,
) -> bool:
    with conn:
        if expected_updated_at is not None:
            cursor = conn.execute(
                "UPDATE boards SET data = ?, updated_at = ? "
                "WHERE user_id = ? AND updated_at = ?",
                (json.dumps(board), now(), user_id, expected_updated_at),
            )
        else:
            cursor = conn.execute(
                "UPDATE boards SET data = ?, updated_at = ? WHERE user_id = ?",
                (json.dumps(board), now(), user_id),
            )
    return cursor.rowcount == 1
