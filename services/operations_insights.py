"""Read-only operating metrics shared by reports and the workbench."""
from __future__ import annotations

import asyncio
import logging
import os
import re
from datetime import date, datetime, timedelta, timezone

import db
import store
from services import scheduler_guard

CST = timezone(timedelta(hours=8))
METRICS = {
    "涨粉率": ("follow", "watch"), "进房率": ("watch", "exposure"),
    "评论率": ("comments", "watch"), "人均停留": ("minutes", "watch"),
    "加团率": ("joins", "watch"), "观看人数": ("watch", None),
    "涨粉人数": ("follow", None), "直播场次": ("sessions", None),
}
def query_spec(question, today):
    q = question.strip().replace("新增关注", "涨粉人数").replace("观看量", "观看人数")
    metric = next((k for k in METRICS if k in q), None)
    if not metric:
        metric = next((v for k, v in [("涨粉", "涨粉人数"), ("观看", "观看人数"), ("场次", "直播场次"), ("停留", "人均停留")] if k in q), None)
    if not metric:
        raise ValueError("请指定涨粉率、进房率、评论率、观看人数、涨粉人数、加团率、人均停留或直播场次")
    dates = re.findall(r"\d{4}-\d{2}-\d{2}", q)
    recent = re.search(r"近\s*(\d+)\s*天", q)
    end = today - timedelta(days=1)
    if len(dates) == 2:
        start, end = map(date.fromisoformat, dates)
    elif dates:
        raise ValueError("请用两个 YYYY-MM-DD 日期表示查询范围")
    elif recent:
        days = int(recent[1])
        if not 1 <= days <= 366:
            raise ValueError("请查询 1 至 366 天")
        start = today - timedelta(days=days)
    elif "上月" in q or "上个月" in q:
        end = today.replace(day=1) - timedelta(days=1)
        start = end.replace(day=1)
    elif "本月" in q or "这个月" in q:
        start, end = today.replace(day=1), today
    elif "上周" in q:
        end = today - timedelta(days=today.weekday()+1)
        start = end - timedelta(days=6)
    elif "本周" in q:
        start, end = today - timedelta(days=today.weekday()), today
    elif "昨天" in q or "昨日" in q:
        start = end
    elif "今天" in q or "今日" in q:
        start = end = today
    elif "近一个月" in q or "近一月" in q:
        start = today - timedelta(days=30)
    elif "近一周" in q:
        start = today - timedelta(days=7)
    else:
        raise ValueError("请指定日期范围，如近 30 天、上周、本月或两个 YYYY-MM-DD 日期")
    if not 0 <= (end-start).days < 366 or end > today:
        raise ValueError("日期应按先后排列，最多 366 天，且不能晚于今天")
    return metric, start, end


def aggregate(start, end, group, account=""):
    key = {"day": "DATE(start_time)", "anchor": "account", "team": "'团队'"}[group]
    args = [start, end + timedelta(days=1)]
    condition = ""
    if account:
        condition = " AND account=%s"
        args.append(account)
    return db.fetch_all(f"""
        SELECT {key} AS label, COUNT(*) AS sessions, SUM(watch_ucnt) AS watch,
        SUM(show_ucnt) AS exposure, SUM(follow_ucnt) AS follow,
        SUM(join_fansclub_ucnt) AS joins, SUM(comment_ucnt) AS comments,
        SUM(avg_watch_duration * watch_ucnt) AS minutes
        FROM finvue_operation_live_stats
        WHERE start_time >= %s AND start_time < %s {condition}
        GROUP BY label ORDER BY label
    """, tuple(args))


def value(row, metric):
    k, denominator = METRICS[metric]
    if row.get(k) is None or (denominator and not row.get(denominator)):
        return None
    if not denominator:
        return int(row[k])
    return round(float(row[k])/float(row[denominator]) * (1 if metric == "人均停留" else 100), 3)


def unit(metric):
    return "%" if metric.endswith("率") else "分钟" if metric == "人均停留" else "场" if metric == "直播场次" else "人次"


def history(question, account):
    metric, start, end = query_spec(question, datetime.now(CST).date())
    ranking = any(word in question for word in ("排名", "排行", "哪位", "哪个主播", "各主播"))
    if ranking and account:
        raise ValueError("查询主播排名时请选择全部主播")
    rows = aggregate(start, end, "anchor" if ranking else "day", account)
    points = [{"label": str(r["label"]), "value": value(r, metric), "sessions": int(r["sessions"])} for r in rows]
    if ranking:
        points = sorted((p for p in points if p["value"] is not None), key=lambda p: -p["value"])[:30]
    return dict(metric=metric, start=start, end=end, unit=unit(metric), ranking=ranking, points=points, account=account)


def digest(start, end):
    size = timedelta(days=(end-start).days+1)
    previous = {r["label"]: r for r in aggregate(start-size, end-size, "anchor")}
    items = []
    for row in aggregate(start, end, "anchor"):
        prior = previous.get(row["label"], {})
        current, old = value(row, "涨粉率"), value(prior, "涨粉率")
        change = round(current-old, 3) if None not in (current, old) else None
        alert = (change is not None and change <= -0.5 and min(row["watch"], prior["watch"]) >= 100)
        items.append(dict(name=row["label"], sessions=int(row["sessions"]), watch=value(row,"观看人数"),
                          follow=value(row,"涨粉人数"), rate=current, change=change, alert=alert))
    items.sort(key=lambda i: (not i["alert"], -(i["watch"] or 0)))
    return dict(start=str(start), end=str(end), items=items, alerts=sum(i["alert"] for i in items))


def period(today, weekly):
    end = today - timedelta(days=today.weekday()+1 if weekly else 1)
    start = end - timedelta(days=6 if weekly else 0)
    return start, end, f"ops:{'week' if weekly else 'day'}:{end}"


def publish(today, weekly):
    start, end, key = period(today, weekly)
    snapshot = digest(start, end)
    if not snapshot["items"]:
        return
    store.set_kv(key, snapshot)
    hook = os.environ.get("FINVUE_OPS_FEISHU_WEBHOOK", "").strip()
    if not hook or store.get_kv(key+":delivery"):
        return
    # Reserve before sending. An ambiguous HTTP failure must not cause duplicate posts.
    from services.feishu_push import send_text
    store.set_kv(key+":delivery", "pending")
    summary = "周报" if weekly else "日报"
    count = sum(i["sessions"] for i in snapshot["items"])
    message = (f"FinVue 运营{summary} · {start} 至 {end}\n共 {count} 场直播，"
               f"{snapshot['alerts']} 位主播涨粉率下降需复核。请登录工作台查看。")
    try:
        response = send_text(hook, message)
        if response.get("code", response.get("StatusCode")) != 0:
            raise RuntimeError("飞书未确认接收")
        store.set_kv(key+":delivery", "sent")
    except Exception:
        store.set_kv(key+":delivery", "unconfirmed")
        raise RuntimeError("运营报告飞书发送未确认，请核实后再补发") from None


def tick(now):
    if now.hour < 9:
        return
    for weekly in (False, True):
        _, _, key = period(now.date(), weekly)
        if not store.get_kv(key) or (now.hour in (12, 18) and now.minute < 10):
            scheduler_guard.run_guarded("ops-week" if weekly else "ops-day", publish,
                                        _args=(now.date(), weekly), source="ops")


async def schedule():
    while True:
        try:
            await asyncio.to_thread(tick, datetime.now(CST))
        except Exception:
            logging.getLogger(__name__).exception("运营报告生成失败")
        await asyncio.sleep(600)
