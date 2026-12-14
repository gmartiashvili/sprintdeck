import logging
import os
import sqlite3
from collections.abc import Iterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.staticfiles import StaticFiles

from app import ai, db
from app.models import (
    AddBoardMemberRequest,
    AdminCreateUserRequest,
    AdminUpdateUserRequest,
    AdminUserResponse,
    AIChatRequest,
    AIChatResponse,
    Board,
    BoardActivityResponse,
    BoardDetailResponse,
    BoardMemberResponse,
    BoardSummaryResponse,
    ChangePasswordRequest,
    CreateBoardRequest,
    DirectoryUserResponse,
    DuplicateBoardRequest,
    LoginRequest,
    RegisterRequest,
    UpdateBoardMetadataRequest,
    UpdateProfileRequest,
    UserResponse,
)

logger = logging.getLogger(__name__)

BACKEND_DIR = Path(__file__).resolve().parent.parent
DEFAULT_STATIC_DIR = BACKEND_DIR / "static"
FRONTEND_OUT_DIR = BACKEND_DIR.parent / "frontend" / "out"
SESSION_COOKIE = "session"


def resolve_static_dir(static_dir: Path | None = None) -> Path:
    if static_dir is not None:
        return static_dir
    env_dir = os.getenv("STATIC_DIR")
    if env_dir:
        return Path(env_dir)
    if (FRONTEND_OUT_DIR / "index.html").is_file():
        return FRONTEND_OUT_DIR
    return DEFAULT_STATIC_DIR


def create_app(static_dir: Path | None = None, db_path: Path | None = None) -> FastAPI:
    resolved_db = db_path or db.get_db_path()
    cookie_secure = os.getenv("COOKIE_SECURE", "").strip().lower() in ("1", "true", "yes")

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        db.init_db(resolved_db)
        yield

    app = FastAPI(title="SprintDeck", lifespan=lifespan)

    @app.middleware("http")
    async def no_cache_html(request: Request, call_next):
        response = await call_next(request)
        if "text/html" in response.headers.get("content-type", ""):
            response.headers["Cache-Control"] = "no-cache"
        return response

    def get_conn() -> Iterator[sqlite3.Connection]:
        conn = db.connect(resolved_db)
        try:
            yield conn
        finally:
            conn.close()

    Conn = Annotated[sqlite3.Connection, Depends(get_conn)]

    def _authenticate(request: Request, conn: sqlite3.Connection) -> sqlite3.Row:
        token = request.cookies.get(SESSION_COOKIE)
        user = db.get_session_user(conn, token) if token else None
        if user is None:
            raise HTTPException(status_code=401, detail="Not authenticated")
        return user

    def current_user(request: Request, conn: Conn) -> sqlite3.Row:
        return _authenticate(request, conn)

    User = Annotated[sqlite3.Row, Depends(current_user)]

    def require_admin(user: User) -> sqlite3.Row:
        if user["role"] != "admin":
            raise HTTPException(status_code=403, detail="Admin privileges required")
        return user

    AdminUser = Annotated[sqlite3.Row, Depends(require_admin)]

    def set_session_cookie(response: Response, token: str) -> None:
        response.set_cookie(
            SESSION_COOKIE,
            token,
            httponly=True,
            secure=cookie_secure,
            samesite="lax",
            max_age=db.SESSION_MAX_AGE_SECONDS,
        )

    @app.get("/api/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.post("/api/auth/register", status_code=201)
    def register(
        body: RegisterRequest, response: Response, conn: Conn
    ) -> UserResponse:
        has_any_user = conn.execute("SELECT 1 FROM users LIMIT 1").fetchone() is not None
        role = "member" if has_any_user else "admin"
        try:
            user_id = db.create_user(
                conn,
                body.username,
                body.password,
                display_name=body.display_name,
                email=body.email,
                role=role,
            )
        except sqlite3.IntegrityError as exc:
            raise HTTPException(
                status_code=409, detail="Username already taken"
            ) from exc
        token = db.create_session(conn, user_id)
        set_session_cookie(response, token)
        created = db.get_user_by_id(conn, user_id)
        return UserResponse.model_validate(created)

    @app.post("/api/auth/login")
    def login(body: LoginRequest, response: Response, conn: Conn) -> UserResponse:
        user, err = db.authenticate_credentials(conn, body.username, body.password)
        if err == "inactive":
            raise HTTPException(
                status_code=403,
                detail="Account has been deactivated. Contact an administrator.",
            )
        if user is None:
            raise HTTPException(status_code=401, detail="Invalid username or password")
        token = db.create_session(conn, user["id"])
        set_session_cookie(response, token)
        return UserResponse.model_validate(db.format_user(user))

    @app.post("/api/auth/logout")
    def logout(request: Request, response: Response, conn: Conn) -> dict[str, str]:
        token = request.cookies.get(SESSION_COOKIE)
        if token:
            db.delete_session(conn, token)
        response.delete_cookie(SESSION_COOKIE)
        return {"status": "ok"}

    @app.get("/api/auth/me")
    def me(user: User) -> UserResponse:
        return UserResponse.model_validate(db.format_user(user))

    # --- Self-service user profile & directory ---

    @app.get("/api/users/me")
    def get_my_profile(user: User) -> UserResponse:
        return UserResponse.model_validate(db.format_user(user))

    @app.patch("/api/users/me")
    def update_my_profile(
        body: UpdateProfileRequest, user: User, conn: Conn
    ) -> UserResponse:
        updated = db.update_user_profile(
            conn,
            user["id"],
            display_name=body.display_name,
            email=body.email,
        )
        if updated is None:
            raise HTTPException(status_code=404, detail="User not found")
        return UserResponse.model_validate(updated)

    @app.post("/api/users/me/password")
    def change_my_password(
        body: ChangePasswordRequest, request: Request, user: User, conn: Conn
    ) -> dict[str, str]:
        row = db.get_user_by_username(conn, user["username"])
        if row is None or not db.check_password(
            body.current_password, row["password_hash"]
        ):
            raise HTTPException(
                status_code=400, detail="Current password is incorrect"
            )
        db.change_user_password(
            conn,
            user["id"],
            body.new_password,
            keep_token=request.cookies.get(SESSION_COOKIE),
        )
        return {"status": "ok"}

    @app.get("/api/users/directory")
    def list_directory(_user: User, conn: Conn) -> list[DirectoryUserResponse]:
        return [
            DirectoryUserResponse.model_validate(item)
            for item in db.list_active_users_directory(conn)
        ]

    # --- Admin user management ---

    @app.get("/api/users")
    def admin_list_users(_admin: AdminUser, conn: Conn) -> list[AdminUserResponse]:
        return [
            AdminUserResponse.model_validate(item)
            for item in db.list_users_admin(conn)
        ]

    @app.post("/api/users", status_code=201)
    def admin_create_user(
        body: AdminCreateUserRequest, _admin: AdminUser, conn: Conn
    ) -> AdminUserResponse:
        try:
            user_id = db.create_user(
                conn,
                body.username,
                body.password,
                display_name=body.display_name,
                email=body.email,
                role=body.role,
            )
        except sqlite3.IntegrityError as exc:
            raise HTTPException(
                status_code=409, detail="Username already taken"
            ) from exc
        created = db.get_user_by_id(conn, user_id)
        return AdminUserResponse.model_validate({**created, "board_count": 1})

    @app.patch("/api/users/{target_user_id}")
    def admin_update_user_route(
        target_user_id: int,
        body: AdminUpdateUserRequest,
        request: Request,
        admin: AdminUser,
        conn: Conn,
    ) -> AdminUserResponse:
        target = db.get_user_by_id(conn, target_user_id)
        if target is None:
            raise HTTPException(status_code=404, detail="User not found")

        if target_user_id == admin["id"]:
            if body.is_active is False:
                raise HTTPException(
                    status_code=400, detail="Cannot deactivate your own account"
                )
            if body.role == "member":
                raise HTTPException(
                    status_code=400,
                    detail="Cannot remove admin role from your own account",
                )

        removing_admin = (
            target["role"] == "admin"
            and target["is_active"]
            and (body.role == "member" or body.is_active is False)
        )
        if removing_admin and db.count_active_admins(conn, exclude_user_id=target_user_id) == 0:
            raise HTTPException(
                status_code=400, detail="At least one active admin is required"
            )

        keep_token = (
            request.cookies.get(SESSION_COOKIE)
            if target_user_id == admin["id"]
            else None
        )
        updated = db.admin_update_user(
            conn,
            target_user_id,
            display_name=body.display_name,
            email=body.email,
            role=body.role,
            is_active=body.is_active,
            password=body.password,
            keep_session_token=keep_token,
        )
        if updated is None:
            raise HTTPException(status_code=404, detail="User not found")
        board_count = conn.execute(
            "SELECT COUNT(*) FROM boards WHERE owner_id = ?", (target_user_id,)
        ).fetchone()[0]
        return AdminUserResponse.model_validate({**updated, "board_count": board_count})

    @app.delete("/api/users/{target_user_id}")
    def admin_delete_user_route(
        target_user_id: int, admin: AdminUser, conn: Conn
    ) -> dict[str, str]:
        if target_user_id == admin["id"]:
            raise HTTPException(
                status_code=400, detail="Cannot delete your own account"
            )
        target = db.get_user_by_id(conn, target_user_id)
        if target is None:
            raise HTTPException(status_code=404, detail="User not found")
        if (
            target["role"] == "admin"
            and target["is_active"]
            and db.count_active_admins(conn, exclude_user_id=target_user_id) == 0
        ):
            raise HTTPException(
                status_code=400, detail="At least one active admin is required"
            )
        db.admin_delete_user(conn, target_user_id)
        return {"status": "ok"}

    # --- Multiple boards, collaboration & activity ---

    @app.get("/api/boards")
    def get_boards(
        user: User, conn: Conn, include_archived: bool = False
    ) -> list[BoardSummaryResponse]:
        return [
            BoardSummaryResponse.model_validate(item)
            for item in db.list_boards(
                conn, user["id"], include_archived=include_archived
            )
        ]

    @app.post("/api/boards", status_code=201)
    def create_new_board(
        body: CreateBoardRequest, user: User, conn: Conn
    ) -> BoardDetailResponse:
        board_id = db.create_board(
            conn,
            owner_id=user["id"],
            name=body.name,
            description=body.description,
            template=body.template,
            actor_username=user["username"],
        )
        detail = db.get_board_detail(conn, board_id, user["id"])
        return BoardDetailResponse.model_validate(detail)

    @app.get("/api/boards/{board_id}")
    def read_board_by_id(
        board_id: int, user: User, conn: Conn
    ) -> BoardDetailResponse:
        detail = db.get_board_detail(conn, board_id, user["id"])
        if detail is None:
            raise HTTPException(status_code=404, detail="Board not found")
        return BoardDetailResponse.model_validate(detail)

    @app.patch("/api/boards/{board_id}")
    def patch_board_metadata(
        board_id: int, body: UpdateBoardMetadataRequest, user: User, conn: Conn
    ) -> BoardDetailResponse:
        access = db.get_board_access(conn, board_id, user["id"])
        if access is None:
            raise HTTPException(status_code=404, detail="Board not found")
        if access == "viewer":
            raise HTTPException(status_code=403, detail="Viewer access is read-only")
        if body.archived is not None and access != "owner":
            raise HTTPException(
                status_code=403,
                detail="Only the board owner can archive or restore a board",
            )
        db.update_board_metadata(
            conn,
            board_id,
            name=body.name,
            description=body.description,
            archived=body.archived,
            actor_user_id=user["id"],
            actor_username=user["username"],
        )
        detail = db.get_board_detail(conn, board_id, user["id"])
        if detail is None:
            raise HTTPException(status_code=404, detail="Board not found")
        return BoardDetailResponse.model_validate(detail)

    @app.put("/api/boards/{board_id}")
    def save_board_data(
        board_id: int, body: Board, user: User, conn: Conn
    ) -> Board:
        access = db.get_board_access(conn, board_id, user["id"])
        if access is None:
            raise HTTPException(status_code=404, detail="Board not found")
        if access == "viewer":
            raise HTTPException(status_code=403, detail="Viewer access is read-only")
        db.save_board_by_id(
            conn,
            board_id,
            body.model_dump(),
            actor_user_id=user["id"],
            actor_username=user["username"],
            activity_action="board_updated",
            activity_details=f"Saved board state ({len(body.cards)} cards)",
        )
        return body

    @app.post("/api/boards/{board_id}/duplicate", status_code=201)
    def duplicate_board_route(
        board_id: int,
        user: User,
        conn: Conn,
        body: DuplicateBoardRequest | None = None,
    ) -> BoardDetailResponse:
        access = db.get_board_access(conn, board_id, user["id"])
        if access is None:
            raise HTTPException(status_code=404, detail="Board not found")
        new_id = db.duplicate_board(
            conn,
            source_board_id=board_id,
            new_owner_id=user["id"],
            actor_username=user["username"],
            new_name=body.name if body else None,
        )
        if new_id is None:
            raise HTTPException(status_code=404, detail="Board not found")
        detail = db.get_board_detail(conn, new_id, user["id"])
        return BoardDetailResponse.model_validate(detail)

    @app.delete("/api/boards/{board_id}")
    def delete_board_route(
        board_id: int, user: User, conn: Conn
    ) -> dict[str, str]:
        access = db.get_board_access(conn, board_id, user["id"])
        if access is None:
            raise HTTPException(status_code=404, detail="Board not found")
        if access != "owner":
            raise HTTPException(
                status_code=403, detail="Only the board owner can delete a board"
            )
        db.delete_board_by_id(conn, board_id)
        return {"status": "ok"}

    @app.post("/api/boards/{board_id}/members")
    def share_board_member(
        board_id: int, body: AddBoardMemberRequest, user: User, conn: Conn
    ) -> list[BoardMemberResponse]:
        access = db.get_board_access(conn, board_id, user["id"])
        if access is None:
            raise HTTPException(status_code=404, detail="Board not found")
        if access != "owner":
            raise HTTPException(
                status_code=403,
                detail="Only the board owner can manage board members",
            )
        target = db.get_user_by_username(conn, body.username)
        if target is None or not target["is_active"]:
            raise HTTPException(status_code=404, detail="Active user not found")
        if target["id"] == user["id"]:
            raise HTTPException(
                status_code=400, detail="Board owner already has full access"
            )
        db.upsert_board_member(
            conn,
            board_id,
            target["id"],
            body.role,
            actor_user_id=user["id"],
            actor_username=user["username"],
            member_username=target["username"],
        )
        return [
            BoardMemberResponse.model_validate(m)
            for m in db.list_board_members(conn, board_id)
        ]

    @app.delete("/api/boards/{board_id}/members/{member_user_id}")
    def unshare_board_member(
        board_id: int, member_user_id: int, user: User, conn: Conn
    ) -> list[BoardMemberResponse]:
        access = db.get_board_access(conn, board_id, user["id"])
        if access is None:
            raise HTTPException(status_code=404, detail="Board not found")
        if access == "owner" and member_user_id == user["id"]:
            raise HTTPException(
                status_code=400,
                detail="Board owner cannot be removed from their own board",
            )
        if access != "owner" and member_user_id != user["id"]:
            raise HTTPException(
                status_code=403,
                detail="Only the board owner can remove other members",
            )
        target = db.get_user_by_id(conn, member_user_id)
        removed = db.remove_board_member(
            conn,
            board_id,
            member_user_id,
            actor_user_id=user["id"],
            actor_username=user["username"],
            member_username=target["username"] if target else str(member_user_id),
        )
        if not removed:
            raise HTTPException(status_code=404, detail="Member not found on this board")
        return [
            BoardMemberResponse.model_validate(m)
            for m in db.list_board_members(conn, board_id)
        ]

    @app.get("/api/boards/{board_id}/activity")
    def read_board_activity(
        board_id: int, user: User, conn: Conn
    ) -> list[BoardActivityResponse]:
        access = db.get_board_access(conn, board_id, user["id"])
        if access is None:
            raise HTTPException(status_code=404, detail="Board not found")
        return [
            BoardActivityResponse.model_validate(item)
            for item in db.list_board_activity(conn, board_id)
        ]

    # --- Primary board convenience routes ---

    @app.get("/api/board")
    def read_board(user: User, conn: Conn) -> dict:
        return db.get_board(conn, user["id"])

    @app.put("/api/board")
    def update_board(body: Board, user: User, conn: Conn) -> Board:
        board_id = db.get_primary_board_id(conn, user["id"])
        access = db.get_board_access(conn, board_id, user["id"])
        if access == "viewer":
            raise HTTPException(status_code=403, detail="Viewer access is read-only")
        db.save_board_by_id(
            conn,
            board_id,
            body.model_dump(),
            actor_user_id=user["id"],
            actor_username=user["username"],
            activity_action="board_updated",
            activity_details=f"Saved board state ({len(body.cards)} cards)",
        )
        return body

    # --- AI Assistant routes ---

    def _handle_ai_chat(
        body: AIChatRequest, request: Request, explicit_board_id: int | None = None
    ) -> AIChatResponse:
        conn = db.connect(resolved_db)
        try:
            user = _authenticate(request, conn)
            user_id = user["id"]
            username = user["username"]
            target_board_id = (
                explicit_board_id
                if explicit_board_id is not None
                else (body.board_id or db.get_primary_board_id(conn, user_id))
            )
            access = db.get_board_access(conn, target_board_id, user_id)
            if access is None:
                raise HTTPException(status_code=404, detail="Board not found")
            record = db.get_board_record_by_id(conn, target_board_id)
            if record is None:
                raise HTTPException(status_code=404, detail="Board not found")
            current_board, snapshot_updated_at = record
        finally:
            conn.close()

        try:
            reply, updated_board = ai.chat_with_board(
                current_board, body.message, body.history
            )
        except ai.AIConfigError as exc:
            logger.warning("AI configuration error: %s", exc)
            raise HTTPException(
                status_code=502, detail="AI assistant is not configured."
            ) from exc
        except ai.AIError as exc:
            logger.warning("AI chat error: %s", exc)
            raise HTTPException(
                status_code=502,
                detail="AI assistant could not process that request. Please try again.",
            ) from exc

        if updated_board is not None:
            if access == "viewer":
                raise HTTPException(
                    status_code=403,
                    detail="Viewer access is read-only; AI cannot modify this board.",
                )
            conn = db.connect(resolved_db)
            try:
                saved = db.save_board_by_id(
                    conn,
                    target_board_id,
                    updated_board.model_dump(),
                    expected_updated_at=snapshot_updated_at,
                    actor_user_id=user_id,
                    actor_username=username,
                    activity_action="ai_updated",
                    activity_details="AI assistant updated board",
                )
            finally:
                conn.close()
            if not saved:
                raise HTTPException(
                    status_code=409,
                    detail="The board changed while the AI was responding. Please retry.",
                )
            return AIChatResponse(
                reply=reply,
                board_updated=True,
                board=updated_board,
            )

        return AIChatResponse(
            reply=reply,
            board_updated=False,
            board=Board.model_validate(current_board),
        )

    @app.post("/api/ai/chat")
    def ai_chat(body: AIChatRequest, request: Request) -> AIChatResponse:
        return _handle_ai_chat(body, request)

    @app.post("/api/boards/{board_id}/ai/chat")
    def board_ai_chat(
        board_id: int, body: AIChatRequest, request: Request
    ) -> AIChatResponse:
        return _handle_ai_chat(body, request, explicit_board_id=board_id)

    resolved_dir = resolve_static_dir(static_dir)
    if resolved_dir.is_dir():
        app.mount("/", StaticFiles(directory=resolved_dir, html=True), name="static")

    return app


app = create_app()
