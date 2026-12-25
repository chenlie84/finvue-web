"""创投雷达 API —— 一级市场投融资情报地图

数据源是只读 JSON（app/static/data/venture.json），不落库、不引入迁移，
便于单独演进：改这个 JSON 就能更新内容，前端刷新即生效。

路由：
  GET /api/venture/overview        地图全量数据（可带 cat / q 过滤）
  GET /api/venture/funds/{fund_id} 单家机构
  GET /api/venture/chain/{chain_id} 单条产业链
  GET /api/venture/meta            数据版本与口径说明
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Query

import security

router = APIRouter()

_DATA_FILE = Path(__file__).resolve().parent.parent / "app" / "static" / "data" / "venture.json"

# 按 mtime 缓存：改完 JSON 不用重启进程
_cache: dict[str, Any] = {"mtime": 0.0, "data": None}


def _load() -> dict[str, Any]:
    if not _DATA_FILE.exists():
        raise HTTPException(status_code=503, detail="创投雷达数据文件缺失")
    mtime = _DATA_FILE.stat().st_mtime
    if _cache["data"] is None or mtime != _cache["mtime"]:
        _cache["data"] = json.loads(_DATA_FILE.read_text(encoding="utf-8"))
        _cache["mtime"] = mtime
    return _cache["data"]


def _match_fund(fund: dict[str, Any], keyword: str) -> bool:
    if not keyword:
        return True
    kw = keyword.lower()
    haystack = " ".join(
        [
            str(fund.get("name", "")),
            str(fund.get("en", "")),
            " ".join(fund.get("dirs", []) or []),
            " ".join(fund.get("cats", []) or []),
            str(fund.get("style", "")),
            " ".join(str(p.get("n", "")) for p in fund.get("picks", []) or []),
        ]
    ).lower()
    return kw in haystack


def _match_trend(trend: dict[str, Any], keyword: str) -> bool:
    if not keyword:
        return True
    kw = keyword.lower()
    haystack = " ".join(
        [str(trend.get("name", "")), str(trend.get("comment", "")), str(trend.get("entry", ""))]
    ).lower()
    return kw in haystack


@router.get("/api/venture/overview")
def overview(
    cat: Optional[str] = Query(default=None, description="按方向过滤：ai / hard / med / cons"),
    q: Optional[str] = Query(default=None, description="关键词过滤（机构名、方向、被投项目）"),
    _: dict = Depends(security.require_auth),
) -> dict[str, Any]:
    data = _load()
    keyword = (q or "").strip()

    funds = [f for f in data.get("funds", []) if _match_fund(f, keyword)]
    if cat and cat != "all":
        funds = [f for f in funds if cat in (f.get("cats") or [])]

    trends = [t for t in data.get("trends", []) if _match_trend(t, keyword)]

    return {
        "ok": True,
        "updated": data.get("updated"),
        "source_note": data.get("source_note"),
        "logic": data.get("logic", []),
        "risks": data.get("risks", []),
        "funds": funds,
        "trends": trends,
        "chains": data.get("chains", []),
        "total": {
            "funds": len(data.get("funds", [])),
            "trends": len(data.get("trends", [])),
            "chains": len(data.get("chains", [])),
        },
    }


@router.get("/api/venture/funds/{fund_id}")
def fund_detail(
    fund_id: str,
    _: dict = Depends(security.require_auth),
) -> dict[str, Any]:
    for fund in _load().get("funds", []):
        if fund.get("id") == fund_id:
            return {"ok": True, "fund": fund}
    raise HTTPException(status_code=404, detail="未找到该机构")


@router.get("/api/venture/chain/{chain_id}")
def chain_detail(
    chain_id: str,
    _: dict = Depends(security.require_auth),
) -> dict[str, Any]:
    for chain in _load().get("chains", []):
        if chain.get("id") == chain_id:
            return {"ok": True, "chain": chain}
    raise HTTPException(status_code=404, detail="未找到该产业链")


@router.get("/api/venture/meta")
def meta(_: dict = Depends(security.require_auth)) -> dict[str, Any]:
    data = _load()
    return {
        "ok": True,
        "updated": data.get("updated"),
        "source_note": data.get("source_note"),
        "counts": {
            "funds": len(data.get("funds", [])),
            "trends": len(data.get("trends", [])),
            "chains": len(data.get("chains", [])),
        },
    }
