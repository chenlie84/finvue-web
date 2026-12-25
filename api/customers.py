from __future__ import annotations

import csv
import io
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request, UploadFile, File, Form
from fastapi.concurrency import run_in_threadpool

import config
import db
import security
import store


router = APIRouter()


@router.get("/api/customer-library")
def get_customer_library(page: Optional[int] = None, pageSize: Optional[int] = None, q: str = "", mode: str = "", _: dict = Depends(security.require_permission("customer-library"))) -> dict:
    return store.get_customer_library(page, pageSize, q, mode)


@router.post("/api/customer-library")
async def post_customer_library(request: Request, _: dict = Depends(security.require_permission("customer-library"))) -> dict:
    return store.save_customer_library(await request.json())


@router.get("/api/customer-trends-summary")
def get_customer_trends(anchorName: str = "", _: dict = Depends(security.require_permission("customer-library"))) -> dict:
    try:
        return store.get_customer_trends_summary(anchorName)
    except Exception as e:
        import traceback
        print(f"[customer-trends] Error: {e}")
        traceback.print_exc()
        return {"ok": False, "error": str(e), "anchorGroups": [], "stats": {"customerCount": 0, "anchorCount": 0}}


@router.get("/api/fans-trend/top200")
def get_fans_trend_top200(anchorName: str, _: dict = Depends(security.require_permission("home"))) -> dict:
    """TOP200粉丝全员趋势看板API - 复刻top200报告的计算逻辑."""
    try:
        return store.get_fans_trend_top200(anchorName)
    except Exception as e:
        import traceback
        print(f"[fans-trend-top200] Error: {e}")
        traceback.print_exc()
        return {"ok": False, "error": str(e)}


def _decode_csv_bytes(content: bytes) -> str:
    for enc in ("utf-8-sig", "utf-8", "gb18030"):
        try:
            return content.decode(enc)
        except UnicodeDecodeError:
            continue
    raise ValueError("CSV 文件编码无法识别，请使用 UTF-8 或 GB18030 保存后重试")


def _import_customer_profiles_sync(content: bytes, filename: str, mode: str, username: str) -> dict:
    text = _decode_csv_bytes(content)
    reader = csv.DictReader(io.StringIO(text))

    rows_to_insert = []
    for row in reader:
        customer_id = row.get('客户ID') or row.get('customer_id')
        if not customer_id:
            continue
        customer_name = row.get('客户名称') or row.get('customer_name') or ''
        anchor_name = row.get('主播名称') or row.get('latest_anchor_name') or ''
        analyzed_at = row.get('最近分析时间') or row.get('latest_analyzed_at')
        live_theme = row.get('最近直播主题') or row.get('latest_live_theme') or ''
        latest_rank = int(row.get('最近排名') or row.get('latest_rank') or 0)
        best_rank = int(row.get('最佳排名') or row.get('best_rank') or 0)
        avg_watch = int(row.get('平均观看时长') or row.get('avg_watch_seconds') or 0)

        analyzed_at_str = ''
        if analyzed_at:
            try:
                dt = datetime.strptime(analyzed_at.strip(), '%Y-%m-%d %H:%M:%S')
                analyzed_at_str = dt.strftime('%Y-%m-%d %H:%M:%S')
            except ValueError:
                pass

        rows_to_insert.append((
            customer_id, customer_name, anchor_name, analyzed_at_str,
            live_theme, latest_rank, best_rank, avg_watch,
        ))

    if not rows_to_insert:
        return {"ok": False, "error": "CSV 中未找到有效客户档案数据"}

    # 解析全部校验通过后再执行覆盖清空，避免坏文件把现网数据先清光
    if mode == "overwrite":
        db.execute_multi([
            "SET FOREIGN_KEY_CHECKS = 0",
            "TRUNCATE TABLE finvue_customer_profiles",
            "TRUNCATE TABLE finvue_customer_sessions",
            "SET FOREIGN_KEY_CHECKS = 1"
        ])

    batch_size = 500
    for i in range(0, len(rows_to_insert), batch_size):
        _insert_profiles_batch(rows_to_insert[i : i + batch_size])

    count = len(rows_to_insert)
    db.execute(
        """INSERT INTO finvue_operation_import_logs
        (import_type, file_name, record_count, status, imported_by, imported_at, mode)
        VALUES (%s, %s, %s, 'success', %s, NOW(), %s)""",
        ('customer_profiles', filename, count, username, mode)
    )
    return {"ok": True, "message": f"成功导入 {count} 条客户档案（{mode}模式）", "count": count}


@router.post("/api/customer-library/import-profiles")
async def import_customer_profiles(
    file: UploadFile = File(...),
    mode: str = Form("increment"),  # increment 或 overwrite
    session: dict = Depends(security.require_permission("admin-api"))
) -> dict:
    """导入客户档案 CSV."""
    filename = file.filename or ""
    if not filename.lower().endswith('.csv'):
        return {"ok": False, "error": "请上传 CSV 文件"}

    content = await file.read()
    if len(content) > config.MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail=f"文件超过限制：{config.MAX_UPLOAD_BYTES} bytes")

    username = str(session.get("username") or "admin")
    try:
        return await run_in_threadpool(_import_customer_profiles_sync, content, filename, mode, username)
    except Exception as e:
        db.execute(
            """INSERT INTO finvue_operation_import_logs
            (import_type, file_name, record_count, status, error_message, imported_by, imported_at, mode)
            VALUES (%s, %s, 0, 'failed', %s, %s, NOW(), %s)""",
            ('customer_profiles', filename, str(e), username, mode)
        )
        return {"ok": False, "error": str(e)}


def _insert_profiles_batch(batch: list) -> None:
    """批量插入客户档案 - 使用 executemany."""
    args_list = []
    for b in batch:
        args_list.append((b[0], b[1], b[2], b[3] or None, b[4], b[5], b[6], b[7], '[]', '[]', '{}'))
    
    db.executemany(
        """INSERT INTO finvue_customer_profiles
        (customer_id, customer_name, latest_anchor_name, latest_analyzed_at,
         latest_live_theme, latest_rank, best_rank, avg_watch_seconds, labels, tags, raw)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        ON DUPLICATE KEY UPDATE
        customer_name = VALUES(customer_name),
        latest_anchor_name = VALUES(latest_anchor_name),
        latest_analyzed_at = VALUES(latest_analyzed_at),
        latest_live_theme = VALUES(latest_live_theme),
        latest_rank = VALUES(latest_rank),
        best_rank = VALUES(best_rank),
        avg_watch_seconds = VALUES(avg_watch_seconds),
        updated_at = NOW()""",
        args_list
    )


def _import_customer_sessions_sync(content: bytes, filename: str, mode: str, username: str) -> dict:
    text = _decode_csv_bytes(content)
    reader = csv.DictReader(io.StringIO(text))

    rows_to_insert = []
    for row in reader:
        session_id = row.get('场次ID') or row.get('session_id')
        if not session_id:
            continue

        customer_id = row.get('客户ID') or row.get('customer_id') or ''
        anchor_name = row.get('主播名称') or row.get('anchor_name') or ''
        room_id = row.get('直播间ID') or row.get('room_id') or ''
        live_theme = row.get('直播主题') or row.get('live_theme') or ''
        report_type = row.get('报告类型') or row.get('report_type') or ''
        metric_type = row.get('指标类型') or row.get('metric_type') or ''
        metric_value = row.get('指标值') or row.get('metric_value') or ''
        watch_rank = int(row.get('观看排名') or row.get('watch_rank') or 0)
        watch_seconds = int(row.get('观看时长秒') or row.get('watch_duration_seconds') or 0)
        analyzed_at = row.get('分析时间') or row.get('analyzed_at')
        source_file = row.get('来源文件') or row.get('source_file') or ''

        analyzed_at_str = ''
        if analyzed_at:
            try:
                dt = datetime.strptime(analyzed_at.strip(), '%Y-%m-%d %H:%M:%S')
                analyzed_at_str = dt.strftime('%Y-%m-%d %H:%M:%S')
            except ValueError:
                pass

        rows_to_insert.append((
            session_id, customer_id, anchor_name, room_id, live_theme,
            report_type, metric_type, metric_value, watch_rank,
            watch_seconds, analyzed_at_str, source_file,
        ))

    if not rows_to_insert:
        return {"ok": False, "error": "CSV 中未找到有效客户会话数据"}

    if mode == "overwrite":
        db.execute_multi([
            "SET FOREIGN_KEY_CHECKS = 0",
            "TRUNCATE TABLE finvue_customer_sessions",
            "SET FOREIGN_KEY_CHECKS = 1"
        ])

    batch_size = 500
    for i in range(0, len(rows_to_insert), batch_size):
        _insert_sessions_batch(rows_to_insert[i : i + batch_size])

    count = len(rows_to_insert)
    db.execute(
        """INSERT INTO finvue_operation_import_logs
        (import_type, file_name, record_count, status, imported_by, imported_at, mode)
        VALUES (%s, %s, %s, 'success', %s, NOW(), %s)""",
        ('customer_sessions', filename, count, username, mode)
    )
    return {"ok": True, "message": f"成功导入 {count} 条客户会话（{mode}模式）", "count": count}


@router.post("/api/customer-library/import-sessions")
async def import_customer_sessions(
    file: UploadFile = File(...),
    mode: str = Form("increment"),  # increment 或 overwrite
    session: dict = Depends(security.require_permission("admin-api"))
) -> dict:
    """导入客户会话 CSV."""
    filename = file.filename or ""
    if not filename.lower().endswith('.csv'):
        return {"ok": False, "error": "请上传 CSV 文件"}

    content = await file.read()
    if len(content) > config.MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail=f"文件超过限制：{config.MAX_UPLOAD_BYTES} bytes")

    username = str(session.get("username") or "admin")
    try:
        return await run_in_threadpool(_import_customer_sessions_sync, content, filename, mode, username)
    except Exception as e:
        db.execute(
            """INSERT INTO finvue_operation_import_logs
            (import_type, file_name, record_count, status, error_message, imported_by, imported_at, mode)
            VALUES (%s, %s, 0, 'failed', %s, %s, NOW(), %s)""",
            ('customer_sessions', filename, str(e), username, mode)
        )
        return {"ok": False, "error": str(e)}


def _insert_sessions_batch(batch: list) -> None:
    """批量插入客户会话 - 使用 executemany."""
    args_list = []
    for b in batch:
        args_list.append((b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7], b[8], b[9], b[10] or None, b[11], '{}'))
    
    db.executemany(
        """INSERT INTO finvue_customer_sessions
        (session_id, customer_id, anchor_name, room_id, live_theme,
         report_type, metric_type, metric_value, watch_rank,
         watch_duration_seconds, analyzed_at, source_file, raw)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        ON DUPLICATE KEY UPDATE
        anchor_name = VALUES(anchor_name),
        room_id = VALUES(room_id),
        live_theme = VALUES(live_theme),
        report_type = VALUES(report_type),
        metric_type = VALUES(metric_type),
        metric_value = VALUES(metric_value),
        watch_rank = VALUES(watch_rank),
        watch_duration_seconds = VALUES(watch_duration_seconds),
        analyzed_at = VALUES(analyzed_at),
        source_file = VALUES(source_file),
        updated_at = NOW()""",
        args_list
    )
