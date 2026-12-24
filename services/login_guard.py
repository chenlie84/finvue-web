"""Login failure rate limiting.

Persists login attempts to the MySQL table ``finvue_login_attempts`` so the
lockout is shared across worker processes (and survives restarts) when MySQL is
configured. When MySQL is not configured — or a DB call fails — the guard
transparently falls back to an in-memory store so tests and local dev without a
database keep working.
"""
from __future__ import annotations

import threading
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from fastapi import HTTPException

import config
import db


LOGIN_FAILURE_LIMIT = 5
LOGIN_LOCK_MINUTES = 10

# In-memory fallback store: {attempt_key: {"fail_count", "last_failed_at", "locked_until"}}
_MEMORY: dict[str, dict[str, Any]] = {}
_MEMORY_LOCK = threading.Lock()


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _attempt_key(ip: str, username: str) -> str:
    return f"{ip or 'unknown'}:{username or 'unknown'}".lower()


def _to_db_datetime(value: datetime) -> str:
    return value.astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")


def _from_db_datetime(value: Any) -> Optional[datetime]:
    if value is None:
        return None
    if isinstance(value, datetime):
        dt = value
    else:
        dt = datetime.strptime(str(value), "%Y-%m-%d %H:%M:%S")
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt


def _use_mysql() -> bool:
    return bool(config.has_mysql_config())


def _remaining_minutes(locked_until: datetime, now: datetime) -> int:
    return int((locked_until - now).total_seconds() // 60) + 1


def check(ip: str, username: str) -> None:
    """Raise 429 if the (ip, username) key is currently locked out."""
    key = _attempt_key(ip, username)
    now = _now()

    record: Optional[dict[str, Any]] = None
    used_mysql = False
    if _use_mysql():
        try:
            record = db.fetch_one(
                "SELECT fail_count, last_failed_at, locked_until "
                "FROM finvue_login_attempts WHERE attempt_key = %s",
                (key,),
            )
            used_mysql = True
        except Exception:
            record = None

    if not used_mysql:
        with _MEMORY_LOCK:
            entry = _MEMORY.get(key)
            record = dict(entry) if entry else None

    if not record:
        return

    locked_until = _from_db_datetime(record.get("locked_until"))
    if locked_until and now < locked_until:
        remain = _remaining_minutes(locked_until, now)
        raise HTTPException(status_code=429, detail=f"登录失败次数过多，请 {remain} 分钟后再试")
    if locked_until and now >= locked_until:
        # Expired lock: clear so the next attempt starts fresh.
        clear(ip, username)


def record_failure(ip: str, username: str) -> None:
    """Record a failed login. Sets the lock once the failure limit is reached."""
    key = _attempt_key(ip, username)
    now = _now()
    locked_until = now + timedelta(minutes=LOGIN_LOCK_MINUTES)

    if _use_mysql():
        try:
            # Atomic upsert. locked_until is assigned before fail_count so that
            # `fail_count + 1` still refers to the pre-update value.
            db.execute(
                """
                INSERT INTO finvue_login_attempts
                    (attempt_key, fail_count, last_failed_at, locked_until)
                VALUES (%s, 1, %s, NULL)
                ON DUPLICATE KEY UPDATE
                    locked_until = CASE
                        WHEN fail_count + 1 >= %s THEN %s
                        ELSE locked_until
                    END,
                    last_failed_at = VALUES(last_failed_at),
                    fail_count = fail_count + 1
                """,
                (key, _to_db_datetime(now), LOGIN_FAILURE_LIMIT, _to_db_datetime(locked_until)),
            )
            return
        except Exception:
            pass

    with _MEMORY_LOCK:
        entry = _MEMORY.get(key) or {"fail_count": 0, "last_failed_at": now, "locked_until": None}
        entry["fail_count"] = int(entry.get("fail_count") or 0) + 1
        entry["last_failed_at"] = now
        if entry["fail_count"] >= LOGIN_FAILURE_LIMIT:
            entry["locked_until"] = locked_until
        _MEMORY[key] = entry


def clear(ip: str, username: str) -> None:
    """Reset the attempt counter / lock for a key."""
    key = _attempt_key(ip, username)
    with _MEMORY_LOCK:
        _MEMORY.pop(key, None)
    if _use_mysql():
        try:
            db.execute("DELETE FROM finvue_login_attempts WHERE attempt_key = %s", (key,))
        except Exception:
            pass


def reset() -> None:
    """Clear the in-memory store (used by tests)."""
    with _MEMORY_LOCK:
        _MEMORY.clear()
