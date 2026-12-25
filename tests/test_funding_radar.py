"""行业融资雷达测试：解析逻辑 + API 契约。

抓取层用真实公开页面（网络不可用时跳过），解析逻辑用固定样本保证回归。
"""
from __future__ import annotations

from fastapi import FastAPI
from fastapi.testclient import TestClient

from api import funding
import security
from services import funding_radar as F


# ── 解析逻辑（不依赖网络） ────────────────────────────────────────────
def test_parse_project_prefers_bracket_name():
    assert F.parse_project("「火圣宇航」完成近亿元A轮融资，专注发动机") == "火圣宇航"
    assert F.parse_project("匠鑫医疗完成数千万元B轮融资") == "匠鑫医疗"


def test_parse_round_and_amount():
    assert F.parse_round("「X」完成近亿元A轮融资") == "A轮"
    assert F.parse_round("某公司完成天使轮融资") == "天使轮"
    assert F.parse_amount("完成近亿元A轮融资") == "亿元"
    assert F.parse_amount("完成 6 亿元人民币E轮融资") == "6亿元"


def test_classify_sector():
    assert F.classify_sector("火圣宇航完成A轮融资，全流量补燃循环发动机") == "商业航天"
    assert F.classify_sector("某公司完成融资，专注具身智能与人形机器人") == "具身智能 / 机器人"
    assert F.classify_sector("某芯片公司完成融资，国产GPU") == "算力 & 半导体"
    assert F.classify_sector("完全无关的一条新闻") == "其他"


def test_parse_investors_cleans_noise():
    text = (
        "火圣宇航完成近亿元A轮融资，由中商汇投基金领投，"
        "上海天使会、香港科技园共同企业加速基金（汇投空天）跟投。"
        "此前的种子轮由中国星耀独家投资。"
    )
    names = F.parse_investors(text)
    assert "中商汇投基金" in names
    assert "上海天使会" in names
    # 不应把整句残片当成机构名
    assert all("轮" not in n and "独家" not in n for n in names)


def test_funding_regex_filters_non_events():
    assert F.FUNDING_RE.search("「X」完成亿元A轮融资")
    assert F.NON_EVENT_RE.search("2026创新药全景复盘：1395亿美元出海")
    assert F.NON_EVENT_RE.search("为什么你学不了巴菲特？")


# ── API 契约 ─────────────────────────────────────────────────────────
def _client(monkeypatch):
    # 依赖在导入期已绑定，直接覆盖 security 模块里的依赖函数
    # require_auth 会被 require_permission 内部闭包以 (request) 调用，签名必须兼容
    monkeypatch.setattr(security, "require_auth", lambda request=None: {"username": "u", "role": "admin"})
    monkeypatch.setattr(security, "require_admin", lambda request=None: {"username": "u", "role": "admin"})
    monkeypatch.setattr(
        security, "require_permission",
        lambda *a, **k: (lambda request=None: {"username": "u", "role": "admin"}),
    )
    app = FastAPI()
    app.include_router(funding.router)
    return TestClient(app)


def test_events_endpoint_shape(monkeypatch):
    monkeypatch.setattr(funding.funding_radar, "list_events", lambda **kw: [
        {"id": 1, "url": "u1", "title": "「火圣宇航」完成近亿元A轮融资",
         "project": "火圣宇航", "round": "A轮", "amount": "亿元",
         "sector": "商业航天", "investors": ["中商汇投基金"],
         "summary": "", "source": "投资界",
         "publishedAt": "2026-12-25 10:45", "fetchedAt": "2026-12-25 10:50"},
    ])
    client = _client(monkeypatch)
    r = client.get("/api/funding/events")
    assert r.status_code == 200
    data = r.json()
    assert data["ok"] is True and data["total"] == 1
    ev = data["events"][0]
    assert ev["project"] == "火圣宇航" and ev["investors"] == ["中商汇投基金"]


def test_sectors_aggregates(monkeypatch):
    monkeypatch.setattr(funding.funding_radar, "list_events", lambda **kw: [
        {"sector": "商业航天", "investors": ["A基金"], "publishedAt": "2026-12-25 10:45"},
        {"sector": "商业航天", "investors": ["B基金", "A基金"], "publishedAt": "2026-12-25 09:00"},
        {"sector": "医疗健康", "investors": ["C基金"], "publishedAt": "2026-12-24 09:00"},
    ])
    client = _client(monkeypatch)
    r = client.get("/api/funding/sectors")
    assert r.status_code == 200
    rows = {x["sector"]: x for x in r.json()["sectors"]}
    assert rows["商业航天"]["count"] == 2
    assert rows["商业航天"]["investorCount"] == 2  # A基金去重
    assert rows["医疗健康"]["count"] == 1


def test_events_requires_auth():
    """未授权时不应返回数据。"""
    app = FastAPI()
    app.include_router(funding.router)
    r = TestClient(app).get("/api/funding/events")
    assert r.status_code in (401, 403)


def test_real_fetch_returns_parseable_rows():
    """真实抓取（网络不通则跳过，不算失败）。"""
    import pytest
    try:
        rows = F.fetch_list(timeout=15)
    except Exception:
        pytest.skip("网络不可用，跳过真实抓取")
    assert rows, "列表页应至少返回一条"
    assert all(r["title"] and r["url"] for r in rows)
