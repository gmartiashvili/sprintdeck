import json
import sqlite3
from datetime import UTC, datetime, timedelta

from app import db


def test_init_creates_missing_database_and_seeds_admin_user(db_path):
    assert not db_path.exists()
    db.init_db(db_path)
    assert db_path.is_file()

    conn = db.connect(db_path)
    journal_mode = conn.execute("PRAGMA journal_mode").fetchone()[0]
    assert journal_mode.lower() == "wal"

    users = conn.execute(
        "SELECT username, password_hash, display_name, role, is_active FROM users"
    ).fetchall()
    assert [user["username"] for user in users] == ["user"]
    assert users[0]["password_hash"] != "password"
    assert users[0]["display_name"] == "Default Admin"
    assert users[0]["role"] == "admin"
    assert users[0]["is_active"] == 1

    board = db.get_board(conn, 1)
    assert len(board["columns"]) == 5
    assert len(board["cards"]) == 8
    conn.close()


def test_init_twice_does_not_duplicate_seed(db_path):
    db.init_db(db_path)
    db.init_db(db_path)
    conn = db.connect(db_path)
    assert conn.execute("SELECT COUNT(*) FROM users").fetchone()[0] == 1
    assert conn.execute("SELECT COUNT(*) FROM boards").fetchone()[0] == 1
    conn.close()


def test_verify_login_and_inactive_check(db_path):
    db.init_db(db_path)
    conn = db.connect(db_path)
    assert db.verify_login(conn, "user", "password") is not None
    assert db.verify_login(conn, "USER", "password") is not None
    assert db.verify_login(conn, "user", "wrong") is None
    assert db.verify_login(conn, "nobody", "password") is None
    assert db.check_password("password", "invalid-format") is False

    inactive_id = db.create_user(conn, "inactive_user", "secret123", is_active=False)
    assert inactive_id > 1
    user, err = db.authenticate_credentials(conn, "inactive_user", "secret123")
    assert user is None
    assert err == "inactive"
    conn.close()


def test_same_password_gets_different_hashes():
    assert db.hash_password("password") != db.hash_password("password")


def test_session_tokens_are_hashed_and_expired_sessions_removed(db_path):
    db.init_db(db_path)
    conn = db.connect(db_path)
    token = db.create_session(conn, 1)

    # Raw token is never stored in SQLite
    raw_match = conn.execute(
        "SELECT 1 FROM sessions WHERE token_hash = ?", (token,)
    ).fetchone()
    assert raw_match is None
    assert db.get_session_user(conn, token) is not None

    expired = (datetime.now(UTC) - timedelta(days=db.SESSION_TTL_DAYS + 1)).isoformat()
    with conn:
        conn.execute("UPDATE sessions SET created_at = ?", (expired,))

    assert db.get_session_user(conn, token) is None
    assert conn.execute("SELECT COUNT(*) FROM sessions").fetchone()[0] == 0
    conn.close()


def test_save_board_respects_expected_updated_at(db_path):
    db.init_db(db_path)
    conn = db.connect(db_path)
    board, updated_at = db.get_board_record(conn, 1)
    board["columns"][0]["title"] = "Updated"
    assert db.save_board(conn, 1, board, expected_updated_at=updated_at) is True
    assert db.save_board(conn, 1, board, expected_updated_at=updated_at) is False
    conn.close()


def test_migrates_legacy_single_board_database_cleanly(tmp_path):
    legacy_db = tmp_path / "legacy.db"
    raw_conn = sqlite3.connect(legacy_db)
    raw_conn.executescript(
        """
        CREATE TABLE users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
        CREATE TABLE boards (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
            data TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE sessions (
            token TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            created_at TEXT NOT NULL
        );
        """
    )
    legacy_board = {
        "columns": [
            {"id": "col-backlog", "title": "Legacy Backlog", "cardIds": ["card-1"]},
            {"id": "col-discovery", "title": "Discovery", "cardIds": []},
            {"id": "col-progress", "title": "In Progress", "cardIds": []},
            {"id": "col-review", "title": "Review", "cardIds": []},
            {"id": "col-done", "title": "Done", "cardIds": []},
        ],
        "cards": {
            "card-1": {
                "id": "card-1",
                "title": "Legacy task",
                "details": "From MVP schema",
            }
        },
    }
    ts = db.now()
    with raw_conn:
        raw_conn.execute(
            "INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)",
            ("legacy_admin", db.hash_password("secret"), ts),
        )
        raw_conn.execute(
            "INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)",
            ("legacy_member", db.hash_password("secret"), ts),
        )
        raw_conn.execute(
            "INSERT INTO boards (user_id, data, updated_at) VALUES (?, ?, ?)",
            (1, json.dumps(legacy_board), ts),
        )
        raw_conn.execute(
            "INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)",
            ("old-plaintext-token", 1, ts),
        )
    raw_conn.close()

    # Running init_db should migrate users, boards, and sessions seamlessly
    db.init_db(legacy_db)
    conn = db.connect(legacy_db)
    admin_user = db.get_user_by_id(conn, 1)
    member_user = db.get_user_by_id(conn, 2)
    assert admin_user is not None and admin_user["role"] == "admin"
    assert admin_user["display_name"] == "legacy_admin"
    assert member_user is not None and member_user["role"] == "member"

    # Legacy board data is preserved and enriched with default fields, and user can create a 2nd board
    boards = db.list_boards(conn, 1)
    assert len(boards) == 1
    detail = db.get_board_detail(conn, boards[0]["id"], 1)
    assert detail is not None
    assert detail["data"]["columns"][0]["title"] == "Legacy Backlog"
    assert detail["data"]["cards"]["card-1"]["priority"] == "medium"

    second_board_id = db.create_board(conn, 1, name="Second Board", template="blank")
    assert second_board_id > boards[0]["id"]
    assert len(db.list_boards(conn, 1)) == 2
    conn.close()


def test_activity_log_prunes_beyond_limit_and_primary_board_autocreates(db_path):
    db.init_db(db_path)
    conn = db.connect(db_path)
    board_id = db.get_primary_board_id(conn, 1)

    with conn:
        for idx in range(db.MAX_ACTIVITY_PER_BOARD + 15):
            db.log_activity(conn, board_id, 1, "user", "test_event", f"entry-{idx}")

    entries = db.list_board_activity(conn, board_id, limit=200)
    assert len(entries) == db.MAX_ACTIVITY_PER_BOARD
    assert entries[0]["details"] == f"entry-{db.MAX_ACTIVITY_PER_BOARD + 14}"

    # If a user deletes all boards, get_primary_board_id recreates a starter board
    db.delete_board_by_id(conn, board_id)
    assert db.list_boards(conn, 1) == []
    recreated_id = db.get_primary_board_id(conn, 1)
    assert recreated_id != board_id
    assert len(db.list_boards(conn, 1)) == 1
    conn.close()
