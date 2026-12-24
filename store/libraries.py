"""FinVue store."libraries" submodule (split from monolithic store.py). Domain: compliance/case/transcript/reports."""
from __future__ import annotations

import json
import os
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
import db
from .utils import parse_json, safe_object, safe_array, text, to_int, paginate, _id, _json, set_kv

def _library_get(key: str, table: str, item_key: str, page: int | None = None, page_size: int | None = None, q: str = "") -> dict[str, Any]:
    page, page_size = paginate(page or 1, page_size or 100)
    where = ""
    args: tuple[Any, ...] = ()
    if q:
        where = "WHERE raw LIKE %s"
        args = (f"%{q}%",)
    total = db.fetch_one(f"SELECT COUNT(*) AS count FROM {table} {where}", args)["count"]
    rows = db.fetch_all(
        f"SELECT raw FROM {table} {where} ORDER BY updated_at DESC, created_at DESC LIMIT %s OFFSET %s",
        (*args, page_size, (page - 1) * page_size),
    )
    return {item_key: [parse_json(row["raw"], {}) for row in rows], "total": total, "page": page, "pageSize": page_size}
def get_compliance_library(page: int | None = None, page_size: int | None = None, q: str = "") -> dict[str, Any]:
    return _library_get("compliance-library", "finvue_compliance_entries", "entries", page, page_size, q)
def save_compliance_library(payload: dict[str, Any]) -> dict[str, Any]:
    if isinstance(payload.get("entry"), dict):
        entry = append_compliance_entries([payload["entry"]])[0]
        current = get_compliance_library()
        return {**current, "entry": entry, "updatedAt": datetime.now(timezone.utc).isoformat()}

    entries = safe_array(payload.get("entries"))
    with db.cursor() as cur:
        cur.execute("DELETE FROM finvue_compliance_entries")
        for entry in entries:
            if not isinstance(entry, dict):
                continue
            entry_id = text(entry.get("id")) or _id("compliance")
            raw = {**entry, "id": entry_id}
            cur.execute(
                """
                INSERT INTO finvue_compliance_entries (id, level, title, phrase, context, suggestion, raw, updated_at)
                VALUES (%s, %s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP)
                ON DUPLICATE KEY UPDATE level = VALUES(level), title = VALUES(title), phrase = VALUES(phrase),
                  context = VALUES(context), suggestion = VALUES(suggestion), raw = VALUES(raw), updated_at = CURRENT_TIMESTAMP
                """,
                (
                    entry_id,
                    text(entry.get("level") or entry.get("riskLevel") or entry.get("zone")),
                    text(entry.get("title") or entry.get("phrase") or entry.get("original")),
                    text(entry.get("phrase") or entry.get("original") or entry.get("text")),
                    text(entry.get("context") or entry.get("contextText") or entry.get("originalContext")),
                    text(entry.get("suggestion") or entry.get("rewrite") or entry.get("safeExample")),
                    _json(raw),
                ),
            )
    return set_kv("compliance-library", {"entries": entries, "updatedAt": datetime.now(timezone.utc).isoformat()})
def append_compliance_entries(entries: list[Any]) -> list[dict[str, Any]]:
    saved: list[dict[str, Any]] = []
    with db.cursor() as cur:
        for entry in entries:
            if not isinstance(entry, dict):
                continue
            entry_id = text(entry.get("id")) or _id("compliance")
            raw = {**entry, "id": entry_id}
            cur.execute(
                """
                INSERT INTO finvue_compliance_entries (id, level, title, phrase, context, suggestion, raw, updated_at)
                VALUES (%s, %s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP)
                ON DUPLICATE KEY UPDATE level = VALUES(level), title = VALUES(title), phrase = VALUES(phrase),
                  context = VALUES(context), suggestion = VALUES(suggestion), raw = VALUES(raw), updated_at = CURRENT_TIMESTAMP
                """,
                (
                    entry_id,
                    text(entry.get("level") or entry.get("riskLevel") or entry.get("zone")),
                    text(entry.get("title") or entry.get("phrase") or entry.get("original")),
                    text(entry.get("phrase") or entry.get("original") or entry.get("text")),
                    text(entry.get("context") or entry.get("contextText") or entry.get("originalContext")),
                    text(entry.get("suggestion") or entry.get("rewrite") or entry.get("safeExample")),
                    _json(raw),
                ),
            )
            saved.append(raw)
    return saved
def get_case_library(page: int | None = None, page_size: int | None = None, q: str = "") -> dict[str, Any]:
    return _library_get("case-library", "finvue_case_entries", "entries", page, page_size, q)
def save_case_library(payload: dict[str, Any]) -> dict[str, Any]:
    if isinstance(payload.get("entry"), dict):
        entry = append_case_entries([payload["entry"]])[0]
        current = get_case_library()
        return {**current, "entry": entry, "updatedAt": datetime.now(timezone.utc).isoformat()}

    entries = safe_array(payload.get("entries"))
    with db.cursor() as cur:
        cur.execute("DELETE FROM finvue_case_entries")
        for entry in entries:
            if not isinstance(entry, dict):
                continue
            entry_id = text(entry.get("id")) or _id("case")
            raw = {**entry, "id": entry_id}
            cur.execute(
                """
                INSERT INTO finvue_case_entries (id, category, title, phrase, context, raw, updated_at)
                VALUES (%s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP)
                ON DUPLICATE KEY UPDATE category = VALUES(category), title = VALUES(title), phrase = VALUES(phrase),
                  context = VALUES(context), raw = VALUES(raw), updated_at = CURRENT_TIMESTAMP
                """,
                (entry_id, text(entry.get("category") or entry.get("type")), text(entry.get("title") or entry.get("phrase")), text(entry.get("phrase") or entry.get("text")), text(entry.get("context") or entry.get("originalContext")), _json(raw)),
            )
    return set_kv("case-library", {"entries": entries, "updatedAt": datetime.now(timezone.utc).isoformat()})
def append_case_entries(entries: list[Any]) -> list[dict[str, Any]]:
    saved: list[dict[str, Any]] = []
    with db.cursor() as cur:
        for entry in entries:
            if not isinstance(entry, dict):
                continue
            entry_id = text(entry.get("id")) or _id("case")
            raw = {**entry, "id": entry_id}
            cur.execute(
                """
                INSERT INTO finvue_case_entries (id, category, title, phrase, context, raw, updated_at)
                VALUES (%s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP)
                ON DUPLICATE KEY UPDATE category = VALUES(category), title = VALUES(title), phrase = VALUES(phrase),
                  context = VALUES(context), raw = VALUES(raw), updated_at = CURRENT_TIMESTAMP
                """,
                (
                    entry_id,
                    text(entry.get("category") or entry.get("type")),
                    text(entry.get("title") or entry.get("phrase")),
                    text(entry.get("phrase") or entry.get("quote") or entry.get("text")),
                    text(entry.get("context") or entry.get("originalContext")),
                    _json(raw),
                ),
            )
            saved.append(raw)
    return saved
def get_transcript_library(page: int | None = None, page_size: int | None = None, q: str = "") -> dict[str, Any]:
    page, page_size = paginate(page or 1, page_size or 100)
    where = ""
    args: tuple[Any, ...] = ()
    if q:
        where = "WHERE anchor_name LIKE %s OR title LIKE %s OR content LIKE %s OR raw LIKE %s"
        args = (f"%{q}%", f"%{q}%", f"%{q}%", f"%{q}%")
    total = db.fetch_one(f"SELECT COUNT(*) AS count FROM finvue_transcripts {where}", args)["count"]
    rows = db.fetch_all(
        f"SELECT raw FROM finvue_transcripts {where} ORDER BY updated_at DESC, created_at DESC LIMIT %s OFFSET %s",
        (*args, page_size, (page - 1) * page_size),
    )
    entries = [parse_json(row["raw"], {}) for row in rows]
    return {"entries": entries, "items": entries, "total": total, "page": page, "pageSize": page_size}
def save_transcript_library(payload: dict[str, Any]) -> dict[str, Any]:
    if isinstance(payload.get("entry"), dict):
        entry = append_transcript_entry(payload["entry"])
        current = get_transcript_library()
        return {**current, "entry": entry, "updatedAt": datetime.now(timezone.utc).isoformat()}

    items = safe_array(payload.get("entries") or payload.get("items") or payload.get("transcripts"))
    with db.cursor() as cur:
        cur.execute("DELETE FROM finvue_transcripts")
        for item in items:
            if not isinstance(item, dict):
                continue
            item_id = text(item.get("id")) or _id("transcript")
            anchor_name = text(item.get("anchorName") or item.get("anchor") or item.get("name"))
            # 前端传的是 sourceFileName / transcriptText，之前只找 title / fileName、
            # content / text，结果这两列永远是 NULL，SQL 层的搜索和展示都用不上。
            title = text(item.get("title") or item.get("fileName") or item.get("sourceFileName") or item.get("liveTheme"))
            content = text(
                item.get("content") or item.get("text") or item.get("transcript")
                or item.get("transcriptText")
            )
            raw = {**item, "id": item_id}
            cur.execute(
                """
                INSERT INTO finvue_transcripts (id, anchor_name, title, content, raw, updated_at)
                VALUES (%s, %s, %s, %s, %s, CURRENT_TIMESTAMP)
                ON DUPLICATE KEY UPDATE anchor_name = VALUES(anchor_name), title = VALUES(title),
                  content = VALUES(content), raw = VALUES(raw), updated_at = CURRENT_TIMESTAMP
                """,
                (item_id, anchor_name or None, title or None, content or None, _json(raw)),
            )
    payload_out = {"entries": items, "items": items, "updatedAt": datetime.now(timezone.utc).isoformat()}
    set_kv("transcript-library", payload_out)
    return payload_out
def append_transcript_entry(item: dict[str, Any]) -> dict[str, Any]:
    item_id = text(item.get("id")) or _id("transcript")
    anchor_name = text(item.get("anchorName") or item.get("anchor") or item.get("name"))
    # 同 save_transcript_library：兼容前端实际用的 sourceFileName / transcriptText
    title = text(item.get("title") or item.get("fileName") or item.get("sourceFileName") or item.get("liveTheme"))
    content = text(
        item.get("content") or item.get("text") or item.get("transcript")
        or item.get("transcriptText")
    )
    raw = {**item, "id": item_id, "anchorName": anchor_name, "title": title, "content": content}
    db.execute(
        """
        INSERT INTO finvue_transcripts (id, anchor_name, title, content, raw, updated_at)
        VALUES (%s, %s, %s, %s, %s, CURRENT_TIMESTAMP)
        ON DUPLICATE KEY UPDATE anchor_name = VALUES(anchor_name), title = VALUES(title),
          content = VALUES(content), raw = VALUES(raw), updated_at = CURRENT_TIMESTAMP
        """,
        (item_id, anchor_name or None, title or None, content or None, _json(raw)),
    )
    return raw
def delete_transcript(item_id: str) -> dict[str, Any]:
    db.execute("DELETE FROM finvue_transcripts WHERE id = %s", (item_id,))
    current = get_transcript_library()
    set_kv("transcript-library", {"entries": current["entries"], "items": current["entries"], "updatedAt": datetime.now(timezone.utc).isoformat()})
    return current
def delete_transcripts_by_anchor(anchor_name: str) -> dict[str, Any]:
    db.execute("DELETE FROM finvue_transcripts WHERE anchor_name = %s", (anchor_name,))
    current = get_transcript_library()
    set_kv("transcript-library", {"entries": current["entries"], "items": current["entries"], "updatedAt": datetime.now(timezone.utc).isoformat()})
    return current
def get_reports(page: int = 1, page_size: int = 20, q: str = "", anchor_name: str = "") -> dict[str, Any]:
    page, page_size = paginate(page, page_size)
    clauses: list[str] = []
    args: list[Any] = []
    if q:
        clauses.append("(title LIKE %s OR summary LIKE %s OR markdown LIKE %s)")
        args.extend([f"%{q}%", f"%{q}%", f"%{q}%"])
    if anchor_name:
        clauses.append("anchor_name = %s")
        args.append(anchor_name)
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    total = db.fetch_one(f"SELECT COUNT(*) AS count FROM finvue_analysis_reports {where}", tuple(args))["count"]
    rows = db.fetch_all(
        f"SELECT raw FROM finvue_analysis_reports {where} ORDER BY created_at DESC LIMIT %s OFFSET %s",
        (*args, page_size, (page - 1) * page_size),
    )
    return {"reports": [parse_json(row["raw"], {}) for row in rows], "total": total, "page": page, "pageSize": page_size}
def save_report(payload: dict[str, Any]) -> dict[str, Any]:
    report_id = text(payload.get("id")) or _id("report")
    anchor_name = text(payload.get("anchorName") or payload.get("anchor"))
    title = text(payload.get("title") or payload.get("reportTitle") or "分析报告")
    markdown = text(payload.get("markdown") or payload.get("content"))
    html = text(payload.get("html"))
    summary = text(payload.get("summary") or payload.get("conclusion"))
    raw = {**payload, "id": report_id, "anchorName": anchor_name, "title": title}
    db.execute(
        """
        INSERT INTO finvue_analysis_reports (id, anchor_name, report_type, title, markdown, html, summary, raw, updated_at)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP)
        ON DUPLICATE KEY UPDATE anchor_name = VALUES(anchor_name), report_type = VALUES(report_type),
          title = VALUES(title), markdown = VALUES(markdown), html = VALUES(html), summary = VALUES(summary),
          raw = VALUES(raw), updated_at = CURRENT_TIMESTAMP
        """,
        (report_id, anchor_name or None, text(payload.get("reportType") or payload.get("type")) or None, title, markdown or None, html or None, summary or None, _json(raw)),
    )
    return raw
def upsert_anchor_profiles(profiles: list[Any]) -> int:
    saved = 0
    with db.cursor() as cur:
        for profile in profiles:
            if not isinstance(profile, dict):
                continue
            anchor_id = text(profile.get("id") or profile.get("anchorId") or profile.get("anchorName") or profile.get("name")) or _id("anchor")
            anchor_name = text(profile.get("anchorName") or profile.get("name") or anchor_id) or "未命名主播"
            existing = None
            cur.execute("SELECT raw FROM finvue_anchor_profiles WHERE id = %s OR anchor_name = %s ORDER BY updated_at DESC LIMIT 1", (anchor_id, anchor_name))
            row = cur.fetchone()
            if row:
                existing = parse_json(row.get("raw"), {})
            raw = {**safe_object(existing), **profile, "id": anchor_id, "anchorName": anchor_name}
            old_snapshots = safe_array(safe_object(existing).get("snapshots") if existing else [])
            next_snapshots = safe_array(profile.get("snapshots"))
            if old_snapshots or next_snapshots:
                by_id: dict[str, Any] = {}
                for item in old_snapshots + next_snapshots:
                    if not isinstance(item, dict):
                        continue
                    key = text(item.get("id") or item.get("analyzedAt") or len(by_id))
                    by_id[key] = item
                raw["snapshots"] = sorted(by_id.values(), key=lambda item: str(item.get("analyzedAt") or item.get("createdAt") or ""), reverse=True)
            cur.execute(
                """
                INSERT INTO finvue_anchor_profiles (id, anchor_name, raw, updated_at)
                VALUES (%s, %s, %s, CURRENT_TIMESTAMP)
                ON DUPLICATE KEY UPDATE anchor_name = VALUES(anchor_name), raw = VALUES(raw), updated_at = CURRENT_TIMESTAMP
                """,
                (anchor_id, anchor_name, _json(raw)),
            )
            saved += 1
    return saved
