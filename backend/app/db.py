import copy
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
MAX_ACTIVITY_PER_BOARD = 100

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    display_name TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS boards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
    data TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_boards_owner_id ON boards(owner_id);

CREATE TABLE IF NOT EXISTS board_members (
    board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL DEFAULT 'editor' CHECK (role IN ('editor', 'viewer')),
    created_at TEXT NOT NULL,
    PRIMARY KEY (board_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_board_members_user_id ON board_members(user_id);

CREATE TABLE IF NOT EXISTS board_activity (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    username TEXT NOT NULL,
    action TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_board_activity_board_id ON board_activity(board_id, id DESC);

CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
"""


def _card(
    card_id: str,
    title: str,
    details: str,
    *,
    priority: str = "medium",
    due_date: str | None = None,
    assignee: str | None = None,
    labels: list[str] | None = None,
    subtasks: list[dict] | None = None,
    comments: list[dict] | None = None,
) -> dict:
    return {
        "id": card_id,
        "title": title,
        "details": details,
        "priority": priority,
        "due_date": due_date,
        "assignee": assignee,
        "labels": labels if labels is not None else [],
        "subtasks": subtasks if subtasks is not None else [],
        "comments": comments if comments is not None else [],
    }


DEFAULT_BOARD = {
    "columns": [
        {
            "id": "col-backlog",
            "title": "Backlog",
            "cardIds": ["card-1", "card-2"],
            "wipLimit": None,
        },
        {
            "id": "col-discovery",
            "title": "Discovery",
            "cardIds": ["card-3"],
            "wipLimit": None,
        },
        {
            "id": "col-progress",
            "title": "In Progress",
            "cardIds": ["card-4", "card-5"],
            "wipLimit": 4,
        },
        {
            "id": "col-review",
            "title": "Review",
            "cardIds": ["card-6"],
            "wipLimit": 3,
        },
        {
            "id": "col-done",
            "title": "Done",
            "cardIds": ["card-7", "card-8"],
            "wipLimit": None,
        },
    ],
    "cards": {
        "card-1": _card(
            "card-1",
            "Align roadmap themes",
            "Draft quarterly themes with impact statements and metrics.",
            priority="high",
            labels=["strategy", "planning"],
            subtasks=[
                {"id": "sub-1", "title": "Review Q2 outcomes", "completed": True},
                {"id": "sub-2", "title": "Finalize Q3 KPI targets", "completed": False},
            ],
        ),
        "card-2": _card(
            "card-2",
            "Gather customer signals",
            "Review support tags, sales notes, and churn feedback.",
            priority="medium",
            labels=["research"],
        ),
        "card-3": _card(
            "card-3",
            "Prototype analytics view",
            "Sketch initial dashboard layout and key drill-downs.",
            priority="high",
            labels=["design", "analytics"],
        ),
        "card-4": _card(
            "card-4",
            "Refine status language",
            "Standardize column labels and tone across the board.",
            priority="low",
            labels=["ux"],
        ),
        "card-5": _card(
            "card-5",
            "Design card layout",
            "Add hierarchy and spacing for scanning dense lists.",
            priority="medium",
            labels=["design", "frontend"],
        ),
        "card-6": _card(
            "card-6",
            "QA micro-interactions",
            "Verify hover, focus, and loading states.",
            priority="high",
            labels=["qa"],
        ),
        "card-7": _card(
            "card-7",
            "Ship marketing page",
            "Final copy approved and asset pack delivered.",
            priority="medium",
            labels=["launch"],
        ),
        "card-8": _card(
            "card-8",
            "Close onboarding sprint",
            "Document release notes and share internally.",
            priority="low",
            labels=["docs"],
        ),
    },
}

BOARD_TEMPLATES: dict[str, dict] = {
    "starter": DEFAULT_BOARD,
    "blank": {
        "columns": [
            {"id": "col-backlog", "title": "Backlog", "cardIds": [], "wipLimit": None},
            {"id": "col-discovery", "title": "Discovery", "cardIds": [], "wipLimit": None},
            {"id": "col-progress", "title": "In Progress", "cardIds": [], "wipLimit": None},
            {"id": "col-review", "title": "Review", "cardIds": [], "wipLimit": None},
            {"id": "col-done", "title": "Done", "cardIds": [], "wipLimit": None},
        ],
        "cards": {},
    },
    "sprint": {
        "columns": [
            {
                "id": "col-backlog",
                "title": "Sprint Backlog",
                "cardIds": ["card-1", "card-2"],
                "wipLimit": None,
            },
            {
                "id": "col-discovery",
                "title": "Ready",
                "cardIds": ["card-3"],
                "wipLimit": None,
            },
            {
                "id": "col-progress",
                "title": "In Progress",
                "cardIds": [],
                "wipLimit": 4,
            },
            {
                "id": "col-review",
                "title": "Code Review",
                "cardIds": [],
                "wipLimit": 3,
            },
            {
                "id": "col-done",
                "title": "Done",
                "cardIds": [],
                "wipLimit": None,
            },
        ],
        "cards": {
            "card-1": _card(
                "card-1",
                "Define sprint goal and capacity",
                "Confirm team availability and lock high-priority stories.",
                priority="high",
                labels=["sprint"],
            ),
            "card-2": _card(
                "card-2",
                "Implement core feature deliverables",
                "Break stories into shippable pull requests with unit tests.",
                priority="urgent",
                labels=["engineering"],
            ),
            "card-3": _card(
                "card-3",
                "Prepare sprint demo and release notes",
                "Verify staging build and summarize outcomes for stakeholders.",
                priority="medium",
                labels=["release"],
            ),
        },
    },
    "bug_tracker": {
        "columns": [
            {
                "id": "col-backlog",
                "title": "Reported",
                "cardIds": ["card-1", "card-2"],
                "wipLimit": None,
            },
            {
                "id": "col-discovery",
                "title": "Triaged",
                "cardIds": ["card-3"],
                "wipLimit": None,
            },
            {
                "id": "col-progress",
                "title": "Fixing",
                "cardIds": [],
                "wipLimit": 3,
            },
            {
                "id": "col-review",
                "title": "QA Verification",
                "cardIds": [],
                "wipLimit": 3,
            },
            {
                "id": "col-done",
                "title": "Resolved",
                "cardIds": [],
                "wipLimit": None,
            },
        ],
        "cards": {
            "card-1": _card(
                "card-1",
                "Investigate intermittent timeout on export",
                "Capture reproduction steps and check request payload size.",
                priority="urgent",
                labels=["bug", "backend"],
            ),
            "card-2": _card(
                "card-2",
                "Fix mobile header wrapping on narrow viewports",
                "Adjust flex spacing below 375px width.",
                priority="medium",
                labels=["bug", "ui"],
            ),
            "card-3": _card(
                "card-3",
                "Add regression test for session expiration redirect",
                "Ensure expired cookies return cleanly to sign-in.",
                priority="high",
                labels=["qa", "auth"],
            ),
        },
    },
    "roadmap": {
        "columns": [
            {
                "id": "col-backlog",
                "title": "Ideas",
                "cardIds": ["card-1"],
                "wipLimit": None,
            },
            {
                "id": "col-discovery",
                "title": "Discovery",
                "cardIds": ["card-2"],
                "wipLimit": None,
            },
            {
                "id": "col-progress",
                "title": "Building",
                "cardIds": ["card-3"],
                "wipLimit": 3,
            },
            {
                "id": "col-review",
                "title": "Beta",
                "cardIds": [],
                "wipLimit": None,
            },
            {
                "id": "col-done",
                "title": "Launched",
                "cardIds": [],
                "wipLimit": None,
            },
        ],
        "cards": {
            "card-1": _card(
                "card-1",
                "Public API & webhook notifications",
                "Scope external integration requirements with design partners.",
                priority="medium",
                labels=["q4", "platform"],
            ),
            "card-2": _card(
                "card-2",
                "Portfolio reporting across workspaces",
                "Interview team leads on cross-project milestone tracking.",
                priority="high",
                labels=["q3", "analytics"],
            ),
            "card-3": _card(
                "card-3",
                "Multi-board workspace collaboration",
                "Deliver board templates, sharing permissions, and activity logs.",
                priority="urgent",
                labels=["q3", "core"],
            ),
        },
    },
}


def get_db_path() -> Path:
    return Path(os.getenv("DB_PATH", DEFAULT_DB_PATH))


def now() -> str:
    return datetime.now(UTC).isoformat()


def today_iso() -> str:
    return datetime.now(UTC).date().isoformat()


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
    parts = stored.split("$")
    if len(parts) != 3 or parts[0] != "scrypt":
        return False
    _, salt_hex, digest_hex = parts
    digest = hashlib.scrypt(
        password.encode(), salt=bytes.fromhex(salt_hex), n=2**14, r=8, p=1
    )
    return hmac.compare_digest(digest, bytes.fromhex(digest_hex))


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _table_columns(conn: sqlite3.Connection, table: str) -> set[str]:
    rows = conn.execute(f"PRAGMA table_info({table})").fetchall()
    return {row["name"] for row in rows}


def _normalize_board_data(raw_data: dict) -> dict:
    data = copy.deepcopy(raw_data)
    for col in data.get("columns", []):
        col.setdefault("wipLimit", None)
    for card in data.get("cards", {}).values():
        card.setdefault("priority", "medium")
        card.setdefault("due_date", None)
        card.setdefault("assignee", None)
        card.setdefault("labels", [])
        card.setdefault("subtasks", [])
        card.setdefault("comments", [])
    return data


def _migrate_if_needed(conn: sqlite3.Connection) -> None:
    user_cols = _table_columns(conn, "users")
    if user_cols:
        with conn:
            if "display_name" not in user_cols:
                conn.execute(
                    "ALTER TABLE users ADD COLUMN display_name TEXT NOT NULL DEFAULT ''"
                )
            if "email" not in user_cols:
                conn.execute(
                    "ALTER TABLE users ADD COLUMN email TEXT NOT NULL DEFAULT ''"
                )
            if "role" not in user_cols:
                conn.execute(
                    "ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'member'"
                )
                first_user = conn.execute(
                    "SELECT id FROM users ORDER BY id ASC LIMIT 1"
                ).fetchone()
                if first_user is not None:
                    conn.execute(
                        "UPDATE users SET role = 'admin' WHERE id = ?",
                        (first_user["id"],),
                    )
            if "is_active" not in user_cols:
                conn.execute(
                    "ALTER TABLE users ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1"
                )
            conn.execute(
                "UPDATE users SET display_name = username WHERE display_name = ''"
            )

    board_cols = _table_columns(conn, "boards")
    if board_cols and "owner_id" not in board_cols:
        with conn:
            conn.execute(
                """
                CREATE TABLE boards_migrated (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    name TEXT NOT NULL,
                    description TEXT NOT NULL DEFAULT '',
                    archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
                    data TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )
            old_rows = conn.execute(
                "SELECT id, user_id, data, updated_at FROM boards"
            ).fetchall()
            for row in old_rows:
                normalized = _normalize_board_data(json.loads(row["data"]))
                conn.execute(
                    "INSERT INTO boards_migrated "
                    "(id, owner_id, name, description, archived, data, created_at, updated_at) "
                    "VALUES (?, ?, ?, ?, 0, ?, ?, ?)",
                    (
                        row["id"],
                        row["user_id"],
                        "Product Launch",
                        "Primary project workspace",
                        json.dumps(normalized),
                        row["updated_at"],
                        row["updated_at"],
                    ),
                )
            conn.execute("DROP TABLE boards")
            conn.execute("ALTER TABLE boards_migrated RENAME TO boards")
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_boards_owner_id ON boards(owner_id)"
            )

    session_cols = _table_columns(conn, "sessions")
    if session_cols and "token_hash" not in session_cols:
        with conn:
            conn.execute("DROP TABLE sessions")


def log_activity(
    conn: sqlite3.Connection,
    board_id: int,
    user_id: int | None,
    username: str,
    action: str,
    details: str = "",
) -> None:
    conn.execute(
        "INSERT INTO board_activity (board_id, user_id, username, action, details, created_at) "
        "VALUES (?, ?, ?, ?, ?, ?)",
        (board_id, user_id, username, action, details, now()),
    )
    conn.execute(
        "DELETE FROM board_activity WHERE board_id = ? AND id NOT IN ("
        "  SELECT id FROM board_activity WHERE board_id = ? ORDER BY id DESC LIMIT ?"
        ")",
        (board_id, board_id, MAX_ACTIVITY_PER_BOARD),
    )


def list_board_activity(
    conn: sqlite3.Connection, board_id: int, limit: int = 40
) -> list[dict]:
    rows = conn.execute(
        "SELECT id, board_id, user_id, username, action, details, created_at "
        "FROM board_activity WHERE board_id = ? ORDER BY id DESC LIMIT ?",
        (board_id, limit),
    ).fetchall()
    return [dict(row) for row in rows]


def format_user(row: sqlite3.Row) -> dict:
    return {
        "id": row["id"],
        "username": row["username"],
        "display_name": row["display_name"] or row["username"],
        "email": row["email"] or "",
        "role": row["role"],
        "is_active": bool(row["is_active"]),
        "created_at": row["created_at"],
    }


def get_user_by_id(conn: sqlite3.Connection, user_id: int) -> dict | None:
    row = conn.execute(
        "SELECT id, username, display_name, email, role, is_active, created_at "
        "FROM users WHERE id = ?",
        (user_id,),
    ).fetchone()
    return format_user(row) if row is not None else None


def get_user_by_username(conn: sqlite3.Connection, username: str) -> sqlite3.Row | None:
    return conn.execute(
        "SELECT id, username, password_hash, display_name, email, role, is_active, created_at "
        "FROM users WHERE username = ? COLLATE NOCASE",
        (username.strip(),),
    ).fetchone()


def create_board(
    conn: sqlite3.Connection,
    owner_id: int,
    name: str = "Product Launch",
    description: str = "",
    template: str = "starter",
    data: dict | None = None,
    actor_username: str | None = None,
) -> int:
    board_data = copy.deepcopy(
        data if data is not None else BOARD_TEMPLATES.get(template, DEFAULT_BOARD)
    )
    board_data = _normalize_board_data(board_data)
    timestamp = now()
    if actor_username is None:
        owner = get_user_by_id(conn, owner_id)
        actor_username = owner["username"] if owner else "system"
    with conn:
        cursor = conn.execute(
            "INSERT INTO boards (owner_id, name, description, archived, data, created_at, updated_at) "
            "VALUES (?, ?, ?, 0, ?, ?, ?)",
            (
                owner_id,
                name.strip(),
                description.strip(),
                json.dumps(board_data),
                timestamp,
                timestamp,
            ),
        )
        board_id = int(cursor.lastrowid)
        log_activity(
            conn,
            board_id,
            owner_id,
            actor_username,
            "board_created",
            f'Created board "{name.strip()}"',
        )
    return board_id


def create_user(
    conn: sqlite3.Connection,
    username: str,
    password: str,
    *,
    display_name: str = "",
    email: str = "",
    role: str = "member",
    is_active: bool = True,
    seed_board: bool = True,
) -> int:
    clean_username = username.strip()
    clean_display = display_name.strip() or clean_username
    clean_email = email.strip()
    timestamp = now()
    board_payload = json.dumps(_normalize_board_data(DEFAULT_BOARD))
    with conn:
        cursor = conn.execute(
            "INSERT INTO users (username, password_hash, display_name, email, role, is_active, created_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?)",
            (
                clean_username,
                hash_password(password),
                clean_display,
                clean_email,
                role,
                1 if is_active else 0,
                timestamp,
            ),
        )
        user_id = int(cursor.lastrowid)
        if seed_board:
            board_cursor = conn.execute(
                "INSERT INTO boards (owner_id, name, description, archived, data, created_at, updated_at) "
                "VALUES (?, ?, ?, 0, ?, ?, ?)",
                (
                    user_id,
                    "Product Launch",
                    "Primary project workspace",
                    board_payload,
                    timestamp,
                    timestamp,
                ),
            )
            log_activity(
                conn,
                int(board_cursor.lastrowid),
                user_id,
                clean_username,
                "board_created",
                'Created board "Product Launch"',
            )
    return user_id


def init_db(db_path: Path) -> None:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = connect(db_path)
    try:
        conn.execute("PRAGMA journal_mode = WAL")
        _migrate_if_needed(conn)
        conn.executescript(SCHEMA)
        if conn.execute("SELECT 1 FROM users LIMIT 1").fetchone() is None:
            create_user(
                conn,
                "user",
                "password",
                display_name="Default Admin",
                role="admin",
            )
    finally:
        conn.close()


def authenticate_credentials(
    conn: sqlite3.Connection, username: str, password: str
) -> tuple[sqlite3.Row | None, str | None]:
    """Return (user_row, error_code). error_code is 'inactive' if deactivated."""
    user = get_user_by_username(conn, username)
    if user is None:
        hash_password(password)
        return None, "invalid"
    if not check_password(password, user["password_hash"]):
        return None, "invalid"
    if not user["is_active"]:
        return None, "inactive"
    return user, None


def verify_login(
    conn: sqlite3.Connection, username: str, password: str
) -> sqlite3.Row | None:
    user, _ = authenticate_credentials(conn, username, password)
    return user


def _session_cutoff() -> str:
    return (datetime.now(UTC) - timedelta(days=SESSION_TTL_DAYS)).isoformat()


def create_session(conn: sqlite3.Connection, user_id: int) -> str:
    token = secrets.token_urlsafe(32)
    token_hash = _hash_token(token)
    with conn:
        conn.execute("DELETE FROM sessions WHERE created_at < ?", (_session_cutoff(),))
        conn.execute(
            "INSERT INTO sessions (token_hash, user_id, created_at) VALUES (?, ?, ?)",
            (token_hash, user_id, now()),
        )
    return token


def get_session_user(conn: sqlite3.Connection, token: str) -> sqlite3.Row | None:
    token_hash = _hash_token(token)
    row = conn.execute(
        "SELECT users.id, users.username, users.display_name, users.email, "
        "users.role, users.is_active, users.created_at, "
        "sessions.created_at AS session_created_at "
        "FROM sessions "
        "JOIN users ON users.id = sessions.user_id "
        "WHERE sessions.token_hash = ?",
        (token_hash,),
    ).fetchone()
    if row is None:
        return None
    if not row["is_active"]:
        delete_session(conn, token)
        return None
    if datetime.fromisoformat(row["session_created_at"]) < datetime.now(
        UTC
    ) - timedelta(days=SESSION_TTL_DAYS):
        delete_session(conn, token)
        return None
    return row


def delete_session(conn: sqlite3.Connection, token: str) -> None:
    with conn:
        conn.execute(
            "DELETE FROM sessions WHERE token_hash = ?", (_hash_token(token),)
        )


def delete_user_sessions(
    conn: sqlite3.Connection, user_id: int, except_token: str | None = None
) -> None:
    with conn:
        if except_token:
            conn.execute(
                "DELETE FROM sessions WHERE user_id = ? AND token_hash != ?",
                (user_id, _hash_token(except_token)),
            )
        else:
            conn.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))


def list_users_admin(conn: sqlite3.Connection) -> list[dict]:
    rows = conn.execute(
        """
        SELECT u.id, u.username, u.display_name, u.email, u.role, u.is_active, u.created_at,
               COUNT(b.id) AS board_count
        FROM users u
        LEFT JOIN boards b ON b.owner_id = u.id
        GROUP BY u.id
        ORDER BY u.id ASC
        """
    ).fetchall()
    result = []
    for row in rows:
        entry = format_user(row)
        entry["board_count"] = row["board_count"]
        result.append(entry)
    return result


def list_active_users_directory(conn: sqlite3.Connection) -> list[dict]:
    rows = conn.execute(
        "SELECT id, username, display_name FROM users WHERE is_active = 1 ORDER BY username ASC"
    ).fetchall()
    return [
        {
            "id": row["id"],
            "username": row["username"],
            "display_name": row["display_name"] or row["username"],
        }
        for row in rows
    ]


def count_active_admins(conn: sqlite3.Connection, exclude_user_id: int | None = None) -> int:
    if exclude_user_id is not None:
        row = conn.execute(
            "SELECT COUNT(*) FROM users WHERE role = 'admin' AND is_active = 1 AND id != ?",
            (exclude_user_id,),
        ).fetchone()
    else:
        row = conn.execute(
            "SELECT COUNT(*) FROM users WHERE role = 'admin' AND is_active = 1"
        ).fetchone()
    return int(row[0])


def update_user_profile(
    conn: sqlite3.Connection,
    user_id: int,
    *,
    display_name: str | None = None,
    email: str | None = None,
) -> dict | None:
    current = get_user_by_id(conn, user_id)
    if current is None:
        return None
    next_display = (
        (display_name.strip() or current["username"])
        if display_name is not None
        else current["display_name"]
    )
    next_email = email.strip() if email is not None else current["email"]
    with conn:
        conn.execute(
            "UPDATE users SET display_name = ?, email = ? WHERE id = ?",
            (next_display, next_email, user_id),
        )
    return get_user_by_id(conn, user_id)


def change_user_password(
    conn: sqlite3.Connection,
    user_id: int,
    new_password: str,
    keep_token: str | None = None,
) -> None:
    with conn:
        conn.execute(
            "UPDATE users SET password_hash = ? WHERE id = ?",
            (hash_password(new_password), user_id),
        )
    delete_user_sessions(conn, user_id, except_token=keep_token)


def admin_update_user(
    conn: sqlite3.Connection,
    target_user_id: int,
    *,
    display_name: str | None = None,
    email: str | None = None,
    role: str | None = None,
    is_active: bool | None = None,
    password: str | None = None,
    keep_session_token: str | None = None,
) -> dict | None:
    current = get_user_by_id(conn, target_user_id)
    if current is None:
        return None
    next_display = (
        (display_name.strip() or current["username"])
        if display_name is not None
        else current["display_name"]
    )
    next_email = email.strip() if email is not None else current["email"]
    next_role = role if role is not None else current["role"]
    next_active = is_active if is_active is not None else current["is_active"]

    with conn:
        conn.execute(
            "UPDATE users SET display_name = ?, email = ?, role = ?, is_active = ? WHERE id = ?",
            (
                next_display,
                next_email,
                next_role,
                1 if next_active else 0,
                target_user_id,
            ),
        )
        if password is not None:
            conn.execute(
                "UPDATE users SET password_hash = ? WHERE id = ?",
                (hash_password(password), target_user_id),
            )
    if not next_active:
        delete_user_sessions(conn, target_user_id)
    elif password is not None:
        delete_user_sessions(conn, target_user_id, except_token=keep_session_token)
    return get_user_by_id(conn, target_user_id)


def admin_delete_user(conn: sqlite3.Connection, target_user_id: int) -> bool:
    with conn:
        cursor = conn.execute("DELETE FROM users WHERE id = ?", (target_user_id,))
    return cursor.rowcount == 1


def _summarize_board_cards(data: dict) -> tuple[int, int, int]:
    cards: dict = data.get("cards", {})
    columns: list[dict] = data.get("columns", [])
    done_ids: set[str] = set()
    for col in columns:
        if col.get("id") == "col-done":
            done_ids = set(col.get("cardIds", []))
            break
    today = today_iso()
    overdue = 0
    for card_id, card in cards.items():
        due = card.get("due_date")
        if due and card_id not in done_ids and due < today:
            overdue += 1
    return len(cards), len(done_ids), overdue


def get_board_access(
    conn: sqlite3.Connection, board_id: int, user_id: int
) -> str | None:
    board = conn.execute(
        "SELECT owner_id FROM boards WHERE id = ?", (board_id,)
    ).fetchone()
    if board is None:
        return None
    if board["owner_id"] == user_id:
        return "owner"
    member = conn.execute(
        "SELECT role FROM board_members WHERE board_id = ? AND user_id = ?",
        (board_id, user_id),
    ).fetchone()
    return member["role"] if member is not None else None


def list_boards(
    conn: sqlite3.Connection, user_id: int, include_archived: bool = False
) -> list[dict]:
    archive_clause = "" if include_archived else "AND b.archived = 0"
    rows = conn.execute(
        f"""
        SELECT b.id, b.owner_id, u.username AS owner_username, b.name, b.description,
               b.archived, b.data, b.created_at, b.updated_at,
               CASE WHEN b.owner_id = ? THEN 'owner' ELSE bm.role END AS access_role,
               (SELECT COUNT(*) FROM board_members m WHERE m.board_id = b.id) AS collaborator_count
        FROM boards b
        JOIN users u ON u.id = b.owner_id
        LEFT JOIN board_members bm ON bm.board_id = b.id AND bm.user_id = ?
        WHERE (b.owner_id = ? OR bm.user_id IS NOT NULL)
        {archive_clause}
        ORDER BY b.archived ASC, b.id ASC
        """,
        (user_id, user_id, user_id),
    ).fetchall()

    boards = []
    for row in rows:
        data = _normalize_board_data(json.loads(row["data"]))
        card_count, done_count, overdue_count = _summarize_board_cards(data)
        boards.append(
            {
                "id": row["id"],
                "name": row["name"],
                "description": row["description"],
                "archived": bool(row["archived"]),
                "owner_id": row["owner_id"],
                "owner_username": row["owner_username"],
                "access_role": row["access_role"],
                "member_count": int(row["collaborator_count"]) + 1,
                "card_count": card_count,
                "done_count": done_count,
                "overdue_count": overdue_count,
                "created_at": row["created_at"],
                "updated_at": row["updated_at"],
            }
        )
    return boards


def list_board_members(conn: sqlite3.Connection, board_id: int) -> list[dict]:
    board = conn.execute(
        "SELECT b.owner_id, u.username, u.display_name, b.created_at "
        "FROM boards b JOIN users u ON u.id = b.owner_id WHERE b.id = ?",
        (board_id,),
    ).fetchone()
    if board is None:
        return []
    members = [
        {
            "user_id": board["owner_id"],
            "username": board["username"],
            "display_name": board["display_name"] or board["username"],
            "role": "owner",
            "created_at": board["created_at"],
        }
    ]
    rows = conn.execute(
        "SELECT bm.user_id, u.username, u.display_name, bm.role, bm.created_at "
        "FROM board_members bm JOIN users u ON u.id = bm.user_id "
        "WHERE bm.board_id = ? ORDER BY u.username ASC",
        (board_id,),
    ).fetchall()
    for row in rows:
        members.append(
            {
                "user_id": row["user_id"],
                "username": row["username"],
                "display_name": row["display_name"] or row["username"],
                "role": row["role"],
                "created_at": row["created_at"],
            }
        )
    return members


def get_board_detail(
    conn: sqlite3.Connection, board_id: int, user_id: int
) -> dict | None:
    access_role = get_board_access(conn, board_id, user_id)
    if access_role is None:
        return None
    row = conn.execute(
        "SELECT b.id, b.owner_id, u.username AS owner_username, b.name, b.description, "
        "b.archived, b.data, b.created_at, b.updated_at "
        "FROM boards b JOIN users u ON u.id = b.owner_id WHERE b.id = ?",
        (board_id,),
    ).fetchone()
    if row is None:
        return None
    data = _normalize_board_data(json.loads(row["data"]))
    return {
        "id": row["id"],
        "name": row["name"],
        "description": row["description"],
        "archived": bool(row["archived"]),
        "owner_id": row["owner_id"],
        "owner_username": row["owner_username"],
        "access_role": access_role,
        "members": list_board_members(conn, board_id),
        "data": data,
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def get_board_record_by_id(
    conn: sqlite3.Connection, board_id: int
) -> tuple[dict, str] | None:
    row = conn.execute(
        "SELECT data, updated_at FROM boards WHERE id = ?", (board_id,)
    ).fetchone()
    if row is None:
        return None
    return _normalize_board_data(json.loads(row["data"])), row["updated_at"]


def save_board_by_id(
    conn: sqlite3.Connection,
    board_id: int,
    board: dict,
    expected_updated_at: str | None = None,
    *,
    actor_user_id: int | None = None,
    actor_username: str | None = None,
    activity_action: str | None = None,
    activity_details: str = "",
) -> bool:
    normalized = _normalize_board_data(board)
    timestamp = now()
    with conn:
        if expected_updated_at is not None:
            cursor = conn.execute(
                "UPDATE boards SET data = ?, updated_at = ? "
                "WHERE id = ? AND updated_at = ?",
                (json.dumps(normalized), timestamp, board_id, expected_updated_at),
            )
        else:
            cursor = conn.execute(
                "UPDATE boards SET data = ?, updated_at = ? WHERE id = ?",
                (json.dumps(normalized), timestamp, board_id),
            )
        saved = cursor.rowcount == 1
        if saved and activity_action and actor_username:
            log_activity(
                conn,
                board_id,
                actor_user_id,
                actor_username,
                activity_action,
                activity_details,
            )
    return saved


def update_board_metadata(
    conn: sqlite3.Connection,
    board_id: int,
    *,
    name: str | None = None,
    description: str | None = None,
    archived: bool | None = None,
    actor_user_id: int | None = None,
    actor_username: str | None = None,
) -> bool:
    row = conn.execute(
        "SELECT name, description, archived FROM boards WHERE id = ?", (board_id,)
    ).fetchone()
    if row is None:
        return False
    next_name = name.strip() if name is not None else row["name"]
    next_desc = description.strip() if description is not None else row["description"]
    next_archived = (1 if archived else 0) if archived is not None else row["archived"]
    with conn:
        conn.execute(
            "UPDATE boards SET name = ?, description = ?, archived = ?, updated_at = ? WHERE id = ?",
            (next_name, next_desc, next_archived, now(), board_id),
        )
        if actor_username:
            changes = []
            if next_name != row["name"]:
                changes.append(f'renamed to "{next_name}"')
            if next_archived != row["archived"]:
                changes.append("archived" if next_archived else "restored")
            if next_desc != row["description"] and not changes:
                changes.append("updated description")
            if changes:
                log_activity(
                    conn,
                    board_id,
                    actor_user_id,
                    actor_username,
                    "metadata_updated",
                    ", ".join(changes),
                )
    return True


def duplicate_board(
    conn: sqlite3.Connection,
    source_board_id: int,
    new_owner_id: int,
    actor_username: str,
    new_name: str | None = None,
) -> int | None:
    row = conn.execute(
        "SELECT name, description, data FROM boards WHERE id = ?", (source_board_id,)
    ).fetchone()
    if row is None:
        return None
    target_name = (new_name.strip() if new_name and new_name.strip() else f"{row['name']} (Copy)")[
        :100
    ]
    data = json.loads(row["data"])
    return create_board(
        conn,
        owner_id=new_owner_id,
        name=target_name,
        description=row["description"],
        data=data,
        actor_username=actor_username,
    )


def delete_board_by_id(conn: sqlite3.Connection, board_id: int) -> bool:
    with conn:
        cursor = conn.execute("DELETE FROM boards WHERE id = ?", (board_id,))
    return cursor.rowcount == 1


def upsert_board_member(
    conn: sqlite3.Connection,
    board_id: int,
    member_user_id: int,
    role: str,
    *,
    actor_user_id: int,
    actor_username: str,
    member_username: str,
) -> None:
    with conn:
        conn.execute(
            """
            INSERT INTO board_members (board_id, user_id, role, created_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(board_id, user_id) DO UPDATE SET role = excluded.role
            """,
            (board_id, member_user_id, role, now()),
        )
        log_activity(
            conn,
            board_id,
            actor_user_id,
            actor_username,
            "member_added",
            f"Shared board with {member_username} ({role})",
        )


def remove_board_member(
    conn: sqlite3.Connection,
    board_id: int,
    member_user_id: int,
    *,
    actor_user_id: int,
    actor_username: str,
    member_username: str,
) -> bool:
    with conn:
        cursor = conn.execute(
            "DELETE FROM board_members WHERE board_id = ? AND user_id = ?",
            (board_id, member_user_id),
        )
        removed = cursor.rowcount == 1
        if removed:
            log_activity(
                conn,
                board_id,
                actor_user_id,
                actor_username,
                "member_removed",
                f"Removed {member_username} from board",
            )
    return removed


def get_primary_board_id(conn: sqlite3.Connection, user_id: int) -> int:
    row = conn.execute(
        "SELECT id FROM boards WHERE owner_id = ? ORDER BY archived ASC, id ASC LIMIT 1",
        (user_id,),
    ).fetchone()
    if row is not None:
        return int(row["id"])
    shared = conn.execute(
        "SELECT b.id FROM boards b JOIN board_members bm ON bm.board_id = b.id "
        "WHERE bm.user_id = ? ORDER BY b.archived ASC, b.id ASC LIMIT 1",
        (user_id,),
    ).fetchone()
    if shared is not None:
        return int(shared["id"])
    return create_board(conn, user_id, name="Product Launch")


def get_board_record(conn: sqlite3.Connection, user_id: int) -> tuple[dict, str]:
    board_id = get_primary_board_id(conn, user_id)
    record = get_board_record_by_id(conn, board_id)
    if record is None:
        raise LookupError(f"Board {board_id} not found")
    return record


def get_board(conn: sqlite3.Connection, user_id: int) -> dict:
    board, _ = get_board_record(conn, user_id)
    return board


def save_board(
    conn: sqlite3.Connection,
    user_id: int,
    board: dict,
    expected_updated_at: str | None = None,
) -> bool:
    board_id = get_primary_board_id(conn, user_id)
    return save_board_by_id(
        conn, board_id, board, expected_updated_at=expected_updated_at
    )
