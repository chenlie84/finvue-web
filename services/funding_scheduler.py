"""行业融资雷达后台调度器。

复用 hotspot_scheduler 的模式：每 60 秒醒一次，按配置间隔判断是否到期，
到期后用 scheduler_guard 加分布式锁执行抓取（多 worker 部署不会重复抓）。

配置（config.py）：
  FUNDING_RADAR_ENABLED          是否启用，默认 false（需显式开启）
  FUNDING_RADAR_INTERVAL_MINUTES 抓取间隔，默认 60，最小 30（不要给对端太大压力）
"""
from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timedelta

import config
import db
from services import funding_radar, scheduler_guard

logger = logging.getLogger(__name__)

TASK_NAME = "funding-refresh"


def _latest_fetch() -> datetime | None:
    try:
        row = db.fetch_one("SELECT MAX(fetched_at) AS latest FROM finvue_funding_events")
    except Exception:
        return None
    value = row.get("latest") if row else None
    return value if isinstance(value, datetime) else None


def _refresh_if_due() -> None:
    interval = max(30, int(getattr(config, "FUNDING_RADAR_INTERVAL_MINUTES", 60)))
    latest = _latest_fetch()
    if latest and datetime.now() - latest < timedelta(minutes=interval):
        return
    logger.info("[funding_scheduler] refresh due interval=%s min", interval)
    result = scheduler_guard.run_guarded(TASK_NAME, funding_radar.refresh, source="funding-scheduler")
    logger.info("[funding_scheduler] refresh result=%s", result)


async def run_scheduler(stop_event: asyncio.Event) -> None:
    logger.info("[funding_scheduler] started")
    while not stop_event.is_set():
        try:
            if getattr(config, "FUNDING_RADAR_ENABLED", False) and config.has_mysql_config():
                await asyncio.to_thread(_refresh_if_due)
        except Exception:
            logger.exception("[funding_scheduler] refresh failed")
        try:
            await asyncio.wait_for(stop_event.wait(), timeout=60)
        except asyncio.TimeoutError:
            pass
    logger.info("[funding_scheduler] stopped")
