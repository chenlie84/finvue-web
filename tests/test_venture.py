"""创投雷达 API 冒烟测试 (api/venture.py)。

覆盖：鉴权依赖、overview 的 cat/q 过滤与计数、单机构/单链条详情与 404、meta。
数据来自 app/static/data/venture.json，只读、不落库。
"""
from __future__ import annotations

from fastapi import FastAPI
from fastapi.testclient import TestClient

from api import venture
import security


def _client(monkeypatch):
    # 绕过真实会话，仅验证路由/过滤/返回结构。
    # Depends(security.require_auth) 在导入期捕获了函数对象，因此必须用
    # dependency_overrides 覆盖，而不是 monkeypatch 模块属性。
    app = FastAPI()
    app.include_router(venture.router)
    app.dependency_overrides[security.require_auth] = lambda: {"username": "u", "role": "admin", "permissions": {}}
    return TestClient(app)


def test_overview_counts_and_shape(monkeypatch):
    client = _client(monkeypatch)
    resp = client.get("/api/venture/overview")
    assert resp.status_code == 200
    data = resp.json()
    assert data["ok"] is True
    # 结构与关键字段
    for key in ("funds", "trends", "chains", "logic", "risks", "total"):
        assert key in data
    assert data["total"]["funds"] == len(data["funds"])
    assert data["total"]["trends"] == len(data["trends"])
    assert data["total"]["chains"] == len(data["chains"])


def test_overview_q_filter(monkeypatch):
    client = _client(monkeypatch)
    full = client.get("/api/venture/overview").json()
    hit = client.get("/api/venture/overview", params={"q": "机器人"}).json()
    assert hit["ok"] is True
    # 关键词过滤后总数不变，但命中集合不应多于全集
    assert len(hit["funds"]) <= len(full["funds"])
    # 中文关键词应至少命中一个机构或一条赛道（数据里必然含「机器人」）
    assert (len(hit["funds"]) + len(hit["trends"])) >= 1
    # 不存在的关键词应过滤为空
    none = client.get("/api/venture/overview", params={"q": "zzz-no-such-keyword-zzz"}).json()
    assert none["funds"] == [] and none["trends"] == []


def test_overview_cat_filter(monkeypatch):
    client = _client(monkeypatch)
    full = client.get("/api/venture/overview").json()
    ai = client.get("/api/venture/overview", params={"cat": "ai"}).json()
    assert all("ai" in (f.get("cats") or []) for f in ai["funds"])
    assert len(ai["funds"]) <= len(full["funds"])
    # cat=all 等价于不过滤
    allc = client.get("/api/venture/overview", params={"cat": "all"}).json()
    assert len(allc["funds"]) == len(full["funds"])


def test_fund_detail_found_and_404(monkeypatch):
    client = _client(monkeypatch)
    funds = client.get("/api/venture/overview").json()["funds"]
    assert funds, "数据文件应至少包含一个机构"
    fid = funds[0]["id"]
    ok = client.get(f"/api/venture/funds/{fid}")
    assert ok.status_code == 200 and ok.json()["fund"]["id"] == fid
    miss = client.get("/api/venture/funds/__no_such_fund__")
    assert miss.status_code == 404


def test_chain_detail_found_and_404(monkeypatch):
    client = _client(monkeypatch)
    chains = client.get("/api/venture/overview").json()["chains"]
    assert chains, "数据文件应至少包含一条产业链"
    cid = chains[0]["id"]
    ok = client.get(f"/api/venture/chain/{cid}")
    assert ok.status_code == 200 and ok.json()["chain"]["id"] == cid
    assert client.get("/api/venture/chain/__no_such_chain__").status_code == 404


def test_meta_counts(monkeypatch):
    client = _client(monkeypatch)
    data = client.get("/api/venture/meta").json()
    assert data["ok"] is True
    assert set(data["counts"].keys()) == {"funds", "trends", "chains"}
    overview = client.get("/api/venture/overview").json()
    assert data["counts"]["funds"] == overview["total"]["funds"]
