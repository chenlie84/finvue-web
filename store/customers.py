"""FinVue store."customers" submodule (split from monolithic store.py). Domain: customer library & trends."""
from __future__ import annotations

import json
import os
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
import db
from .utils import parse_json, safe_object, safe_array, text, to_int, paginate, iso, _id, _json, _dt, set_kv
from .libraries import upsert_anchor_profiles, append_compliance_entries, append_case_entries, append_transcript_entry, save_report
from .anchors import _report_snapshot_from_raw

def get_customer_library(page: int | None = None, page_size: int | None = None, q: str = "", mode: str = "") -> dict[str, Any]:
    if mode == "anchors":
        rows = db.fetch_all(
            """
            SELECT COALESCE(latest_anchor_name, '未命名主播') AS anchorName,
                   COUNT(*) AS customerCount,
                   SUM(COALESCE(session_count, 0)) AS sessionCount,
                   MAX(latest_analyzed_at) AS latestAt
            FROM (
              SELECT p.customer_id, p.latest_anchor_name, p.latest_analyzed_at, COUNT(s.session_id) AS session_count
              FROM finvue_customer_profiles p
              LEFT JOIN finvue_customer_sessions s ON s.customer_id = p.customer_id
              GROUP BY p.customer_id, p.latest_anchor_name, p.latest_analyzed_at
            ) t
            GROUP BY COALESCE(latest_anchor_name, '未命名主播')
            ORDER BY latestAt DESC, customerCount DESC
            """
        )
        anchor_groups = []
        for r in rows:
            anchor_name = r["anchorName"]
            top_rows = db.fetch_all(
                """
                SELECT customer_id, customer_name, latest_anchor_name, latest_analyzed_at, latest_live_theme,
                       latest_rank, best_rank, avg_watch_seconds, labels, tags
                FROM finvue_customer_profiles
                WHERE COALESCE(latest_anchor_name, '未命名主播') = %s
                ORDER BY COALESCE(best_rank, 999999) ASC, latest_analyzed_at DESC, updated_at DESC
                LIMIT 12
                """,
                (anchor_name,),
            )
            customers = []
            segment_counts: dict[str, int] = {}
            for item in top_rows:
                labels = safe_array(parse_json(item.get("labels"), []))
                tags = safe_array(parse_json(item.get("tags"), []))
                customer = {
                    "id": item.get("customer_id"),
                    "customerId": item.get("customer_id"),
                    "name": item.get("customer_name"),
                    "customerName": item.get("customer_name"),
                    "latestAnchorName": item.get("latest_anchor_name") or anchor_name,
                    "latestAnalyzedAt": iso(item.get("latest_analyzed_at")),
                    "latestLiveTheme": item.get("latest_live_theme") or "",
                    "latestRank": to_int(item.get("latest_rank")),
                    "bestRank": to_int(item.get("best_rank")),
                    "avgWatchSeconds": to_int(item.get("avg_watch_seconds")),
                    "labels": labels,
                    "tags": tags,
                    "sessions": [],
                }
                customers.append(customer)
                for label in labels + tags:
                    label_text = text(label)
                    if label_text:
                        segment_counts[label_text] = segment_counts.get(label_text, 0) + 1
            anchor_groups.append(
                {
                    "anchorName": anchor_name,
                    "uniqueCustomerCount": int(r["customerCount"] or 0),
                    "customerCount": int(r["customerCount"] or 0),
                    "totalSessions": int(r["sessionCount"] or 0),
                    "sessionCount": int(r["sessionCount"] or 0),
                    "latestAnalyzedAt": iso(r.get("latestAt")),
                    "latestAt": iso(r.get("latestAt")),
                    "bestRank": min([to_int(c.get("bestRank")) for c in customers if to_int(c.get("bestRank"))] or [0]),
                    "segmentCounts": segment_counts,
                    "customers": customers,
                }
            )
        stats = {
            "anchorCount": len(anchor_groups),
            "customerCount": sum(int(item.get("uniqueCustomerCount") or 0) for item in anchor_groups),
            "sessionCount": sum(int(item.get("totalSessions") or 0) for item in anchor_groups),
            "latestAnalyzedAt": anchor_groups[0]["latestAnalyzedAt"] if anchor_groups else "",
        }
        return {"customers": [], "anchorGroups": anchor_groups, "anchors": anchor_groups, "stats": stats}

    if mode == "compact":
        rows = db.fetch_all(
            """
            SELECT raw FROM finvue_customer_profiles
            ORDER BY latest_analyzed_at DESC, updated_at DESC
            LIMIT 10000
            """
        )
        customers = [parse_json(row["raw"], {}) for row in rows]
        return {"customers": customers, "total": len(customers), "page": 1, "pageSize": len(customers)}

    page, page_size = paginate(page or 1, page_size or 20)
    where = ""
    args: tuple[Any, ...] = ()
    if q:
        where = "WHERE customer_name LIKE %s OR latest_anchor_name LIKE %s OR raw LIKE %s"
        args = (f"%{q}%", f"%{q}%", f"%{q}%")
    total = db.fetch_one(f"SELECT COUNT(*) AS count FROM finvue_customer_profiles {where}", args)["count"]
    rows = db.fetch_all(
        f"SELECT raw FROM finvue_customer_profiles {where} ORDER BY latest_analyzed_at DESC, updated_at DESC LIMIT %s OFFSET %s",
        (*args, page_size, (page - 1) * page_size),
    )
    return {"customers": [parse_json(row["raw"], {}) for row in rows], "total": total, "page": page, "pageSize": page_size}
def _customer_latest_session(customer: dict[str, Any]) -> dict[str, Any]:
    sessions = [item for item in safe_array(customer.get("sessions") or customer.get("records") or customer.get("history")) if isinstance(item, dict)]
    return sorted(sessions, key=lambda item: str(item.get("analyzedAt") or item.get("createdAt") or ""), reverse=True)[0] if sessions else {}
def upsert_customer_entries(customers: list[Any]) -> dict[str, int]:
    saved_customers = 0
    saved_sessions = 0
    with db.cursor() as cur:
        for customer in customers:
            if not isinstance(customer, dict):
                continue
            customer_id = text(customer.get("id") or customer.get("customerId") or customer.get("name") or customer.get("customerName")) or _id("customer")
            customer_name = text(customer.get("name") or customer.get("customerName") or customer_id) or "未命名客户"
            sessions = [item for item in safe_array(customer.get("sessions") or customer.get("records") or customer.get("history")) if isinstance(item, dict)]
            latest_session = _customer_latest_session({**customer, "sessions": sessions})
            existing = None
            cur.execute("SELECT raw FROM finvue_customer_profiles WHERE customer_id = %s", (customer_id,))
            row = cur.fetchone()
            if row:
                existing = parse_json(row.get("raw"), {})
            old_sessions = safe_array(safe_object(existing).get("sessions") if existing else [])
            by_session: dict[str, dict[str, Any]] = {}
            for idx, session in enumerate(old_sessions + sessions):
                if not isinstance(session, dict):
                    continue
                sid = text(session.get("id") or session.get("sessionId")) or f"{customer_id}-{idx}"
                by_session[sid] = {**session, "sessionId": sid}
            merged_sessions = sorted(by_session.values(), key=lambda item: str(item.get("analyzedAt") or item.get("createdAt") or ""), reverse=True)
            raw = {**safe_object(existing), **customer, "id": customer_id, "customerId": customer_id, "name": customer_name, "customerName": customer_name, "sessions": merged_sessions}
            latest_session = _customer_latest_session(raw)
            labels = safe_array(raw.get("labels")) + safe_array(latest_session.get("labels"))
            tags = safe_array(raw.get("tags")) + safe_array(latest_session.get("tags"))
            best_rank = raw.get("bestRank") or min([to_int(s.get("watchRank")) for s in merged_sessions if to_int(s.get("watchRank"))] or [0])
            cur.execute(
                """
                INSERT INTO finvue_customer_profiles
                  (customer_id, customer_name, latest_anchor_name, latest_analyzed_at, latest_live_theme,
                   latest_rank, best_rank, avg_watch_seconds, labels, tags, raw, updated_at)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP)
                ON DUPLICATE KEY UPDATE customer_name = VALUES(customer_name), latest_anchor_name = VALUES(latest_anchor_name),
                  latest_analyzed_at = VALUES(latest_analyzed_at), latest_live_theme = VALUES(latest_live_theme),
                  latest_rank = VALUES(latest_rank), best_rank = VALUES(best_rank), avg_watch_seconds = VALUES(avg_watch_seconds),
                  labels = VALUES(labels), tags = VALUES(tags), raw = VALUES(raw), updated_at = CURRENT_TIMESTAMP
                """,
                (
                    customer_id,
                    customer_name,
                    text(raw.get("anchorName") or raw.get("latestAnchorName") or latest_session.get("anchorName")) or None,
                    _dt(raw.get("latestAnalyzedAt") or latest_session.get("analyzedAt") or latest_session.get("createdAt")),
                    text(raw.get("liveTheme") or raw.get("latestLiveTheme") or latest_session.get("liveTheme") or latest_session.get("title")) or None,
                    raw.get("latestRank") or latest_session.get("rank") or latest_session.get("watchRank"),
                    best_rank,
                    raw.get("avgWatchSeconds") or latest_session.get("watchDurationSeconds"),
                    _json(list(dict.fromkeys([text(item) for item in labels if text(item)]))),
                    _json(list(dict.fromkeys([text(item) for item in tags if text(item)]))),
                    _json(raw),
                ),
            )
            saved_customers += 1
            for idx, session in enumerate(merged_sessions):
                session_id = text(session.get("id") or session.get("sessionId")) or f"{customer_id}-{idx}"
                cur.execute(
                    """
                    INSERT INTO finvue_customer_sessions
                      (session_id, customer_id, anchor_name, room_id, live_theme, report_type, metric_type,
                       metric_value, watch_rank, watch_duration_seconds, analyzed_at, source_file, raw, updated_at)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP)
                    ON DUPLICATE KEY UPDATE anchor_name = VALUES(anchor_name), room_id = VALUES(room_id),
                      live_theme = VALUES(live_theme), report_type = VALUES(report_type), metric_type = VALUES(metric_type),
                      metric_value = VALUES(metric_value), watch_rank = VALUES(watch_rank),
                      watch_duration_seconds = VALUES(watch_duration_seconds), analyzed_at = VALUES(analyzed_at),
                      source_file = VALUES(source_file), raw = VALUES(raw), updated_at = CURRENT_TIMESTAMP
                    """,
                    (
                        session_id,
                        customer_id,
                        text(session.get("anchorName") or raw.get("anchorName") or raw.get("latestAnchorName")) or None,
                        text(session.get("roomId") or session.get("room_id")) or None,
                        text(session.get("liveTheme") or session.get("title")) or None,
                        text(session.get("reportType")) or None,
                        text(session.get("metricType")) or None,
                        text(session.get("metricValue")) or None,
                        session.get("rank") or session.get("watchRank"),
                        session.get("watchSeconds") or session.get("watchDurationSeconds"),
                        _dt(session.get("analyzedAt") or session.get("createdAt")),
                        text(session.get("sourceFile")) or None,
                        _json(session),
                    ),
                )
                saved_sessions += 1
    return {"customers": saved_customers, "sessions": saved_sessions}
def save_customer_library(payload: dict[str, Any]) -> dict[str, Any]:
    entries = safe_array(payload.get("entries"))
    if entries:
        normalized_customers = []
        for entry in entries:
            if not isinstance(entry, dict):
                continue
            customer_name = text(entry.get("customerName") or entry.get("name") or entry.get("customerId") or entry.get("id"))
            customer_id = text(entry.get("customerId") or entry.get("id") or customer_name) or _id("customer")
            session_id = text(entry.get("sessionId") or entry.get("id")) or f"{customer_id}-{text(entry.get('analyzedAt')) or _id('session')}"
            normalized_customers.append(
                {
                    "id": customer_id,
                    "customerId": customer_id,
                    "name": customer_name or customer_id,
                    "customerName": customer_name or customer_id,
                    "anchorName": text(entry.get("anchorName")),
                    "latestLiveTheme": text(entry.get("liveTheme")),
                    "labels": safe_array(entry.get("labels")),
                    "tags": safe_array(entry.get("tags")),
                    "sessions": [{**entry, "id": session_id, "sessionId": session_id}],
                }
            )
        stats = upsert_customer_entries(normalized_customers)
        current = get_customer_library(mode="compact")
        return {**current, "saved": stats, "updatedAt": datetime.now(timezone.utc).isoformat()}

    customers = safe_array(payload.get("customers"))
    with db.cursor() as cur:
        cur.execute("DELETE FROM finvue_customer_sessions")
        cur.execute("DELETE FROM finvue_customer_profiles")
        for customer in customers:
            if not isinstance(customer, dict):
                continue
            customer_id = text(customer.get("id") or customer.get("customerId") or customer.get("name") or customer.get("customerName")) or _id("customer")
            customer_name = text(customer.get("name") or customer.get("customerName") or customer_id) or "未命名客户"
            sessions = safe_array(customer.get("sessions") or customer.get("records") or customer.get("history"))
            latest_session = sessions[0] if sessions else {}
            raw = {**customer, "id": customer_id, "name": customer_name}
            cur.execute(
                """
                INSERT INTO finvue_customer_profiles
                  (customer_id, customer_name, latest_anchor_name, latest_analyzed_at, latest_live_theme,
                   latest_rank, best_rank, avg_watch_seconds, labels, tags, raw, updated_at)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP)
                ON DUPLICATE KEY UPDATE customer_name = VALUES(customer_name), latest_anchor_name = VALUES(latest_anchor_name),
                  latest_analyzed_at = VALUES(latest_analyzed_at), latest_live_theme = VALUES(latest_live_theme),
                  latest_rank = VALUES(latest_rank), best_rank = VALUES(best_rank), avg_watch_seconds = VALUES(avg_watch_seconds),
                  labels = VALUES(labels), tags = VALUES(tags), raw = VALUES(raw), updated_at = CURRENT_TIMESTAMP
                """,
                (
                    customer_id,
                    customer_name,
                    text(customer.get("anchorName") or latest_session.get("anchorName")) or None,
                    _dt(customer.get("latestAt") or latest_session.get("analyzedAt") or latest_session.get("createdAt")),
                    text(customer.get("liveTheme") or latest_session.get("liveTheme") or latest_session.get("title")) or None,
                    customer.get("latestRank") or latest_session.get("rank"),
                    customer.get("bestRank"),
                    customer.get("avgWatchSeconds"),
                    _json(customer.get("labels") or []),
                    _json(customer.get("tags") or []),
                    _json(raw),
                ),
            )
            for idx, session in enumerate(sessions):
                if not isinstance(session, dict):
                    continue
                session_id = text(session.get("id") or session.get("sessionId")) or f"{customer_id}-{idx}"
                cur.execute(
                    """
                    INSERT INTO finvue_customer_sessions
                      (session_id, customer_id, anchor_name, room_id, live_theme, report_type, metric_type,
                       metric_value, watch_rank, watch_duration_seconds, analyzed_at, source_file, raw, updated_at)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP)
                    ON DUPLICATE KEY UPDATE anchor_name = VALUES(anchor_name), room_id = VALUES(room_id),
                      live_theme = VALUES(live_theme), report_type = VALUES(report_type), metric_type = VALUES(metric_type),
                      metric_value = VALUES(metric_value), watch_rank = VALUES(watch_rank),
                      watch_duration_seconds = VALUES(watch_duration_seconds), analyzed_at = VALUES(analyzed_at),
                      source_file = VALUES(source_file), raw = VALUES(raw), updated_at = CURRENT_TIMESTAMP
                    """,
                    (
                        session_id,
                        customer_id,
                        text(session.get("anchorName") or customer.get("anchorName")) or None,
                        text(session.get("roomId") or session.get("room_id")) or None,
                        text(session.get("liveTheme") or session.get("title")) or None,
                        text(session.get("reportType")) or None,
                        text(session.get("metricType")) or None,
                        text(session.get("metricValue")) or None,
                        session.get("rank") or session.get("watchRank"),
                        session.get("watchSeconds") or session.get("watchDurationSeconds"),
                        _dt(session.get("analyzedAt") or session.get("createdAt")),
                        text(session.get("sourceFile")) or None,
                        _json(session),
                    ),
                )
    return set_kv("customer-library", {"customers": customers, "updatedAt": datetime.now(timezone.utc).isoformat()})
def persist_analysis_bundle(payload: dict[str, Any], created_by: str = "") -> dict[str, Any]:
    result: dict[str, Any] = {
        "ok": True,
        "report": None,
        "transcriptEntry": None,
        "anchorProfiles": 0,
        "customerStats": {"customers": 0, "sessions": 0},
        "complianceEntries": [],
        "caseEntries": [],
    }
    if isinstance(payload.get("report"), dict):
        report = {**payload["report"]}
        if created_by and not report.get("createdBy"):
            report["createdBy"] = created_by
        result["report"] = save_report(report)

    transcript_entry = payload.get("transcriptEntry")
    if isinstance(transcript_entry, dict):
        result["transcriptEntry"] = append_transcript_entry(transcript_entry)

    anchor_profile = payload.get("anchorProfile")
    if isinstance(anchor_profile, dict) and text(anchor_profile.get("anchorName") or anchor_profile.get("name")):
        if isinstance(result.get("report"), dict):
            snapshots = safe_array(anchor_profile.get("snapshots"))
            snapshots.append(_report_snapshot_from_raw(result["report"]))
            anchor_profile = {**anchor_profile, "snapshots": snapshots}
        result["anchorProfiles"] = upsert_anchor_profiles([anchor_profile])

    customer_entries = safe_array(payload.get("customerEntries"))
    if customer_entries:
        normalized = []
        for entry in customer_entries:
            if not isinstance(entry, dict):
                continue
            customer_name = text(entry.get("customerName") or entry.get("name") or entry.get("customerId") or entry.get("id"))
            customer_id = text(entry.get("customerId") or entry.get("id") or customer_name) or _id("customer")
            session_id = text(entry.get("sessionId") or entry.get("id")) or f"{customer_id}-{text(entry.get('analyzedAt')) or _id('session')}"
            normalized.append(
                {
                    "id": customer_id,
                    "customerId": customer_id,
                    "name": customer_name or customer_id,
                    "customerName": customer_name or customer_id,
                    "anchorName": text(entry.get("anchorName")),
                    "latestLiveTheme": text(entry.get("liveTheme")),
                    "labels": safe_array(entry.get("labels")),
                    "tags": safe_array(entry.get("tags")),
                    "sessions": [{**entry, "id": session_id, "sessionId": session_id}],
                }
            )
        result["customerStats"] = upsert_customer_entries(normalized)

    compliance_entries = append_compliance_entries(safe_array(payload.get("complianceEntries")))
    case_entries = append_case_entries(safe_array(payload.get("caseEntries")))
    result["complianceEntries"] = compliance_entries
    result["caseEntries"] = case_entries
    return result
def get_customer_trends_summary(anchor_name: str = "") -> dict[str, Any]:
    """获取客户运营趋势分析数据 - 高效版本（一次SQL查询+内存计算）."""
    from datetime import datetime, timedelta
    from collections import defaultdict

    ref_date = datetime.now()
    ref_date_str = ref_date.strftime("%Y-%m-%d")

    # === 未指定主播：只返回主播概览 ===
    if not anchor_name:
        anchor_stats = db.fetch_all(
            """
            SELECT anchor_name, COUNT(DISTINCT customer_id) as customer_count
            FROM finvue_customer_sessions
            WHERE anchor_name IS NOT NULL AND anchor_name != ''
            GROUP BY anchor_name
            ORDER BY customer_count DESC
            """,
            ()
        )
        
        anchor_groups = [{"anchorName": r["anchor_name"], 
                          "stats": {"customerCount": r["customer_count"], "refDate": ref_date_str},
                          "segmentRows": [], "coreCohortRows": [], "allCohortRows": [], "monthlyRows": []}
                         for r in anchor_stats or []]
        
        return {"ok": True, "anchorGroups": anchor_groups,
                "stats": {"customerCount": sum(r["customer_count"] for r in anchor_stats or []),
                          "anchorCount": len(anchor_groups)}}

    # === 指定主播：从 sessions 表获取数据（因为 profiles 表可能不完整） ===
    # 直接从 customer_sessions 表查询该主播的客户数据
    rows = db.fetch_all(
        """
        SELECT 
            s.customer_id,
            COUNT(DISTINCT s.room_id) as session_count,
            MIN(DATE(s.analyzed_at)) as first_date,
            MAX(DATE(s.analyzed_at)) as latest_date,
            MIN(s.watch_rank) as best_rank,
            AVG(s.watch_duration_seconds) as avg_watch_seconds,
            GROUP_CONCAT(DISTINCT DATE_FORMAT(s.analyzed_at, '%%Y-%%m') ORDER BY s.analyzed_at) as months_str
        FROM finvue_customer_sessions s
        WHERE s.anchor_name = %s
        GROUP BY s.customer_id
        """,
        (anchor_name,)
    )
    
    if not rows:
        return {"ok": True, "anchorGroups": [], "stats": {"customerCount": 0, "anchorCount": 0}}

    # 内存计算统计数据
    customer_stats = []
    for r in rows:
        count = r.get("session_count", 0) or 0
        latest_date = r.get("latest_date")
        months_str = r.get("months_str") or ""
        months = [m.strip() for m in months_str.split(",") if m.strip()] if months_str else []
        first_month = min(months) if months else ""
        
        # 近30天活跃
        active = False
        if latest_date:
            try:
                # 处理可能是 datetime 或 date 对象
                if isinstance(latest_date, datetime):
                    latest_dt = latest_date
                elif hasattr(latest_date, 'year'):  # datetime.date 对象
                    latest_dt = datetime.combine(latest_date, datetime.min.time())
                else:
                    latest_dt = datetime.strptime(str(latest_date).split()[0], "%Y-%m-%d")
                active = (ref_date - latest_dt).days <= 30
            except:
                pass
        
        customer_stats.append({
            "customerId": r["customer_id"],
            "customerName": r.get("customer_name") or r["customer_id"],  # 使用customer_id作为默认名称
            "count": count,
            "firstMonth": first_month,
            "months": months,
            "active": active,
            "bestRank": r.get("best_rank", 0) or 0,
            "avgWatch": int(r.get("avg_watch_seconds", 0) or 0)
        })

    # 粉丝层级统计
    segment_defs = [
        ("死忠铁粉", "出现 ≥ 20 场", lambda x: x["count"] >= 20),
        ("高粘性粉", "出现 10-19 场", lambda x: 10 <= x["count"] <= 19),
        ("中频稳定粉", "出现 4-9 场", lambda x: 4 <= x["count"] <= 9),
        ("偶发高价值粉", "出现 1-3 场", lambda x: 1 <= x["count"] <= 3),
        ("待观察", "出现 0 场", lambda x: x["count"] == 0),
    ]
    segment_rows = []
    for name, desc, fn in segment_defs:
        arr = [s for s in customer_stats if fn(s)]
        active_cnt = sum(1 for s in arr if s["active"])
        rate = active_cnt * 100 / len(arr) if arr else 0
        segment_rows.append({"name": name, "desc": desc, "total": len(arr), 
                             "active": active_cnt, "rate": round(rate, 2)})

    # 核心粉丝统计
    core_stats = [s for s in customer_stats if s["count"] >= 4]
    active_core = sum(1 for s in core_stats if s["active"])
    churned_core = len(core_stats) - active_core
    new_active = sum(1 for s in customer_stats if s["active"] and s["count"] <= 3)

    # 留存矩阵（内存计算）
    all_months = sorted(set(m for s in customer_stats for m in s["months"]))
    
    # 核心粉丝留存
    core_cohort = defaultdict(list)
    for s in core_stats:
        if s["firstMonth"]:
            core_cohort[s["firstMonth"]].append(s)
    
    core_cohort_rows = []
    for cohort in sorted(core_cohort.keys()):
        base = core_cohort[cohort]
        cells = [{"month": _add_months(cohort, i), 
                  "hasData": _add_months(cohort, i) in all_months,
                  "value": round(sum(1 for s in base if _add_months(cohort, i) in s["months"]) * 100 / len(base), 2)}
                 for i in range(7)]
        core_cohort_rows.append({"cohort": cohort, "total": len(base), "cells": cells})

    # 全部粉丝留存
    all_cohort = defaultdict(list)
    for s in customer_stats:
        if s["firstMonth"]:
            all_cohort[s["firstMonth"]].append(s)
    
    all_cohort_rows = []
    for cohort in sorted(all_cohort.keys()):
        base = all_cohort[cohort]
        cells = [{"month": _add_months(cohort, i), 
                  "hasData": _add_months(cohort, i) in all_months,
                  "value": round(sum(1 for s in base if _add_months(cohort, i) in s["months"]) * 100 / len(base), 2)}
                 for i in range(7)]
        all_cohort_rows.append({"cohort": cohort, "total": len(base), "cells": cells})

    # 月度流转
    monthly_rows = []
    for i, month in enumerate(all_months):
        prev_month = all_months[i - 1] if i > 0 else ""
        curr = set(s["customerId"] for s in customer_stats if month in s["months"])
        prev = set(s["customerId"] for s in customer_stats if prev_month in s["months"]) if prev_month else set()
        added = sum(1 for s in customer_stats if s["firstMonth"] == month)
        monthly_rows.append({"m": month, "liveCount": 0, "active": len(curr),
                             "added": added, "retained": len(curr & prev), "lost": len(prev - curr)})

    return {
        "ok": True,
        "anchorGroups": [{
            "anchorName": anchor_name,
            "stats": {"customerCount": len(customer_stats),
                      "watchRecordCount": sum(s["count"] for s in customer_stats),
                      "refDate": ref_date_str,
                      "activeCore": active_core, "churnedCore": churned_core,
                      "newActive": new_active, "coreCount": len(core_stats)},
            "segmentRows": segment_rows,
            "coreCohortRows": core_cohort_rows,
            "allCohortRows": all_cohort_rows,
            "monthlyRows": monthly_rows
        }],
        "stats": {"customerCount": len(customer_stats), "anchorCount": 1}
    }
def get_fans_trend_top200(anchor_name: str) -> dict[str, Any]:
    """TOP200粉丝全员趋势看板 - 复刻top200报告的计算逻辑.
    
    核心粉丝定义: ≥10场 (死忠粉+高频粉)
    三层同期群: 核心(≥10场)、中频(≥4场)、全量
    """
    from datetime import datetime, timedelta
    from collections import defaultdict

    if not anchor_name:
        return {"ok": False, "error": "请指定主播名称"}

    ref_date = datetime.now()

    # 从 customer_sessions 表查询该主播的客户数据
    rows = db.fetch_all(
        """
        SELECT 
            s.customer_id,
            COUNT(DISTINCT s.room_id) as session_count,
            MIN(DATE(s.analyzed_at)) as first_date,
            MAX(DATE(s.analyzed_at)) as latest_date,
            GROUP_CONCAT(DISTINCT DATE_FORMAT(s.analyzed_at, '%%Y-%%m') ORDER BY s.analyzed_at) as months_str
        FROM finvue_customer_sessions s
        WHERE s.anchor_name = %s
        GROUP BY s.customer_id
        """,
        (anchor_name,)
    )

    if not rows:
        return {"ok": True, "stats": {}, "segments": [], "core_cohort": [], "mid_cohort": [], "all_cohort": [], "monthly_stats": []}

    # 计算每个客户的统计
    customer_stats = []
    for r in rows:
        count = r.get("session_count", 0) or 0
        latest_date = r.get("latest_date")
        months_str = r.get("months_str") or ""
        months = [m.strip() for m in months_str.split(",") if m.strip()] if months_str else []
        first_month = min(months) if months else ""

        # 近30天活跃判断
        active = False
        if latest_date:
            try:
                if isinstance(latest_date, datetime):
                    latest_dt = latest_date
                elif hasattr(latest_date, 'year'):
                    latest_dt = datetime.combine(latest_date, datetime.min.time())
                else:
                    latest_dt = datetime.strptime(str(latest_date).split()[0], "%Y-%m-%d")
                active = (ref_date - latest_dt).days <= 30
            except:
                pass

        customer_stats.append({
            "customerId": r["customer_id"],
            "count": count,
            "firstMonth": first_month,
            "months": months,
            "active": active
        })

    # ===== 统计指标 =====
    # 核心粉丝 (≥10场) = 死忠粉(≥20) + 高频粉(10-19)
    core_fans = [s for s in customer_stats if s["count"] >= 10]
    active_core = sum(1 for s in core_fans if s["active"])
    churned_core = len(core_fans) - active_core
    
    # 新晋活跃粉 (1-3场且活跃)
    new_active = sum(1 for s in customer_stats if s["active"] and 1 <= s["count"] <= 3)

    # ===== 粉丝层级活跃透视 =====
    segment_defs = [
        ("死忠粉", "≥ 20 场", lambda x: x["count"] >= 20),
        ("高频粉", "10–19 场", lambda x: 10 <= x["count"] <= 19),
        ("中频粉", "4–9 场", lambda x: 4 <= x["count"] <= 9),
        ("偶发粉", "1–3 场", lambda x: 1 <= x["count"] <= 3),
    ]
    segments = []
    for name, desc, fn in segment_defs:
        arr = [s for s in customer_stats if fn(s)]
        active_cnt = sum(1 for s in arr if s["active"])
        rate = active_cnt * 100 / len(arr) if arr else 0
        segments.append({"name": name, "desc": desc, "total": len(arr), "active": active_cnt, "rate": round(rate, 1)})

    # ===== 同期群计算 =====
    all_months = sorted(set(m for s in customer_stats for m in s["months"]))

    def compute_cohort(filter_fn):
        """计算同期群数据."""
        filtered = [s for s in customer_stats if filter_fn(s) and s["firstMonth"]]
        cohort_map = defaultdict(list)
        for s in filtered:
            cohort_map[s["firstMonth"]].append(s)

        cohorts = []
        for cohort in sorted(cohort_map.keys()):
            base = cohort_map[cohort]
            max_cells = min(8, len(all_months) - all_months.index(cohort) if cohort in all_months else 8)
            cells = []
            for i in range(max_cells):
                target_month = _add_months(cohort, i)
                has_data = target_month in all_months
                retained = sum(1 for s in base if target_month in s["months"])
                value = retained * 100 / len(base) if base else 0
                cells.append({"month": target_month, "hasData": has_data, "value": round(value, 1)})
            cohorts.append({"cohort": cohort, "base": len(base), "cells": cells})
        return cohorts

    # 核心(≥10场)
    core_cohort = compute_cohort(lambda x: x["count"] >= 10)
    
    # 中频(≥4场)
    mid_cohort = compute_cohort(lambda x: x["count"] >= 4)
    
    # 全量
    all_cohort = compute_cohort(lambda x: x["count"] >= 1)

    # ===== 月度统计明细 =====
    # 查询每个月的直播场次
    monthly_lives = db.fetch_all(
        """
        SELECT DATE_FORMAT(analyzed_at, '%%Y-%%m') as month, COUNT(DISTINCT room_id) as live_count
        FROM finvue_customer_sessions
        WHERE anchor_name = %s
        GROUP BY DATE_FORMAT(analyzed_at, '%%Y-%%m')
        ORDER BY month
        """,
        (anchor_name,)
    )
    live_count_map = {r["month"]: r["live_count"] for r in monthly_lives or []}

    monthly_stats = []
    for i, month in enumerate(all_months):
        prev_month = all_months[i - 1] if i > 0 else ""
        
        # 该月活跃的客户
        curr_customers = set(s["customerId"] for s in customer_stats if month in s["months"])
        prev_customers = set(s["customerId"] for s in customer_stats if prev_month in s["months"]) if prev_month else set()
        
        # 新增客户 (首次出现月份 = 当前月)
        new_customers = sum(1 for s in customer_stats if s["firstMonth"] == month)
        
        # 留存客户 (上月也在,本月也在)
        retained = len(curr_customers & prev_customers)
        
        # 流失客户 (上月有,本月没有)
        churned = len(prev_customers - curr_customers) if prev_month else 0
        
        monthly_stats.append({
            "month": month,
            "live_count": live_count_map.get(month, 0),
            "unique_customers": len(curr_customers),
            "new_customers": new_customers,
            "retained": retained,
            "churned": churned
        })

    return {
        "ok": True,
        "stats": {
            "total_customers": len(customer_stats),
            "total_sessions": sum(s["count"] for s in customer_stats),
            "core_count": len(core_fans),
            "active_core": active_core,
            "churned_core": churned_core,
            "new_active": new_active
        },
        "segments": segments,
        "core_cohort": core_cohort,
        "mid_cohort": mid_cohort,
        "all_cohort": all_cohort,
        "monthly_stats": monthly_stats
    }
def _compute_anchor_group_stats(anchor_name: str, customers: list) -> dict[str, Any]:
    """计算单个主播的客户群统计数据."""
    from datetime import datetime, timedelta
    
    ref_date = datetime.now()
    ref_date_str = ref_date.strftime("%Y-%m-%d")
    
    # 统计所有会话
    all_sessions = []
    for c in customers:
        for s in c.get("sessions", []):
            if s.get("anchorName") == anchor_name or not s.get("anchorName"):
                all_sessions.append(s)
    
    # 计算每个客户的统计
    customer_stats = []
    for c in customers:
        sessions = [s for s in c.get("sessions", []) if s.get("anchorName") == anchor_name or not s.get("anchorName")]
        if not sessions:
            sessions = c.get("sessions", [])
        
        # 按直播间去重计算场次
        room_ids = set(s.get("roomId") or s.get("sessionId") or s.get("analyzedAt") for s in sessions if s.get("roomId") or s.get("sessionId") or s.get("analyzedAt"))
        count = len(room_ids)
        
        # 月份集合
        months = set()
        for s in sessions:
            if s.get("analyzedAt"):
                try:
                    dt = datetime.strptime(str(s["analyzedAt"]).split()[0], "%Y-%m-%d")
                    months.add(dt.strftime("%Y-%m"))
                except:
                    pass
        
        # 最近活跃时间
        latest_date = None
        for s in sessions:
            if s.get("analyzedAt"):
                try:
                    dt = datetime.strptime(str(s["analyzedAt"]), "%Y-%m-%d %H:%M:%S") if " " in str(s["analyzedAt"]) else datetime.strptime(str(s["analyzedAt"]).split()[0], "%Y-%m-%d")
                    if latest_date is None or dt > latest_date:
                        latest_date = dt
                except:
                    pass
        
        # 是否近30天活跃
        active = latest_date and (ref_date - latest_date).days <= 30
        
        # 首次出现的月份
        first_month = min(months) if months else ""
        
        # 最佳排名和平均观看时长
        ranks = [s.get("watchRank", 0) for s in sessions if s.get("watchRank")]
        best_rank = min(ranks) if ranks else 0
        avg_watch = sum(s.get("watchDurationSeconds", 0) for s in sessions) / len(sessions) if sessions else 0
        
        customer_stats.append({
            "count": count,
            "months": list(months),
            "firstMonth": first_month,
            "active": active,
            "latestDate": latest_date,
            "bestRank": best_rank,
            "avgWatch": int(avg_watch)
        })
    
    # 粉丝层级留存透视
    segment_defs = [
        ("死忠铁粉", "出现 ≥ 20 场", lambda x: x["count"] >= 20),
        ("高粘性粉", "出现 10-19 场", lambda x: x["count"] >= 10 and x["count"] <= 19),
        ("中频稳定粉", "出现 4-9 场", lambda x: x["count"] >= 4 and x["count"] <= 9),
        ("偶发高价值粉", "出现 1-3 场", lambda x: x["count"] >= 1 and x["count"] <= 3),
        ("待观察", "出现 0 场", lambda x: x["count"] == 0),
    ]
    
    segment_rows = []
    for name, desc, fn in segment_defs:
        arr = [s for s in customer_stats if fn(s)]
        active_count = sum(1 for s in arr if s["active"])
        rate = active_count * 100 / len(arr) if arr else 0
        segment_rows.append({
            "name": name,
            "desc": desc,
            "total": len(arr),
            "active": active_count,
            "rate": rate
        })
    
    # 核心粉丝统计（>=4场）
    core_stats = [s for s in customer_stats if s["count"] >= 4]
    active_core = sum(1 for s in core_stats if s["active"])
    churned_core = len(core_stats) - active_core
    new_active = sum(1 for s in customer_stats if s["active"] and s["count"] <= 3)
    
    # 留存矩阵计算
    all_months = sorted(set(m for s in customer_stats for m in s["months"]))
    
    def compute_cohort_rows(stats_list, core_only=False):
        filtered = [s for s in stats_list if s["firstMonth"]] if not core_only else [s for s in stats_list if s["firstMonth"] and s["count"] >= 4]
        cohorts = sorted(set(s["firstMonth"] for s in filtered))
        
        rows = []
        for cohort in cohorts:
            base = [s for s in filtered if s["firstMonth"] == cohort]
            cells = []
            for i in range(7):
                target_month = _add_months(cohort, i)
                has_data = target_month in all_months
                active_in_month = sum(1 for s in base if target_month in s["months"])
                value = active_in_month * 100 / len(base) if base else 0
                cells.append({
                    "month": target_month,
                    "hasData": has_data,
                    "value": value
                })
            rows.append({
                "cohort": cohort,
                "total": len(base),
                "cells": cells
            })
        return rows
    
    core_cohort_rows = compute_cohort_rows(customer_stats, True)
    all_cohort_rows = compute_cohort_rows(customer_stats, False)
    
    # 月度数据动态流转表
    monthly_rows = []
    for i, month in enumerate(all_months):
        prev_month = all_months[i - 1] if i > 0 else ""
        
        current_customers = set(idx for idx, s in enumerate(customer_stats) if month in s["months"])
        prev_customers = set(idx for idx, s in enumerate(customer_stats) if prev_month in s["months"]) if prev_month else set()
        
        added = sum(1 for s in customer_stats if s["firstMonth"] == month)
        retained = len(current_customers & prev_customers) if prev_month else 0
        lost = len(prev_customers - current_customers) if prev_month else 0
        active = len(current_customers)
        
        # 直播场次（按直播间去重）
        live_count = len(set(s.get("roomId") or s.get("sessionId") for s in all_sessions if s.get("analyzedAt") and _month_of_date(s["analyzedAt"]) == month))
        
        monthly_rows.append({
            "m": month,
            "liveCount": live_count,
            "active": active,
            "added": added,
            "retained": retained,
            "lost": lost
        })
    
    return {
        "anchorName": anchor_name,
        "stats": {
            "customerCount": len(customers),
            "watchRecordCount": len(all_sessions),
            "refDate": ref_date_str,
            "activeCore": active_core,
            "churnedCore": churned_core,
            "newActive": new_active,
            "coreCount": len(core_stats)
        },
        "segmentRows": segment_rows,
        "coreCohortRows": core_cohort_rows,
        "allCohortRows": all_cohort_rows,
        "monthlyRows": monthly_rows
    }
def _add_months(month_key: str, offset: int) -> str:
    """月份加减."""
    y, m = map(int, month_key.split("-"))
    new_m = m + offset
    new_y = y + (new_m - 1) // 12
    new_m = ((new_m - 1) % 12) + 1
    return f"{new_y}-{new_m:02d}"
def _month_of_date(dt_str: str) -> str:
    """从日期字符串提取月份."""
    try:
        if " " in str(dt_str):
            dt = datetime.strptime(str(dt_str), "%Y-%m-%d %H:%M:%S")
        else:
            dt = datetime.strptime(str(dt_str), "%Y-%m-%d")
        return dt.strftime("%Y-%m")
    except:
        return ""
