import pytest
from fastapi.testclient import TestClient

from app.main import create_app


@pytest.fixture
def db_path(tmp_path):
    return tmp_path / "nested" / "app.db"


@pytest.fixture
def client(tmp_path, db_path):
    with TestClient(create_app(static_dir=tmp_path, db_path=db_path)) as test_client:
        yield test_client


@pytest.fixture
def logged_in(client):
    response = client.post(
        "/api/auth/login", json={"username": "user", "password": "password"}
    )
    assert response.status_code == 200
    return client
