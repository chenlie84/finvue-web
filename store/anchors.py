"""FinVue store."anchors" submodule (split from monolithic store.py). Domain: anchor profiles."""
from __future__ import annotations

import json
import os
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
import db
from .utils import parse_json, safe_object, safe_array, text, to_int, paginate, _id, _json, get_kv, set_kv
from .libraries import upsert_anchor_profiles

def _report_snapshot_from_raw(raw: dict[str, Any]) -> dict[str, Any]:
    report_id = text(raw.get("id")) or _id("report")
    analyzed_at = text(raw.get("analyzedAt") or raw.get("createdAt") or raw.get("updatedAt")) or datetime.now(timezone.utc).isoformat()
    return {
        "id": report_id,
        "reportId": report_id,
        "reportType": text(raw.get("reportType") or raw.get("type")) or "anchorEvaluation",
        "title": text(raw.get("title") or raw.get("reportTitle")) or "主播分析报告",
        "liveTheme": text(raw.get("liveTheme")),
        "summary": text(raw.get("summary") or raw.get("conclusion")),
        "markdown": text(raw.get("markdown") or raw.get("content")),
        "html": text(raw.get("html")),
        "aiMeta": raw.get("aiMeta") if isinstance(raw.get("aiMeta"), dict) else None,
        "analyzedAt": analyzed_at,
        "createdAt": analyzed_at,
    }
def _merge_profile_report_snapshots(profile: dict[str, Any]) -> dict[str, Any]:
    anchor_name = text(profile.get("anchorName") or profile.get("name"))
    if not anchor_name:
        return profile
    rows = db.fetch_all(
        """
        SELECT raw
        FROM finvue_analysis_reports
        WHERE anchor_name = %s
        ORDER BY created_at DESC
        LIMIT 50
        """,
        (anchor_name,),
    )
    snapshots = safe_array(profile.get("snapshots"))
    for row in rows:
        raw = parse_json(row.get("raw"), {})
        if not isinstance(raw, dict):
            continue
        snapshot = _report_snapshot_from_raw(raw)
        if snapshot.get("markdown"):
            snapshots.append(snapshot)
    if not snapshots:
        return profile
    by_key: dict[str, Any] = {}
    for item in snapshots:
        if not isinstance(item, dict):
            continue
        key = text(item.get("id") or item.get("reportId") or f"{item.get('analyzedAt')}-{item.get('reportType')}")
        if key:
            by_key[key] = item
    return {
        **profile,
        "snapshots": sorted(by_key.values(), key=lambda item: str(item.get("analyzedAt") or item.get("createdAt") or ""), reverse=True),
    }
def get_anchor_profiles(page: int | None = None, page_size: int | None = None, q: str = "") -> dict[str, Any]:
    page, page_size = paginate(page or 1, page_size or 100)
    where = ""
    args: tuple[Any, ...] = ()
    if q:
        where = "WHERE anchor_name LIKE %s"
        args = (f"%{q}%",)
    total = db.fetch_one(f"SELECT COUNT(*) AS count FROM finvue_anchor_profiles {where}", args)["count"]
    rows = db.fetch_all(
        f"SELECT raw FROM finvue_anchor_profiles {where} ORDER BY updated_at DESC, created_at DESC LIMIT %s OFFSET %s",
        (*args, page_size, (page - 1) * page_size),
    )
    profiles = []
    for row in rows:
        raw = parse_json(row["raw"], {})
        if isinstance(raw, dict):
            profiles.append(_merge_profile_report_snapshots(raw))
    return {"profiles": profiles, "total": total, "page": page, "pageSize": page_size}
def save_anchor_profiles(payload: dict[str, Any]) -> dict[str, Any]:
    if isinstance(payload.get("profile"), dict):
        upsert_anchor_profiles([payload["profile"]])
        return get_anchor_profiles()

    profiles = safe_array(payload.get("profiles"))
    if not profiles:
        return get_anchor_profiles()

    with db.cursor() as cur:
        cur.execute("DELETE FROM finvue_anchor_profiles")
        for profile in profiles:
            if not isinstance(profile, dict):
                continue
            anchor_id = text(profile.get("id") or profile.get("anchorId") or profile.get("anchorName") or profile.get("name")) or _id("anchor")
            anchor_name = text(profile.get("anchorName") or profile.get("name") or anchor_id) or "未命名主播"
            raw = {**profile, "id": anchor_id, "anchorName": anchor_name}
            cur.execute(
                """
                INSERT INTO finvue_anchor_profiles (id, anchor_name, raw, updated_at)
                VALUES (%s, %s, %s, CURRENT_TIMESTAMP)
                ON DUPLICATE KEY UPDATE anchor_name = VALUES(anchor_name), raw = VALUES(raw), updated_at = CURRENT_TIMESTAMP
                """,
                (anchor_id, anchor_name, _json(raw)),
            )
    return set_kv("anchor-profiles", {"profiles": profiles, "updatedAt": datetime.now(timezone.utc).isoformat()})
def get_anchor_roi_settings() -> dict[str, Any]:
    return get_kv("anchor-roi-settings", {"items": {}})
def save_anchor_roi_settings(payload: dict[str, Any]) -> dict[str, Any]:
    return set_kv("anchor-roi-settings", {"items": safe_object(payload.get("items")), "updatedAt": datetime.now(timezone.utc).isoformat()})
def delete_anchor_profile(anchor_id: str, anchor_name: str) -> dict[str, Any]:
    """删除主播及其所有关联数据：逐字稿、分析报告、合规库、案例库."""
    # 删除主播资料
    db.execute("DELETE FROM finvue_anchor_profiles WHERE id = %s OR anchor_name = %s", (anchor_id, anchor_name))

    # 删除逐字稿
    db.execute("DELETE FROM finvue_transcripts WHERE anchor_name = %s", (anchor_name,))

    # 删除分析报告（主播蒸馏库）
    db.execute("DELETE FROM finvue_analysis_reports WHERE anchor_name = %s", (anchor_name,))

    # 删除合规库中该主播来源的条目（从 raw JSON 中筛选 anchorName 匹配的）
    compliance_rows = db.fetch_all("SELECT id, raw FROM finvue_compliance_entries")
    for row in compliance_rows:
        raw = parse_json(row.get("raw"), {})
        if raw.get("anchorName") == anchor_name or raw.get("anchor") == anchor_name:
            db.execute("DELETE FROM finvue_compliance_entries WHERE id = %s", (row["id"],))

    # 删除案例库中该主播来源的条目
    case_rows = db.fetch_all("SELECT id, raw FROM finvue_case_entries")
    for row in case_rows:
        raw = parse_json(row.get("raw"), {})
        if raw.get("anchorName") == anchor_name or raw.get("anchor") == anchor_name:
            db.execute("DELETE FROM finvue_case_entries WHERE id = %s", (row["id"],))

    return {"ok": True, "deletedAnchor": anchor_name}
