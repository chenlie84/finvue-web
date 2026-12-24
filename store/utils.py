"""FinVue store."utils" submodule (split from monolithic store.py). Domain: pure helpers."""
from __future__ import annotations

import json
import os
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
import db
from ._common import LEGACY_INTERNAL_AI_PROVIDER_IDS, LEGACY_INTERNAL_AI_PROVIDER_HOST_MARKERS, PERMISSION_KEYS

def _json(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))
def parse_json(value: Any, fallback: Any = None) -> Any:
    if value is None:
        return fallback
    if isinstance(value, (dict, list)):
        return value
    try:
        return json.loads(value)
    except Exception:
        return fallback
def iso(value: Any) -> str:
    if not value:
        return ""
    if isinstance(value, datetime):
        return value.replace(tzinfo=timezone.utc).isoformat().replace("+00:00", "Z")
    return str(value)
def text(value: Any) -> str:
    return str(value or "").strip()
def to_int(value: Any, default: int = 0) -> int:
    raw = str(value or "").replace(",", "").strip()
    if not raw:
        return default
    import re

    match = re.search(r"-?\d+(\.\d+)?", raw)
    if not match:
        return default
    try:
        return int(float(match.group(0)))
    except Exception:
        return default
def safe_array(value: Any) -> list[Any]:
    return value if isinstance(value, list) else []
def safe_object(value: Any) -> dict[str, Any]:
    return value if isinstance(value, dict) else {}
def merge_ai_providers(providers: Any) -> list[dict[str, Any]]:
    merged: dict[str, dict[str, Any]] = {}
    ordered_ids: list[str] = []
    for provider in safe_array(providers):
        if not isinstance(provider, dict):
            continue
        provider_id = str(provider.get("id") or "").strip()
        if not provider_id:
            continue
        base_url = text(provider.get("baseUrl") or provider.get("url")).lower()
        if provider_id in LEGACY_INTERNAL_AI_PROVIDER_IDS or any(marker in base_url for marker in LEGACY_INTERNAL_AI_PROVIDER_HOST_MARKERS):
            continue
        if provider_id not in merged:
            ordered_ids.append(provider_id)
        merged[provider_id] = {**provider}
    return sorted([merged[item_id] for item_id in ordered_ids if item_id in merged], key=lambda item: int(item.get("priority") or 999))
def normalize_user_permissions(role: str = "user", permissions: Any = None) -> dict[str, bool]:
    if role == "admin":
        return {key: True for key in PERMISSION_KEYS}
    raw = safe_object(permissions)
    return {key: bool(raw.get(key)) for key in PERMISSION_KEYS}
def _id(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:16]}"
def _dt(value: Any) -> str | None:
    if not value:
        return None
    if isinstance(value, datetime):
        return value.strftime("%Y-%m-%d %H:%M:%S")
    raw = str(value).replace("Z", "+00:00")
    try:
        return datetime.fromisoformat(raw).strftime("%Y-%m-%d %H:%M:%S")
    except Exception:
        return None
def paginate(page: int = 1, page_size: int = 20) -> tuple[int, int]:
    page = max(1, int(page or 1))
    page_size = min(100, max(1, int(page_size or 20)))
    return page, page_size
def get_kv(key: str, fallback: Any = None) -> Any:
    row = db.fetch_one("SELECT value FROM finvue_app_kv WHERE `key` = %s", (key,))
    return parse_json(row.get("value") if row else None, fallback)
def set_kv(key: str, value: Any) -> Any:
    db.execute(
        """
        INSERT INTO finvue_app_kv (`key`, value, updated_at)
        VALUES (%s, %s, CURRENT_TIMESTAMP)
        ON DUPLICATE KEY UPDATE value = VALUES(value), updated_at = CURRENT_TIMESTAMP
        """,
        (key, _json(value)),
    )
    return value
