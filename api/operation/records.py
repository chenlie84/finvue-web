"""FinVue operation API: records (record CRUD & import logs). Split from monolithic api/operation.py."""
from __future__ import annotations

import csv
import io
import json
from datetime import datetime, timedelta
from typing import Any, Optional

from fastapi import APIRouter, File, HTTPException, Request, UploadFile, Depends
from fastapi.responses import StreamingResponse

import db
import security
import logger
import store

from ._common import router, get_client_ip

@router.delete("/api/operation/live/{room_id}")
def delete_live_record(
    room_id: str,
    request: Request,
    _: dict = Depends(security.require_any_permission("home", "operation"))
) -> dict:
    """删除直播记录（仅限手工录入的记录）."""
    session = security.require_auth(request)
    username = session.get("username")
    user_id = session.get("user_id")
    ip = get_client_ip(request)
    
    # 检查记录是否存在且为手工录入
    existing = db.fetch_one(
        "SELECT id, account, start_time, notes FROM finvue_operation_live_stats WHERE room_id = %s",
        (room_id,)
    )
    if not existing:
        logger.log_delete(
            module="operation",
            target_type="live_record",
            target_id=room_id,
            title="删除直播记录失败",
            description=f"删除直播记录 {room_id} 失败",
            username=username,
            user_id=user_id,
            status="failed",
            error_message="记录不存在",
            request_ip=ip,
        )
        return {"ok": False, "error": "记录不存在"}

    # 检查是否为手工录入（notes字段包含"[手工录入]"）
    notes = existing.get("notes") or ""
    if "[手工录入]" not in notes:
        logger.log_delete(
            module="operation",
            target_type="live_record",
            target_id=room_id,
            title="删除直播记录失败",
            description=f"删除直播记录 {room_id} 失败：非手工录入",
            username=username,
            user_id=user_id,
            status="failed",
            error_message="只能删除手工录入的记录",
            request_ip=ip,
        )
        return {"ok": False, "error": "只能删除手工录入的记录，CSV导入的记录不可删除"}

    # 删除记录
    db.execute(
        "DELETE FROM finvue_operation_live_stats WHERE room_id = %s",
        (room_id,)
    )
    
    # 记录删除成功
    logger.log_delete(
        module="operation",
        target_type="live_record",
        target_id=room_id,
        title=f"删除直播记录: {existing['account']}",
        description=f"删除主播 {existing['account']} 的直播记录（开播时间：{existing.get('start_time')}）",
        username=username,
        user_id=user_id,
        status="success",
        request_ip=ip,
    )

    return {"ok": True, "deleted": room_id, "account": existing["account"]}
@router.post("/api/operation/add-live")
async def add_live_record(
    request: Request,
    _: dict = Depends(security.require_permission("admin-api"))
) -> dict:
    """手工添加直播记录."""
    body = await request.json()
    account = str(body.get("account") or "").strip()
    live_date = str(body.get("live_date") or "").strip()
    live_time = str(body.get("live_time") or "").strip()
    duration = int(body.get("duration") or 0)
    title = str(body.get("title") or "").strip()
    notes = str(body.get("notes") or "").strip()

    if not account or not live_date:
        return {"ok": False, "error": "主播和直播日期必填"}

    # 组合开始时间
    if live_time:
        start_time = f"{live_date} {live_time}:00"
    else:
        start_time = f"{live_date} 00:00:00"

    # 生成一个唯一的 room_id (用于手工录入的记录)
    import hashlib
    room_id = hashlib.md5(f"{account}{live_date}{live_time}".encode()).hexdigest()[:19]

    # 给notes添加手工录入标识（用于区分可删除的记录）
    if notes:
        notes = f"[手工录入] {notes}"
    else:
        notes = "[手工录入]"

    try:
        db.execute(
            """
            INSERT INTO finvue_operation_live_stats
            (account, room_id, title, start_time, duration, notes)
            VALUES (%s, %s, %s, %s, %s, %s)
            """,
            (account, room_id, title, start_time, duration, notes)
        )
        
        # 记录操作日志
        session = security.require_auth(request)
        username = session.get("username")
        user_id = session.get("user_id")
        ip = get_client_ip(request)
        
        logger.log_create(
            module="operation",
            target_type="live_record",
            target_id=room_id,
            title=f"手工添加直播记录: {account}",
            description=f"为主播 {account} 手工添加直播记录，开播时间：{start_time}，时长：{duration}分钟",
            username=username,
            user_id=user_id,
            status="success",
            request_ip=ip,
        )
        
        return {"ok": True, "message": "添加成功"}
    except Exception as e:
        # 记录失败日志
        session = security.require_auth(request)
        username = session.get("username") if session else None
        user_id = session.get("user_id") if session else None
        ip = get_client_ip(request)
        
        logger.log_create(
            module="operation",
            target_type="live_record",
            target_id=room_id,
            title=f"手工添加直播记录失败: {account}",
            description=f"为主播 {account} 手工添加直播记录失败",
            username=username,
            user_id=user_id,
            status="failed",
            error_message=str(e),
            request_ip=ip,
        )
        return {"ok": False, "error": str(e)}
@router.get("/api/operation/import-logs")
def get_import_logs(
    importType: Optional[str] = None,
    limit: int = 20,
    _: dict = Depends(security.require_permission("admin-api"))
) -> dict:
    """获取导入日志."""
    where = "1=1"
    params = []
    if importType:
        where = "import_type = %s"
        params.append(importType)

    rows = db.fetch_all(
        f"""
        SELECT id, import_type, file_name, record_count, account_count,
               status, error_message, imported_by, imported_at, mode
        FROM finvue_operation_import_logs
        WHERE {where}
        ORDER BY imported_at DESC
        LIMIT %s
        """,
        tuple(params + [limit])
    )
    return {"ok": True, "logs": rows or []}
