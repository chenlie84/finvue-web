"""FinVue store."jobs" submodule (split from monolithic store.py). Domain: job queue."""
from __future__ import annotations

import json
import os
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
import db
from .utils import parse_json, iso, paginate, _id, _json

def enqueue_job(job_type: str, payload: dict[str, Any]) -> dict[str, Any]:
    job_id = _id("job")
    db.execute(
        "INSERT INTO finvue_jobs (id, type, status, progress, payload) VALUES (%s, %s, 'queued', 0, %s)",
        (job_id, job_type, _json(payload or {})),
    )
    return get_job(job_id) or {"id": job_id, "type": job_type, "status": "queued", "progress": 0}
def _row_to_job(row: dict[str, Any] | None) -> dict[str, Any] | None:
    if not row:
        return None
    result = parse_json(row.get("result"), None)
    result_obj = result if isinstance(result, dict) else {}
    status = row["status"]
    public_status = "completed" if status == "success" else status
    return {
        "id": row["id"],
        "type": row["type"],
        "status": public_status,
        "rawStatus": status,
        "progress": int(row.get("progress") or 0),
        "payload": parse_json(row.get("payload"), {}),
        "result": result,
        "phase": result_obj.get("phase"),
        "message": result_obj.get("message"),
        "meta": result_obj.get("meta"),
        "error": row.get("error"),
        "attempts": int(row.get("attempts") or 0),
        "createdAt": iso(row.get("created_at")),
        "startedAt": iso(row.get("started_at")),
        "finishedAt": iso(row.get("finished_at")),
        "updatedAt": iso(row.get("updated_at")),
    }


def get_job(job_id: str) -> dict[str, Any] | None:
    row = db.fetch_one("SELECT * FROM finvue_jobs WHERE id = %s", (job_id,))
    return _row_to_job(row)


def list_jobs(page: int = 1, page_size: int = 20, status: str = "") -> dict[str, Any]:
    page, page_size = paginate(page, page_size)
    where = ""
    args: tuple[Any, ...] = ()
    if status:
        where = "WHERE status = %s"
        args = (status,)
    total = db.fetch_one(f"SELECT COUNT(*) AS count FROM finvue_jobs {where}", args)["count"]
    rows = db.fetch_all(
        f"SELECT * FROM finvue_jobs {where} ORDER BY created_at DESC LIMIT %s OFFSET %s",
        (*args, page_size, (page - 1) * page_size),
    )
    return {"jobs": [job for job in (_row_to_job(row) for row in rows) if job], "total": total, "page": page, "pageSize": page_size}
def update_job(job_id: str, **fields: Any) -> None:
    allowed = {"status", "progress", "result", "error", "attempts", "started_at", "finished_at"}
    parts: list[str] = []
    args: list[Any] = []
    for key, value in fields.items():
        if key not in allowed:
            continue
        parts.append(f"{key} = %s")
        args.append(_json(value) if key == "result" else value)
    if not parts:
        return
    args.append(job_id)
    db.execute(f"UPDATE finvue_jobs SET {', '.join(parts)}, updated_at = CURRENT_TIMESTAMP WHERE id = %s", tuple(args))
def retry_job(job_id: str) -> dict[str, Any] | None:
    db.execute(
        "UPDATE finvue_jobs SET status = 'queued', progress = 0, error = NULL, started_at = NULL, finished_at = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = %s",
        (job_id,),
    )
    return get_job(job_id)
def claim_next_job() -> dict[str, Any] | None:
    job_id = ""
    with db.cursor() as cur:
        try:
            cur.execute("SELECT id FROM finvue_jobs WHERE status = 'queued' ORDER BY created_at ASC LIMIT 1 FOR UPDATE SKIP LOCKED")
        except Exception:
            cur.execute("SELECT id FROM finvue_jobs WHERE status = 'queued' ORDER BY created_at ASC LIMIT 1 FOR UPDATE")
        row = cur.fetchone()
        if not row:
            return None
        job_id = row["id"]
        cur.execute(
            "UPDATE finvue_jobs SET status = 'running', attempts = attempts + 1, started_at = CURRENT_TIMESTAMP, progress = 5, updated_at = CURRENT_TIMESTAMP WHERE id = %s",
            (job_id,),
        )
    return get_job(job_id)
