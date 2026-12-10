from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import DEFAULT_STATIC_DIR, create_app


def test_health_endpoint(tmp_path: Path) -> None:
    with TestClient(
        create_app(static_dir=DEFAULT_STATIC_DIR, db_path=tmp_path / "app.db")
    ) as client:
        response = client.get("/api/health")
        assert response.status_code == 200
        assert response.json() == {"status": "ok"}


def test_root_serves_static_html(tmp_path: Path) -> None:
    with TestClient(
        create_app(static_dir=DEFAULT_STATIC_DIR, db_path=tmp_path / "app.db")
    ) as client:
        response = client.get("/")
        assert response.status_code == 200
        assert "text/html" in response.headers["content-type"]
        assert "Hello World" in response.text


def test_custom_static_dir_serving(tmp_path: Path) -> None:
    static_dir = tmp_path / "static"
    static_dir.mkdir()
    (static_dir / "index.html").write_text(
        "<html><body>Custom App</body></html>", encoding="utf-8"
    )
    with TestClient(
        create_app(static_dir=static_dir, db_path=tmp_path / "app.db")
    ) as client:
        response = client.get("/")
        assert response.status_code == 200
        assert "Custom App" in response.text


def test_serves_built_frontend_when_present(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    frontend_out = Path(__file__).resolve().parent.parent.parent / "frontend" / "out"
    if not (frontend_out / "index.html").is_file():
        pytest.skip("frontend/out is not built")
    monkeypatch.delenv("STATIC_DIR", raising=False)
    with TestClient(create_app(db_path=tmp_path / "app.db")) as client:
        response = client.get("/")
        assert response.status_code == 200
        assert "text/html" in response.headers["content-type"]
        assert response.headers.get("cache-control") == "no-cache"
        assert "SprintDeck" in response.text
        assert client.get("/api/health").json() == {"status": "ok"}
