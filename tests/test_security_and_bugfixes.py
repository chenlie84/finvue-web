"""Regression tests for P0 security fixes, SSRF/path-traversal guards, and runtime bugfixes."""
from __future__ import annotations

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import security
from api import ai, ai_chat, customers, daily_review, settings as settings_api, venture
from api.operation import analytics, csv_import, online_import
from services import data_collection
from store import prompts


def test_validate_outbound_url_blocks_ssrf_and_bypass():
    with pytest.raises(ValueError):
        security.validate_outbound_url("http://127.0.0.1:8080/secret")
    with pytest.raises(ValueError):
        security.validate_outbound_url("http://169.254.169.254/latest/meta-data/")
    with pytest.raises(ValueError):
        security.validate_outbound_url("http://10.0.0.1/internal")
    with pytest.raises(ValueError):
        security.validate_outbound_url("file:///etc/passwd")
    with pytest.raises(ValueError):
        security.validate_outbound_url("https://evil.example/?v.douyin.com", allowed_hosts=("douyin.com", "iesdouyin.com"))

    assert security.validate_outbound_url("https://v.douyin.com/abc/", allowed_hosts=("douyin.com", "iesdouyin.com")) == "https://v.douyin.com/abc/"
    assert security.validate_outbound_url("http://10.0.0.8:8000/v1", allow_private=True) == "http://10.0.0.8:8000/v1"


def test_prompt_loader_blocks_path_traversal():
    assert prompts.get_prompt_by_id("../README.md") == {}
    assert prompts.get_prompt_by_id("..\\README.md") == {}
    assert prompts.get_prompt_by_id("sub/test.md") == {}


def test_settings_prompt_requires_admin_and_masks_user_ai_keys(monkeypatch):
    user = {"username": "alice", "role": "user", "permissions": {"admin-api": True}}
    orig_require_auth = security.require_auth

    app = FastAPI()
    app.include_router(settings_api.router)
    app.dependency_overrides[orig_require_auth] = lambda: user
    monkeypatch.setattr(security, "require_auth", lambda _: user)
    client = TestClient(app)

    # Non-admin cannot mutate global prompt preset
    resp = client.put("/api/settings/prompt", json={"presetId": "strict"})
    assert resp.status_code == 403

    monkeypatch.setattr(
        settings_api.store,
        "get_effective_settings",
        lambda username=None: {
            "aiProviders": [{"id": "u1", "apiKey": "sk-secret-1", "baseUrl": "https://api.openai.com/v1"}],
            "userAiSettings": {"aiProviders": [{"id": "u1", "apiKey": "sk-secret-1", "baseUrl": "https://api.openai.com/v1"}]},
        },
    )
    got = client.get("/api/settings")
    assert got.status_code == 200
    data = got.json()
    assert data["aiProviders"][0]["apiKey"] == "********"
    assert data["settings"]["userAiSettings"]["aiProviders"][0]["apiKey"] == "********"


def test_venture_meta_requires_auth():
    app = FastAPI()
    app.include_router(venture.router)
    resp = TestClient(app).get("/api/venture/meta")
    assert resp.status_code == 401


def test_test_ai_provider_blocks_ssrf_and_saved_key_exfiltration(monkeypatch):
    user = {"username": "bob", "role": "user", "permissions": {"live": True}}
    monkeypatch.setattr(security, "require_auth", lambda _: user)
    monkeypatch.setattr(
        ai.store,
        "get_effective_settings",
        lambda username=None: {
            "aiProviders": [
                {
                    "id": "p1",
                    "baseUrl": "https://api.openai.com/v1",
                    "apiKey": "sk-real-admin-key",
                    "apiFormat": "openai",
                }
            ]
        },
    )

    app = FastAPI()
    app.include_router(ai.router)
    client = TestClient(app)

    # Private / metadata URL blocked for non-admin
    r_ssrf = client.post(
        "/api/test-ai-provider",
        json={"baseUrl": "http://169.254.169.254/latest", "apiKey": "sk-test", "model": "gpt-4o"},
    )
    assert r_ssrf.json()["success"] is False

    # Attacker cannot reuse saved key against a different baseUrl
    r_leak = client.post(
        "/api/test-ai-provider",
        json={
            "id": "p1",
            "baseUrl": "https://attacker.example/v1",
            "apiKey": "********",
            "model": "gpt-4o",
            "apiFormat": "openai",
        },
    )
    assert r_leak.json()["success"] is False
    assert "重新输入 API Key" in r_leak.json()["error"]


def test_ai_chat_stream_checks_session_ownership(monkeypatch):
    user = {"username": "attacker", "role": "user", "permissions": {"ai-chat": True}}
    monkeypatch.setattr(security, "require_auth", lambda _: user)
    monkeypatch.setattr(ai_chat.db, "fetch_one", lambda sql, args=(): None)

    app = FastAPI()
    app.include_router(ai_chat.router)
    client = TestClient(app)

    resp = client.post(
        "/api/ai-chat/messages/stream",
        json={"sessionId": "victim_session", "message": "hello"},
    )
    assert resp.status_code == 404


def test_online_import_has_config_module():
    assert hasattr(online_import, "config")


def test_video_csv_import_quotes_digit_columns_and_collects_union(monkeypatch):
    executed = []

    class FakeCur:
        def execute(self, sql, params=None):
            executed.append(("execute", sql, params))

        def executemany(self, sql, params):
            executed.append(("executemany", sql, params))

        def close(self):
            pass

    class FakeConn:
        def cursor(self):
            return FakeCur()

        def close(self):
            pass

    monkeypatch.setattr(csv_import.db, "get_connection", lambda **kw: FakeConn())
    csv_text = (
        "账号名称,视频标题,5s完播率,2s跳出率\n"
        "张三,测试视频1,0.45,\n"
        "李四,测试视频2,0.50,0.12\n"
    )
    res = csv_import._import_video_csv(csv_text)
    assert res["ok"] is True
    assert res["imported"] == 2
    insert_calls = [item for item in executed if item[0] == "executemany"]
    assert len(insert_calls) == 1
    assert "`5s_completion_rate`" in insert_calls[0][1]
    assert "`2s_exit_rate`" in insert_calls[0][1]


def test_customer_overwrite_does_not_truncate_on_invalid_csv(monkeypatch):
    user = {"username": "admin", "role": "admin", "permissions": {"admin-api": True}}
    monkeypatch.setattr(security, "require_auth", lambda _: user)

    app = FastAPI()
    app.include_router(customers.router)
    sql_calls = []
    monkeypatch.setattr(customers.db, "execute_multi", lambda sqls: sql_calls.append(("multi", sqls)))
    monkeypatch.setattr(customers.db, "execute", lambda sql, args=(): sql_calls.append(("exec", sql, args)))
    client = TestClient(app)

    resp = client.post(
        "/api/customer-library/import-profiles",
        data={"mode": "overwrite"},
        files={"file": ("empty.csv", b"col1,col2\n", "text/csv")},
    )
    assert resp.status_code == 200
    assert resp.json()["ok"] is False
    assert not any(c[0] == "multi" for c in sql_calls)


def test_live_details_bounds_page_and_limit(monkeypatch):
    user = {"username": "admin", "role": "admin", "permissions": {"admin-api": True}}
    monkeypatch.setattr(security, "require_auth", lambda _: user)

    app = FastAPI()
    app.include_router(analytics.router)
    monkeypatch.setattr(analytics.db, "fetch_one", lambda sql, args=(): {"total": 10})
    captured = {}

    def fake_fetch_all(sql, args=()):
        captured["args"] = list(args)
        return []

    monkeypatch.setattr(analytics.db, "fetch_all", fake_fetch_all)
    resp = TestClient(app).get("/api/operation/live-details", params={"page": 0, "limit": 0})
    assert resp.status_code == 200
    data = resp.json()
    assert data["ok"] is True
    assert data["page"] == 1
    assert data["limit"] == 1
    assert captured["args"] == [1, 0]


def test_data_collection_aweme_id_validation():
    with pytest.raises(ValueError):
        data_collection.info_for_aweme("../../etc/passwd")
    with pytest.raises(ValueError):
        data_collection.build_audio_download("../bad")
    with pytest.raises(ValueError):
        data_collection.resolve_douyin_url("https://169.254.169.254/?v.douyin.com")


def test_daily_review_html_sets_csp(monkeypatch, tmp_path):
    report = tmp_path / "a_share_daily_review_20261225.html"
    report.write_text("<html><body><h1>ok</h1></body></html>", encoding="utf-8")
    monkeypatch.setattr(daily_review, "_safe_report_path", lambda filename: report)

    app = FastAPI()
    app.include_router(daily_review.router)
    for route in app.routes:
        dep = getattr(route, "dependant", None)
        for d in getattr(dep, "dependencies", []):
            app.dependency_overrides[d.call] = lambda: {"username": "tester"}

    resp = TestClient(app).get("/api/daily-review/reports/a_share_daily_review_20261225.html")
    assert resp.status_code == 200
    assert "default-src 'none'" in resp.headers.get("content-security-policy", "")
