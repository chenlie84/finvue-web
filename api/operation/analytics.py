"""FinVue operation API: analytics (dashboards/calendar/reports/details). Split from monolithic api/operation.py."""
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

from ._common import router

@router.get("/api/operation/accounts")
def get_accounts(_: dict = Depends(security.require_any_permission("home", "operation"))) -> dict:
    """获取所有主播账号列表."""
    try:
        rows = db.fetch_all(
            """
            SELECT DISTINCT account, COUNT(*) as live_count,
                   MAX(start_time) as last_live_time,
                   MIN(start_time) as first_live_time
            FROM finvue_operation_live_stats
            GROUP BY account
            ORDER BY live_count DESC
            """
        )

        # 获取整体数据时间范围
        total_info = db.fetch_one(
            """
            SELECT COUNT(*) as total_count,
                   MAX(start_time) as max_time,
                   MIN(start_time) as min_time
            FROM finvue_operation_live_stats
            """
        )

        return {
            "ok": True,
            "accounts": rows or [],
            "total_count": total_info.get("total_count", 0) if total_info else 0,
            "data_range": {
                "min": total_info.get("min_time") if total_info else None,
                "max": total_info.get("max_time") if total_info else None
            }
        }
    except Exception as e:
        # 检查是否是表不存在错误
        err_msg = str(e)
        if "doesn't exist" in err_msg.lower() or "1146" in err_msg:
            return {
                "ok": True,
                "accounts": [],
                "total_count": 0,
                "data_range": {"min": None, "max": None},
                "warning": "数据库表尚未初始化，请检查迁移是否执行"
            }
        # 其他数据库错误
        raise HTTPException(status_code=500, detail=f"数据库查询失败: {err_msg}")
@router.get("/api/operation/weekly-report")
def get_weekly_report(
    account: Optional[str] = None,
    weekStart: Optional[str] = None,
    _: dict = Depends(security.require_any_permission("home", "operation"))
) -> dict:
    """获取周报数据."""
    try:
        # 默认本周
        today = datetime.now()
        if not weekStart:
            # 计算本周周一
            week_start = today - timedelta(days=today.weekday())
            week_start = week_start.replace(hour=0, minute=0, second=0, microsecond=0)
        else:
            week_start = datetime.strptime(weekStart, "%Y-%m-%d")

        # 周结束时间：下周一0点（包含完整一周数据）
        week_end = week_start + timedelta(days=7)

        where_clause = "start_time >= %s AND start_time < %s"
        params = [week_start.strftime("%Y-%m-%d %H:%M:%S"), week_end.strftime("%Y-%m-%d %H:%M:%S")]

        if account:
            where_clause += " AND account = %s"
            params.append(account)

        # 直播数据
        live_rows = db.fetch_all(
            f"""
            SELECT account, room_id, title, start_time, duration, pcu, acu,
                   show_ucnt, watch_ucnt, fans_watch_ucnt, non_fans_watch_ucnt,
                   avg_watch_duration, fans_avg_watch_duration, non_fans_avg_watch_duration,
                   follow_ucnt, follow_u_rate
            FROM finvue_operation_live_stats
            WHERE {where_clause}
            ORDER BY account, start_time
            """,
            tuple(params)
        )

        # 短视频数据
        video_rows = db.fetch_all(
            f"""
            SELECT account, title, publish_time, duration_type, play_count,
                   like_count, completion_rate,
                   `5s_completion_rate` as five_s_completion_rate,
                   `2s_exit_rate` as two_s_exit_rate,
                   interaction_rate, follow_count
            FROM finvue_operation_video_stats
            WHERE publish_time >= %s AND publish_time < %s
            {f"AND account = %s" if account else ""}
            ORDER BY account, publish_time
            """,
            tuple(params)
        )

        # 按账号分组
        accounts_data = {}
        for row in live_rows or []:
            acc = row["account"]
            if acc not in accounts_data:
                accounts_data[acc] = {"account": acc, "live": [], "video": [], "stats": {"liveCount": 0, "totalFollow": 0}}
            # 转换 datetime 为字符串
            if row.get("start_time"):
                if isinstance(row["start_time"], datetime):
                    row["start_time"] = row["start_time"].strftime("%Y-%m-%d %H:%M:%S")
                else:
                    row["start_time"] = str(row["start_time"])
            accounts_data[acc]["live"].append(row)
            accounts_data[acc]["stats"]["liveCount"] += 1
            accounts_data[acc]["stats"]["totalFollow"] += int(row.get("follow_ucnt") or 0)

        for row in video_rows or []:
            acc = row["account"]
            if acc not in accounts_data:
                accounts_data[acc] = {"account": acc, "live": [], "video": [], "stats": {"liveCount": 0, "totalFollow": 0}}
            accounts_data[acc]["video"].append(row)

        return {
            "ok": True,
            "weekStart": week_start.strftime("%Y-%m-%d"),
            "weekEnd": (week_start + timedelta(days=6)).strftime("%Y-%m-%d"),
            "accounts": list(accounts_data.values())
        }
    except Exception as e:
        err_msg = str(e)
        if "doesn't exist" in err_msg.lower() or "1146" in err_msg:
            return {"ok": True, "accounts": [], "warning": "数据库表尚未初始化"}
        raise HTTPException(status_code=500, detail=f"查询失败: {err_msg}")
@router.get("/api/operation/monthly-report")
def get_monthly_report(
    account: Optional[str] = None,
    month: Optional[str] = None,
    _: dict = Depends(security.require_any_permission("home", "operation"))
) -> dict:
    """获取月报数据."""
    try:
        if not month:
            month = datetime.now().strftime("%Y-%m")

        year, mon = month.split("-")
        month_start = datetime(int(year), int(mon), 1)
        if int(mon) == 12:
            month_end = datetime(int(year) + 1, 1, 1) - timedelta(seconds=1)
        else:
            month_end = datetime(int(year), int(mon) + 1, 1) - timedelta(seconds=1)

        where_clause = "start_time >= %s AND start_time <= %s"
        params = [month_start.strftime("%Y-%m-%d %H:%M:%S"), month_end.strftime("%Y-%m-%d %H:%M:%S")]

        if account:
            where_clause += " AND account = %s"
            params.append(account)

        # 直播数据
        live_rows = db.fetch_all(
            f"""
            SELECT account, room_id, title, start_time, duration, pcu, acu,
                   show_ucnt, watch_ucnt, fans_watch_ucnt, non_fans_watch_ucnt,
                   avg_watch_duration, fans_avg_watch_duration, non_fans_avg_watch_duration,
                   follow_ucnt, follow_u_rate, earn_score, consume_ucnt
            FROM finvue_operation_live_stats
            WHERE {where_clause}
            ORDER BY account, start_time
            """,
            tuple(params)
        )

        # 短视频数据
        video_rows = db.fetch_all(
            f"""
            SELECT account, title, publish_time, duration_type, play_count,
                   like_count, completion_rate,
                   `5s_completion_rate` as five_s_completion_rate,
                   `2s_exit_rate` as two_s_exit_rate,
                   interaction_rate, follow_count
            FROM finvue_operation_video_stats
            WHERE publish_time >= %s AND publish_time < %s
            {f"AND account = %s" if account else ""}
            ORDER BY account, publish_time
            """,
            tuple(params)
        )

        # 转换 datetime 为字符串
        for row in live_rows or []:
            if row.get("start_time"):
                if isinstance(row["start_time"], datetime):
                    row["start_time"] = row["start_time"].strftime("%Y-%m-%d %H:%M:%S")
                else:
                    row["start_time"] = str(row["start_time"])

        for row in video_rows or []:
            if row.get("publish_time"):
                if isinstance(row["publish_time"], datetime):
                    row["publish_time"] = row["publish_time"].strftime("%Y-%m-%d %H:%M:%S")
                else:
                    row["publish_time"] = str(row["publish_time"])

        # 历史分月统计
        history_rows = db.fetch_all(
            f"""
            SELECT account, DATE_FORMAT(start_time, '%%Y-%%m') as month,
                   COUNT(*) as live_count,
                   AVG(acu) as avg_acu,
                   AVG(watch_ucnt) as avg_watch,
                   AVG(fans_watch_ucnt) as avg_fans_watch,
                   AVG(non_fans_watch_ucnt) as avg_non_fans_watch,
                   AVG(avg_watch_duration) as avg_duration,
                   AVG(fans_avg_watch_duration) as avg_fans_duration,
                   AVG(non_fans_avg_watch_duration) as avg_non_fans_duration,
                   SUM(follow_ucnt) as total_follow
            FROM finvue_operation_live_stats
            {f"WHERE account = %s" if account else ""}
            GROUP BY account, DATE_FORMAT(start_time, '%%Y-%%m')
            ORDER BY account, month DESC
            """,
            tuple([account] if account else [])
        )

        # 累计场次统计
        total_rows = db.fetch_all(
            f"""
            SELECT account, COUNT(*) as total_live_count
            FROM finvue_operation_live_stats
            {f"WHERE account = %s" if account else ""}
            GROUP BY account
            """,
            tuple([account] if account else [])
        )

        # 当月每日在线人数统计（按主播分组，用于折线图）
        daily_rows_by_anchor = db.fetch_all(
            f"""
            SELECT account, DATE(start_time) as day,
                   AVG(acu) as avg_acu,
                   MAX(pcu) as max_pcu,
                   COUNT(*) as live_count,
                   AVG(avg_watch_duration) as avg_duration,
                   AVG(fans_avg_watch_duration) as fans_avg_duration,
                   AVG(non_fans_avg_watch_duration) as non_fans_avg_duration
            FROM finvue_operation_live_stats
            WHERE {where_clause}
            GROUP BY account, DATE(start_time)
            ORDER BY account, day
            """,
            tuple(params)
        )

        # 按主播组织每日数据（包含在线人数和停留时长）
        daily_by_anchor = {}
        for row in daily_rows_by_anchor or []:
            acc = row["account"] or "未知主播"
            if acc not in daily_by_anchor:
                daily_by_anchor[acc] = []
            daily_by_anchor[acc].append({
                "day": str(row["day"]),
                "avg_acu": float(row["avg_acu"] or 0),
                "max_pcu": int(row["max_pcu"] or 0),
                "live_count": int(row["live_count"] or 0),
                "avg_duration": round(float(row["avg_duration"] or 0), 1),
                "fans_avg_duration": round(float(row["fans_avg_duration"] or 0), 1),
                "non_fans_avg_duration": round(float(row["non_fans_avg_duration"] or 0), 1)
            })

        return {
            "ok": True,
            "month": month,
            "live": live_rows or [],
            "video": video_rows or [],
            "history": history_rows or [],
            "totals": total_rows or [],
            "daily_by_anchor": daily_by_anchor
        }
    except Exception as e:
        err_msg = str(e)
        if "doesn't exist" in err_msg.lower() or "1146" in err_msg:
            return {"ok": True, "live": [], "video": [], "warning": "数据库表尚未初始化"}
        raise HTTPException(status_code=500, detail=f"查询失败: {err_msg}")
@router.get("/api/operation/calendar")
def get_calendar(
    year: int,
    month: int,
    account: Optional[str] = None,
    _: dict = Depends(security.require_any_permission("home", "operation"))
) -> dict:
    """获取直播日历数据."""
    try:
        month_start = datetime(year, month, 1)
        if month == 12:
            month_end = datetime(year + 1, 1, 1) - timedelta(seconds=1)
        else:
            month_end = datetime(year, month + 1, 1) - timedelta(seconds=1)

        where_clause = "start_time >= %s AND start_time <= %s"
        params = [month_start.strftime("%Y-%m-%d %H:%M:%S"), month_end.strftime("%Y-%m-%d %H:%M:%S")]

        if account:
            where_clause += " AND account = %s"
            params.append(account)

        rows = db.fetch_all(
            f"""
            SELECT account, room_id, title, start_time, duration, pcu, acu,
                   watch_ucnt, follow_ucnt, earn_score
            FROM finvue_operation_live_stats
            WHERE {where_clause}
            ORDER BY start_time
            """,
            tuple(params)
        )

        # 按日期分组
        days = {}
        for row in rows or []:
            start_time = row.get("start_time")
            if start_time:
                # 处理 datetime 对象或字符串，确保格式为 "YYYY-MM-DD HH:MM:SS"
                if isinstance(start_time, datetime):
                    start_time_str = start_time.strftime("%Y-%m-%d %H:%M:%S")
                    date_str = start_time.strftime("%Y-%m-%d")
                else:
                    start_time_str = str(start_time)
                    date_str = start_time_str.split(" ")[0]
                # 更新 row 中的 start_time 为字符串格式
                row["start_time"] = start_time_str
            else:
                continue
            if date_str not in days:
                days[date_str] = {"count": 0, "lives": []}
            days[date_str]["count"] += 1
            days[date_str]["lives"].append(row)

        return {"ok": True, "year": year, "month": month, "days": days}
    except Exception as e:
        import traceback
        print(f"[calendar] Error: {e}")
        traceback.print_exc()
        return {"ok": False, "error": str(e), "year": year, "month": month, "days": {}}
@router.get("/api/operation/anchor-summary")
def get_anchor_summary(
    account: str,
    _: dict = Depends(security.require_any_permission("home", "operation"))
) -> dict:
    """获取单个主播的直播数据汇总（用于主播资料库、主播画像等页面）."""
    if not account:
        return {"ok": False, "error": "缺少主播账号参数"}

    # 汇总统计
    summary = db.fetch_one(
        """
        SELECT
            COUNT(*) as total_lives,
            SUM(duration) as total_duration,
            AVG(duration) as avg_duration,
            MAX(pcu) as max_pcu,
            AVG(acu) as avg_acu,
            SUM(watch_ucnt) as total_watch,
            AVG(watch_ucnt) as avg_watch,
            SUM(follow_ucnt) as total_follow,
            AVG(follow_ucnt) as avg_follow,
            SUM(earn_score) as total_earn,
            AVG(earn_score) as avg_earn,
            MIN(start_time) as first_live,
            MAX(start_time) as last_live
        FROM finvue_operation_live_stats
        WHERE account = %s
        """,
        (account,)
    )

    # 最近10场直播
    recent_lives = db.fetch_all(
        """
        SELECT
            start_time, duration, pcu, acu, watch_ucnt, follow_ucnt, earn_score, title
        FROM finvue_operation_live_stats
        WHERE account = %s
        ORDER BY start_time DESC
        LIMIT 10
        """,
        (account,)
    )

    # 转换 datetime 为字符串
    if summary and summary.get("first_live"):
        if isinstance(summary["first_live"], datetime):
            summary["first_live"] = summary["first_live"].strftime("%Y-%m-%d")
    if summary and summary.get("last_live"):
        if isinstance(summary["last_live"], datetime):
            summary["last_live"] = summary["last_live"].strftime("%Y-%m-%d")

    for row in recent_lives or []:
        if row.get("start_time"):
            if isinstance(row["start_time"], datetime):
                row["start_time"] = row["start_time"].strftime("%Y-%m-%d %H:%M")

    return {
        "ok": True,
        "account": account,
        "summary": summary or {},
        "recent_lives": recent_lives or []
    }
@router.get("/api/operation/home-overview")
def get_home_overview(_: dict = Depends(security.require_any_permission("home", "operation"))) -> dict:
    """获取工作台概览数据（一次性获取所有数据，减少前端请求次数）."""
    try:
        from services.operations_insights import CST
        now = datetime.now(CST)
        current_month = now.strftime("%Y-%m")
        current_week_start = (now - timedelta(days=now.weekday())).strftime("%Y-%m-%d")

        month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0).strftime("%Y-%m-%d %H:%M:%S")
        next_month_start = (now.replace(day=1, hour=0, minute=0, second=0, microsecond=0) + timedelta(days=32)).replace(day=1).strftime("%Y-%m-%d %H:%M:%S")
        seven_days_ago_dt = (now.date() - timedelta(days=7)).strftime("%Y-%m-%d 00:00:00")
        week_start_dt = f"{current_week_start} 00:00:00"

        # 1. 主播列表（带汇总数据，使用可走索引的时间区间）
        anchors = db.fetch_all(
            """
            SELECT
                account,
                COUNT(*) as live_count,
                SUM(duration) as total_duration,
                AVG(duration) as avg_duration,
                MAX(pcu) as max_pcu,
                AVG(acu) as avg_acu,
                SUM(watch_ucnt) as total_watch,
                AVG(watch_ucnt) as avg_watch,
                SUM(follow_ucnt) as total_follow,
                AVG(follow_ucnt) as avg_follow,
                SUM(earn_score) as total_earn,
                MAX(start_time) as last_live_time,
                MIN(start_time) as first_live_time,
                SUM(CASE WHEN start_time >= %s AND start_time < %s THEN 1 ELSE 0 END) as month_live_count,
                SUM(CASE WHEN start_time >= %s AND start_time < %s THEN watch_ucnt ELSE 0 END) as month_watch,
                SUM(CASE WHEN start_time >= %s AND start_time < %s THEN follow_ucnt ELSE 0 END) as month_follow
            FROM finvue_operation_live_stats
            GROUP BY account
            ORDER BY live_count DESC
            """,
            (month_start, next_month_start, month_start, next_month_start, month_start, next_month_start)
        )

        # 2. 本月汇总
        month_summary = db.fetch_one(
            """
            SELECT
                COUNT(*) as month_live_count,
                SUM(duration) as month_duration,
                SUM(watch_ucnt) as month_watch,
                SUM(follow_ucnt) as month_follow,
                SUM(earn_score) as month_earn,
                AVG(acu) as month_avg_acu
            FROM finvue_operation_live_stats
            WHERE start_time >= %s AND start_time < %s
            """,
            (month_start, next_month_start)
        )

        # 3. 本周汇总
        week_summary = db.fetch_one(
            """
            SELECT
                COUNT(*) as week_live_count,
                SUM(duration) as week_duration,
                SUM(watch_ucnt) as week_watch,
                SUM(follow_ucnt) as week_follow,
                SUM(earn_score) as week_earn
            FROM finvue_operation_live_stats
            WHERE start_time >= %s
            """,
            (week_start_dt,)
        )

        # 4. 数据总体信息
        total_info = db.fetch_one(
            """
            SELECT
                COUNT(*) as total_count,
                COUNT(DISTINCT account) as anchor_count,
                MAX(start_time) as max_time,
                MIN(start_time) as min_time
            FROM finvue_operation_live_stats
            """
        )

        # 5. 最近7天每日数据（用于趋势图）
        daily_trend = db.fetch_all(
            """
            SELECT
                DATE(start_time) as date,
                COUNT(*) as live_count,
                SUM(watch_ucnt) as watch,
                SUM(follow_ucnt) as follow,
                AVG(acu) as avg_acu
            FROM finvue_operation_live_stats
            WHERE start_time >= %s
            GROUP BY DATE(start_time)
            ORDER BY date
            """,
            (seven_days_ago_dt,)
        )

        # 按自然日和主播预聚合。今天单列，周比较只统计完整日期。
        performance = db.fetch_all(
            """
            SELECT account, DATE(start_time) AS day, COUNT(*) AS sessions,
                   SUM(watch_ucnt) AS watch, SUM(follow_ucnt) AS follow,
                   SUM(show_ucnt) AS impressions, SUM(comment_ucnt) AS commenters,
                   SUM(join_fansclub_ucnt) AS joins, SUM(watch_ucnt * avg_watch_duration) AS minutes
            FROM finvue_operation_live_stats
            WHERE start_time >= %s AND start_time < %s
            GROUP BY account, DATE(start_time)
            ORDER BY day, account
            """,
            (now.date() - timedelta(days=28), now.date() + timedelta(days=1)),
        )

        # 6. 最近活跃主播（7天内直播过的）
        active_anchors = db.fetch_all(
            """
            SELECT DISTINCT account, MAX(start_time) as last_live
            FROM finvue_operation_live_stats
            WHERE start_time >= %s
            GROUP BY account
            ORDER BY last_live DESC
            """,
            (seven_days_ago_dt,)
        )

        return {
            "ok": True,
            "anchors": anchors or [],
            "month_summary": month_summary or {},
            "week_summary": week_summary or {},
            "total_info": total_info or {},
            "daily_trend": daily_trend or [],
            "as_of": now.date().isoformat(),
            "performance": performance or [],
            "active_anchors": active_anchors or [],
            "current_month": current_month
        }
    except Exception as e:
        import traceback
        print(f"[home-overview] Error: {e}")
        traceback.print_exc()
        return {"ok": False, "error": str(e), "anchors": [], "month_summary": {}, "week_summary": {}, "total_info": {}, "daily_trend": [], "active_anchors": []}
@router.get("/api/operation/live-details")
async def get_live_details(
    request: Request,
    account: str = "",
    start_date: str = "",
    end_date: str = "",
    page: int = 1,
    limit: int = 50,
    _: dict = Depends(security.require_permission("admin-api"))
) -> dict:
    """获取直播明细列表（分页）."""
    try:
        page = max(1, int(page))
        limit = max(1, min(int(limit), 500))
        # 构建查询条件
        where_clauses = []
        params = []
        
        if account:
            where_clauses.append("account = %s")
            params.append(account)
        
        if start_date:
            where_clauses.append("start_time >= %s")
            params.append(start_date)
        
        if end_date:
            where_clauses.append("start_time <= %s")
            params.append(end_date + " 23:59:59")
        
        where_sql = " WHERE " + " AND ".join(where_clauses) if where_clauses else ""
        
        # 查询总数
        count_sql = f"SELECT COUNT(*) AS total FROM finvue_operation_live_stats{where_sql}"
        total = db.fetch_one(count_sql, params)["total"]
        
        # 分页查询
        offset = (page - 1) * limit
        detail_sql = f"""
            SELECT 
                account, room_id, title, start_time, end_time, duration,
                pcu, acu, show_ucnt, watch_ucnt, fans_watch_ucnt, non_fans_watch_ucnt,
                follow_ucnt, join_fansclub_ucnt,
                avg_watch_duration, fans_avg_watch_duration, non_fans_avg_watch_duration,
                like_cnt, comment_ucnt, fans_comment_ucnt, fans_like_cnt,
                watch_u_rate, follow_u_rate, comment_u_rate,
                fans_watch_u_rate, fans_comment_u_rate, fans_like_rate,
                fans_in_group, fans_out_group, fans_in_group_rate,
                earn_score, consume_ucnt
            FROM finvue_operation_live_stats
            {where_sql}
            ORDER BY start_time DESC
            LIMIT %s OFFSET %s
        """
        params.extend([limit, offset])
        rows = db.fetch_all(detail_sql, params)
        
        # 格式化数据
        details = []
        for row in rows:
            details.append({
                "account": row.get("account") or "",
                "room_id": row.get("room_id") or "",
                "title": row.get("title") or "",
                "start_time": str(row.get("start_time") or ""),
                "end_time": str(row.get("end_time") or ""),
                "duration": row.get("duration") or 0,
                "pcu": row.get("pcu") or 0,
                "acu": row.get("acu") or 0,
                "show_ucnt": row.get("show_ucnt") or 0,
                "watch_ucnt": row.get("watch_ucnt") or 0,
                "fans_watch_ucnt": row.get("fans_watch_ucnt") or 0,
                "non_fans_watch_ucnt": row.get("non_fans_watch_ucnt") or 0,
                "follow_ucnt": row.get("follow_ucnt") or 0,
                "join_fansclub_ucnt": row.get("join_fansclub_ucnt") or 0,
                "avg_watch_duration": round(float(row.get("avg_watch_duration") or 0), 1),
                "fans_avg_watch_duration": round(float(row.get("fans_avg_watch_duration") or 0), 1),
                "non_fans_avg_watch_duration": round(float(row.get("non_fans_avg_watch_duration") or 0), 1),
                "like_cnt": row.get("like_cnt") or 0,
                "comment_ucnt": row.get("comment_ucnt") or 0,
                "fans_comment_ucnt": row.get("fans_comment_ucnt") or 0,
                "fans_like_cnt": row.get("fans_like_cnt") or 0,
                "watch_u_rate": round(float(row.get("watch_u_rate") or 0), 2),
                "follow_u_rate": round(float(row.get("follow_u_rate") or 0), 2),
                "comment_u_rate": round(float(row.get("comment_u_rate") or 0), 2),
                "fans_watch_u_rate": round(float(row.get("fans_watch_u_rate") or 0), 2),
                "fans_comment_u_rate": round(float(row.get("fans_comment_u_rate") or 0), 2),
                "fans_like_rate": round(float(row.get("fans_like_rate") or 0), 2),
                "fans_in_group": round(float(row.get("fans_in_group") or 0), 1),
                "fans_out_group": round(float(row.get("fans_out_group") or 0), 1),
                "fans_in_group_rate": round(float(row.get("fans_in_group_rate") or 0), 2),
                "earn_score": row.get("earn_score") or 0,
                "consume_ucnt": row.get("consume_ucnt") or 0,
            })
        
        return {
            "ok": True,
            "total": total,
            "page": page,
            "limit": limit,
            "pages": (total + limit - 1) // limit,
            "details": details
        }
        
    except Exception as e:
        return {"ok": False, "error": str(e)}
@router.get("/api/operation/live-detail-stats")
async def get_live_detail_stats(
    request: Request,
    account: str = "",
    _: dict = Depends(security.require_permission("admin-api"))
) -> dict:
    """获取直播明细统计汇总."""
    try:
        # 构建查询条件
        where_sql = " WHERE account = %s" if account else ""
        params = [account] if account else []
        
        # 统计汇总
        stats_sql = f"""
            SELECT 
                COUNT(*) AS total_sessions,
                SUM(follow_ucnt) AS total_follow,
                AVG(duration) AS avg_duration,
                AVG(pcu) AS avg_pcu,
                AVG(watch_ucnt) AS avg_watch,
                AVG(follow_u_rate) AS avg_follow_rate
            FROM finvue_operation_live_stats
            {where_sql}
        """
        stats = db.fetch_one(stats_sql, params)
        
        return {
            "ok": True,
            "total_sessions": stats.get("total_sessions", 0),
            "total_follow": stats.get("total_follow", 0) or 0,
            "avg_duration": round(float(stats.get("avg_duration", 0) or 0), 1),
            "avg_pcu": round(float(stats.get("avg_pcu", 0) or 0), 1),
            "avg_watch": round(float(stats.get("avg_watch", 0) or 0), 1),
            "avg_follow_rate": round(float(stats.get("avg_follow_rate", 0) or 0), 2)
        }
        
    except Exception as e:
        return {"ok": False, "error": str(e)}
@router.get("/api/operation/history-query")
def history_query(question: str, account: str = "", _: dict = Depends(security.require_permission("home"))):
    from services import operations_insights as insights
    try:
        return insights.history(question[:300], account.strip())
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
@router.get("/api/operation/digests")
def operations_digests(_: dict = Depends(security.require_permission("home"))):
    from services import operations_insights as insights
    today = datetime.now(insights.CST).date()
    results = {}
    for weekly, label in [(False, "daily"), (True, "weekly")]:
        _, _, key = insights.period(today, weekly)
        results[label] = store.get_kv(key)
        results[label+"Delivery"] = store.get_kv(key+":delivery")
    return results
