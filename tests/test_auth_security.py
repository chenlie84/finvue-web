from __future__ import annotations

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from api import auth
from services import login_guard


@pytest.fixture(autouse=True)
def _force_memory_guard(monkeypatch):
    """Force the in-memory store so tests never touch MySQL."""
    monkeypatch.setattr(login_guard, "_use_mysql", lambda: False)
    login_guard.reset()
    yield
    login_guard.reset()


def _app() -> FastAPI:
    app = FastAPI()
    app.include_router(auth.router)
    return app


def test_login_failure_rate_limit(monkeypatch):
    login_guard.reset()
    monkeypatch.setattr(auth.store, "get_user_by_username", lambda username: None)
    monkeypatch.setattr(auth.logger, "log_login", lambda **kwargs: None)
    client = TestClient(_app())

    for _ in range(auth.LOGIN_FAILURE_LIMIT):
        response = client.post("/api/login", json={"username": "demo", "password": "bad"})
        assert response.status_code == 401

    response = client.post("/api/login", json={"username": "demo", "password": "bad"})
    assert response.status_code == 429
    assert "登录失败次数过多" in response.json()["detail"]


def test_lockout_triggers_at_fifth_failure():
    login_guard.reset()
    ip, username = "1.2.3.4", "demo"

    for _ in range(login_guard.LOGIN_FAILURE_LIMIT - 1):
        login_guard.record_failure(ip, username)
    # Not locked out after four failures.
    login_guard.check(ip, username)

    # The fifth failure triggers the lockout.
    login_guard.record_failure(ip, username)
    with pytest.raises(HTTPException) as exc_info:
        login_guard.check(ip, username)
    assert exc_info.value.status_code == 429
    assert "登录失败次数过多" in exc_info.value.detail


def test_login_success_clears_failures(monkeypatch):
    login_guard.reset()
    user = {"id": "u1", "username": "demo", "passwordSalt": "s", "passwordHash": "h"}
    monkeypatch.setattr(auth.store, "get_user_by_username", lambda username: user)
    monkeypatch.setattr(auth.security, "verify_password", lambda password, salt, hash_value: True)
    monkeypatch.setattr(auth.security, "sanitize_user", lambda value: {"id": value["id"], "username": value["username"]})
    monkeypatch.setattr(auth.security, "set_session_cookie", lambda request, response, user: None)
    monkeypatch.setattr(auth.logger, "log_login", lambda **kwargs: None)
    client = TestClient(_app())

    auth._record_login_failure("testclient", "demo")
    response = client.post("/api/login", json={"username": "demo", "password": "ok"})

    assert response.status_code == 200
    assert response.json()["ok"] is True
    assert login_guard._MEMORY == {}
