"""FinVue operation API: online_import (remote-DB online import). Split from monolithic api/operation.py."""
from __future__ import annotations

import csv
import io
import json
from datetime import datetime, timedelta
from typing import Any, Optional

from fastapi import APIRouter, File, HTTPException, Request, UploadFile, Depends
from fastapi.responses import StreamingResponse

import config
import db
import security
import logger
import store

from ._common import router, _to_int, get_client_ip

def _get_remote_db_settings() -> dict[str, Any]:
    saved = store.get_remote_db_settings()
    has_saved = bool(saved.get("host") or saved.get("database") or saved.get("user"))
    if has_saved:
        return saved
    return {
        "enabled": True,
        "host": config.REMOTE_DB_HOST,
        "port": config.REMOTE_DB_PORT,
        "database": config.REMOTE_DB_DATABASE,
        "user": config.REMOTE_DB_USER,
        "password": config.REMOTE_DB_PASSWORD,
    }
def _has_remote_db_config() -> bool:
    settings = _get_remote_db_settings()
    return bool(settings.get("enabled") and settings.get("host") and settings.get("database") and settings.get("user"))
def _get_remote_db_connection():
    """获取远程数据库连接."""
    import pymysql
    settings = _get_remote_db_settings()
    return pymysql.connect(
        host=settings.get("host") or "",
        port=int(settings.get("port") or 3306),
        user=settings.get("user") or "",
        password=settings.get("password") or "",
        database=settings.get("database") or "",
        connect_timeout=30,
        charset='utf8mb4'
    )
@router.post("/api/operation/online-import-live")
def online_import_live_data(
    request: Request,
    session: dict = Depends(security.require_permission("admin-api"))
) -> dict:
    """从远程数据库在线导入直播数据."""
    if not _has_remote_db_config():
        return {"ok": False, "error": "远程数据库未配置"}

    username = session.get("username")
    ip = get_client_ip(request)

    try:
        # 判断本地表状态：是否为空、最新数据时间
        local_count = db.fetch_one("SELECT COUNT(*) AS count FROM finvue_operation_live_stats")["count"]
        local_max_time = None
        if local_count > 0:
            result = db.fetch_one("SELECT MAX(start_time) AS max_time FROM finvue_operation_live_stats")
            local_max_time = result.get("max_time")
        
        is_full_import = local_count == 0
        import_mode = "全量导入" if is_full_import else "增量导入"
        
        # 连接远程数据库
        remote_conn = _get_remote_db_connection()
        try:
            remote_cursor = remote_conn.cursor()
            try:
                # 构建查询：全量导入不加时间条件，增量导入只查比本地最新时间更新的数据
                if is_full_import:
                    remote_cursor.execute("""
                        SELECT account, room_id, title, startTime, endTime, duration,
                               pcu, acu, earnScore, fansEarnScore, nonFansEarnScore, firstEarnScore,
                               consumeUcnt, fansConsumeUcnt, nonFansConsumeUcnt, firstConsumeUcnt,
                               expectedTotalIncome, showUcnt, watchUcnt, fansWatchUcnt, nonFansWatchUcnt,
                               followUcnt, unfollowUcnt, joinFansClubUcnt,
                               avgWatchDuration, fansAvgWatchDuration, nonFansAvgWatchDuration,
                               commentUcnt, fansCommentUcnt, nonFansCommentUcnt,
                               likeCnt, fansLikeCnt, nonFansLikeCnt,
                               shareCnt, fansShareCnt, nonFansShareCnt,
                               fansInGroup, fansOutGroup,
                               watchURate, followURate, commentURate, consumeURate,
                               fansWatchURate, fansCommentURate, fansLikeRate, fansShareRate, fansConsumeURate, fansInGroupRate,
                               created_at
                        FROM douyin_creator_live_overview
                        ORDER BY startTime DESC
                    """)
                else:
                    remote_cursor.execute("""
                        SELECT account, room_id, title, startTime, endTime, duration,
                               pcu, acu, earnScore, fansEarnScore, nonFansEarnScore, firstEarnScore,
                               consumeUcnt, fansConsumeUcnt, nonFansConsumeUcnt, firstConsumeUcnt,
                               expectedTotalIncome, showUcnt, watchUcnt, fansWatchUcnt, nonFansWatchUcnt,
                               followUcnt, unfollowUcnt, joinFansClubUcnt,
                               avgWatchDuration, fansAvgWatchDuration, nonFansAvgWatchDuration,
                               commentUcnt, fansCommentUcnt, nonFansCommentUcnt,
                               likeCnt, fansLikeCnt, nonFansLikeCnt,
                               shareCnt, fansShareCnt, nonFansShareCnt,
                               fansInGroup, fansOutGroup,
                               watchURate, followURate, commentURate, consumeURate,
                               fansWatchURate, fansCommentURate, fansLikeRate, fansShareRate, fansConsumeURate, fansInGroupRate,
                               created_at
                        FROM douyin_creator_live_overview
                        WHERE startTime > %s
                        ORDER BY startTime DESC
                    """, (local_max_time,))
                rows = remote_cursor.fetchall()
            finally:
                remote_cursor.close()
        finally:
            remote_conn.close()

        # 批量插入本地数据库
        count = 0
        batch = []
        for row in rows:
            batch.append((
                row[0] or '',  # account
                str(row[1]) if row[1] else '',  # room_id
                row[2] or '',  # title
                row[3],  # start_time
                row[4],  # end_time
                row[5] or 0,  # duration
                row[6] or 0,  # pcu
                row[7] or 0,  # acu
                row[8] or 0,  # earn_score
                row[9] or 0,  # fans_earn_score
                row[10] or 0,  # non_fans_earn_score
                row[11] or 0,  # first_earn_score
                row[12] or 0,  # consume_ucnt
                row[13] or 0,  # fans_consume_ucnt
                row[14] or 0,  # non_fans_consume_ucnt
                row[15] or 0,  # first_consume_ucnt
                row[16] or 0,  # expected_total_income
                row[17] or 0,  # show_ucnt
                row[18] or 0,  # watch_ucnt
                row[19] or 0,  # fans_watch_ucnt
                row[20] or 0,  # non_fans_watch_ucnt
                row[21] or 0,  # follow_ucnt
                row[22] or 0,  # unfollow_ucnt
                row[23] or 0,  # join_fansclub_ucnt
                row[24] or 0,  # avg_watch_duration
                row[25] or 0,  # fans_avg_watch_duration
                row[26] or 0,  # non_fans_avg_watch_duration
                row[27] or 0,  # comment_ucnt
                row[28] or 0,  # fans_comment_ucnt
                row[29] or 0,  # non_fans_comment_ucnt
                row[30] or 0,  # like_cnt
                row[31] or 0,  # fans_like_cnt
                row[32] or 0,  # non_fans_like_cnt
                row[33] or 0,  # share_cnt
                row[34] or 0,  # fans_share_cnt
                row[35] or 0,  # non_fans_share_cnt
                row[36] or 0,  # fans_in_group
                row[37] or 0,  # fans_out_group
                float(row[38] or 0),  # watch_u_rate
                float(row[39] or 0),  # follow_u_rate
                float(row[40] or 0),  # comment_u_rate
                float(row[41] or 0),  # consume_u_rate
                float(row[42] or 0),  # fans_watch_u_rate
                float(row[43] or 0),  # fans_comment_rate
                float(row[44] or 0),  # fans_like_rate
                float(row[45] or 0),  # fans_share_rate
                float(row[46] or 0),  # fans_consume_u_rate
                float(row[47] or 0),  # fans_in_group_rate
                row[48]  # created_at
            ))
            count += 1

            if len(batch) >= 500:
                _insert_live_batch(batch)
                batch = []

        if batch:
            _insert_live_batch(batch)

        # 记录导入日志
        db.execute(
            """
            INSERT INTO finvue_operation_import_logs
            (import_type, file_name, record_count, status, imported_by, mode)
            VALUES ('live', '在线导入', %s, 'success', %s, 'online')
            """,
            (count, username)
        )

        logger.log_import(
            module="operation",
            title=f"在线导入直播数据（{import_mode})",
            description=f"从远程数据库{import_mode} {count} 条直播记录" + (f"，截止时间 {local_max_time}" if local_max_time else ""),
            username=username,
            record_count=count,
            status="success",
            request_ip=ip,
        )

        return {"ok": True, "message": f"成功{import_mode} {count} 条直播数据", "count": count, "mode": import_mode}

    except Exception as e:
        import traceback
        traceback.print_exc()
        return {"ok": False, "error": str(e)}
def _insert_live_batch(batch: list) -> None:
    """批量插入直播数据."""
    db.executemany(
        """
        INSERT INTO finvue_operation_live_stats
        (account, room_id, title, start_time, end_time, duration,
         pcu, acu, earn_score, fans_earn_score, non_fans_earn_score, first_earn_score,
         consume_ucnt, fans_consume_ucnt, non_fans_consume_ucnt, first_consume_ucnt,
         expected_total_income, show_ucnt, watch_ucnt, fans_watch_ucnt, non_fans_watch_ucnt,
         follow_ucnt, unfollow_ucnt, join_fansclub_ucnt,
         avg_watch_duration, fans_avg_watch_duration, non_fans_avg_watch_duration,
         comment_ucnt, fans_comment_ucnt, non_fans_comment_ucnt,
         like_cnt, fans_like_cnt, non_fans_like_cnt,
         share_cnt, fans_share_cnt, non_fans_share_cnt,
         fans_in_group, fans_out_group,
         watch_u_rate, follow_u_rate, comment_u_rate, consume_u_rate,
         fans_watch_u_rate, fans_comment_u_rate, fans_like_rate, fans_share_rate, fans_consume_u_rate, fans_in_group_rate,
         created_at)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        ON DUPLICATE KEY UPDATE
        title = VALUES(title),
        duration = VALUES(duration),
        pcu = VALUES(pcu),
        acu = VALUES(acu),
        earn_score = VALUES(earn_score),
        watch_ucnt = VALUES(watch_ucnt),
        follow_ucnt = VALUES(follow_ucnt)
        """,
        batch
    )
@router.post("/api/operation/online-import-video")
def online_import_video_data(
    request: Request,
    session: dict = Depends(security.require_permission("admin-api"))
) -> dict:
    """从远程数据库在线导入短视频数据."""
    if not _has_remote_db_config():
        return {"ok": False, "error": "远程数据库未配置"}

    username = session.get("username")
    ip = get_client_ip(request)

    try:
        # 判断本地表状态：是否为空、最新数据时间
        local_count = db.fetch_one("SELECT COUNT(*) AS count FROM finvue_operation_video_stats")["count"]
        local_max_time = None
        if local_count > 0:
            result = db.fetch_one("SELECT MAX(publish_time) AS max_time FROM finvue_operation_video_stats")
            local_max_time = result.get("max_time")
        
        is_full_import = local_count == 0
        import_mode = "全量导入" if is_full_import else "增量导入"
        
        # 连接远程数据库
        remote_conn = _get_remote_db_connection()
        try:
            remote_cursor = remote_conn.cursor()
            try:
                # 查询远程短视频数据（匹配远程表实际字段）
                if is_full_import:
                    remote_cursor.execute("""
                        SELECT account, id, video_title, publish_time, genre,
                               play_count, like_count, comment_count, share_count,
                               completion_rate, five_second_completion_rate, two_second_bounce_rate,
                               fan_increment, created_at
                        FROM douyin_video_list
                        ORDER BY publish_time DESC
                    """)
                else:
                    remote_cursor.execute("""
                        SELECT account, id, video_title, publish_time, genre,
                               play_count, like_count, comment_count, share_count,
                               completion_rate, five_second_completion_rate, two_second_bounce_rate,
                               fan_increment, created_at
                        FROM douyin_video_list
                        WHERE publish_time > %s
                        ORDER BY publish_time DESC
                    """, (local_max_time,))
                rows = remote_cursor.fetchall()
            finally:
                remote_cursor.close()
        finally:
            remote_conn.close()

        # 批量插入本地数据库（远程字段映射到本地表）
        count = 0
        batch = []
        for row in rows:
            batch.append((
                row[0] or '',  # account
                str(row[1]) if row[1] else '',  # video_id (来自远程 id)
                row[2] or '',  # title (来自远程 video_title)
                row[3],  # publish_time
                row[4] or '',  # duration_type (来自远程 genre)
                row[5] or 0,  # play_count
                row[6] or 0,  # like_count
                row[7] or 0,  # comment_count
                row[8] or 0,  # share_count
                float(row[9] or 0),  # completion_rate
                float(row[10] or 0),  # 5s_completion_rate (来自远程 five_second_completion_rate)
                float(row[11] or 0),  # 2s_exit_rate (来自远程 two_second_bounce_rate)
                0.0,  # interaction_rate (远程无此字段，默认0)
                row[12] or 0,  # follow_count (来自远程 fan_increment)
                row[13]  # created_at
            ))
            count += 1

            if len(batch) >= 500:
                _insert_video_batch(batch)
                batch = []

        if batch:
            _insert_video_batch(batch)

        # 记录导入日志
        db.execute(
            """
            INSERT INTO finvue_operation_import_logs
            (import_type, file_name, record_count, status, imported_by, mode)
            VALUES ('video', '在线导入', %s, 'success', %s, 'online')
            """,
            (count, username)
        )

        logger.log_import(
            module="operation",
            title=f"在线导入短视频数据（{import_mode})",
            description=f"从远程数据库{import_mode} {count} 条短视频记录" + (f"，截止时间 {local_max_time}" if local_max_time else ""),
            username=username,
            record_count=count,
            status="success",
            request_ip=ip,
        )

        return {"ok": True, "message": f"成功{import_mode} {count} 条短视频数据", "count": count, "mode": import_mode}

    except Exception as e:
        import traceback
        traceback.print_exc()
        return {"ok": False, "error": str(e)}
def _insert_video_batch(batch: list) -> None:
    """批量插入短视频数据."""
    db.executemany(
        """
        INSERT INTO finvue_operation_video_stats
        (account, video_id, title, publish_time, duration_type,
         play_count, like_count, comment_count, share_count,
         completion_rate, 5s_completion_rate, 2s_exit_rate,
         interaction_rate, follow_count, created_at)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        ON DUPLICATE KEY UPDATE
        title = VALUES(title),
        play_count = VALUES(play_count),
        like_count = VALUES(like_count),
        comment_count = VALUES(comment_count),
        share_count = VALUES(share_count),
        completion_rate = VALUES(completion_rate),
        follow_count = VALUES(follow_count)
        """,
        batch
    )
@router.post("/api/operation/online-import-customer-profiles")
def online_import_customer_profiles(
    request: Request,
    session: dict = Depends(security.require_permission("admin-api"))
) -> dict:
    """从远程数据库在线导入客户档案数据（从 rank_watch 字段解析）."""
    if not _has_remote_db_config():
        return {"ok": False, "error": "远程数据库未配置"}

    username = session.get("username")
    ip = get_client_ip(request)

    try:
        import_mode = "在线导入"  # 客户档案直接导入
        
        # 连接远程数据库
        remote_conn = _get_remote_db_connection()
        try:
            remote_cursor = remote_conn.cursor()
            try:
                # 直接查询数据（不排序，避免缓冲区溢出）
                remote_cursor.execute("""
                    SELECT account, room_id, rank_watch, rank_like, rank_first, created_at
                    FROM douyin_creator_live_room_analytics_data
                    WHERE (rank_watch IS NOT NULL AND rank_watch != '')
                       OR (rank_like IS NOT NULL AND rank_like != '')
                       OR (rank_first IS NOT NULL AND rank_first != '')
                """)
                rows = remote_cursor.fetchall()
            finally:
                remote_cursor.close()
        finally:
            remote_conn.close()

        # 解析 rank_watch 数据并聚合客户档案
        import json
        customer_profiles = {}  # customer_id -> profile data
        
        # 解析三个榜单数据并聚合客户档案
        rank_fields = [
            ('rank_watch', '观看榜', 2),
            ('rank_like', '点赞榜', 3),
            ('rank_first', '首关榜', 4),
        ]

        for row in rows:
            anchor_name = row[0] or ''  # account 就是主播名称
            room_id = str(row[1]) if row[1] else ''
            created_at = row[5]

            # 解析三个榜单
            for field_name, metric_type, field_idx in rank_fields:
                rank_raw = row[field_idx] or ''
                if not rank_raw:
                    continue

                # 解析榜单 JSON
                try:
                    rank_data = json.loads(rank_raw) if isinstance(rank_raw, str) else rank_raw
                    if not isinstance(rank_data, list):
                        continue
                except:
                    continue

                for rank_item in rank_data:
                    # 用户信息在 rank_item.user 中
                    user = rank_item.get('user') or {}
                    customer_id = str(user.get('id_str') or user.get('id') or '').strip()
                    if not customer_id:
                        continue

                    customer_name = str(user.get('nickname') or '').strip()
                    watch_rank = _to_int(rank_item.get('rank'))
                    watch_duration = _to_int(rank_item.get('watch_time'))

                    # 获取或创建客户档案
                    if customer_id not in customer_profiles:
                        customer_profiles[customer_id] = {
                            'customer_id': customer_id,
                            'customer_name': customer_name,
                            'latest_anchor_name': anchor_name,
                            'latest_analyzed_at': created_at,
                            'latest_live_theme': '',
                            'latest_rank': watch_rank,
                            'best_rank': watch_rank,
                            'total_watch_seconds': watch_duration,
                            'session_count': 1,
                            'labels': [],
                            'tags': [],
                        }
                    else:
                        # 更新档案（保留最新数据）
                        profile = customer_profiles[customer_id]
                        if created_at and (not profile['latest_analyzed_at'] or created_at > profile['latest_analyzed_at']):
                            profile['latest_analyzed_at'] = created_at
                            profile['latest_anchor_name'] = anchor_name
                            profile['latest_rank'] = watch_rank
                            profile['customer_name'] = customer_name or profile['customer_name']
                        # 更新最佳排名
                        if watch_rank > 0 and (profile['best_rank'] == 0 or watch_rank < profile['best_rank']):
                            profile['best_rank'] = watch_rank
                        profile['total_watch_seconds'] += watch_duration
                        profile['session_count'] += 1

        # 批量插入客户档案
        count = 0
        batch = []
        for customer_id, profile in customer_profiles.items():
            batch.append((
                profile['customer_id'],
                profile['customer_name'],
                profile['latest_anchor_name'],
                profile['latest_analyzed_at'],
                profile['latest_live_theme'],
                profile['latest_rank'],
                profile['best_rank'],
                profile['total_watch_seconds'] // max(1, profile['session_count']),
                json.dumps(profile['labels']),
                json.dumps(profile['tags']),
                '{}',
            ))
            count += 1

            if len(batch) >= 500:
                _insert_customer_profiles_batch(batch)
                batch = []

        if batch:
            _insert_customer_profiles_batch(batch)

        # 记录导入日志
        db.execute(
            """
            INSERT INTO finvue_operation_import_logs
            (import_type, file_name, record_count, status, imported_by, mode)
            VALUES ('customer_profiles', '在线导入', %s, 'success', %s, 'online')
            """,
            (count, username)
        )

        logger.log_import(
            module="operation",
            title="在线导入客户档案",
            description=f"从远程数据库导入 {count} 条客户档案",
            username=username,
            record_count=count,
            status="success",
            request_ip=ip,
        )

        return {"ok": True, "message": f"成功{import_mode} {count} 条客户档案", "count": count, "mode": import_mode}

    except Exception as e:
        import traceback
        traceback.print_exc()
        return {"ok": False, "error": str(e)}
def _insert_customer_profiles_batch(batch: list) -> None:
    """批量插入客户档案."""
    db.executemany(
        """
        INSERT INTO finvue_customer_profiles
        (customer_id, customer_name, latest_anchor_name, latest_analyzed_at,
         latest_live_theme, latest_rank, best_rank, avg_watch_seconds, labels, tags, raw)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        ON DUPLICATE KEY UPDATE
        customer_name = VALUES(customer_name),
        latest_anchor_name = VALUES(latest_anchor_name),
        latest_analyzed_at = VALUES(latest_analyzed_at),
        latest_live_theme = VALUES(latest_live_theme),
        latest_rank = VALUES(latest_rank),
        best_rank = IF(VALUES(best_rank) > 0 AND (best_rank = 0 OR VALUES(best_rank) < best_rank), VALUES(best_rank), best_rank),
        avg_watch_seconds = VALUES(avg_watch_seconds)
        """,
        batch
    )
@router.post("/api/operation/online-import-customer-sessions")
def online_import_customer_sessions(
    request: Request,
    session: dict = Depends(security.require_permission("admin-api"))
) -> dict:
    """从远程数据库在线导入客户会话数据（从 rank_watch 字段解析）."""
    if not _has_remote_db_config():
        return {"ok": False, "error": "远程数据库未配置"}

    username = session.get("username")
    ip = get_client_ip(request)

    try:
        # 判断本地表状态：是否为空、最新数据时间
        local_count = db.fetch_one("SELECT COUNT(*) AS count FROM finvue_customer_sessions")["count"]
        local_max_time = None
        if local_count > 0:
            result = db.fetch_one("SELECT MAX(analyzed_at) AS max_time FROM finvue_customer_sessions")
            local_max_time = result.get("max_time")
        
        is_full_import = local_count == 0
        import_mode = "全量导入" if is_full_import else "增量导入"
        
        # 连接远程数据库
        remote_conn = _get_remote_db_connection()
        try:
            remote_cursor = remote_conn.cursor()
            try:
                # 构建查询：全量导入不加时间条件，增量导入只查比本地最新时间更新的数据
                # 直接查询数据（不排序，避免缓冲区溢出）
                if is_full_import:
                    remote_cursor.execute("""
                        SELECT account, room_id, rank_watch, rank_like, rank_first, created_at
                        FROM douyin_creator_live_room_analytics_data
                        WHERE (rank_watch IS NOT NULL AND rank_watch != '')
                           OR (rank_like IS NOT NULL AND rank_like != '')
                           OR (rank_first IS NOT NULL AND rank_first != '')
                    """)
                else:
                    remote_cursor.execute("""
                        SELECT account, room_id, rank_watch, rank_like, rank_first, created_at
                        FROM douyin_creator_live_room_analytics_data
                        WHERE created_at > %s
                          AND ((rank_watch IS NOT NULL AND rank_watch != '')
                           OR (rank_like IS NOT NULL AND rank_like != '')
                           OR (rank_first IS NOT NULL AND rank_first != ''))
                    """, (local_max_time,))
                rows = remote_cursor.fetchall()
            finally:
                remote_cursor.close()
        finally:
            remote_conn.close()

        # 解析三个榜单数据生成客户会话记录
        import json
        count = 0
        batch = []
        rank_fields = [
            ('rank_watch', '观看榜', 2),
            ('rank_like', '点赞榜', 3),
            ('rank_first', '首关榜', 4),
        ]

        for row in rows:
            anchor_name = row[0] or ''  # account 就是主播名称
            room_id = str(row[1]) if row[1] else ''
            created_at = row[5]

            # 解析三个榜单
            for field_name, metric_type, field_idx in rank_fields:
                rank_raw = row[field_idx] or ''
                if not rank_raw:
                    continue

                # 解析榜单 JSON（格式：[{user: {id, nickname, ...}, value, rank, watch_time, ...}]）
                try:
                    rank_data = json.loads(rank_raw) if isinstance(rank_raw, str) else rank_raw
                    if not isinstance(rank_data, list):
                        continue
                except:
                    continue

                for rank_item in rank_data:
                    # 用户信息在 rank_item.user 中
                    user = rank_item.get('user') or {}
                    customer_id = str(user.get('id_str') or user.get('id') or '').strip()
                    if not customer_id:
                        continue

                    customer_name = str(user.get('nickname') or '').strip()
                    watch_rank = _to_int(rank_item.get('rank'))
                    watch_duration = _to_int(rank_item.get('watch_time'))

                    # 生成 session_id
                    session_id = f"db::{room_id}::{metric_type}::{customer_id}"

                    batch.append((
                        session_id,
                        customer_id,
                        anchor_name,
                        room_id,
                        '',  # live_theme（远程表无此字段）
                        'dbLiveAnalytics',  # report_type
                        metric_type,
                        str(rank_item.get('value') or watch_rank),  # metric_value
                        watch_rank,
                        watch_duration,
                        created_at,
                        'douyin_creator_live_room_analytics_data',
                        '{}',
                    ))
                    count += 1

                    if len(batch) >= 500:
                        _insert_customer_sessions_batch(batch)
                        batch = []

        if batch:
            _insert_customer_sessions_batch(batch)

        # 记录导入日志
        db.execute(
            """
            INSERT INTO finvue_operation_import_logs
            (import_type, file_name, record_count, status, imported_by, mode)
            VALUES ('customer_sessions', '在线导入', %s, 'success', %s, 'online')
            """,
            (count, username)
        )

        logger.log_import(
            module="operation",
            title="在线导入客户会话",
            description=f"从远程数据库导入 {count} 条客户会话",
            username=username,
            record_count=count,
            status="success",
            request_ip=ip,
        )

        return {"ok": True, "message": f"成功{import_mode} {count} 条客户会话", "count": count, "mode": import_mode}

    except Exception as e:
        import traceback
        traceback.print_exc()
        return {"ok": False, "error": str(e)}
def _insert_customer_sessions_batch(batch: list) -> None:
    """批量插入客户会话."""
    db.executemany(
        """
        INSERT INTO finvue_customer_sessions
        (session_id, customer_id, anchor_name, room_id, live_theme,
         report_type, metric_type, metric_value, watch_rank, watch_duration_seconds,
         analyzed_at, source_file, raw)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        ON DUPLICATE KEY UPDATE
        anchor_name = VALUES(anchor_name),
        live_theme = VALUES(live_theme),
        watch_rank = VALUES(watch_rank),
        watch_duration_seconds = VALUES(watch_duration_seconds),
        analyzed_at = VALUES(analyzed_at)
        """,
        batch
    )
@router.post("/api/operation/online-import-all")
def online_import_all_data(
    request: Request,
    session: dict = Depends(security.require_permission("admin-api"))
) -> dict:
    """一键在线导入所有数据（直播+短视频+客户档案+客户会话）."""
    if not _has_remote_db_config():
        return {"ok": False, "error": "远程数据库未配置"}

    # 调用四个导入接口
    live_result = online_import_live_data(request, session)
    video_result = online_import_video_data(request, session)
    profile_result = online_import_customer_profiles(request, session)
    session_result = online_import_customer_sessions(request, session)

    live_count = live_result.get("count", 0) if live_result.get("ok") else 0
    video_count = video_result.get("count", 0) if video_result.get("ok") else 0
    profile_count = profile_result.get("count", 0) if profile_result.get("ok") else 0
    session_count = session_result.get("count", 0) if session_result.get("ok") else 0

    errors = []
    if not live_result.get("ok"):
        errors.append(f"直播数据导入失败: {live_result.get('error')}")
    if not video_result.get("ok"):
        errors.append(f"短视频数据导入失败: {video_result.get('error')}")
    if not profile_result.get("ok"):
        errors.append(f"客户档案导入失败: {profile_result.get('error')}")
    if not session_result.get("ok"):
        errors.append(f"客户会话导入失败: {session_result.get('error')}")

    if errors:
        return {
            "ok": False,
            "error": "; ".join(errors),
            "live_count": live_count,
            "video_count": video_count,
            "profile_count": profile_count,
            "session_count": session_count
        }

    return {
        "ok": True,
        "message": f"成功导入直播 {live_count} 条，短视频 {video_count} 条，客户档案 {profile_count} 条，客户会话 {session_count} 条",
        "live_count": live_count,
        "video_count": video_count,
        "profile_count": profile_count,
        "session_count": session_count
    }
