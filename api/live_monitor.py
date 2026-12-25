"""Douyin live monitor API routes."""
from __future__ import annotations

import asyncio
import shutil
import tempfile
from pathlib import Path
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import FileResponse

import config
import security
from services import live_monitor, scheduler_guard

router = APIRouter()
TASK_NAME = "live-monitor-poll"


@router.get("/api/live-monitor/settings")
def get_monitor_settings(_: dict = Depends(security.require_any_permission("data-collection", "live"))) -> dict[str, Any]:
    status = scheduler_guard.list_status((TASK_NAME,))
    return {
        "ok": True,
        "settings": live_monitor.mask_settings(),
        "scheduler": status.get(TASK_NAME, {}),
    }


@router.put("/api/live-monitor/settings")
async def update_monitor_settings(request: Request, session: dict = Depends(security.require_admin)) -> dict[str, Any]:
    body = await request.json()
    incoming = body.get("settings") if isinstance(body, dict) and isinstance(body.get("settings"), dict) else body
    try:
        saved = live_monitor.save_settings(
            incoming if isinstance(incoming, dict) else {},
            username=str(session.get("username") or ""),
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"ok": True, "settings": live_monitor.mask_settings(saved)}


@router.get("/api/live-monitor/monitors")
def list_monitors(_: dict = Depends(security.require_any_permission("data-collection", "live"))) -> dict[str, Any]:
    return {"ok": True, "monitors": live_monitor.list_monitors()}


@router.post("/api/live-monitor/monitors")
async def create_monitor(request: Request, _: dict = Depends(security.require_any_permission("data-collection", "live"))) -> dict[str, Any]:
    body = await request.json()
    try:
        monitor = live_monitor.create_monitor(body if isinstance(body, dict) else {})
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"ok": True, "monitor": monitor}


@router.patch("/api/live-monitor/monitors/{monitor_id}")
async def patch_monitor(monitor_id: str, request: Request, _: dict = Depends(security.require_any_permission("data-collection", "live"))) -> dict[str, Any]:
    body = await request.json()
    try:
        monitor = live_monitor.update_monitor(monitor_id, body if isinstance(body, dict) else {})
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"ok": True, "monitor": monitor}


@router.delete("/api/live-monitor/monitors/{monitor_id}")
def delete_monitor(monitor_id: str, _: dict = Depends(security.require_any_permission("data-collection", "live"))) -> dict[str, Any]:
    live_monitor.delete_monitor(monitor_id)
    return {"ok": True}


@router.post("/api/live-monitor/monitors/{monitor_id}/probe")
async def probe_monitor(
    monitor_id: str,
    capture: bool = Query(False, description="若已开播且已配置 ASR，顺便抓一片段转写"),
    _: dict = Depends(security.require_any_permission("data-collection", "live")),
) -> dict[str, Any]:
    try:
        return await asyncio.to_thread(live_monitor.probe_monitor, monitor_id, capture=capture)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"探测失败：{exc}") from exc


@router.post("/api/live-monitor/monitors/{monitor_id}/capture")
async def capture_monitor(monitor_id: str, _: dict = Depends(security.require_any_permission("data-collection", "live"))) -> dict[str, Any]:
    try:
        return await asyncio.to_thread(live_monitor.capture_monitor_slice, monitor_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/api/live-monitor/monitors/{monitor_id}/ingest")
async def ingest_chunk(
    monitor_id: str,
    request: Request,
    _: dict = Depends(security.require_any_permission("data-collection", "live")),
) -> dict[str, Any]:
    ctype = (request.headers.get("content-type") or "").lower()
    if "multipart/form-data" in ctype:
        form = await request.form()
        upload = form.get("file")
        transcript = str(form.get("transcript") or "").strip()
        duration_sec = int(form.get("durationSec") or 0) if str(form.get("durationSec") or "").isdigit() else 0
        if upload is not None and hasattr(upload, "read"):
            raw_bytes = await upload.read(config.MAX_UPLOAD_BYTES + 1)
            if len(raw_bytes) > config.MAX_UPLOAD_BYTES:
                raise HTTPException(status_code=413, detail="上传音频切片超过大小限制")
            suffix = Path(getattr(upload, "filename", "") or "slice.mp3").suffix or ".mp3"
            temp_dir = Path(tempfile.mkdtemp(prefix="finvue-ingest-"))
            try:
                audio_path = temp_dir / f"upload{suffix}"
                audio_path.write_bytes(raw_bytes)
                transcript = await asyncio.to_thread(live_monitor.transcribe_audio_file, audio_path)
            finally:
                shutil.rmtree(temp_dir, ignore_errors=True)
        try:
            chunk = live_monitor.ingest_transcript_chunk(
                monitor_id,
                transcript,
                duration_sec=duration_sec,
                source="upload" if upload is not None else "ingest",
            )
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return {"ok": True, "chunk": chunk}

    body = await request.json()
    payload = body if isinstance(body, dict) else {}
    try:
        chunk = live_monitor.ingest_transcript_chunk(
            monitor_id,
            str(payload.get("transcript") or ""),
            duration_sec=int(payload.get("durationSec") or 0),
            source=str(payload.get("source") or "ingest"),
            session_id=str(payload.get("sessionId") or ""),
            ai_note=str(payload.get("aiNote") or ""),
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"ok": True, "chunk": chunk}


@router.post("/api/live-monitor/monitors/{monitor_id}/archive")
async def archive_monitor_session(
    monitor_id: str,
    request: Request,
    _: dict = Depends(security.require_any_permission("data-collection", "live")),
) -> dict[str, Any]:
    session_id = ""
    try:
        body = await request.json()
        if isinstance(body, dict):
            session_id = str(body.get("sessionId") or "")
    except Exception:
        session_id = ""
    try:
        return live_monitor.archive_session(monitor_id, session_id=session_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/api/live-monitor/monitors/{monitor_id}/chunks")
def get_monitor_chunks(
    monitor_id: str,
    session_id: Optional[str] = Query(default=""),
    q: Optional[str] = Query(default=""),
    stage: Optional[str] = Query(default=""),
    limit: int = Query(80, ge=1, le=500),
    _: dict = Depends(security.require_any_permission("data-collection", "live")),
) -> dict[str, Any]:
    return {
        "ok": True,
        "chunks": live_monitor.list_chunks(
            monitor_id,
            session_id=session_id or "",
            limit=limit,
            q=q or "",
            stage=stage or "",
        ),
    }


@router.get("/api/live-monitor/monitors/{monitor_id}/timeline")
def get_monitor_timeline(
    monitor_id: str,
    _: dict = Depends(security.require_any_permission("data-collection", "live")),
) -> dict[str, Any]:
    mon = live_monitor.get_monitor(monitor_id)
    if not mon:
        raise HTTPException(status_code=404, detail="监控任务不存在")
    return {"ok": True, "monitorId": monitor_id, "timeline": mon.get("viewerTimeline") or []}


@router.get("/api/live-monitor/monitors/{monitor_id}/chunks/{chunk_id}/media")
def download_chunk_media(
    monitor_id: str,
    chunk_id: str,
    kind: str = Query("video", description="video 或 audio"),
    _: dict = Depends(security.require_any_permission("data-collection", "live")),
) -> FileResponse:
    try:
        path = live_monitor.resolve_chunk_media_path(monitor_id, chunk_id, kind)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    media_type = "video/mp4" if kind == "video" else "audio/mpeg"
    ext = "mp4" if kind == "video" else "mp3"
    return FileResponse(path, media_type=media_type, filename=f"{chunk_id}.{ext}")


@router.post("/api/live-monitor/monitors/{monitor_id}/chunks/{chunk_id}/transcribe")
async def transcribe_chunk(
    monitor_id: str,
    chunk_id: str,
    _: dict = Depends(security.require_any_permission("data-collection", "live")),
) -> dict[str, Any]:
    try:
        return await asyncio.to_thread(live_monitor.transcribe_existing_chunk, monitor_id, chunk_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/api/live-monitor/poll-now")
async def poll_all_now(_: dict = Depends(security.require_admin)) -> dict[str, Any]:
    result = await asyncio.to_thread(
        scheduler_guard.run_guarded,
        TASK_NAME,
        live_monitor.poll_due_monitors,
        source="api-manual",
    )
    return {"ok": True, "result": result}
