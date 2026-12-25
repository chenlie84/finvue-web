"""Douyin live monitor background scheduler."""
from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timedelta, timezone

import config
import db
from services import live_monitor, scheduler_guard

logger = logging.getLogger(__name__)
TASK_NAME = "live-monitor-poll"


def _latest_check() -> datetime | None:
    try:
        row = db.fetch_one("SELECT MAX(last_checked_at) AS latest FROM finvue_live_monitors WHERE enabled = 1")
    except Exception:
        return None
    value = row.get("latest") if row else None
    return value if isinstance(value, datetime) else None


def _poll_if_due() -> None:
    cfg = live_monitor.get_settings()
    if not cfg.get("enabled"):
        return
    interval = max(30, int(cfg.get("pollIntervalSeconds") or getattr(config, "LIVE_MONITOR_POLL_SECONDS", 60)))
    latest = _latest_check()
    now_utc = datetime.now(timezone.utc).replace(tzinfo=None)
    if latest and now_utc - latest < timedelta(seconds=interval):
        return
    result = scheduler_guard.run_guarded(TASK_NAME, live_monitor.poll_due_monitors, source="live-monitor-scheduler")
    logger.info("[live_monitor_scheduler] poll result=%s", result)


async def run_scheduler(stop_event: asyncio.Event) -> None:
    logger.info("[live_monitor_scheduler] started")
    while not stop_event.is_set():
        try:
            if getattr(config, "LIVE_MONITOR_ENABLED", True) and config.has_mysql_config():
                await asyncio.to_thread(_poll_if_due)
        except Exception:
            logger.exception("[live_monitor_scheduler] tick failed")
        try:
            await asyncio.wait_for(stop_event.wait(), timeout=20)
        except asyncio.TimeoutError:
            pass
    logger.info("[live_monitor_scheduler] stopped")
