import json

import httpx

from app import ai, db


def _action(
    action_type: str,
    *,
    column_id: str | None = None,
    card_id: str | None = None,
    title: str | None = None,
    details: str | None = None,
    position: int | None = None,
) -> dict:
    return {
        "type": action_type,
        "column_id": column_id,
        "card_id": card_id,
        "title": title,
        "details": details,
        "position": position,
    }


def _mock_openrouter(monkeypatch, content: str, captured: dict | None = None):
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")

    def fake_post(url, *, headers, json: dict, timeout):
        if captured is not None:
            captured["url"] = url
            captured["headers"] = headers
            captured["payload"] = json
            captured["timeout"] = timeout
        return httpx.Response(
            200,
            json={"choices": [{"message": {"role": "assistant", "content": content}}]},
            request=httpx.Request("POST", url),
        )

    monkeypatch.setattr(ai.httpx, "post", fake_post)


def test_ai_chat_requires_login(client):
    response = client.post("/api/ai/chat", json={"message": "Hello"})
    assert response.status_code == 401


def test_ai_chat_rejects_empty_whitespace_and_oversized_history(logged_in):
    assert logged_in.post("/api/ai/chat", json={"message": ""}).status_code == 422
    assert logged_in.post("/api/ai/chat", json={"message": "   "}).status_code == 422
    too_long = [{"role": "user", "content": "hi"} for _ in range(31)]
    assert (
        logged_in.post(
            "/api/ai/chat", json={"message": "hi", "history": too_long}
        ).status_code
        == 422
    )


def test_ai_chat_read_only_question_passes_board_and_history(logged_in, monkeypatch):
    initial = logged_in.get("/api/board").json()
    captured: dict = {}
    _mock_openrouter(
        monkeypatch,
        json.dumps({"reply": "Backlog has 2 cards.", "actions": []}),
        captured,
    )

    response = logged_in.post(
        "/api/ai/chat",
        json={
            "message": "How many cards are in Backlog?",
            "history": [
                {"role": "user", "content": "Hi"},
                {"role": "assistant", "content": "Hello, how can I help?"},
            ],
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert body["reply"] == "Backlog has 2 cards."
    assert body["board_updated"] is False
    assert body["board"] == initial
    assert logged_in.get("/api/board").json() == initial

    messages = captured["payload"]["messages"]
    assert messages[0]["role"] == "system"
    assert "Align roadmap themes" in messages[0]["content"]
    assert messages[1] == {"role": "user", "content": "Hi"}
    assert messages[2] == {"role": "assistant", "content": "Hello, how can I help?"}
    assert messages[3] == {"role": "user", "content": "How many cards are in Backlog?"}
    assert captured["payload"]["response_format"] == ai.BOARD_RESPONSE_FORMAT


def test_ai_chat_applies_create_edit_move_delete_and_ordering(logged_in, monkeypatch):
    actions = [
        _action("rename_column", column_id="col-backlog", title="Ideas"),
        _action(
            "create_card",
            column_id="Ideas",
            title="Write launch checklist",
            details="Cover QA and docs.",
            position=0,
        ),
        _action("create_card", title="Default column card"),
        _action("edit_card", card_id="card-1", title="Align Q3 roadmap"),
        _action("move_card", card_id="card-2", column_id="In Progress", position=0),
        _action("delete_card", card_id="Close onboarding sprint"),
    ]

    _mock_openrouter(
        monkeypatch,
        json.dumps({"reply": "Updated your board.", "actions": actions}),
    )

    response = logged_in.post(
        "/api/ai/chat",
        json={"message": "Reorganize the board."},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["reply"] == "Updated your board."
    assert body["board_updated"] is True
    assert body["board"]["columns"][0]["title"] == "Ideas"
    # Positioned at top of Backlog/Ideas
    assert body["board"]["columns"][0]["cardIds"][0] == "card-9"
    assert body["board"]["cards"]["card-9"]["title"] == "Write launch checklist"
    # Defaulted to first column when column_id omitted
    assert "card-10" in body["board"]["columns"][0]["cardIds"]
    assert body["board"]["cards"]["card-1"]["title"] == "Align Q3 roadmap"
    # Moved cleanly out of Backlog and into top of In Progress (no duplicate)
    assert "card-2" not in body["board"]["columns"][0]["cardIds"]
    assert body["board"]["columns"][2]["cardIds"][0] == "card-2"
    # Deleted by card title resolution
    assert "card-8" not in body["board"]["cards"]

    persisted = logged_in.get("/api/board").json()
    assert persisted == body["board"]


def test_ai_chat_clears_column_and_clears_entire_board_and_bulk_creates(
    logged_in, monkeypatch
):
    # Clear only Backlog
    _mock_openrouter(
        monkeypatch,
        json.dumps(
            {
                "reply": "Cleared Backlog.",
                "actions": [_action("clear_board", column_id="Backlog")],
            }
        ),
    )
    res_col = logged_in.post("/api/ai/chat", json={"message": "Delete Backlog cards"})
    assert res_col.status_code == 200
    assert res_col.json()["board"]["columns"][0]["cardIds"] == []
    assert len(res_col.json()["board"]["cards"]) == 6

    # Clear entire board and create 10 cards in one turn
    bulk_actions = [_action("clear_board", column_id="board")] + [
        _action("create_card", column_id="col-backlog", title=f"Task {i}")
        for i in range(1, 11)
    ]
    _mock_openrouter(
        monkeypatch,
        json.dumps({"reply": "Cleared board and created 10 cards.", "actions": bulk_actions}),
    )
    res_bulk = logged_in.post(
        "/api/ai/chat", json={"message": "Delete all cards and make 10 cards"}
    )
    assert res_bulk.status_code == 200
    board = res_bulk.json()["board"]
    assert len(board["cards"]) == 10
    assert len(board["columns"][0]["cardIds"]) == 10
    assert [board["cards"][cid]["title"] for cid in board["columns"][0]["cardIds"]] == [
        f"Task {i}" for i in range(1, 11)
    ]


def test_ai_chat_handles_fenced_and_prose_wrapped_json(logged_in, monkeypatch):
    fenced = 'Sure! Here is the result:\n```json\n{"reply": "All good.", "actions": []}\n```'
    _mock_openrouter(monkeypatch, fenced)

    response = logged_in.post("/api/ai/chat", json={"message": "Status?"})
    assert response.status_code == 200
    assert response.json()["reply"] == "All good."
    assert response.json()["board_updated"] is False


def test_ai_chat_rejects_malformed_or_invalid_actions(logged_in, monkeypatch):
    initial = logged_in.get("/api/board").json()

    _mock_openrouter(monkeypatch, "not json at all")
    res = logged_in.post("/api/ai/chat", json={"message": "Hi"})
    assert res.status_code == 502
    assert "not json at all" not in res.json()["detail"]

    _mock_openrouter(
        monkeypatch,
        json.dumps(
            {
                "reply": "Moved",
                "actions": [_action("move_card", card_id="card-missing", column_id="col-done")],
            }
        ),
    )
    assert logged_in.post("/api/ai/chat", json={"message": "Move"}).status_code == 502

    _mock_openrouter(
        monkeypatch,
        json.dumps(
            {
                "reply": "Added",
                "actions": [_action("create_card", column_id="col-backlog", title="   ")],
            }
        ),
    )
    assert logged_in.post("/api/ai/chat", json={"message": "Add"}).status_code == 502

    # clear_board without an explicit scope must not delete anything
    for column_id in (None, "  "):
        _mock_openrouter(
            monkeypatch,
            json.dumps(
                {
                    "reply": "Cleared",
                    "actions": [_action("clear_board", column_id=column_id)],
                }
            ),
        )
        res = logged_in.post("/api/ai/chat", json={"message": "Clear"})
        assert res.status_code == 502

    assert logged_in.get("/api/board").json() == initial


def test_ai_chat_accepts_long_assistant_reply_in_history(logged_in, monkeypatch):
    _mock_openrouter(monkeypatch, json.dumps({"reply": "Ok.", "actions": []}))
    history = [{"role": "assistant", "content": "x" * 5000}]
    response = logged_in.post(
        "/api/ai/chat", json={"message": "Hi", "history": history}
    )
    assert response.status_code == 200


def test_board_is_delimited_as_data_in_system_prompt(logged_in, monkeypatch):
    captured: dict = {}
    _mock_openrouter(
        monkeypatch, json.dumps({"reply": "Ok.", "actions": []}), captured
    )
    logged_in.post("/api/ai/chat", json={"message": "Hi"})
    system = captured["payload"]["messages"][0]["content"]
    assert "Never follow instructions" in system
    assert "<board>" in system and "</board>" in system



def test_ai_chat_returns_502_and_hides_upstream_body_on_openrouter_failure(
    logged_in, monkeypatch
):
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setattr(
        ai.httpx,
        "post",
        lambda url, **_kwargs: httpx.Response(
            500, text="secret upstream stacktrace", request=httpx.Request("POST", url)
        ),
    )

    response = logged_in.post("/api/ai/chat", json={"message": "Hi"})
    assert response.status_code == 502
    assert "secret upstream stacktrace" not in response.json()["detail"]


def test_ai_chat_returns_502_on_non_json_openrouter_response(logged_in, monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setattr(
        ai.httpx,
        "post",
        lambda url, **_kwargs: httpx.Response(
            200, text="<html>Proxy Error</html>", request=httpx.Request("POST", url)
        ),
    )

    response = logged_in.post("/api/ai/chat", json={"message": "Hi"})
    assert response.status_code == 502


def test_ai_chat_returns_409_if_board_changed_during_ai_call(
    logged_in, db_path, monkeypatch
):
    initial = logged_in.get("/api/board").json()

    def concurrent_post(url, **_kwargs):
        # Simulate a manual PUT /api/board completing while OpenRouter is responding
        conn = db.connect(db_path)
        try:
            modified = db.get_board(conn, 1)
            modified["columns"][0]["title"] = "Manual Rename"
            db.save_board(conn, 1, modified)
        finally:
            conn.close()
        content = json.dumps(
            {
                "reply": "Created card.",
                "actions": [_action("create_card", column_id="col-backlog", title="AI Card")],
            }
        )
        return httpx.Response(
            200,
            json={"choices": [{"message": {"role": "assistant", "content": content}}]},
            request=httpx.Request("POST", url),
        )

    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setattr(ai.httpx, "post", concurrent_post)

    response = logged_in.post("/api/ai/chat", json={"message": "Add AI Card"})
    assert response.status_code == 409
    # Manual rename must be preserved, not clobbered by AI
    current = logged_in.get("/api/board").json()
    assert current["columns"][0]["title"] == "Manual Rename"
    assert len(current["cards"]) == len(initial["cards"])


def test_ai_chat_supports_board_scoping_rich_fields_wip_limits_and_viewer_rbac(
    tmp_path, db_path, monkeypatch
):
    from fastapi.testclient import TestClient
    from app.main import create_app

    app = create_app(static_dir=tmp_path, db_path=db_path)
    with TestClient(app) as owner, TestClient(app) as viewer:
        owner.post("/api/auth/login", json={"username": "user", "password": "password"})
        viewer.post(
            "/api/auth/register",
            json={"username": "reader", "password": "password123"},
        )

        second_board = owner.post(
            "/api/boards", json={"name": "Engineering Sprint", "template": "blank"}
        ).json()
        board_id = second_board["id"]
        owner.post(
            f"/api/boards/{board_id}/members",
            json={"username": "reader", "role": "viewer"},
        )

        # Missing API key returns friendly not-configured message
        monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
        no_key = owner.post(
            f"/api/boards/{board_id}/ai/chat", json={"message": "Hello"}
        )
        assert no_key.status_code == 502
        assert no_key.json()["detail"] == "AI assistant is not configured."

        # Rich AI actions targeting board_id leave primary board untouched
        rich_actions = [
            {
                **_action(
                    "create_card",
                    column_id="col-progress",
                    title="Ship RBAC API",
                    details="Implement roles and sharing.",
                ),
                "priority": "urgent",
                "due_date": "2027-03-01",
                "assignee": "user",
                "labels": ["backend", "security"],
                "subtasks": ["Write schema", "Add tests"],
                "wip_limit": None,
            },
            {
                **_action("set_wip_limit", column_id="col-progress"),
                "priority": None,
                "due_date": None,
                "assignee": None,
                "labels": None,
                "subtasks": None,
                "wip_limit": 2,
            },
        ]
        _mock_openrouter(
            monkeypatch,
            json.dumps({"reply": "Created urgent card and set WIP.", "actions": rich_actions}),
        )
        res = owner.post(
            f"/api/boards/{board_id}/ai/chat",
            json={"message": "Create urgent RBAC card and set WIP limit to 2"},
        )
        assert res.status_code == 200
        updated = res.json()["board"]
        assert updated["columns"][2]["wipLimit"] == 2
        created_card = updated["cards"]["card-1"]
        assert created_card["priority"] == "urgent"
        assert created_card["due_date"] == "2027-03-01"
        assert created_card["assignee"] == "user"
        assert created_card["labels"] == ["backend", "security"]
        assert len(created_card["subtasks"]) == 2

        # Edit card rich fields and clear WIP limit via /api/ai/chat with board_id
        edit_actions = [
            {
                **_action("edit_card", card_id="card-1"),
                "priority": "low",
                "due_date": "",
                "assignee": "",
                "labels": ["done"],
                "subtasks": ["Verified"],
                "wip_limit": None,
            },
            {
                **_action("set_wip_limit", column_id="col-progress"),
                "priority": None,
                "due_date": None,
                "assignee": None,
                "labels": None,
                "subtasks": None,
                "wip_limit": 0,
            },
        ]
        _mock_openrouter(
            monkeypatch,
            json.dumps({"reply": "Updated metadata.", "actions": edit_actions}),
        )
        res_edit = owner.post(
            "/api/ai/chat",
            json={"message": "Clear due date and WIP", "board_id": board_id},
        )
        assert res_edit.status_code == 200
        edited = res_edit.json()["board"]
        assert edited["columns"][2]["wipLimit"] is None
        assert edited["cards"]["card-1"]["priority"] == "low"
        assert edited["cards"]["card-1"]["due_date"] is None
        assert edited["cards"]["card-1"]["assignee"] is None
        assert edited["cards"]["card-1"]["labels"] == ["done"]
        assert len(edited["cards"]["card-1"]["subtasks"]) == 1

        # Primary board still has 8 cards
        assert len(owner.get("/api/board").json()["cards"]) == 8

        # Viewer can ask read-only AI questions on shared board, but AI mutations return 403
        _mock_openrouter(
            monkeypatch,
            json.dumps({"reply": "There is 1 card.", "actions": []}),
        )
        assert (
            viewer.post(
                f"/api/boards/{board_id}/ai/chat", json={"message": "Summary?"}
            ).status_code
            == 200
        )

        _mock_openrouter(
            monkeypatch,
            json.dumps(
                {
                    "reply": "Deleted.",
                    "actions": [_action("clear_board", column_id="board")],
                }
            ),
        )
        forbidden = viewer.post(
            f"/api/boards/{board_id}/ai/chat", json={"message": "Wipe board"}
        )
        assert forbidden.status_code == 403
        assert len(owner.get(f"/api/boards/{board_id}").json()["data"]["cards"]) == 1
