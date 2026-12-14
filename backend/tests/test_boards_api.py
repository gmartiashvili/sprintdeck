from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient

from app.main import create_app


def test_multiple_boards_templates_duplication_archiving_and_metrics(logged_in):
    initial_boards = logged_in.get("/api/boards").json()
    assert len(initial_boards) == 1
    primary_id = initial_boards[0]["id"]
    assert initial_boards[0]["name"] == "Product Launch"
    assert initial_boards[0]["access_role"] == "owner"
    assert initial_boards[0]["card_count"] == 8
    assert initial_boards[0]["done_count"] == 2

    # Create boards across different templates
    for name, template, expected_cards in (
        ("Empty Workspace", "blank", 0),
        ("Sprint 24", "sprint", 3),
        ("Bug Triage", "bug_tracker", 3),
        ("2027 Roadmap", "roadmap", 3),
    ):
        res = logged_in.post(
            "/api/boards",
            json={
                "name": name,
                "description": f"Board for {name}",
                "template": template,
            },
        )
        assert res.status_code == 201
        detail = res.json()
        assert detail["name"] == name
        assert len(detail["data"]["columns"]) == 5
        assert len(detail["data"]["cards"]) == expected_cards

    all_boards = logged_in.get("/api/boards").json()
    assert len(all_boards) == 5

    # Add an overdue card to Sprint 24 and verify overdue_count summary metric
    sprint_board = next(b for b in all_boards if b["name"] == "Sprint 24")
    sprint_detail = logged_in.get(f"/api/boards/{sprint_board['id']}").json()
    yesterday = (datetime.now(UTC).date() - timedelta(days=2)).isoformat()
    sprint_data = sprint_detail["data"]
    sprint_data["cards"]["card-1"]["due_date"] = yesterday
    assert (
        logged_in.put(f"/api/boards/{sprint_board['id']}", json=sprint_data).status_code
        == 200
    )

    refreshed_summary = next(
        b
        for b in logged_in.get("/api/boards").json()
        if b["id"] == sprint_board["id"]
    )
    assert refreshed_summary["overdue_count"] == 1

    # Duplicate Sprint 24 and verify deep isolation
    dup = logged_in.post(
        f"/api/boards/{sprint_board['id']}/duplicate",
        json={"name": "Sprint 25"},
    )
    assert dup.status_code == 201
    dup_id = dup.json()["id"]
    assert dup.json()["name"] == "Sprint 25"
    assert dup.json()["data"]["cards"]["card-1"]["due_date"] == yesterday

    # Archive Sprint 24: hidden by default, visible with include_archived=true
    archived = logged_in.patch(
        f"/api/boards/{sprint_board['id']}",
        json={"archived": True, "description": "Completed sprint"},
    )
    assert archived.status_code == 200
    assert archived.json()["archived"] is True

    active_ids = [b["id"] for b in logged_in.get("/api/boards").json()]
    assert sprint_board["id"] not in active_ids
    with_archived_ids = [
        b["id"] for b in logged_in.get("/api/boards?include_archived=true").json()
    ]
    assert sprint_board["id"] in with_archived_ids

    # Delete duplicated board
    assert logged_in.delete(f"/api/boards/{dup_id}").status_code == 200
    assert logged_in.get(f"/api/boards/{dup_id}").status_code == 404

    # Primary board stayed untouched
    primary_detail = logged_in.get(f"/api/boards/{primary_id}").json()
    assert len(primary_detail["data"]["cards"]) == 8


def test_board_sharing_collaboration_permissions_and_activity_log(tmp_path, db_path):
    app = create_app(static_dir=tmp_path, db_path=db_path)
    with (
        TestClient(app) as owner_client,
        TestClient(app) as editor_client,
        TestClient(app) as viewer_client,
        TestClient(app) as outsider_client,
    ):
        owner_client.post(
            "/api/auth/login", json={"username": "user", "password": "password"}
        )
        alice_id = editor_client.post(
            "/api/auth/register",
            json={"username": "alice", "password": "password123"},
        ).json()["id"]
        bob_id = viewer_client.post(
            "/api/auth/register",
            json={"username": "bob", "password": "password123"},
        ).json()["id"]
        outsider_client.post(
            "/api/auth/register",
            json={"username": "eve", "password": "password123"},
        )

        board = owner_client.post(
            "/api/boards",
            json={"name": "Shared Platform", "template": "sprint"},
        ).json()
        board_id = board["id"]

        # Owner cannot share with themselves or unknown user
        assert (
            owner_client.post(
                f"/api/boards/{board_id}/members",
                json={"username": "user", "role": "editor"},
            ).status_code
            == 400
        )
        assert (
            owner_client.post(
                f"/api/boards/{board_id}/members",
                json={"username": "nobody", "role": "editor"},
            ).status_code
            == 404
        )
        assert (
            owner_client.delete(f"/api/boards/{board_id}/members/1").status_code == 400
        )

        # Share with alice (editor) and bob (viewer)
        members_res = owner_client.post(
            f"/api/boards/{board_id}/members",
            json={"username": "alice", "role": "editor"},
        )
        assert members_res.status_code == 200
        members_res = owner_client.post(
            f"/api/boards/{board_id}/members",
            json={"username": "bob", "role": "viewer"},
        )
        assert members_res.status_code == 200
        assert len(members_res.json()) == 3

        # Outsider gets 404 on every board endpoint
        assert outsider_client.get(f"/api/boards/{board_id}").status_code == 404
        assert (
            outsider_client.put(
                f"/api/boards/{board_id}", json=board["data"]
            ).status_code
            == 404
        )
        assert outsider_client.get(f"/api/boards/{board_id}/activity").status_code == 404

        # Editor can see board in list, edit cards, and update title, but cannot archive, delete, or manage members
        alice_boards = editor_client.get("/api/boards").json()
        shared_entry = next(b for b in alice_boards if b["id"] == board_id)
        assert shared_entry["access_role"] == "editor"
        assert shared_entry["member_count"] == 3

        edited_data = board["data"]
        edited_data["cards"]["card-1"]["title"] = "Edited by Alice"
        assert (
            editor_client.put(
                f"/api/boards/{board_id}", json=edited_data
            ).status_code
            == 200
        )
        assert (
            editor_client.patch(
                f"/api/boards/{board_id}", json={"name": "Shared Platform v2"}
            ).status_code
            == 200
        )
        assert (
            editor_client.patch(
                f"/api/boards/{board_id}", json={"archived": True}
            ).status_code
            == 403
        )
        assert editor_client.delete(f"/api/boards/{board_id}").status_code == 403
        assert (
            editor_client.post(
                f"/api/boards/{board_id}/members",
                json={"username": "eve", "role": "viewer"},
            ).status_code
            == 403
        )
        # Editor cannot remove bob
        assert (
            editor_client.delete(
                f"/api/boards/{board_id}/members/{bob_id}"
            ).status_code
            == 403
        )

        # Viewer can read board, read activity, and duplicate to own workspace, but cannot modify
        viewer_detail = viewer_client.get(f"/api/boards/{board_id}")
        assert viewer_detail.status_code == 200
        assert viewer_detail.json()["access_role"] == "viewer"
        assert (
            viewer_detail.json()["data"]["cards"]["card-1"]["title"]
            == "Edited by Alice"
        )
        assert (
            viewer_client.put(
                f"/api/boards/{board_id}", json=edited_data
            ).status_code
            == 403
        )
        assert (
            viewer_client.patch(
                f"/api/boards/{board_id}", json={"name": "Viewer Rename"}
            ).status_code
            == 403
        )
        assert viewer_client.delete(f"/api/boards/{board_id}").status_code == 403

        viewer_copy = viewer_client.post(f"/api/boards/{board_id}/duplicate")
        assert viewer_copy.status_code == 201
        assert viewer_copy.json()["access_role"] == "owner"

        # Activity feed contains creation, sharing, and edits
        activity = viewer_client.get(f"/api/boards/{board_id}/activity")
        assert activity.status_code == 200
        actions = [entry["action"] for entry in activity.json()]
        assert "board_created" in actions
        assert "member_added" in actions
        assert "board_updated" in actions
        assert "metadata_updated" in actions

        # Viewer leaves shared board voluntarily; owner removes editor
        leave_res = viewer_client.delete(f"/api/boards/{board_id}/members/{bob_id}")
        assert leave_res.status_code == 200
        assert viewer_client.get(f"/api/boards/{board_id}").status_code == 404

        remove_alice = owner_client.delete(
            f"/api/boards/{board_id}/members/{alice_id}"
        )
        assert remove_alice.status_code == 200
        assert len(remove_alice.json()) == 1
        # Removing again returns 404
        assert (
            owner_client.delete(
                f"/api/boards/{board_id}/members/{alice_id}"
            ).status_code
            == 404
        )


def test_board_route_404_edge_cases(logged_in):
    sample_board = logged_in.get("/api/board").json()
    assert logged_in.patch("/api/boards/9999", json={"name": "Nope"}).status_code == 404
    assert logged_in.put("/api/boards/9999", json=sample_board).status_code == 404
    assert logged_in.post("/api/boards/9999/duplicate").status_code == 404
    assert logged_in.delete("/api/boards/9999").status_code == 404
    assert (
        logged_in.post(
            "/api/boards/9999/members", json={"username": "user", "role": "editor"}
        ).status_code
        == 404
    )
    assert logged_in.delete("/api/boards/9999/members/2").status_code == 404
    assert (
        logged_in.post("/api/boards/9999/ai/chat", json={"message": "Hi"}).status_code
        == 404
    )
