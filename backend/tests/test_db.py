from datetime import UTC, datetime, timedelta

from app import db


def test_init_creates_missing_database_and_seeds_user(db_path):
    assert not db_path.exists()
    db.init_db(db_path)
    assert db_path.is_file()

    conn = db.connect(db_path)
    journal_mode = conn.execute("PRAGMA journal_mode").fetchone()[0]
    assert journal_mode.lower() == "wal"

    users = conn.execute("SELECT username, password_hash FROM users").fetchall()
    assert [user["username"] for user in users] == ["user"]
    assert users[0]["password_hash"] != "password"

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


def test_verify_login(db_path):
    db.init_db(db_path)
    conn = db.connect(db_path)
    assert db.verify_login(conn, "user", "password") is not None
    assert db.verify_login(conn, "user", "wrong") is None
    assert db.verify_login(conn, "nobody", "password") is None
    conn.close()


def test_same_password_gets_different_hashes():
    assert db.hash_password("password") != db.hash_password("password")


def test_expired_session_is_rejected_and_removed(db_path):
    db.init_db(db_path)
    conn = db.connect(db_path)
    token = db.create_session(conn, 1)
    expired = (datetime.now(UTC) - timedelta(days=db.SESSION_TTL_DAYS + 1)).isoformat()
    with conn:
        conn.execute(
            "UPDATE sessions SET created_at = ? WHERE token = ?", (expired, token)
        )

    assert db.get_session_user(conn, token) is None
    assert (
        conn.execute("SELECT 1 FROM sessions WHERE token = ?", (token,)).fetchone()
        is None
    )
    conn.close()


def test_save_board_respects_expected_updated_at(db_path):
    db.init_db(db_path)
    conn = db.connect(db_path)
    board, updated_at = db.get_board_record(conn, 1)
    board["columns"][0]["title"] = "Updated"
    assert db.save_board(conn, 1, board, expected_updated_at=updated_at) is True
    assert db.save_board(conn, 1, board, expected_updated_at=updated_at) is False
    conn.close()
