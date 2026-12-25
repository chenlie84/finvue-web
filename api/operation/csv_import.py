"""FinVue operation API: csv_import (CSV upload import). Split from monolithic api/operation.py."""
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

LIVE_FIELD_MAP = {
    "账号名称": "account",
    "直播id": "room_id",
    "room_id": "room_id",
    "account": "account",
    "直播标题": "title",
    "title": "title",
    "开播时间": "start_time",
    "startTime": "start_time",
    "关播时间": "end_time",
    "endTime": "end_time",
    "直播时长": "duration",
    "duration": "duration",
    "峰值人数": "pcu",
    "pcu": "pcu",
    "平均人数": "acu",
    "acu": "acu",
    "收获音浪": "earn_score",
    "earnScore": "earn_score",
    "粉丝音浪": "fans_earn_score",
    "fansEarnScore": "fans_earn_score",
    "非粉音浪": "non_fans_earn_score",
    "nonFansEarnScore": "non_fans_earn_score",
    "首次送礼用户音浪": "first_earn_score",
    "firstEarnScore": "first_earn_score",
    "送礼人数": "consume_ucnt",
    "consumeUcnt": "consume_ucnt",
    "送礼粉丝人数": "fans_consume_ucnt",
    "fansConsumeUcnt": "fans_consume_ucnt",
    "送礼非粉人数": "non_fans_consume_ucnt",
    "nonFansConsumeUcnt": "non_fans_consume_ucnt",
    "首次送礼人数": "first_consume_ucnt",
    "firstConsumeUcnt": "first_consume_ucnt",
    "预计收入": "expected_total_income",
    "expectedTotalIncome": "expected_total_income",
    "曝光人数": "show_ucnt",
    "showUcnt": "show_ucnt",
    "观看人数": "watch_ucnt",
    "watchUcnt": "watch_ucnt",
    "观看粉丝人数": "fans_watch_ucnt",
    "fansWatchUcnt": "fans_watch_ucnt",
    "观看非粉人数": "non_fans_watch_ucnt",
    "nonFansWatchUcnt": "non_fans_watch_ucnt",
    "涨粉人数": "follow_ucnt",
    "followUcnt": "follow_ucnt",
    "掉粉人数": "unfollow_ucnt",
    "unfollowUcnt": "unfollow_ucnt",
    "加团人数": "join_fansclub_ucnt",
    "joinFansClubUcnt": "join_fansclub_ucnt",
    "人均停留时长": "avg_watch_duration",
    "avgWatchDuration": "avg_watch_duration",
    "粉丝人均停留时长": "fans_avg_watch_duration",
    "fansAvgWatchDuration": "fans_avg_watch_duration",
    "非粉人均停留时长": "non_fans_avg_watch_duration",
    "nonFansAvgWatchDuration": "non_fans_avg_watch_duration",
    "评论人数": "comment_ucnt",
    "commentUcnt": "comment_ucnt",
    "评论粉丝人数": "fans_comment_ucnt",
    "fansCommentUcnt": "fans_comment_ucnt",
    "评论非粉人数": "non_fans_comment_ucnt",
    "nonFansCommentUcnt": "non_fans_comment_ucnt",
    "点赞次数": "like_cnt",
    "likeCnt": "like_cnt",
    "点赞粉丝次数": "fans_like_cnt",
    "fansLikeCnt": "fans_like_cnt",
    "点赞非粉次数": "non_fans_like_cnt",
    "nonFansLikeCnt": "non_fans_like_cnt",
    "分享次数": "share_cnt",
    "shareCnt": "share_cnt",
    "分享粉丝次数": "fans_share_cnt",
    "fansShareCnt": "fans_share_cnt",
    "分享非粉次数": "non_fans_share_cnt",
    "nonFansShareCnt": "non_fans_share_cnt",
    "曝光分布": "show_cnt_dist",
    "showCntDist": "show_cnt_dist",
    "观看分布": "watch_ucnt_dist",
    "watchUcntDist": "watch_ucnt_dist",
    "群内粉丝": "fans_in_group",
    "fansInGroup": "fans_in_group",
    "群外粉丝": "fans_out_group",
    "fansOutGroup": "fans_out_group",
    "观看率": "watch_u_rate",
    "watchURate": "watch_u_rate",
    "涨粉率": "follow_u_rate",
    "followURate": "follow_u_rate",
    "评论率": "comment_u_rate",
    "commentURate": "comment_u_rate",
    "送礼率": "consume_u_rate",
    "consumeURate": "consume_u_rate",
    "粉丝观看率": "fans_watch_u_rate",
    "fansWatchURate": "fans_watch_u_rate",
    "粉丝评论率": "fans_comment_u_rate",
    "fansCommentURate": "fans_comment_u_rate",
    "粉丝点赞率": "fans_like_rate",
    "fansLikeRate": "fans_like_rate",
    "粉丝分享率": "fans_share_rate",
    "fansShareRate": "fans_share_rate",
    "粉丝送礼率": "fans_consume_u_rate",
    "fansConsumeURate": "fans_consume_u_rate",
    "群内粉丝率": "fans_in_group_rate",
    "fansInGroupRate": "fans_in_group_rate",
    "创建时间": "created_at",
    "created_at": "created_at",
}
VIDEO_FIELD_MAP = {
    "账号名称": "account",
    "主播账号": "account",
    "account": "account",
    "视频ID": "video_id",
    "video_id": "video_id",
    "作品名称": "title",
    "视频标题": "title",
    "title": "title",
    "发布时间": "publish_time",
    "publish_time": "publish_time",
    "体裁": "duration_type",
    "duration_type": "duration_type",
    "播放量": "play_count",
    "play_count": "play_count",
    "播放量(万)": "play_count",
    "点赞数": "like_count",
    "like_count": "like_count",
    "评论数": "comment_count",
    "comment_count": "comment_count",
    "分享数": "share_count",
    "share_count": "share_count",
    "完播率": "completion_rate",
    "completion_rate": "completion_rate",
    "5s完播率": "5s_completion_rate",
    "5s_completion_rate": "5s_completion_rate",
    "2s跳出率": "2s_exit_rate",
    "2s_exit_rate": "2s_exit_rate",
    "互动率": "interaction_rate",
    "interaction_rate": "interaction_rate",
    "涨粉": "follow_count",
    "涨粉数": "follow_count",
    "粉丝增量": "follow_count",
    "follow_count": "follow_count",
}
def _parse_csv_field(value: str, field_name: str) -> Any:
    """解析 CSV 字段值."""
    value = str(value or "").strip()
    # 去掉值周围可能存在的额外引号
    if value.startswith('"') and value.endswith('"'):
        value = value[1:-1].strip()
    if not value or value in ("nan", "NaN", "null", "NULL", "-"):
        return None

    # 处理百分比
    if "%" in value:
        try:
            return float(value.replace("%", "").strip())
        except ValueError:
            return None

    # 处理带单位的数字 (如 "0.96万")
    if "万" in value:
        try:
            num = float(value.replace("万", "").strip())
            return int(num * 10000)
        except ValueError:
            return None

    # 处理时间字段
    time_fields = ("start_time", "end_time", "publish_time", "created_at")
    if field_name in time_fields:
        try:
            # 支持多种时间格式
            # 先处理 ISO 8601 格式带毫秒 (如 2026-05-09T07:41:21.000Z)
            if "T" in value and value.endswith("Z"):
                # 去掉 Z 和毫秒部分
                value_clean = value.rstrip("Z")
                if "." in value_clean:
                    value_clean = value_clean.split(".")[0]
                try:
                    dt = datetime.strptime(value_clean, "%Y-%m-%dT%H:%M:%S")
                    return dt.strftime("%Y-%m-%d %H:%M:%S")
                except ValueError:
                    pass

            for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%d", "%m-%d %H:%M:%S"):
                try:
                    dt = datetime.strptime(value, fmt)
                    if fmt == "%m-%d %H:%M:%S":
                        # 补充年份
                        dt = dt.replace(year=datetime.now().year)
                    return dt.strftime("%Y-%m-%d %H:%M:%S")
                except ValueError:
                    continue
            return None
        except Exception:
            return None

    # 尝试数字解析
    try:
        if "." in value:
            return float(value)
        return int(value)
    except ValueError:
        return value
def _import_live_csv(content: str) -> dict:
    """导入直播数据 CSV."""
    reader = csv.DictReader(io.StringIO(content))
    records = []
    skipped = 0

    for row in reader:
        mapped = {}
        for csv_key, value in row.items():
            db_key = LIVE_FIELD_MAP.get(csv_key.strip())
            if db_key:
                parsed = _parse_csv_field(value, db_key)
                if parsed is not None:
                    mapped[db_key] = parsed

        # 必要字段检查
        if not mapped.get("room_id") or not mapped.get("account"):
            skipped += 1
            continue

        # 默认值填充
        for col in ("duration", "pcu", "acu", "earn_score", "watch_ucnt", "follow_ucnt"):
            if mapped.get(col) is None:
                mapped[col] = 0

        records.append(mapped)

    if not records:
        return {"ok": False, "error": "无有效数据", "imported": 0, "skipped": skipped}

    # 批量插入 (先删除相同 room_id 的记录)
    conn = db.get_connection(autocommit=True)
    try:
        cur = conn.cursor()
        room_ids = [r["room_id"] for r in records]
        cur.execute(
            "DELETE FROM finvue_operation_live_stats WHERE room_id IN (%s)" % ",".join(["%s"] * len(room_ids)),
            room_ids
        )

        # 插入新数据（取所有行字段并集，并加反引号保护列标识符）
        cols = list(dict.fromkeys(k for rec in records for k in rec.keys()))
        col_names = ", ".join(f"`{c}`" for c in cols)
        placeholders = ", ".join(["%s"] * len(cols))
        sql = f"INSERT INTO finvue_operation_live_stats ({col_names}) VALUES ({placeholders})"

        rows_values = [[rec.get(c) for c in cols] for rec in records]
        cur.executemany(sql, rows_values)

        cur.close()
    finally:
        conn.close()

    accounts = len(set(r["account"] for r in records))
    return {"ok": True, "imported": len(records), "skipped": skipped, "accounts": accounts}
def _import_video_csv(content: str) -> dict:
    """导入短视频数据 CSV."""
    reader = csv.DictReader(io.StringIO(content))
    records = []
    skipped = 0

    for row in reader:
        mapped = {}
        for csv_key, value in row.items():
            db_key = VIDEO_FIELD_MAP.get(csv_key.strip())
            if db_key:
                parsed = _parse_csv_field(value, db_key)
                if parsed is not None:
                    mapped[db_key] = parsed

        # 必要字段检查
        if not mapped.get("account") or not mapped.get("title"):
            skipped += 1
            continue

        # 默认值填充
        for col in ("play_count", "like_count", "follow_count"):
            if mapped.get(col) is None:
                mapped[col] = 0

        records.append(mapped)

    if not records:
        return {"ok": False, "error": "无有效数据", "imported": 0, "skipped": skipped}

    # 批量插入 (按 video_id 或 account+title+publish_time 去重)
    conn = db.get_connection(autocommit=True)
    try:
        cur = conn.cursor()

        # 收集有 video_id 的记录
        with_video_id = [r for r in records if r.get("video_id")]
        without_video_id = [r for r in records if not r.get("video_id")]

        # 按 video_id 删除再插入
        if with_video_id:
            video_ids = list(set(r["video_id"] for r in with_video_id))
            cur.execute(
                "DELETE FROM finvue_operation_video_stats WHERE video_id IN (%s)" % ",".join(["%s"] * len(video_ids)),
                video_ids
            )

        # 按 account+title+publish_time 删除再插入（用于无 video_id 的情况）
        if without_video_id:
            for rec in without_video_id:
                cur.execute(
                    "DELETE FROM finvue_operation_video_stats WHERE account = %s AND title = %s AND publish_time = %s",
                    (rec["account"], rec["title"], rec.get("publish_time"))
                )

        cols = list(dict.fromkeys(k for rec in records for k in rec.keys()))
        col_names = ", ".join(f"`{c}`" for c in cols)
        placeholders = ", ".join(["%s"] * len(cols))
        sql = f"INSERT INTO finvue_operation_video_stats ({col_names}) VALUES ({placeholders})"

        rows_values = [[rec.get(c) for c in cols] for rec in records]
        cur.executemany(sql, rows_values)

        cur.close()
    finally:
        conn.close()

    accounts_count = len(set(r["account"] for r in records))
    return {"ok": True, "imported": len(records), "skipped": skipped, "accounts": accounts_count}
@router.post("/api/operation/import-live")
async def import_live_data(
    request: Request,
    file: UploadFile = File(...),
    _: dict = Depends(security.require_permission("admin-api"))
) -> dict:
    """上传直播数据 CSV."""
    if not file.filename or not file.filename.endswith(".csv"):
        raise HTTPException(status_code=400, detail="请上传 CSV 文件")

    content = await file.read()
    try:
        text = content.decode("utf-8-sig")  # 支持 BOM
    except UnicodeDecodeError:
        text = content.decode("gbk")

    result = _import_live_csv(text)

    session = security.require_auth(request)
    username = session.get("username")
    user_id = session.get("user_id")
    ip = get_client_ip(request)

    # 记录导入日志
    if result.get("ok"):
        db.execute(
            """
            INSERT INTO finvue_operation_import_logs
            (import_type, file_name, record_count, account_count, status, imported_by)
            VALUES ('live', %s, %s, %s, 'success', %s)
            """,
            (file.filename, result["imported"], result.get("accounts", 0), username)
        )
        # 记录操作日志
        logger.log_import(
            module="operation",
            title=f"导入直播数据: {file.filename}",
            description=f"导入 {result['imported']} 条直播记录，涉及 {result.get('accounts', 0)} 个主播账号",
            username=username,
            user_id=user_id,
            record_count=result["imported"],
            status="success",
            request_ip=ip,
        )
    else:
        # 记录导入失败日志
        logger.log_import(
            module="operation",
            title=f"导入直播数据失败: {file.filename}",
            description=f"导入直播数据失败",
            username=username,
            user_id=user_id,
            status="failed",
            error_message=result.get("error"),
            request_ip=ip,
        )

    return result
@router.post("/api/operation/import-video")
async def import_video_data(
    request: Request,
    file: UploadFile = File(...),
    _: dict = Depends(security.require_permission("admin-api"))
) -> dict:
    """上传短视频数据 CSV."""
    if not file.filename or not file.filename.endswith(".csv"):
        raise HTTPException(status_code=400, detail="请上传 CSV 文件")

    content = await file.read()
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = content.decode("gbk")

    result = _import_video_csv(text)

    session = security.require_auth(request)
    username = session.get("username")
    user_id = session.get("user_id")
    ip = get_client_ip(request)

    if result.get("ok"):
        db.execute(
            """
            INSERT INTO finvue_operation_import_logs
            (import_type, file_name, record_count, account_count, status, imported_by)
            VALUES ('video', %s, %s, %s, 'success', %s)
            """,
            (file.filename, result["imported"], result.get("accounts", 0), username)
        )
        # 记录操作日志
        logger.log_import(
            module="operation",
            title=f"导入短视频数据: {file.filename}",
            description=f"导入 {result['imported']} 条短视频记录，涉及 {result.get('accounts', 0)} 个主播账号",
            username=username,
            user_id=user_id,
            record_count=result["imported"],
            status="success",
            request_ip=ip,
        )
    else:
        logger.log_import(
            module="operation",
            title=f"导入短视频数据失败: {file.filename}",
            description=f"导入短视频数据失败",
            username=username,
            user_id=user_id,
            status="failed",
            error_message=result.get("error"),
            request_ip=ip,
        )

    return result
