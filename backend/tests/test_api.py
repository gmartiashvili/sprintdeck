import copy

from fastapi.testclient import TestClient

from app import db
from app.main import create_app


def test_protected_routes_require_login(client):
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/board").status_code == 401
    assert client.put("/api/board", json={}).status_code == 401
    assert client.get("/api/boards").status_code == 401
    assert client.get("/api/users").status_code == 401
    assert client.get("/api/users/directory").status_code == 401


def test_login_rejects_bad_credentials(client):
    response = client.post(
        "/api/auth/login", json={"username": "user", "password": "nope"}
    )
    assert response.status_code == 401
    assert "session" not in response.cookies
    assert client.get("/api/auth/me").status_code == 401


def test_login_sets_http_only_cookie_trims_username_and_me_works(client):
    response = client.post(
        "/api/auth/login", json={"username": "  USER  ", "password": "password"}
    )
    assert response.status_code == 200
    body = response.json()
    assert body["username"] == "user"
    assert body["role"] == "admin"
    assert body["is_active"] is True
    assert "httponly" in response.headers["set-cookie"].lower()

    me = client.get("/api/auth/me").json()
    assert me["username"] == "user"
    assert me["role"] == "admin"


def test_logout_ends_session(logged_in):
    assert logged_in.post("/api/auth/logout").status_code == 200
    assert logged_in.get("/api/auth/me").status_code == 401
    assert logged_in.get("/api/board").status_code == 401


def test_get_board_returns_default(logged_in):
    board = logged_in.get("/api/board").json()
    assert [column["title"] for column in board["columns"]] == [
        "Backlog",
        "Discovery",
        "In Progress",
        "Review",
        "Done",
    ]
    assert len(board["cards"]) == 8


def test_put_board_saves_changes_including_rich_card_fields(logged_in):
    board = logged_in.get("/api/board").json()
    board["columns"][0]["title"] = "Ideas"
    board["columns"][0]["wipLimit"] = 5
    moved = board["columns"][0]["cardIds"].pop(0)
    board["columns"][4]["cardIds"].append(moved)
    board["cards"]["card-2"]["details"] = "Edited details"
    board["cards"]["card-2"]["priority"] = "urgent"
    board["cards"]["card-2"]["due_date"] = "2027-02-15"
    board["cards"]["card-2"]["assignee"] = "user"
    board["cards"]["card-2"]["labels"] = ["urgent", "customer", "URGENT"]
    board["cards"]["card-2"]["subtasks"] = [
        {"id": "s-1", "title": "Export tag counts", "completed": True}
    ]
    board["cards"]["card-2"]["comments"] = [
        {
            "id": "c-1",
            "author": "user",
            "text": "Reviewed with support lead.",
            "created_at": "2026-12-14T10:00:00Z",
        }
    ]

    response = logged_in.put("/api/board", json=board)
    assert response.status_code == 200
    saved = logged_in.get("/api/board").json()
    # Case-insensitive duplicate label "URGENT" was deduplicated cleanly
    assert saved["cards"]["card-2"]["labels"] == ["urgent", "customer"]
    assert saved["cards"]["card-2"]["priority"] == "urgent"
    assert saved["cards"]["card-2"]["due_date"] == "2027-02-15"
    assert saved["cards"]["card-2"]["assignee"] == "user"
    assert saved["columns"][0]["wipLimit"] == 5


def test_board_persists_across_app_restart(tmp_path, db_path):
    board = None
    with TestClient(create_app(static_dir=tmp_path, db_path=db_path)) as first:
        first.post("/api/auth/login", json={"username": "user", "password": "password"})
        board = first.get("/api/board").json()
        board["columns"][1]["title"] = "Saved title"
        assert first.put("/api/board", json=board).status_code == 200

    with TestClient(create_app(static_dir=tmp_path, db_path=db_path)) as second:
        second.post("/api/auth/login", json={"username": "user", "password": "password"})
        assert second.get("/api/board").json() == board


def test_put_board_rejects_invalid_payloads(logged_in):
    good = logged_in.get("/api/board").json()

    four_columns = copy.deepcopy(good)
    four_columns["columns"].pop()

    unknown_card = copy.deepcopy(good)
    unknown_card["columns"][0]["cardIds"].append("card-missing")

    duplicated_card = copy.deepcopy(good)
    duplicated_card["columns"][1]["cardIds"].append("card-1")

    orphan_card = copy.deepcopy(good)
    orphan_card["columns"][0]["cardIds"].remove("card-1")

    mismatched_key = copy.deepcopy(good)
    mismatched_key["cards"]["card-1"]["id"] = "card-other"

    empty_title = copy.deepcopy(good)
    empty_title["cards"]["card-1"]["title"] = ""

    renamed_column_id = copy.deepcopy(good)
    renamed_column_id["columns"][0]["id"] = "col-custom"

    reordered_columns = copy.deepcopy(good)
    reordered_columns["columns"][0], reordered_columns["columns"][1] = (
        reordered_columns["columns"][1],
        reordered_columns["columns"][0],
    )

    empty_column_title = copy.deepcopy(good)
    empty_column_title["columns"][0]["title"] = "   "

    whitespace_card_title = copy.deepcopy(good)
    whitespace_card_title["cards"]["card-1"]["title"] = "   "

    invalid_due_date = copy.deepcopy(good)
    invalid_due_date["cards"]["card-1"]["due_date"] = "not-a-date"

    invalid_wip = copy.deepcopy(good)
    invalid_wip["columns"][0]["wipLimit"] = 0

    invalid_priority = copy.deepcopy(good)
    invalid_priority["cards"]["card-1"]["priority"] = "critical"

    for bad in (
        four_columns,
        unknown_card,
        duplicated_card,
        orphan_card,
        mismatched_key,
        empty_title,
        renamed_column_id,
        reordered_columns,
        empty_column_title,
        whitespace_card_title,
        invalid_due_date,
        invalid_wip,
        invalid_priority,
        {"columns": []},
    ):
        assert logged_in.put("/api/board", json=bad).status_code == 422

    assert logged_in.get("/api/board").json() == good


def test_register_creates_user_session_and_isolated_board(client):
    response = client.post(
        "/api/auth/register",
        json={
            "username": "  bob  ",
            "password": "secret123",
            "display_name": "Bob Builder",
            "email": "bob@example.com",
        },
    )
    assert response.status_code == 201
    body = response.json()
    assert body["username"] == "bob"
    assert body["display_name"] == "Bob Builder"
    assert body["email"] == "bob@example.com"
    assert body["role"] == "member"
    cookie_header = response.headers["set-cookie"].lower()
    assert "httponly" in cookie_header
    assert "max-age=" in cookie_header
    assert client.get("/api/auth/me").json()["username"] == "bob"

    board = client.get("/api/board").json()
    assert len(board["columns"]) == 5
    board["columns"][0]["title"] = "Bob Backlog"
    assert client.put("/api/board", json=board).status_code == 200

    # Duplicate username (including different case) is rejected with 409
    dup = client.post(
        "/api/auth/register", json={"username": "BOB", "password": "otherpassword"}
    )
    assert dup.status_code == 409

    # Invalid username/password/email rejected with 422
    assert (
        client.post(
            "/api/auth/register", json={"username": "a", "password": "secret"}
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/auth/register", json={"username": "charlie", "password": "123"}
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/auth/register",
            json={"username": "charlie", "password": "secret", "email": "bad-email"},
        ).status_code
        == 422
    )

    # Seeded user's board remains untouched
    client.post("/api/auth/logout")
    client.post("/api/auth/login", json={"username": "user", "password": "password"})
    assert client.get("/api/board").json()["columns"][0]["title"] == "Backlog"


def test_each_user_has_their_own_board(client, db_path):
    conn = db.connect(db_path)
    db.create_user(conn, "alice", "secret")
    conn.close()

    client.post("/api/auth/login", json={"username": "user", "password": "password"})
    board = client.get("/api/board").json()
    board["columns"][0]["title"] = "User only"
    client.put("/api/board", json=board)
    client.post("/api/auth/logout")

    client.post("/api/auth/login", json={"username": "alice", "password": "secret"})
    assert client.get("/api/auth/me").json()["username"] == "alice"
    assert client.get("/api/board").json()["columns"][0]["title"] == "Backlog"
