"""行业融资雷达 —— 公开融资资讯抓取器.

数据源：投资界 news.pedaily.cn（公开资讯页，无需登录）
策略：
  1. 抓列表页拿到「标题 + 时间 + 链接」；
  2. 只挑融资相关标题，再进详情页抽「领投/跟投/投资方」；
  3. 解析出项目名、轮次、金额、投资方，按赛道归类；
  4. 用 URL 去重，写入 finvue_funding_events。

设计约束：
  - 只读公开页面，限速抓取（默认详情页最多抓 N 条），不并发轰炸对方站点；
  - 任何解析失败都跳过该条，不因单条异常中断整轮；
  - 结果落库以便按时间展示与去重。
"""
from __future__ import annotations

import html
import logging
import re
import time
from datetime import datetime, timezone
from typing import Any

import requests

logger = logging.getLogger(__name__)

LIST_URL = "https://news.pedaily.cn/news/"
UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
)

# 判定为「融资事件」的关键词
FUNDING_RE = re.compile(
    r"完成|融资|领投|跟投|亿元|亿美元|数千万元|数亿元|天使轮|战略投资|"
    r"[A-E]轮|Pre-?IPO|独家投资|首轮|种子轮|增资"
)
# 明显不是单个项目融资的（行业综述、榜单、观点）
NON_EVENT_RE = re.compile(r"全景复盘|盘点|榜单|观察|为什么|如何|对话|专访|解读|综述|白皮书")

ROUND_RE = re.compile(r"(种子轮|天使轮|Pre-?A\+?\+?|Pre-?IPO|[A-E]\+?\+?轮|战略投资|首轮|增资)")
AMOUNT_RE = re.compile(r"([\d.]+\s*亿(?:美)?元|近?数千万(?:元)?|近?数亿(?:元)?|超?亿元)")

# 投资方：出现在「领投 / 跟投 / 投资方」上下文里
INVESTOR_CTX_RE = re.compile(r"(?:由|，|,)\s*([^。；;]{2,80}?)(?:领投|跟投|联合投资|独家投资|共同投资)")
INVESTOR_NAME_RE = re.compile(
    r"[\u4e00-\u9fa5A-Za-z][\u4e00-\u9fa5A-Za-z0-9 ()（）·]{1,24}"
    r"(?:资本|基金|创投|投资|控股|集团|天使会|科技园|合伙企业|资管|证券)"
)

# 赛道归类：关键词 → 赛道名（与前端约定一致）
SECTOR_RULES = [
    ("具身智能 / 机器人", ["机器人", "具身", "本体", "灵巧手", "关节模组", "人形"]),
    ("算力 & 半导体", ["半导体", "芯片", "GPU", "算力", "EDA", "封装", "晶圆", "光刻", "芯"]),
    ("AI 基础模型 & Agent", ["大模型", "基础模型", "Agent", "智能体", "LLM", "多模态", "神经数据"]),
    ("AI 硬件 / 消费电子", ["硬件", "消费电子", "AR", "VR", "眼镜", "耳机", "影像"]),
    ("医疗健康", ["医疗", "医药", "生物", "器械", "诊断", "创新药", "临床", "ADC", "光学"]),
    ("商业航天", ["航天", "卫星", "火箭", "发动机", "空天", "运载"]),
    ("智能驾驶", ["自动驾驶", "智能驾驶", "智驾", "域控", "激光雷达"]),
    ("新能源 / 先进制造", ["新能源", "电池", "储能", "光伏", "氢", "先进制造", "材料"]),
    ("企业服务 / 消费", ["SaaS", "企业服务", "消费", "电商", "出海", "平台", "品牌"]),
]


def _clean(text: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", text or ""))).strip()


def _headers() -> dict[str, str]:
    return {"User-Agent": UA, "Accept-Language": "zh-CN,zh;q=0.9"}


def _decode(resp) -> str:
    """按 charset 正确解码。

    投资界部分页面是 GBK/GB2312，requests 在缺少 charset 时会按 ISO-8859-1
    解码，导致中文变乱码（进而抽不到投资方）。这里优先用响应头声明的编码，
    其次交给 apparent_encoding，最后回落 utf-8。
    """
    raw = resp.content
    enc = ""
    ct = resp.headers.get("content-type", "")
    m = re.search(r"charset=([\w-]+)", ct, re.I)
    if m:
        enc = m.group(1)
    if not enc:
        m = re.search(rb"charset=[\"']?([\w-]+)", raw[:2048], re.I)
        if m:
            enc = m.group(1).decode("ascii", "ignore")
    for candidate in [enc, resp.apparent_encoding, "utf-8", "gb18030"]:
        if not candidate:
            continue
        try:
            text = raw.decode(candidate)
            # 含常见中文标点/汉字即认为解码成功
            if re.search(r"[\u4e00-\u9fa5]", text):
                return text
        except (UnicodeDecodeError, LookupError):
            continue
    return raw.decode("utf-8", "ignore")


def _proxies() -> dict[str, str] | None:
    try:
        import config
    except Exception:
        return None
    proxy = config.HTTPS_PROXY or config.HTTP_PROXY
    return {"http": proxy, "https": proxy} if proxy else None


def classify_sector(title: str, body: str = "") -> str:
    """赛道归类：优先用标题判断（正文常混入导航/相关推荐，容易误判）。"""
    for source in (title, body):
        if not source:
            continue
        for name, kws in SECTOR_RULES:
            if any(k in source for k in kws):
                return name
        # 标题已经能判断时不再看正文
        if source is title:
            continue
    return "其他"


def parse_round(title: str) -> str:
    m = ROUND_RE.search(title)
    return m.group(1) if m else ""


def parse_amount(title: str) -> str:
    m = AMOUNT_RE.search(title)
    return m.group(1).replace(" ", "") if m else ""


def parse_project(title: str) -> str:
    """从标题抽出项目名：优先「」书名号，其次「完成」前的主体。"""
    m = re.search(r"[「『\"]([^」』\"]{2,20})[」』\"]", title)
    if m:
        return m.group(1).strip()
    head = re.split(r"完成|获|宣布|拿下|获得", title)[0]
    head = re.sub(r"^(独家|首发|重磅|消息)[：:]", "", head).strip()
    return head[:20].strip() if head else title[:20]


# 机构名里不该出现的引导词 / 噪声
_INVESTOR_NOISE = re.compile(
    r"^(?:由|被|其中|以及|同时|本轮|此前的?|该轮|这轮|据悉|此外|另外|和|与)+"
)
_INVESTOR_BAD_TAIL = re.compile(r"(?:独家|领投|跟投|联合|共同|投资|参与|轮|的|等)$")


def parse_investors(text: str) -> list[str]:
    """从正文抽投资方名称（去重、保序、限制长度，剔除句子残片）。"""
    found: list[str] = []
    seen: set[str] = set()
    for ctx in INVESTOR_CTX_RE.finditer(text):
        seg = ctx.group(1)
        for m in INVESTOR_NAME_RE.finditer(seg):
            name = m.group(0).strip(" ，,、。;；")
            name = _INVESTOR_NOISE.sub("", name).strip()
            # 剔掉「…轮由中国星耀独家投资」这类句子残片：去噪后仍过长或含动词则丢弃
            if len(name) < 2 or len(name) > 20:
                continue
            # 句子残片特征：含「轮」、动词/连接词、或含空格（中文机构名不会带空格）
            if re.search(
                r"轮|独家|领投|跟投|共同|此前的|据悉|累计|金额|用于|以及|参与|"
                r"融资|成立|一支|由|与|和|的|个人|等$",
                name,
            ):
                continue
            if re.search(r"\s", name):
                continue
            name = _INVESTOR_BAD_TAIL.sub("", name).strip()
            if len(name) < 2 or len(name) > 20:
                continue
            if name not in seen:
                seen.add(name)
                found.append(name)
    return found[:8]


def fetch_list(timeout: int = 20) -> list[dict[str, Any]]:
    """抓列表页，返回 [{title, url, published_at}]。"""
    resp = requests.get(LIST_URL, headers=_headers(), timeout=timeout, proxies=_proxies())
    resp.raise_for_status()
    text = _decode(resp)
    rows: list[dict[str, Any]] = []
    for blk in re.findall(r"<li[^>]*>(.*?)</li>", text, re.S):
        h3 = re.search(r"<h3>\s*<a[^>]*href=\"([^\"]+)\"[^>]*>(.*?)</a>\s*</h3>", blk, re.S)
        if not h3:
            continue
        url = h3.group(1).strip()
        title = _clean(h3.group(2))
        if not title or not url.startswith("http"):
            continue
        d = re.search(r'class="date"[^>]*>(.*?)</span>', blk, re.S)
        published = _clean(d.group(1)) if d else ""
        if not re.match(r"20\d{2}-\d{2}-\d{2}", published):
            published = ""
        rows.append({"title": title, "url": url, "published_at": published})
    return rows


def fetch_article(url: str, timeout: int = 20) -> str:
    """抓详情页正文纯文本（失败返回空串）。"""
    try:
        resp = requests.get(url, headers=_headers(), timeout=timeout, proxies=_proxies())
        resp.raise_for_status()
        return _clean(_decode(resp))
    except Exception:
        logger.warning("[funding] detail fetch failed url=%s", url)
        return ""


def collect_events(max_details: int = 12) -> list[dict[str, Any]]:
    """主入口：抓列表 → 筛融资事件 → 补详情拿投资方 → 归一化。"""
    listings = fetch_list()
    logger.info("[funding] list rows=%s", len(listings))
    picked = [
        row for row in listings
        if FUNDING_RE.search(row["title"]) and not NON_EVENT_RE.search(row["title"])
    ][:max_details]

    events: list[dict[str, Any]] = []
    for row in picked:
        body = fetch_article(row["url"])
        time.sleep(0.6)  # 限速，避免给对端压力
        investors = parse_investors(body)
        events.append({
            "title": row["title"],
            "url": row["url"],
            "published_at": row["published_at"],
            "project": parse_project(row["title"]),
            "round": parse_round(row["title"]),
            "amount": parse_amount(row["title"]),
            "sector": classify_sector(row["title"], body[:400]),
            "investors": investors,
            "summary": (body[:160] + "…") if len(body) > 160 else body,
            "source": "投资界",
            "fetched_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        })
    logger.info("[funding] events collected=%s", len(events))
    return events


# ── 持久化 ────────────────────────────────────────────────────────────────
def _parse_dt(value):
    for fmt in ("%Y-%m-%d %H:%M", "%Y-%m-%d"):
        try:
            return datetime.strptime(str(value).strip(), fmt)
        except (ValueError, TypeError):
            continue
    return None


def save_events(events):
    import json
    import db

    if not events:
        return {"inserted": 0, "skipped": 0}

    urls = [ev["url"] for ev in events if ev.get("url")]
    existing_urls: set[str] = set()
    if urls:
        placeholders = ", ".join(["%s"] * len(urls))
        rows = db.fetch_all(f"SELECT url FROM finvue_funding_events WHERE url IN ({placeholders})", tuple(urls))
        existing_urls = {str(r.get("url") or "") for r in rows}

    inserted = skipped = 0
    for ev in events:
        try:
            url = ev.get("url") or ""
            if not url or url in existing_urls:
                skipped += 1
                continue
            db.execute(
                "INSERT INTO finvue_funding_events"
                " (url, title, project, `round`, amount, sector, investors, summary, source, published_at)"
                " VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)",
                (
                    url, ev["title"][:500], ev["project"][:120], ev["round"][:60],
                    ev["amount"][:60], ev["sector"][:60],
                    json.dumps(ev.get("investors") or [], ensure_ascii=False),
                    (ev.get("summary") or "")[:2000], ev.get("source", "")[:60],
                    _parse_dt(ev.get("published_at", "")),
                ),
            )
            existing_urls.add(url)
            inserted += 1
        except Exception:
            logger.exception("[funding] save failed url=%s", ev.get("url"))
            skipped += 1
    return {"inserted": inserted, "skipped": skipped}


def refresh(limit_details=12):
    events = collect_events(max_details=limit_details)
    result = save_events(events)
    return {"collected": len(events), **result}


def list_events(days=14, sector="", limit=200):
    import json
    from datetime import timedelta
    import db

    since = (datetime.now() - timedelta(days=max(1, days))).strftime("%Y-%m-%d %H:%M:%S")
    sql = (
        "SELECT id, url, title, project, `round`, amount, sector, investors, summary,"
        " source, published_at, fetched_at FROM finvue_funding_events"
        " WHERE COALESCE(published_at, fetched_at) >= %s"
    )
    args = [since]
    if sector and sector != "all":
        sql += " AND sector = %s"
        args.append(sector)
    sql += " ORDER BY COALESCE(published_at, fetched_at) DESC LIMIT %s"
    args.append(max(1, min(limit, 500)))

    out = []
    for r in db.fetch_all(sql, tuple(args)):
        inv = r.get("investors")
        if isinstance(inv, str):
            try:
                inv = json.loads(inv)
            except Exception:
                inv = []
        out.append({
            "id": r.get("id"), "url": r.get("url"), "title": r.get("title"),
            "project": r.get("project"), "round": r.get("round"), "amount": r.get("amount"),
            "sector": r.get("sector"), "investors": inv or [],
            "summary": r.get("summary") or "", "source": r.get("source") or "",
            "publishedAt": r["published_at"].strftime("%Y-%m-%d %H:%M") if r.get("published_at") else "",
            "fetchedAt": r["fetched_at"].strftime("%Y-%m-%d %H:%M") if r.get("fetched_at") else "",
        })
    return out
