from fastapi.testclient import TestClient

from app.main import create_app


def test_self_service_profile_and_password_change(tmp_path, db_path):
    app = create_app(static_dir=tmp_path, db_path=db_path)
    with TestClient(app) as client_a, TestClient(app) as client_b:
        # Register member
        reg = client_a.post(
            "/api/auth/register",
            json={"username": "dana", "password": "initial123"},
        )
        assert reg.status_code == 201
        assert reg.json()["display_name"] == "dana"
        assert reg.json()["role"] == "member"

        # Second session for dana
        assert (
            client_b.post(
                "/api/auth/login",
                json={"username": "dana", "password": "initial123"},
            ).status_code
            == 200
        )

        # Update own profile
        updated = client_a.patch(
            "/api/users/me",
            json={"display_name": "Dana Scully", "email": "dana@example.org"},
        )
        assert updated.status_code == 200
        assert updated.json()["display_name"] == "Dana Scully"
        assert updated.json()["email"] == "dana@example.org"
        assert client_a.get("/api/users/me").json()["display_name"] == "Dana Scully"

        # Reject wrong current password
        bad_pw = client_a.post(
            "/api/users/me/password",
            json={"current_password": "wrong", "new_password": "updated456"},
        )
        assert bad_pw.status_code == 400

        # Change password revokes client_b session while keeping client_a signed in
        ok_pw = client_a.post(
            "/api/users/me/password",
            json={"current_password": "initial123", "new_password": "updated456"},
        )
        assert ok_pw.status_code == 200
        assert client_a.get("/api/auth/me").status_code == 200
        assert client_b.get("/api/auth/me").status_code == 401

        # Old password no longer works; new password works
        assert (
            client_b.post(
                "/api/auth/login",
                json={"username": "dana", "password": "initial123"},
            ).status_code
            == 401
        )
        assert (
            client_b.post(
                "/api/auth/login",
                json={"username": "dana", "password": "updated456"},
            ).status_code
            == 200
        )


def test_non_admin_cannot_access_admin_user_endpoints(client):
    client.post(
        "/api/auth/register",
        json={"username": "member1", "password": "password123"},
    )
    assert client.get("/api/users").status_code == 403
    assert (
        client.post(
            "/api/users",
            json={"username": "other", "password": "password123"},
        ).status_code
        == 403
    )
    assert client.patch("/api/users/1", json={"display_name": "Hacked"}).status_code == 403
    assert client.delete("/api/users/1").status_code == 403


def test_admin_user_management_lifecycle_and_safeguards(tmp_path, db_path):
    app = create_app(static_dir=tmp_path, db_path=db_path)
    with TestClient(app) as admin_client, TestClient(app) as member_client:
        admin_login = admin_client.post(
            "/api/auth/login", json={"username": "user", "password": "password"}
        )
        assert admin_login.status_code == 200
        admin_id = admin_login.json()["id"]

        # Admin cannot delete, deactivate, or demote themselves
        assert admin_client.delete(f"/api/users/{admin_id}").status_code == 400
        assert (
            admin_client.patch(
                f"/api/users/{admin_id}", json={"is_active": False}
            ).status_code
            == 400
        )
        assert (
            admin_client.patch(
                f"/api/users/{admin_id}", json={"role": "member"}
            ).status_code
            == 400
        )

        # Admin creates a new member and a second admin
        create_member = admin_client.post(
            "/api/users",
            json={
                "username": "sam",
                "password": "sam_password",
                "display_name": "Sam Carter",
                "email": "sam@example.com",
                "role": "member",
            },
        )
        assert create_member.status_code == 201
        sam_id = create_member.json()["id"]
        assert create_member.json()["board_count"] == 1

        # Duplicate username returns 409
        assert (
            admin_client.post(
                "/api/users",
                json={"username": "SAM", "password": "sam_password"},
            ).status_code
            == 409
        )

        # Sam logs in and appears in directory
        assert (
            member_client.post(
                "/api/auth/login",
                json={"username": "sam", "password": "sam_password"},
            ).status_code
            == 200
        )
        directory = [u["username"] for u in member_client.get("/api/users/directory").json()]
        assert "sam" in directory and "user" in directory

        # Admin deactivates Sam -> Sam's active session is immediately invalidated & login blocked with 403
        deactivated = admin_client.patch(
            f"/api/users/{sam_id}", json={"is_active": False}
        )
        assert deactivated.status_code == 200
        assert deactivated.json()["is_active"] is False
        assert member_client.get("/api/auth/me").status_code == 401

        blocked_login = member_client.post(
            "/api/auth/login",
            json={"username": "sam", "password": "sam_password"},
        )
        assert blocked_login.status_code == 403
        assert "deactivated" in blocked_login.json()["detail"].lower()

        # Inactive Sam is excluded from active directory
        directory_after = [
            u["username"] for u in admin_client.get("/api/users/directory").json()
        ]
        assert "sam" not in directory_after

        # Admin reactivates Sam, promotes to admin, and resets password
        reactivated = admin_client.patch(
            f"/api/users/{sam_id}",
            json={"is_active": True, "role": "admin", "password": "new_sam_password"},
        )
        assert reactivated.status_code == 200
        assert reactivated.json()["role"] == "admin"

        assert (
            member_client.post(
                "/api/auth/login",
                json={"username": "sam", "password": "new_sam_password"},
            ).status_code
            == 200
        )

        # Since there are now 2 active admins, Sam can demote or admin_client can demote Sam back to member
        demoted = admin_client.patch(
            f"/api/users/{sam_id}", json={"role": "member"}
        )
        assert demoted.status_code == 200
        assert demoted.json()["role"] == "member"

        # List all users shows both accounts
        users_list = admin_client.get("/api/users").json()
        assert len(users_list) == 2

        # Admin can reset their own password without invalidating their active session
        self_reset = admin_client.patch(
            f"/api/users/{admin_id}", json={"password": "admin_new_pw"}
        )
        assert self_reset.status_code == 200
        assert admin_client.get("/api/auth/me").status_code == 200
        # Restore default password for remaining checks
        assert (
            admin_client.patch(
                f"/api/users/{admin_id}", json={"password": "password"}
            ).status_code
            == 200
        )

        # Delete Sam and verify 404 for unknown user IDs
        assert admin_client.delete(f"/api/users/{sam_id}").status_code == 200
        assert admin_client.delete(f"/api/users/{sam_id}").status_code == 404
        assert (
            admin_client.patch(
                f"/api/users/{sam_id}", json={"display_name": "Ghost"}
            ).status_code
            == 404
        )
