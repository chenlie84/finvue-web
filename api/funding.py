"""行业融资雷达 API —— 公开融资资讯的实时追踪。

数据由后台调度器定期抓取（投资界 news.pedaily.cn），落库 finvue_funding_events。
本路由只读数据库，不直接抓外网，避免请求把上游打爆。

路由：
  GET  /api/funding/events   最近 N 天的融资事件（可按赛道过滤）
  GET  /api/funding/sectors  赛道聚合（条数 / 涉及机构数）
  POST /api/funding/refresh  手动触发一次抓取（管理员）
  GET  /api/funding/status   调度器状态
"""
from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Query

import security
from services import funding_radar, scheduler_guard


router = APIRouter()

TASK_NAME = "funding-refresh"


@router.get("/api/funding/events")
def get_events(
    days: int = Query(14, ge=1, le=365, description="最近 N 天"),
    sector: Optional[str] = Query(default="", description="赛道过滤，默认全部"),
    limit: int = Query(200, ge=1, le=500),
    _: dict = Depends(security.require_permission("hotspot")),
) -> dict[str, Any]:
    try:
        events = funding_radar.list_events(days=days, sector=sector or "", limit=limit)
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"融资数据读取失败：{exc}") from exc
    return {"ok": True, "events": events, "total": len(events), "days": days, "sector": sector or "all"}


@router.get("/api/funding/sectors")
def get_sectors(
    days: int = Query(14, ge=1, le=365),
    _: dict = Depends(security.require_permission("hotspot")),
) -> dict[str, Any]:
    try:
        events = funding_radar.list_events(days=days, limit=500)
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"融资数据读取失败：{exc}") from exc

    buckets: dict[str, dict[str, Any]] = {}
    for ev in events:
        key = ev.get("sector") or "其他"
        b = buckets.setdefault(key, {"sector": key, "count": 0, "investors": set(), "latest": ""})
        b["count"] += 1
        for inv in ev.get("investors") or []:
            b["investors"].add(inv)
        ts = ev.get("publishedAt") or ""
        if ts > b["latest"]:
            b["latest"] = ts

    rows = [
        {"sector": v["sector"], "count": v["count"], "investorCount": len(v["investors"]),
         "investors": sorted(v["investors"])[:12], "latest": v["latest"]}
        for v in buckets.values()
    ]
    rows.sort(key=lambda x: (-x["count"], x["sector"]))
    return {"ok": True, "sectors": rows, "days": days, "total": len(events)}


@router.post("/api/funding/refresh")
def trigger_refresh(
    limit_details: int = Query(12, ge=1, le=30),
    _: dict = Depends(security.require_admin),
) -> dict[str, Any]:
    try:
        result = scheduler_guard.run_guarded(
            TASK_NAME, funding_radar.refresh, source="api-manual", limit_details=limit_details
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"抓取失败：{exc}") from exc
    return {"ok": True, "result": result}


@router.get("/api/funding/status")
def get_status(_: dict = Depends(security.require_permission("hotspot"))) -> dict[str, Any]:
    status = scheduler_guard.list_status((TASK_NAME,))
    return {"ok": True, "status": status.get(TASK_NAME, {})}
