from datetime import date, timedelta
from fastapi import FastAPI
from fastapi.testclient import TestClient
from api import ai_chat, operation
import security


def client_for(monkeypatch, permissions):
    monkeypatch.setattr(security, "require_auth", lambda _: {
        "username": "demo", "permissions": permissions
    })
    app = FastAPI()
    app.include_router(operation.router)
    app.include_router(ai_chat.router)
    return TestClient(app)


def test_home_aggregates_calendar_days(monkeypatch):
    client = client_for(monkeypatch, {"home": True})
    queries = []

    def fetch(sql, args=()):
        if "AS impressions" in sql:
            queries.append(args)
            return [{"account": "A", "day": args[0], "sessions": 1}]
        return []

    monkeypatch.setattr(operation.db, "fetch_all", fetch)
    monkeypatch.setattr(operation.db, "fetch_one", lambda *args: {})
    result = client.get("/api/operation/home-overview").json()
    assert result["ok"]
    today = date.fromisoformat(result["as_of"])
    assert queries == [(today - timedelta(days=28), today + timedelta(days=1))]
    assert result["performance"][0]["day"] == queries[0][0].isoformat()
    assert client.get("/api/operation/live-details").status_code == 403
    assert client.post("/api/ai-chat/chat", json={}).status_code == 403


def test_assistant_response_shape(monkeypatch):
    client = client_for(monkeypatch, {"ai-chat": True})
    assert client.get("/api/operation/home-overview").status_code == 403

    def generate(payload, username):
        assert username == "demo"
        assert payload["userPrompt"] == "question"
        return {"markdown": "answer"}

    monkeypatch.setattr(ai_chat.ai_router, "generate", generate)
    result = client.post("/api/ai-chat/chat", json={
        "messages": [{"role": "user", "content": "question"}]
    })
    assert result.json()["choices"][0]["message"]["content"] == "answer"


def test_periods_and_queries():
    from services.operations_insights import period, query_spec, value
    today = date(2026, 1, 1)
    assert query_spec("上月观看人数", today) == ("观看人数", date(2025, 12, 1), date(2025, 12, 31))
    assert period(today, True)[:2] == (date(2025, 12, 22), date(2025, 12, 28))
    assert value({"watch": 0, "follow": 0}, "涨粉率") is None
    assert value({"watch": 1000, "follow": 15}, "涨粉率") == 1.5


def test_history_permissions_and_dates(monkeypatch):
    from services import operations_insights as ops
    client = client_for(monkeypatch, {"home": True})
    monkeypatch.setattr(ops, "aggregate", lambda *a: [
        {"label": "A", "sessions": 2, "watch": 200, "follow": 4},
        {"label": "B", "sessions": 3, "watch": 100, "follow": 5},
    ])
    url = "/api/operation/history-query"
    assert client.get(url, params={"question": "近30天涨粉率排名"}).json()["points"][0]["label"] == "B"
    assert client.get(url, params={"question": "近367天涨粉率"}).status_code == 422
    blocked = client_for(monkeypatch, {"live": True})
    assert blocked.get(url, params={"question": "近7天进房率"}).status_code == 403
    assert blocked.get("/api/operation/digests").status_code == 403


def test_reports_deduplicate_and_exclude_names(monkeypatch):
    from services import operations_insights as ops, feishu_push
    records, sent = {}, []
    today = date(2026, 1, 2)
    monkeypatch.setattr(ops.store, "get_kv", records.get)
    monkeypatch.setattr(ops.store, "set_kv", records.__setitem__)
    monkeypatch.setattr(ops, "aggregate", lambda start, *args: [
        {"label": "private-name", "sessions": 1, "watch": 200, "follow": 1 if start.year==2026 else 4}
    ])
    monkeypatch.delenv("FINVUE_OPS_FEISHU_WEBHOOK", raising=False)
    monkeypatch.setattr(feishu_push, "send_text", lambda _, msg: sent.append(msg) or {"code": 0})
    ops.publish(today, False)
    assert not sent and records["ops:day:2026-01-01"]["alerts"] == 1
    monkeypatch.setenv("FINVUE_OPS_FEISHU_WEBHOOK", "test")
    ops.publish(today, False)
    ops.publish(today, False)
    assert len(sent) == 1 and "private-name" not in sent[0]
