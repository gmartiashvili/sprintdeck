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
    AIChatRequest,
    AIChatResponse,
    Board,
    LoginRequest,
    RegisterRequest,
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

    def set_session_cookie(response: Response, token: str) -> None:
        response.set_cookie(
            SESSION_COOKIE,
            token,
            httponly=True,
            samesite="lax",
            max_age=db.SESSION_MAX_AGE_SECONDS,
        )

    @app.get("/api/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.post("/api/auth/register", status_code=201)
    def register(
        body: RegisterRequest, response: Response, conn: Conn
    ) -> dict[str, str]:
        try:
            user_id = db.create_user(conn, body.username, body.password)
        except sqlite3.IntegrityError as exc:
            raise HTTPException(
                status_code=409, detail="Username already taken"
            ) from exc
        token = db.create_session(conn, user_id)
        set_session_cookie(response, token)
        return {"username": body.username}

    @app.post("/api/auth/login")
    def login(body: LoginRequest, response: Response, conn: Conn) -> dict[str, str]:
        user = db.verify_login(conn, body.username, body.password)
        if user is None:
            raise HTTPException(status_code=401, detail="Invalid username or password")
        token = db.create_session(conn, user["id"])
        set_session_cookie(response, token)
        return {"username": user["username"]}

    @app.post("/api/auth/logout")
    def logout(request: Request, response: Response, conn: Conn) -> dict[str, str]:
        token = request.cookies.get(SESSION_COOKIE)
        if token:
            db.delete_session(conn, token)
        response.delete_cookie(SESSION_COOKIE)
        return {"status": "ok"}

    @app.get("/api/auth/me")
    def me(user: User) -> dict[str, str]:
        return {"username": user["username"]}

    @app.get("/api/board")
    def read_board(user: User, conn: Conn) -> dict:
        return db.get_board(conn, user["id"])

    @app.put("/api/board")
    def update_board(body: Board, user: User, conn: Conn) -> Board:
        db.save_board(conn, user["id"], body.model_dump())
        return body

    @app.post("/api/ai/chat")
    def ai_chat(body: AIChatRequest, request: Request) -> AIChatResponse:
        conn = db.connect(resolved_db)
        try:
            user = _authenticate(request, conn)
            user_id = user["id"]
            current_board, snapshot_updated_at = db.get_board_record(conn, user_id)
        finally:
            conn.close()

        try:
            reply, updated_board = ai.chat_with_board(
                current_board, body.message, body.history
            )
        except ai.AIError as exc:
            logger.warning("AI chat error: %s", exc)
            detail = (
                "AI assistant is not configured."
                if "OPENROUTER_API_KEY" in str(exc)
                else "AI assistant could not process that request. Please try again."
            )
            raise HTTPException(status_code=502, detail=detail) from exc

        if updated_board is not None:
            conn = db.connect(resolved_db)
            try:
                saved = db.save_board(
                    conn,
                    user_id,
                    updated_board.model_dump(),
                    expected_updated_at=snapshot_updated_at,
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

    resolved_dir = resolve_static_dir(static_dir)
    if resolved_dir.is_dir():
        app.mount("/", StaticFiles(directory=resolved_dir, html=True), name="static")

    return app


app = create_app()
