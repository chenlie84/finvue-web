"""Douyin live room monitoring, audio slicing, ASR transcription, and compliance inspection."""
from __future__ import annotations

import json
import logging
import re
import shutil
import subprocess
import tempfile
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from urllib.parse import unquote, urlparse

import requests

import config
import db
import security
import store
from services import feishu_push

logger = logging.getLogger(__name__)

SETTINGS_KEY = "live-monitor-settings"
DOUYIN_ALLOWED_HOSTS = ("douyin.com", "iesdouyin.com", "amemv.com")
_SAFE_ID_RE = re.compile(r"^[A-Za-z0-9_-]{4,64}$")
MAX_KEPT_CLIPS_PER_MONITOR = 20
USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)
BLOCK_MARKERS = (
    "验证码",
    "verifycenter",
    "baxia",
    "waf_verify",
    "请完成安全验证",
    "滑动验证",
    "captcha",
)
BUILTIN_RISK_WORDS: tuple[tuple[str, str, str], ...] = (
    ("high", "保本保收益承诺", "保本"),
    ("high", "稳赚不赔承诺", "稳赚"),
    ("high", "收益保证暗示", "必涨"),
    ("high", "绝对化承诺用语", "百分百赚钱"),
    ("warn", "内幕消息诱导", "内幕消息"),
    ("warn", "代客理财引导", "代客理财"),
)

DEFAULT_MONITOR_SETTINGS: dict[str, Any] = {
    "enabled": False,
    "pollIntervalSeconds": 60,
    "sliceSeconds": 45,
    "douyinCookie": "",
    "asrEnabled": False,
    "asrEndpoint": "",
    "asrApiKey": "",
    "asrModel": "whisper-1",
    "feishuNotifyLiveStart": True,
    "feishuNotifyComplianceRisk": True,
    "autoArchiveOnOffline": True,
    "keepVideoClips": True,
    "mediaSaveMode": "video_audio",
    "recordWithoutAsr": False,
}

SPEECH_STAGE_RULES: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("开场迎新", ("欢迎", "刚进来", "新进", "关注", "点点关注", "左上角", "早上好", "下午好", "晚上好", "大家好")),
    ("合规提示", ("风险", "仅供参考", "不构成投资建议", "谨慎", "波动", "盈亏自负", "理性", "不承诺")),
    ("观点解析", ("大盘", "指数", "板块", "趋势", "逻辑", "基本面", "成交量", "支撑", "压力", "财报", "宏观", "估值")),
    ("互动留人", ("扣1", "扣个", "公屏", "评论区", "打在公屏", "点赞", "听清楚", "刷起来", "有没有")),
    ("转化引导", ("小黄车", "右下角", "链接", "粉丝团", "私信", "名额", "课程", "领取", "下单", "预约", "卡片")),
)


def _normalize_media_mode(value: Any) -> str:
    raw = str(value or "video_audio").strip().lower()
    return "audio_only" if raw == "audio_only" else "video_audio"


def _find_ffmpeg() -> str:
    found = shutil.which("ffmpeg")
    if found:
        return found
    for candidate in ("/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg", "/usr/bin/ffmpeg"):
        if Path(candidate).is_file():
            return candidate
    return ""


def _media_root() -> Path:
    return (config.OBJECT_STORAGE_DIR / "live-monitor").resolve()


def _safe_id(value: str, label: str = "ID") -> str:
    clean = str(value or "").strip()
    if not _SAFE_ID_RE.match(clean):
        raise ValueError(f"{label} 不合法")
    return clean


def _now_utc() -> datetime:
    return datetime.now(timezone.utc)


def _now_sql() -> datetime:
    return _now_utc().replace(tzinfo=None)


def _iso(value: Any) -> str:
    if isinstance(value, datetime):
        dt = value if value.tzinfo else value.replace(tzinfo=timezone.utc)
        return dt.isoformat()
    return store.text(value)


def _clamp_int(value: Any, default: int, low: int, high: int) -> int:
    try:
        parsed = int(value)
    except (TypeError, ValueError):
        parsed = default
    return max(low, min(high, parsed))


def _bool(value: Any, default: bool = False) -> bool:
    if value is None or value == "":
        return default
    if isinstance(value, bool):
        return value
    return str(value).strip().lower() in {"1", "true", "yes", "on", "是"}


def get_settings() -> dict[str, Any]:
    saved = store.safe_object(store.get_kv(SETTINGS_KEY, {}))
    merged = {**DEFAULT_MONITOR_SETTINGS, **saved}
    return {
        "enabled": _bool(merged.get("enabled"), False),
        "pollIntervalSeconds": _clamp_int(merged.get("pollIntervalSeconds"), 60, 30, 3600),
        "sliceSeconds": _clamp_int(merged.get("sliceSeconds"), 45, 15, 120),
        "douyinCookie": str(merged.get("douyinCookie") or "").strip(),
        "asrEnabled": _bool(merged.get("asrEnabled"), False),
        "asrEndpoint": str(merged.get("asrEndpoint") or "").strip(),
        "asrApiKey": str(merged.get("asrApiKey") or "").strip(),
        "asrModel": str(merged.get("asrModel") or "whisper-1").strip() or "whisper-1",
        "feishuNotifyLiveStart": _bool(merged.get("feishuNotifyLiveStart"), True),
        "feishuNotifyComplianceRisk": _bool(merged.get("feishuNotifyComplianceRisk"), True),
        "autoArchiveOnOffline": _bool(merged.get("autoArchiveOnOffline"), True),
        "keepVideoClips": _bool(merged.get("keepVideoClips"), True),
        "mediaSaveMode": _normalize_media_mode(merged.get("mediaSaveMode")),
        "recordWithoutAsr": _bool(merged.get("recordWithoutAsr"), False),
        "updatedAt": store.text(merged.get("updatedAt")),
        "updatedBy": store.text(merged.get("updatedBy")),
    }


def mask_settings(settings: dict[str, Any] | None = None) -> dict[str, Any]:
    current = settings if isinstance(settings, dict) else get_settings()
    has_cookie = bool(str(current.get("douyinCookie") or "").strip())
    has_asr_key = bool(str(current.get("asrApiKey") or "").strip())
    return {
        "enabled": bool(current.get("enabled")),
        "pollIntervalSeconds": int(current.get("pollIntervalSeconds") or 60),
        "sliceSeconds": int(current.get("sliceSeconds") or 45),
        "douyinCookie": "********" if has_cookie else "",
        "hasDouyinCookie": has_cookie,
        "asrEnabled": bool(current.get("asrEnabled")),
        "asrEndpoint": str(current.get("asrEndpoint") or ""),
        "asrApiKey": "********" if has_asr_key else "",
        "hasAsrApiKey": has_asr_key,
        "asrModel": str(current.get("asrModel") or "whisper-1"),
        "feishuNotifyLiveStart": bool(current.get("feishuNotifyLiveStart", True)),
        "feishuNotifyComplianceRisk": bool(current.get("feishuNotifyComplianceRisk", True)),
        "autoArchiveOnOffline": bool(current.get("autoArchiveOnOffline", True)),
        "keepVideoClips": bool(current.get("keepVideoClips", True)),
        "mediaSaveMode": _normalize_media_mode(current.get("mediaSaveMode")),
        "recordWithoutAsr": bool(current.get("recordWithoutAsr", False)),
        "updatedAt": store.text(current.get("updatedAt")),
        "updatedBy": store.text(current.get("updatedBy")),
    }


def save_settings(payload: dict[str, Any], username: str = "") -> dict[str, Any]:
    current = get_settings()
    incoming = store.safe_object(payload)
    cookie_val = str(incoming.get("douyinCookie") if "douyinCookie" in incoming else current["douyinCookie"]).strip()
    if cookie_val == "********":
        cookie_val = current["douyinCookie"]
    if _bool(incoming.get("clearDouyinCookie"), False):
        cookie_val = ""

    asr_key_val = str(incoming.get("asrApiKey") if "asrApiKey" in incoming else current["asrApiKey"]).strip()
    if asr_key_val == "********":
        asr_key_val = current["asrApiKey"]
    if _bool(incoming.get("clearAsrApiKey"), False):
        asr_key_val = ""

    asr_endpoint = str(incoming.get("asrEndpoint") if "asrEndpoint" in incoming else current["asrEndpoint"]).strip()
    if asr_endpoint:
        security.validate_outbound_url(asr_endpoint, allow_private=False)

    value = {
        "enabled": _bool(incoming.get("enabled"), current["enabled"]),
        "pollIntervalSeconds": _clamp_int(incoming.get("pollIntervalSeconds", current["pollIntervalSeconds"]), 60, 30, 3600),
        "sliceSeconds": _clamp_int(incoming.get("sliceSeconds", current["sliceSeconds"]), 45, 15, 120),
        "douyinCookie": cookie_val,
        "asrEnabled": _bool(incoming.get("asrEnabled"), current["asrEnabled"]),
        "asrEndpoint": asr_endpoint,
        "asrApiKey": asr_key_val,
        "asrModel": str(incoming.get("asrModel") or current["asrModel"] or "whisper-1").strip() or "whisper-1",
        "feishuNotifyLiveStart": _bool(incoming.get("feishuNotifyLiveStart"), current["feishuNotifyLiveStart"]),
        "feishuNotifyComplianceRisk": _bool(incoming.get("feishuNotifyComplianceRisk"), current["feishuNotifyComplianceRisk"]),
        "autoArchiveOnOffline": _bool(incoming.get("autoArchiveOnOffline"), current["autoArchiveOnOffline"]),
        "keepVideoClips": _bool(incoming.get("keepVideoClips"), current["keepVideoClips"]),
        "mediaSaveMode": _normalize_media_mode(incoming.get("mediaSaveMode") if "mediaSaveMode" in incoming else current["mediaSaveMode"]),
        "recordWithoutAsr": _bool(incoming.get("recordWithoutAsr"), current["recordWithoutAsr"]),
        "updatedAt": _now_utc().isoformat(),
        "updatedBy": store.text(username),
    }
    store.set_kv(SETTINGS_KEY, value)
    return value


def parse_target_input(raw: str) -> dict[str, str]:
    text = str(raw or "").strip()
    if not text:
        raise ValueError("请输入主播直播间房间号、抖音号 ID 或直播间/主页链接")

    url_match = re.search(r"https?://[^\s，。；;]+", text)
    if url_match:
        url = url_match.group(0).strip()
        security.validate_outbound_url(url, allow_private=False, allowed_hosts=DOUYIN_ALLOWED_HOSTS)
        parsed = urlparse(url)
        host = (parsed.hostname or "").lower()
        path = parsed.path.strip("/")
        if host.startswith("live.") and path:
            rid = path.split("/", 1)[0]
            return {"target_type": "web_rid", "web_rid": rid, "sec_uid": "", "target_value": url}
        user_match = re.search(r"(?:^|/)user/([^/?#]+)", path)
        if user_match:
            sec_uid = user_match.group(1)
            return {"target_type": "sec_uid", "web_rid": "", "sec_uid": sec_uid, "target_value": url}
        return {"target_type": "share_url", "web_rid": "", "sec_uid": "", "target_value": url}

    clean = text.lstrip("@").strip()
    if clean.startswith("MS4wLjAB"):
        return {"target_type": "sec_uid", "web_rid": "", "sec_uid": clean, "target_value": clean}
    if re.fullmatch(r"\d{5,20}", clean):
        return {"target_type": "web_rid", "web_rid": clean, "sec_uid": "", "target_value": clean}
    if re.fullmatch(r"[A-Za-z0-9_.\-]{2,64}", clean):
        return {"target_type": "douyin_id", "web_rid": "", "sec_uid": "", "target_value": clean}
    raise ValueError("无法识别的房间号/抖音号格式，请填写纯数字房间号、抖音号 ID 或 douyin.com 链接")


def _extract_stream_url(stream_url_obj: Any) -> str:
    if not isinstance(stream_url_obj, dict):
        return ""
    candidates: list[str] = []
    for map_key in ("hls_pull_url_map", "flv_pull_url"):
        pull_map = stream_url_obj.get(map_key)
        if isinstance(pull_map, dict):
            for q in ("FULL_HD1", "HD1", "SD1", "SD2", "ORIGIN"):
                if pull_map.get(q):
                    candidates.append(str(pull_map[q]))
            for v in pull_map.values():
                if isinstance(v, str) and v:
                    candidates.append(v)
    for direct_key in ("hls_pull_url", "rtmp_pull_url"):
        if stream_url_obj.get(direct_key):
            candidates.append(str(stream_url_obj[direct_key]))
    for url in candidates:
        try:
            return security.validate_outbound_url(url, allow_private=False)
        except ValueError:
            continue
    return ""


def _walk_room_candidates(node: Any, depth: int = 0) -> list[dict[str, Any]]:
    if depth > 12:
        return []
    found: list[dict[str, Any]] = []
    if isinstance(node, dict):
        if isinstance(node.get("roomInfo"), dict) and node["roomInfo"]:
            ri = node["roomInfo"]
            inner = ri.get("room") if isinstance(ri.get("room"), dict) else {}
            merged = {**ri, **inner}
            if isinstance(ri.get("anchor"), dict) and not isinstance(merged.get("owner"), dict):
                merged["owner"] = ri["anchor"]
            if ri.get("web_stream_url") and not merged.get("stream_url"):
                merged["stream_url"] = ri["web_stream_url"]
            if ri.get("roomId") and not merged.get("id_str"):
                merged["id_str"] = ri["roomId"]
            if merged:
                found.append(merged)
        elif isinstance(node.get("room"), dict) and node["room"]:
            merged = {**node, **node["room"]}
            if isinstance(node.get("anchor"), dict) and not isinstance(merged.get("owner"), dict):
                merged["owner"] = node["anchor"]
            if node.get("web_stream_url") and not merged.get("stream_url"):
                merged["stream_url"] = node["web_stream_url"]
            found.append(merged)
        elif "status" in node and ("stream_url" in node or "web_stream_url" in node or "owner" in node or "id_str" in node or "room_id" in node):
            found.append(node)

        for v in node.values():
            if isinstance(v, (dict, list)):
                found.extend(_walk_room_candidates(v, depth + 1))
    elif isinstance(node, list):
        for item in node[:120]:
            if isinstance(item, (dict, list)):
                found.extend(_walk_room_candidates(item, depth + 1))
    return found


def _extract_json_candidates_from_html(html: str) -> list[Any]:
    candidates: list[Any] = []
    render_match = re.search(r'<script[^>]+id="RENDER_DATA"[^>]*>([\s\S]*?)</script>', html, re.I)
    if render_match:
        raw = unquote(render_match.group(1).strip())
        try:
            candidates.append(json.loads(raw))
        except Exception:
            pass

    for script_match in re.finditer(r'<script[^>]+type="application/json"[^>]*>([\s\S]*?)</script>', html, re.I):
        raw = script_match.group(1).strip()
        if not raw:
            continue
        try:
            candidates.append(json.loads(raw))
        except Exception:
            pass

    for pace_match in re.finditer(r'self\.__pace_f\.push\(\[\s*\d+\s*,\s*"((?:\\.|[^"\\])*)"\s*\]\)', html):
        encoded = pace_match.group(1)
        try:
            decoded = json.loads(f'"{encoded}"')
        except Exception:
            continue
        for chunk in decoded.splitlines():
            stripped = re.sub(r"^[0-9a-zA-Z]+:", "", chunk).strip()
            if stripped.startswith(("{", "[")):
                try:
                    candidates.append(json.loads(stripped))
                except Exception:
                    pass
    return candidates


def _is_blocked_html(html: str, status_code: int = 200) -> bool:
    if status_code in (403, 429):
        return True
    lower = html.lower()
    if any(marker in lower for marker in BLOCK_MARKERS) and "stream_url" not in lower and "roominfo" not in lower:
        return True
    return False


def _parse_viewer_count(value: Any) -> int:
    if value is None or value == "":
        return 0
    if isinstance(value, (int, float)):
        return max(0, int(value))
    raw = str(value).strip().replace(",", "")
    if not raw:
        return 0
    m = re.match(r"^(\d+(?:\.\d+)?)\s*万\+?$", raw)
    if m:
        return max(0, int(float(m.group(1)) * 10000))
    m_num = re.match(r"^(\d+)", raw)
    return max(0, int(m_num.group(1))) if m_num else 0


def _normalize_room_dict(room: dict[str, Any], *, fallback_web_rid: str = "") -> dict[str, Any]:
    owner = room.get("owner") if isinstance(room.get("owner"), dict) else (room.get("anchor") if isinstance(room.get("anchor"), dict) else {})
    view_stats = room.get("room_view_stats") if isinstance(room.get("room_view_stats"), dict) else {}
    status_val = room.get("status")
    try:
        status_int = int(status_val) if status_val is not None else -1
    except (TypeError, ValueError):
        status_int = -1

    stream_url = _extract_stream_url(room.get("stream_url") or room.get("web_stream_url"))
    is_live = status_int == 2 or bool(stream_url and status_int != 4)
    viewer_raw = view_stats.get("display_value") or room.get("user_count") or room.get("user_count_str") or 0
    viewer_count = _parse_viewer_count(viewer_raw)

    return {
        "status": "live" if is_live else "offline",
        "room_id": store.text(room.get("id_str") or room.get("room_id") or room.get("roomIdStr") or room.get("roomId")),
        "web_rid": store.text(room.get("web_rid") or room.get("webRid") or fallback_web_rid),
        "sec_uid": store.text(owner.get("sec_uid") or room.get("sec_uid")),
        "anchor_name": store.text(owner.get("nickname") or room.get("nickname")),
        "room_title": store.text(room.get("title")),
        "viewer_count": viewer_count,
        "stream_url": stream_url if is_live else "",
        "error": "",
    }


def extract_room_state_from_html(html: str, *, web_rid: str = "", status_code: int = 200) -> dict[str, Any]:
    if _is_blocked_html(html, status_code=status_code):
        return {
            "status": "blocked",
            "room_id": "",
            "web_rid": web_rid,
            "sec_uid": "",
            "anchor_name": "",
            "room_title": "",
            "viewer_count": 0,
            "stream_url": "",
            "error": "触发抖音风控或人机验证，请更新可用 Cookie 后重试",
        }
    candidates = _extract_json_candidates_from_html(html)
    rooms: list[dict[str, Any]] = []
    for item in candidates:
        rooms.extend(_walk_room_candidates(item))
    best: dict[str, Any] | None = None
    for room in rooms:
        norm = _normalize_room_dict(room, fallback_web_rid=web_rid)
        if norm["stream_url"] or norm["status"] == "live":
            return norm
        if best is None and (norm["room_id"] or norm["anchor_name"] or norm["room_title"]):
            best = norm
    if best is not None:
        return best

    # 兜底正则：部分页面片段将 status/flv_pull_url/title 嵌在未完整闭合的脚本串中
    if "roomId" in html or "web_rid" in html or "roomInfo" in html:
        title_m = re.search(r'"title"\s*:\s*"([^"]{1,120})"', html)
        rid_m = re.search(r'"id_str"\s*:\s*"(\d{10,25})"', html)
        flv_m = re.search(r'"FULL_HD1"\s*:\s*"(https?:[^"]+)"', html) or re.search(r'"hls_pull_url"\s*:\s*"(https?:[^"]+)"', html)
        status_m = re.search(r'"status"\s*:\s*(\d)', html)
        if flv_m or (status_m and status_m.group(1) == "2"):
            pull = ""
            if flv_m:
                try:
                    pull = security.validate_outbound_url(flv_m.group(1).replace("\\u0026", "&"), allow_private=False)
                except ValueError:
                    pull = ""
            return {
                "status": "live" if (pull or (status_m and status_m.group(1) == "2")) else "offline",
                "room_id": rid_m.group(1) if rid_m else "",
                "web_rid": web_rid,
                "sec_uid": "",
                "anchor_name": "",
                "room_title": title_m.group(1) if title_m else "",
                "viewer_count": 0,
                "stream_url": pull,
                "error": "",
            }
    return {
        "status": "offline",
        "room_id": "",
        "web_rid": web_rid,
        "sec_uid": "",
        "anchor_name": "",
        "room_title": "",
        "viewer_count": 0,
        "stream_url": "",
        "error": "",
    }


def extract_room_state_from_api_json(payload: dict[str, Any], *, web_rid: str = "") -> dict[str, Any]:
    if not isinstance(payload, dict):
        return {"status": "error", "error": "抖音接口返回格式异常", "web_rid": web_rid}
    status_code = payload.get("status_code")
    if status_code not in (None, 0):
        prompts = store.text(payload.get("prompts") or payload.get("message") or payload.get("status_msg"))
        is_gate = any(k in prompts.lower() for k in ("验证", "captcha", "login", "登录", "风险")) or status_code in (403, 10000)
        return {
            "status": "blocked" if is_gate else "error",
            "web_rid": web_rid,
            "room_id": "",
            "sec_uid": "",
            "anchor_name": "",
            "room_title": "",
            "viewer_count": 0,
            "stream_url": "",
            "error": prompts or f"抖音接口返回错误码 {status_code}",
        }
    data = payload.get("data") if isinstance(payload.get("data"), dict) else {}
    rooms = data.get("data") if isinstance(data.get("data"), list) else []
    user = data.get("user") if isinstance(data.get("user"), dict) else {}
    if rooms and isinstance(rooms[0], dict):
        room = dict(rooms[0])
        if user and not isinstance(room.get("owner"), dict):
            room["owner"] = user
        norm = _normalize_room_dict(room, fallback_web_rid=web_rid)
        if data.get("room_status") == 0 and norm["stream_url"]:
            norm["status"] = "live"
        elif data.get("room_status") == 2:
            norm["status"] = "offline"
            norm["stream_url"] = ""
        return norm
    return {
        "status": "offline",
        "room_id": "",
        "web_rid": web_rid,
        "sec_uid": store.text(user.get("sec_uid")),
        "anchor_name": store.text(user.get("nickname")),
        "room_title": "",
        "viewer_count": 0,
        "stream_url": "",
        "error": "",
    }


def _http_headers(cookie: str = "", referer: str = "https://live.douyin.com/") -> dict[str, str]:
    headers = {
        "User-Agent": USER_AGENT,
        "Accept": "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
        "Accept-Language": "zh-CN,zh;q=0.9",
        "Referer": referer,
    }
    if cookie:
        headers["Cookie"] = cookie
    return headers


def _safe_get(url: str, *, cookie: str = "", referer: str = "https://live.douyin.com/", timeout: int = 15) -> requests.Response:
    safe_url = security.validate_outbound_url(url, allow_private=False, allowed_hosts=DOUYIN_ALLOWED_HOSTS)
    resp = requests.get(safe_url, headers=_http_headers(cookie, referer), timeout=timeout, allow_redirects=True)
    if resp.url:
        security.validate_outbound_url(resp.url, allow_private=False, allowed_hosts=DOUYIN_ALLOWED_HOSTS)
    return resp


def _resolve_user_web_rid(target_type: str, target_value: str, sec_uid: str, cookie: str) -> tuple[str, str, str]:
    """Resolve share URL / sec_uid / douyin_id into (web_rid, sec_uid, anchor_name)."""
    if target_type == "share_url":
        resp = _safe_get(target_value, cookie=cookie, referer="https://www.douyin.com/")
        if _is_blocked_html(resp.text, resp.status_code):
            raise PermissionError("触发抖音风控或人机验证，请更新可用 Cookie 后重试")
        parsed_final = urlparse(resp.url or target_value)
        if (parsed_final.hostname or "").lower().startswith("live."):
            rid = parsed_final.path.strip("/").split("/", 1)[0]
            if rid:
                return rid, sec_uid, ""
        user_m = re.search(r"/user/([^/?#]+)", parsed_final.path)
        if user_m:
            sec_uid = user_m.group(1)
            target_type = "sec_uid"
        else:
            state = extract_room_state_from_html(resp.text, status_code=resp.status_code)
            return state.get("web_rid") or "", state.get("sec_uid") or sec_uid, state.get("anchor_name") or ""

    if target_type == "sec_uid" and sec_uid:
        user_url = f"https://www.douyin.com/user/{sec_uid}"
        resp = _safe_get(user_url, cookie=cookie, referer="https://www.douyin.com/")
        if _is_blocked_html(resp.text, resp.status_code):
            raise PermissionError("访问主播主页触发抖音风控，请配置有效 Cookie 后重试")
        rid_m = re.search(r'"web_rid"\s*:\s*"(\d{5,20})"', resp.text) or re.search(r'live\.douyin\.com/(\d{5,20})', resp.text)
        nick_m = re.search(r'"nickname"\s*:\s*"([^"]{1,64})"', resp.text)
        return (rid_m.group(1) if rid_m else ""), sec_uid, (nick_m.group(1) if nick_m else "")

    if target_type == "douyin_id" and target_value:
        search_url = f"https://www.douyin.com/search/{target_value}?type=user"
        resp = _safe_get(search_url, cookie=cookie, referer="https://www.douyin.com/")
        if _is_blocked_html(resp.text, resp.status_code):
            raise PermissionError("按抖音号检索触发安全验证，建议改填直播间房间号或配置有效 Cookie")
        sec_m = re.search(r'"sec_uid"\s*:\s*"(MS4wLjAB[^"]+)"', resp.text)
        rid_m = re.search(r'"web_rid"\s*:\s*"(\d{5,20})"', resp.text)
        nick_m = re.search(r'"nickname"\s*:\s*"([^"]{1,64})"', resp.text)
        return (rid_m.group(1) if rid_m else ""), (sec_m.group(1) if sec_m else sec_uid), (nick_m.group(1) if nick_m else "")

    return "", sec_uid, ""


def probe_douyin_live(monitor: dict[str, Any], settings: dict[str, Any] | None = None) -> dict[str, Any]:
    cfg = settings if isinstance(settings, dict) else get_settings()
    cookie = str(cfg.get("douyinCookie") or "").strip()
    target_type = store.text(monitor.get("targetType") or monitor.get("target_type") or "web_rid")
    target_input = store.text(monitor.get("targetInput") or monitor.get("target_input"))
    web_rid = store.text(monitor.get("webRid") or monitor.get("web_rid"))
    sec_uid = store.text(monitor.get("secUid") or monitor.get("sec_uid"))
    resolved_anchor = ""

    if not web_rid:
        parsed = parse_target_input(target_input)
        target_type = parsed["target_type"]
        web_rid = parsed["web_rid"] or web_rid
        sec_uid = parsed["sec_uid"] or sec_uid
        if not web_rid:
            try:
                web_rid, sec_uid, resolved_anchor = _resolve_user_web_rid(
                    target_type, parsed["target_value"], sec_uid, cookie
                )
            except PermissionError as exc:
                return {
                    "status": "blocked",
                    "room_id": "",
                    "web_rid": "",
                    "sec_uid": sec_uid,
                    "anchor_name": resolved_anchor,
                    "room_title": "",
                    "viewer_count": 0,
                    "stream_url": "",
                    "error": str(exc),
                }
            except Exception as exc:
                return {
                    "status": "error",
                    "room_id": "",
                    "web_rid": "",
                    "sec_uid": sec_uid,
                    "anchor_name": resolved_anchor,
                    "room_title": "",
                    "viewer_count": 0,
                    "stream_url": "",
                    "error": f"解析抖音目标失败：{exc}",
                }

    if not web_rid:
        return {
            "status": "offline",
            "room_id": "",
            "web_rid": "",
            "sec_uid": sec_uid,
            "anchor_name": resolved_anchor,
            "room_title": "",
            "viewer_count": 0,
            "stream_url": "",
            "error": "暂未检测到该账号正在开播的房间号（若长期未匹配，建议直接配置直播间房间号或刷新 Cookie）",
        }

    # 1) 先访问 live.douyin.com/{web_rid} 页面状态
    page_url = f"https://live.douyin.com/{web_rid}"
    page_resp = _safe_get(page_url, cookie=cookie, referer="https://live.douyin.com/")
    state = extract_room_state_from_html(page_resp.text, web_rid=web_rid, status_code=page_resp.status_code)
    if resolved_anchor and not state.get("anchor_name"):
        state["anchor_name"] = resolved_anchor
    if sec_uid and not state.get("sec_uid"):
        state["sec_uid"] = sec_uid
    if state["status"] == "live" and state["stream_url"]:
        return state
    if state["status"] == "blocked":
        return state

    # 2) 若携带 Cookie 但 HTML 未直接暴露流地址，补充请求 web/enter 接口
    if cookie:
        enter_url = (
            "https://live.douyin.com/webcast/room/web/enter/"
            f"?aid=6383&app_name=douyin_web&live_id=1&device_platform=web&enter_from=web_live&web_rid={web_rid}"
        )
        try:
            api_resp = _safe_get(enter_url, cookie=cookie, referer=page_url)
            if _is_blocked_html(api_resp.text, api_resp.status_code):
                return {**state, "status": "blocked", "error": "抖音直播接口触发风控或需要更新 Cookie"}
            if api_resp.headers.get("content-type", "").lower().find("json") >= 0 or api_resp.text.lstrip().startswith("{"):
                api_state = extract_room_state_from_api_json(api_resp.json(), web_rid=web_rid)
                if resolved_anchor and not api_state.get("anchor_name"):
                    api_state["anchor_name"] = resolved_anchor
                if sec_uid and not api_state.get("sec_uid"):
                    api_state["sec_uid"] = sec_uid
                if api_state["status"] in {"live", "blocked"} or api_state.get("room_id"):
                    return api_state
        except Exception as exc:
            logger.debug("[live_monitor] web/enter fallback failed for %s: %s", web_rid, exc)

    if state["status"] == "offline" and not state.get("room_id") and not state.get("anchor_name") and not state.get("error"):
        state["error"] = "暂未获取到房间详情（若填的是抖音号或未配 Cookie，建议填写 live.douyin.com/房间号 并配置可用 Cookie）"
    return state


def _prune_monitor_clips(monitor_id: str, keep: int = MAX_KEPT_CLIPS_PER_MONITOR) -> None:
    try:
        safe_mid = _safe_id(monitor_id, "监控 ID")
    except ValueError:
        return
    mon_dir = _media_root() / safe_mid
    if not mon_dir.exists():
        return
    dirs = [p for p in mon_dir.iterdir() if p.is_dir()]
    if len(dirs) <= keep:
        return
    dirs.sort(key=lambda p: p.stat().st_mtime, reverse=True)
    for stale in dirs[keep:]:
        shutil.rmtree(stale, ignore_errors=True)


def resolve_chunk_media_path(monitor_id: str, chunk_id: str, kind: str) -> Path:
    safe_mid = _safe_id(monitor_id, "监控 ID")
    safe_cid = _safe_id(chunk_id, "切片 ID")
    filename = "clip.mp4" if kind == "video" else "audio.mp3" if kind == "audio" else ""
    if not filename:
        raise ValueError("不支持的媒体类型")
    base = _media_root()
    target = (base / safe_mid / safe_cid / filename).resolve()
    target.relative_to(base)
    if not target.is_file():
        raise FileNotFoundError("对应录制视频或音频切片文件不存在或已被清理")
    return target


def capture_live_video_and_audio(
    stream_url: str,
    *,
    slice_seconds: int = 45,
    monitor_id: str = "",
    chunk_id: str = "",
    keep_files: bool = True,
    save_mode: str = "video_audio",
) -> dict[str, Any]:
    safe_url = security.validate_outbound_url(stream_url, allow_private=False)
    ffmpeg = _find_ffmpeg()
    if not ffmpeg:
        raise RuntimeError("运行环境缺少 ffmpeg，无法下载直播视频并拆分音频")
    duration = _clamp_int(slice_seconds, 45, 10, 120)
    mode = _normalize_media_mode(save_mode)
    persistent = bool(keep_files and monitor_id and chunk_id)
    if persistent:
        safe_mid = _safe_id(monitor_id, "监控 ID")
        safe_cid = _safe_id(chunk_id, "切片 ID")
        out_dir = _media_root() / safe_mid / safe_cid
        out_dir.mkdir(parents=True, exist_ok=True)
    else:
        out_dir = Path(tempfile.mkdtemp(prefix="finvue-live-slice-"))

    video_path = out_dir / "clip.mp4"
    audio_path = out_dir / "audio.mp3"
    hdr = f"User-Agent: {USER_AGENT}\r\nReferer: https://live.douyin.com/\r\n"
    try:
        if mode == "audio_only":
            cmd_aud_direct = [
                ffmpeg, "-y", "-headers", hdr, "-i", safe_url,
                "-t", str(duration), "-vn", "-ac", "1", "-ar", "16000", "-b:a", "64k", str(audio_path),
            ]
            proc_a = subprocess.run(cmd_aud_direct, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=duration + 45, check=False)
            if proc_a.returncode != 0 or not audio_path.exists() or audio_path.stat().st_size == 0:
                detail = (proc_a.stderr or proc_a.stdout or "").strip()
                raise RuntimeError(f"ffmpeg 抽取直播音频失败：{detail[:300] or proc_a.returncode}")
            return {
                "dir": out_dir,
                "videoPath": None,
                "audioPath": audio_path,
                "hasVideo": False,
                "hasAudio": True,
                "videoBytes": 0,
                "audioBytes": audio_path.stat().st_size,
                "persistent": persistent,
            }

        # 1) 先下载直播视频流切片为 MP4
        cmd_vid = [
            ffmpeg, "-y", "-headers", hdr, "-i", safe_url,
            "-t", str(duration), "-c", "copy", "-movflags", "+faststart", str(video_path),
        ]
        proc_v = subprocess.run(cmd_vid, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=duration + 45, check=False)
        if proc_v.returncode != 0 or not video_path.exists() or video_path.stat().st_size == 0:
            # 某些直播流封装不兼容直接 copy 到 mp4 时回退为转码封装
            cmd_vid_fallback = [
                ffmpeg, "-y", "-headers", hdr, "-i", safe_url,
                "-t", str(duration), "-c:v", "libx264", "-preset", "veryfast", "-c:a", "aac", "-movflags", "+faststart", str(video_path),
            ]
            proc_v = subprocess.run(cmd_vid_fallback, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=duration + 60, check=False)
            if proc_v.returncode != 0 or not video_path.exists() or video_path.stat().st_size == 0:
                detail = (proc_v.stderr or proc_v.stdout or "").strip()
                raise RuntimeError(f"ffmpeg 下载直播视频失败：{detail[:300] or proc_v.returncode}")

        # 2) 从已下载的视频中拆分出单声道 16kHz 音频用于 ASR 转写
        cmd_aud = [
            ffmpeg, "-y", "-i", str(video_path),
            "-vn", "-ac", "1", "-ar", "16000", "-b:a", "64k", str(audio_path),
        ]
        proc_a = subprocess.run(cmd_aud, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=45, check=False)
        if proc_a.returncode != 0 or not audio_path.exists() or audio_path.stat().st_size == 0:
            detail = (proc_a.stderr or proc_a.stdout or "").strip()
            raise RuntimeError(f"ffmpeg 拆分音频失败：{detail[:300] or proc_a.returncode}")
    except Exception:
        shutil.rmtree(out_dir, ignore_errors=True)
        raise

    return {
        "dir": out_dir,
        "videoPath": video_path,
        "audioPath": audio_path,
        "hasVideo": True,
        "hasAudio": True,
        "videoBytes": video_path.stat().st_size,
        "audioBytes": audio_path.stat().st_size,
        "persistent": persistent,
    }


def capture_audio_slice(stream_url: str, slice_seconds: int = 45) -> Path:
    bundle = capture_live_video_and_audio(stream_url, slice_seconds=slice_seconds, keep_files=False)
    return bundle["audioPath"]


def transcribe_audio_file(audio_path: Path, settings: dict[str, Any] | None = None) -> str:
    cfg = settings if isinstance(settings, dict) else get_settings()
    endpoint = str(cfg.get("asrEndpoint") or "").strip()
    if not endpoint:
        raise RuntimeError("尚未配置语音转写（ASR）接口地址")
    safe_endpoint = security.validate_outbound_url(endpoint, allow_private=False)
    api_key = str(cfg.get("asrApiKey") or "").strip()
    model = str(cfg.get("asrModel") or "whisper-1").strip() or "whisper-1"
    headers: dict[str, str] = {}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"

    with audio_path.open("rb") as fh:
        files = {"file": (audio_path.name, fh, "audio/mpeg")}
        data = {"model": model, "language": "zh", "response_format": "json"}
        resp = requests.post(safe_endpoint, headers=headers, data=data, files=files, timeout=90)
    resp.raise_for_status()
    payload = resp.json() if resp.headers.get("content-type", "").lower().find("json") >= 0 or resp.text.lstrip().startswith("{") else {"text": resp.text}
    if isinstance(payload, dict):
        return str(payload.get("text") or payload.get("transcript") or "").strip()
    return ""


def _severity_from_level(level: str) -> str:
    raw = str(level or "").strip().lower()
    if any(k in raw for k in ("high", "red", "严禁", "红区", "高风险", "违规")):
        return "high"
    if any(k in raw for k in ("warn", "yellow", "amber", "黄区", "注意", "慎用", "中风险")):
        return "warn"
    return "warn"


def evaluate_compliance(text: str) -> dict[str, Any]:
    content = str(text or "").strip()
    if not content:
        return {"riskLevel": "normal", "hits": []}
    lowered = content.lower()
    hits: list[dict[str, str]] = []
    seen: set[str] = set()

    entries: list[dict[str, Any]] = []
    try:
        entries = store.get_compliance_library(page=1, page_size=500).get("entries") or []
    except Exception:
        entries = []

    for entry in entries:
        if not isinstance(entry, dict):
            continue
        phrase = store.text(entry.get("phrase") or entry.get("original") or entry.get("text"))
        if not phrase:
            continue
        keywords = [k.strip() for k in re.split(r"[|｜、,，/]+", phrase) if len(k.strip()) >= 2]
        for kw in keywords:
            if kw.lower() in lowered and kw.lower() not in seen:
                seen.add(kw.lower())
                hits.append({
                    "id": store.text(entry.get("id")),
                    "level": _severity_from_level(store.text(entry.get("level") or entry.get("riskLevel") or entry.get("zone"))),
                    "title": store.text(entry.get("title") or kw),
                    "phrase": kw,
                    "suggestion": store.text(entry.get("suggestion") or entry.get("rewrite")),
                })
                break

    for level, title, kw in BUILTIN_RISK_WORDS:
        if kw.lower() in lowered and kw.lower() not in seen:
            seen.add(kw.lower())
            hits.append({
                "id": f"builtin-{kw}",
                "level": level,
                "title": title,
                "phrase": kw,
                "suggestion": "避免使用绝对化或保收益承诺表述，改为客观风险提示。",
            })

    risk_level = "normal"
    if any(h["level"] == "high" for h in hits):
        risk_level = "high"
    elif hits:
        risk_level = "warn"
    return {"riskLevel": risk_level, "hits": hits}


def classify_speech_stage(text: str) -> list[str]:
    content = str(text or "").strip()
    if not content:
        return []
    lowered = content.lower()
    stages: list[str] = []
    for label, keywords in SPEECH_STAGE_RULES:
        if any(kw.lower() in lowered for kw in keywords):
            stages.append(label)
    if not stages:
        stages.append("常规口播")
    return stages


def _row_to_monitor(row: dict[str, Any]) -> dict[str, Any]:
    raw = store.parse_json(row.get("raw"), {})
    if not isinstance(raw, dict):
        raw = {}
    timeline = raw.get("viewerTimeline") if isinstance(raw.get("viewerTimeline"), list) else []
    return {
        "id": store.text(row.get("id")),
        "anchorName": store.text(row.get("anchor_name")),
        "targetInput": store.text(row.get("target_input")),
        "targetType": store.text(row.get("target_type")),
        "webRid": store.text(row.get("web_rid")),
        "roomId": store.text(row.get("room_id")),
        "secUid": store.text(row.get("sec_uid")),
        "enabled": bool(row.get("enabled")),
        "autoRecord": bool(row.get("auto_record")),
        "sliceSeconds": int(row.get("slice_seconds") or 45),
        "liveStatus": store.text(row.get("live_status") or "idle"),
        "roomTitle": store.text(row.get("room_title")),
        "viewerCount": int(row.get("viewer_count") or 0),
        "viewerTimeline": timeline[-360:],
        "hasStreamUrl": bool(store.text(row.get("stream_url"))),
        "currentSessionId": store.text(row.get("current_session_id")),
        "lastCheckedAt": _iso(row.get("last_checked_at")),
        "lastLiveAt": _iso(row.get("last_live_at")),
        "lastError": store.text(row.get("last_error")),
        "createdAt": _iso(row.get("created_at")),
        "updatedAt": _iso(row.get("updated_at")),
    }


def _row_to_chunk(row: dict[str, Any]) -> dict[str, Any]:
    raw = store.parse_json(row.get("raw"), {})
    if not isinstance(raw, dict):
        raw = {}
    mid = store.text(row.get("monitor_id"))
    cid = store.text(row.get("id"))
    has_video = bool(raw.get("hasVideo"))
    has_audio = bool(raw.get("hasAudio"))
    if has_video:
        try:
            resolve_chunk_media_path(mid, cid, "video")
        except Exception:
            has_video = False
    if has_audio:
        try:
            resolve_chunk_media_path(mid, cid, "audio")
        except Exception:
            has_audio = False
    transcript_text = str(row.get("transcript") or "")
    stages = raw.get("stages") if isinstance(raw.get("stages"), list) else classify_speech_stage(transcript_text)
    return {
        "id": cid,
        "monitorId": mid,
        "sessionId": store.text(row.get("session_id")),
        "anchorName": store.text(row.get("anchor_name")),
        "seqNo": int(row.get("seq_no") or 1),
        "startedAt": _iso(row.get("started_at")),
        "endedAt": _iso(row.get("ended_at")),
        "durationSec": int(row.get("duration_sec") or 0),
        "transcript": transcript_text,
        "stages": [str(s) for s in stages if str(s).strip()],
        "riskLevel": store.text(row.get("risk_level") or "normal"),
        "riskHits": store.parse_json(row.get("risk_hits"), []),
        "aiNote": store.text(row.get("ai_note")),
        "source": store.text(row.get("source") or "poll"),
        "hasVideo": has_video,
        "hasAudio": has_audio,
        "videoBytes": int(raw.get("videoBytes") or 0) if has_video else 0,
        "audioBytes": int(raw.get("audioBytes") or 0) if has_audio else 0,
        "createdAt": _iso(row.get("created_at")),
    }


def list_monitors() -> list[dict[str, Any]]:
    rows = db.fetch_all("SELECT * FROM finvue_live_monitors ORDER BY updated_at DESC, created_at DESC")
    return [_row_to_monitor(r) for r in rows]


def get_monitor(monitor_id: str) -> dict[str, Any] | None:
    row = db.fetch_one("SELECT * FROM finvue_live_monitors WHERE id = %s", (monitor_id,))
    return _row_to_monitor(row) if row else None


def _get_monitor_raw(monitor_id: str) -> dict[str, Any] | None:
    return db.fetch_one("SELECT * FROM finvue_live_monitors WHERE id = %s", (monitor_id,))


def create_monitor(payload: dict[str, Any]) -> dict[str, Any]:
    target_input = store.text(payload.get("targetInput") or payload.get("target_input"))
    parsed = parse_target_input(target_input)
    anchor_name = store.text(payload.get("anchorName") or payload.get("anchor_name")) or (parsed["web_rid"] or parsed["target_value"])
    monitor_id = f"lm_{uuid.uuid4().hex[:12]}"
    enabled = 1 if _bool(payload.get("enabled"), True) else 0
    auto_record = 1 if _bool(payload.get("autoRecord") if "autoRecord" in payload else payload.get("auto_record"), True) else 0
    slice_seconds = _clamp_int(payload.get("sliceSeconds") or payload.get("slice_seconds"), 45, 15, 120)

    db.execute(
        """
        INSERT INTO finvue_live_monitors (
          id, anchor_name, target_input, target_type, web_rid, sec_uid,
          enabled, auto_record, slice_seconds, live_status, raw
        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, 'idle', %s)
        """,
        (
            monitor_id,
            anchor_name[:128],
            target_input[:512],
            parsed["target_type"],
            parsed["web_rid"][:128],
            parsed["sec_uid"][:256],
            enabled,
            auto_record,
            slice_seconds,
            store._json({"targetValue": parsed["target_value"]}),
        ),
    )
    return get_monitor(monitor_id) or {}


def update_monitor(monitor_id: str, payload: dict[str, Any]) -> dict[str, Any]:
    existing = _get_monitor_raw(monitor_id)
    if not existing:
        raise KeyError("监控任务不存在")
    anchor_name = store.text(payload.get("anchorName") if "anchorName" in payload else existing.get("anchor_name")) or store.text(existing.get("anchor_name"))
    target_input = store.text(payload.get("targetInput") if "targetInput" in payload else existing.get("target_input"))
    parsed = parse_target_input(target_input) if "targetInput" in payload else {
        "target_type": store.text(existing.get("target_type") or "web_rid"),
        "web_rid": store.text(existing.get("web_rid")),
        "sec_uid": store.text(existing.get("sec_uid")),
        "target_value": target_input,
    }
    enabled = 1 if _bool(payload.get("enabled"), bool(existing.get("enabled"))) else 0
    auto_record = 1 if _bool(payload.get("autoRecord"), bool(existing.get("auto_record"))) else 0
    slice_seconds = _clamp_int(payload.get("sliceSeconds", existing.get("slice_seconds")), 45, 15, 120)

    db.execute(
        """
        UPDATE finvue_live_monitors
        SET anchor_name = %s, target_input = %s, target_type = %s, web_rid = %s, sec_uid = %s,
            enabled = %s, auto_record = %s, slice_seconds = %s, updated_at = CURRENT_TIMESTAMP
        WHERE id = %s
        """,
        (
            anchor_name[:128],
            target_input[:512],
            parsed["target_type"],
            parsed["web_rid"][:128],
            parsed["sec_uid"][:256],
            enabled,
            auto_record,
            slice_seconds,
            monitor_id,
        ),
    )
    return get_monitor(monitor_id) or {}


def delete_monitor(monitor_id: str) -> None:
    db.execute("DELETE FROM finvue_live_monitor_chunks WHERE monitor_id = %s", (monitor_id,))
    db.execute("DELETE FROM finvue_live_monitors WHERE id = %s", (monitor_id,))
    try:
        safe_mid = _safe_id(monitor_id, "监控 ID")
        shutil.rmtree(_media_root() / safe_mid, ignore_errors=True)
    except ValueError:
        pass


def list_chunks(
    monitor_id: str,
    session_id: str = "",
    limit: int = 80,
    q: str = "",
    stage: str = "",
) -> list[dict[str, Any]]:
    capped = _clamp_int(limit, 80, 1, 500)
    query_limit = 500 if (q.strip() or stage.strip()) else capped
    if session_id:
        rows = db.fetch_all(
            "SELECT * FROM finvue_live_monitor_chunks WHERE monitor_id = %s AND session_id = %s ORDER BY seq_no DESC, created_at DESC LIMIT %s",
            (monitor_id, session_id, query_limit),
        )
    else:
        rows = db.fetch_all(
            "SELECT * FROM finvue_live_monitor_chunks WHERE monitor_id = %s ORDER BY created_at DESC, seq_no DESC LIMIT %s",
            (monitor_id, query_limit),
        )
    items = [_row_to_chunk(r) for r in rows]
    kw = q.strip().lower()
    stage_filter = stage.strip()
    if kw or stage_filter:
        filtered: list[dict[str, Any]] = []
        for item in items:
            if kw:
                hits_blob = " ".join(
                    f"{h.get('title', '')} {h.get('phrase', '')}"
                    for h in (item.get("riskHits") or [])
                    if isinstance(h, dict)
                )
                haystack = f"{item.get('transcript', '')} {item.get('aiNote', '')} {hits_blob}".lower()
                if kw not in haystack:
                    continue
            if stage_filter:
                if stage_filter == "high" and item.get("riskLevel") != "high":
                    continue
                if stage_filter == "risk" and item.get("riskLevel") not in {"high", "warn"}:
                    continue
                if stage_filter not in {"high", "risk"} and stage_filter not in (item.get("stages") or []):
                    continue
            filtered.append(item)
        items = filtered
    return items[:capped]


def _notify_feishu(message: str) -> None:
    try:
        feishu_cfg = feishu_push.get_settings()
        webhook = str(feishu_cfg.get("webhookUrl") or "").strip()
        if webhook and feishu_cfg.get("enabled", True):
            feishu_push.send_text(webhook, message)
    except Exception as exc:
        logger.warning("[live_monitor] Feishu notify failed: %s", exc)


def ingest_transcript_chunk(
    monitor_id: str,
    transcript: str,
    *,
    duration_sec: int = 0,
    source: str = "ingest",
    session_id: str = "",
    ai_note: str = "",
    settings: dict[str, Any] | None = None,
    chunk_id: str = "",
    allow_empty_transcript: bool = False,
    media_meta: dict[str, Any] | None = None,
) -> dict[str, Any]:
    raw_monitor = _get_monitor_raw(monitor_id)
    if not raw_monitor:
        raise KeyError("监控任务不存在")
    text = str(transcript or "").strip()
    if not text and not allow_empty_transcript:
        raise ValueError("转写文本不能为空")

    active_session = session_id or store.text(raw_monitor.get("current_session_id"))
    if not active_session:
        active_session = f"lms_{_now_utc().strftime('%Y%m%d%H%M%S')}_{uuid.uuid4().hex[:6]}"
        db.execute(
            "UPDATE finvue_live_monitors SET current_session_id = %s, updated_at = CURRENT_TIMESTAMP WHERE id = %s",
            (active_session, monitor_id),
        )

    seq_row = db.fetch_one(
        "SELECT COALESCE(MAX(seq_no), 0) AS max_seq FROM finvue_live_monitor_chunks WHERE monitor_id = %s AND session_id = %s",
        (monitor_id, active_session),
    )
    seq_no = int((seq_row or {}).get("max_seq") or 0) + 1
    compliance = evaluate_compliance(text) if text else {"riskLevel": "normal", "hits": []}
    stages = classify_speech_stage(text) if text else []
    now_dt = _now_sql()
    started_dt = now_dt - timedelta(seconds=max(0, int(duration_sec or 0)))
    cid = _safe_id(chunk_id, "切片 ID") if chunk_id else f"lmc_{uuid.uuid4().hex[:12]}"
    anchor_name = store.text(raw_monitor.get("anchor_name")) or store.text(raw_monitor.get("target_input"))
    extra_raw = media_meta if isinstance(media_meta, dict) else {}

    db.execute(
        """
        INSERT INTO finvue_live_monitor_chunks (
          id, monitor_id, session_id, anchor_name, seq_no, started_at, ended_at,
          duration_sec, transcript, risk_level, risk_hits, ai_note, source, raw
        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        """,
        (
            cid,
            monitor_id,
            active_session,
            anchor_name[:128],
            seq_no,
            started_dt,
            now_dt,
            max(0, int(duration_sec or 0)),
            text,
            compliance["riskLevel"],
            store._json(compliance["hits"]),
            store.text(ai_note),
            store.text(source or "ingest")[:32],
            store._json({"hitCount": len(compliance["hits"]), "stages": stages, **extra_raw}),
        ),
    )

    cfg = settings if isinstance(settings, dict) else get_settings()
    if text and compliance["riskLevel"] == "high" and cfg.get("feishuNotifyComplianceRisk", True):
        phrases = "、".join(h["phrase"] for h in compliance["hits"][:5])
        _notify_feishu(
            f"【FinVue 直播高风险预警】\n主播：{anchor_name}\n命中词：{phrases}\n原话片段：{text[:180]}"
        )

    row = db.fetch_one("SELECT * FROM finvue_live_monitor_chunks WHERE id = %s", (cid,))
    return _row_to_chunk(row) if row else {}


def archive_session(monitor_id: str, session_id: str = "") -> dict[str, Any]:
    raw_monitor = _get_monitor_raw(monitor_id)
    if not raw_monitor:
        raise KeyError("监控任务不存在")
    target_session = session_id or store.text(raw_monitor.get("current_session_id"))
    if not target_session:
        latest = db.fetch_one(
            "SELECT session_id FROM finvue_live_monitor_chunks WHERE monitor_id = %s ORDER BY created_at DESC LIMIT 1",
            (monitor_id,),
        )
        target_session = store.text((latest or {}).get("session_id"))
    if not target_session:
        raise ValueError("当前没有可归档的直播监听片段")

    chunks = db.fetch_all(
        "SELECT * FROM finvue_live_monitor_chunks WHERE monitor_id = %s AND session_id = %s ORDER BY seq_no ASC, created_at ASC",
        (monitor_id, target_session),
    )
    if not chunks:
        raise ValueError("该场次暂无转写片段可归档")

    lines: list[str] = []
    for ch in chunks:
        ts = ch.get("ended_at") or ch.get("created_at")
        stamp = ts.strftime("%H:%M:%S") if isinstance(ts, datetime) else ""
        prefix = f"[{stamp}] " if stamp else ""
        body = str(ch.get("transcript") or "").strip()
        if body:
            lines.append(f"{prefix}{body}")
    full_text = "\n".join(lines).strip()
    if not full_text:
        raise ValueError("转写正文为空，无法归档")

    anchor_name = store.text(raw_monitor.get("anchor_name")) or store.text(raw_monitor.get("web_rid")) or "未知主播"
    room_title = store.text(raw_monitor.get("room_title")) or f"{anchor_name} 直播监控实录"
    now_iso = _now_utc().isoformat()
    entry = store.append_transcript_entry({
        "id": f"ts_lm_{target_session}",
        "anchorName": anchor_name,
        "title": room_title,
        "fileName": f"live-monitor-{target_session}.txt",
        "sourceFileName": f"live-monitor-{target_session}.txt",
        "content": full_text,
        "text": full_text,
        "transcriptText": full_text,
        "reportType": "liveMonitor",
        "createdAt": now_iso,
        "updatedAt": now_iso,
    })
    return {"ok": True, "sessionId": target_session, "chunkCount": len(chunks), "transcript": entry}


def capture_monitor_slice(monitor_id: str, settings: dict[str, Any] | None = None) -> dict[str, Any]:
    raw_monitor = _get_monitor_raw(monitor_id)
    if not raw_monitor:
        raise KeyError("监控任务不存在")
    cfg = settings if isinstance(settings, dict) else get_settings()
    stream_url = store.text(raw_monitor.get("stream_url"))
    if not stream_url:
        probe_res = probe_monitor(monitor_id, capture=False, settings=cfg)
        stream_url = store.text((_get_monitor_raw(monitor_id) or {}).get("stream_url"))
        if not stream_url:
            raise RuntimeError(probe_res.get("error") or "当前主播未开播或未获取到直播流地址")

    slice_seconds = _clamp_int(raw_monitor.get("slice_seconds") or cfg.get("sliceSeconds"), 45, 10, 120)
    keep_files = bool(cfg.get("keepVideoClips", True))
    save_mode = _normalize_media_mode(cfg.get("mediaSaveMode"))
    asr_ready = bool(cfg.get("asrEnabled") and cfg.get("asrEndpoint"))
    if not keep_files and not asr_ready:
        raise RuntimeError("请先开启「保留录制切片」或配置并启用语音转写（ASR）接口")

    chunk_id = f"lmc_{uuid.uuid4().hex[:12]}"
    bundle = capture_live_video_and_audio(
        stream_url,
        slice_seconds=slice_seconds,
        monitor_id=monitor_id,
        chunk_id=chunk_id,
        keep_files=keep_files,
        save_mode=save_mode,
    )
    transcript = ""
    ai_note = ""
    source = "capture"
    try:
        if asr_ready:
            try:
                transcript = transcribe_audio_file(bundle["audioPath"], settings=cfg)
                source = "asr"
            except Exception as exc:
                if not keep_files:
                    raise
                ai_note = f"已保存音频切片，ASR 转写失败：{exc}"
        else:
            ai_note = (
                "已仅录制音频切片（省盘模式），配置 ASR 后可一键转文字"
                if not bundle["hasVideo"]
                else "已下载直播视频并拆分音频，尚未启用 ASR 转写（配置后可一键转文字）"
            )
    finally:
        if not bundle["persistent"]:
            shutil.rmtree(bundle["dir"], ignore_errors=True)
        else:
            _prune_monitor_clips(monitor_id)

    if not transcript and not bundle["persistent"]:
        return {"ok": True, "skipped": True, "reason": "本切片未识别到有效语音内容"}

    media_meta = (
        {
            "hasVideo": bundle["hasVideo"],
            "hasAudio": bundle["hasAudio"],
            "videoBytes": bundle["videoBytes"],
            "audioBytes": bundle["audioBytes"],
        }
        if bundle["persistent"]
        else {}
    )
    chunk = ingest_transcript_chunk(
        monitor_id,
        transcript,
        duration_sec=slice_seconds,
        source=source,
        ai_note=ai_note,
        settings=cfg,
        chunk_id=chunk_id,
        allow_empty_transcript=bundle["persistent"],
        media_meta=media_meta,
    )
    return {"ok": True, "skipped": False, "transcribed": bool(transcript), "chunk": chunk}


def transcribe_existing_chunk(monitor_id: str, chunk_id: str, settings: dict[str, Any] | None = None) -> dict[str, Any]:
    raw_monitor = _get_monitor_raw(monitor_id)
    if not raw_monitor:
        raise KeyError("监控任务不存在")
    row = db.fetch_one("SELECT * FROM finvue_live_monitor_chunks WHERE id = %s AND monitor_id = %s", (chunk_id, monitor_id))
    if not row:
        raise KeyError("切片记录不存在")
    cfg = settings if isinstance(settings, dict) else get_settings()
    if not cfg.get("asrEndpoint"):
        raise RuntimeError("请先在监控设置中填写并保存 ASR 转写接口地址")
    audio_path = resolve_chunk_media_path(monitor_id, chunk_id, "audio")
    transcript = transcribe_audio_file(audio_path, settings=cfg)
    if not transcript:
        return {"ok": True, "skipped": True, "reason": "ASR 未识别到有效语音内容", "chunk": _row_to_chunk(row)}

    compliance = evaluate_compliance(transcript)
    stages = classify_speech_stage(transcript)
    raw = store.parse_json(row.get("raw"), {})
    if not isinstance(raw, dict):
        raw = {}
    raw["hitCount"] = len(compliance["hits"])
    raw["stages"] = stages
    db.execute(
        """
        UPDATE finvue_live_monitor_chunks
        SET transcript = %s, risk_level = %s, risk_hits = %s, ai_note = '', source = 'asr', raw = %s
        WHERE id = %s AND monitor_id = %s
        """,
        (transcript, compliance["riskLevel"], store._json(compliance["hits"]), store._json(raw), chunk_id, monitor_id),
    )
    anchor_name = store.text(raw_monitor.get("anchor_name")) or store.text(raw_monitor.get("target_input"))
    if compliance["riskLevel"] == "high" and cfg.get("feishuNotifyComplianceRisk", True):
        phrases = "、".join(h["phrase"] for h in compliance["hits"][:5])
        _notify_feishu(
            f"【FinVue 直播高风险预警】\n主播：{anchor_name}\n命中词：{phrases}\n原话片段：{transcript[:180]}"
        )
    updated = db.fetch_one("SELECT * FROM finvue_live_monitor_chunks WHERE id = %s", (chunk_id,))
    return {"ok": True, "skipped": False, "chunk": _row_to_chunk(updated) if updated else {}}


def probe_monitor(
    monitor_id: str,
    *,
    capture: bool = False,
    settings: dict[str, Any] | None = None,
) -> dict[str, Any]:
    raw_monitor = _get_monitor_raw(monitor_id)
    if not raw_monitor:
        raise KeyError("监控任务不存在")
    cfg = settings if isinstance(settings, dict) else get_settings()
    prev_status = store.text(raw_monitor.get("live_status") or "idle")
    prev_session_id = store.text(raw_monitor.get("current_session_id"))

    result = probe_douyin_live(raw_monitor, settings=cfg)
    new_status = result.get("status") or "offline"
    now_dt = _now_sql()

    anchor_name = store.text(raw_monitor.get("anchor_name"))
    if (not anchor_name or anchor_name == store.text(raw_monitor.get("target_input"))) and result.get("anchor_name"):
        anchor_name = store.text(result.get("anchor_name"))

    web_rid = store.text(result.get("web_rid") or raw_monitor.get("web_rid"))
    room_id = store.text(result.get("room_id") or raw_monitor.get("room_id"))
    sec_uid = store.text(result.get("sec_uid") or raw_monitor.get("sec_uid"))
    room_title = store.text(result.get("room_title") or (raw_monitor.get("room_title") if new_status == "live" else ""))
    viewer_count = int(result.get("viewer_count") or 0) if new_status == "live" else 0
    stream_url = store.text(result.get("stream_url")) if new_status == "live" else ""
    last_error = store.text(result.get("error"))
    current_session_id = prev_session_id
    last_live_at = raw_monitor.get("last_live_at")

    raw_obj = store.parse_json(raw_monitor.get("raw"), {})
    if not isinstance(raw_obj, dict):
        raw_obj = {}
    timeline = list(raw_obj.get("viewerTimeline") or [])

    if new_status == "live":
        last_live_at = now_dt
        if prev_status != "live" or not current_session_id:
            current_session_id = f"lms_{_now_utc().strftime('%Y%m%d%H%M%S')}_{uuid.uuid4().hex[:6]}"
            timeline = [p for p in timeline if isinstance(p, dict) and p.get("sessionId") == current_session_id]
            if cfg.get("feishuNotifyLiveStart", True):
                _notify_feishu(
                    f"【FinVue 开播监控提醒】\n主播：{anchor_name or web_rid}\n标题：{room_title or '未获取到标题'}\n当前在线：{viewer_count}"
                )
        timeline.append({
            "ts": _now_utc().isoformat(),
            "viewerCount": viewer_count,
            "sessionId": current_session_id,
            "title": room_title[:80],
        })
        timeline = timeline[-360:]
    elif new_status == "offline" and prev_status == "live" and prev_session_id:
        if cfg.get("autoArchiveOnOffline", True):
            try:
                archive_session(monitor_id, prev_session_id)
            except Exception:
                pass
        current_session_id = ""
    elif new_status == "blocked" and prev_status != "blocked":
        _notify_feishu(
            f"【FinVue 直播监控风控提醒】\n主播：{anchor_name or web_rid}\n状态：{last_error or '触发验证，请更新 Cookie'}"
        )

    raw_obj["viewerTimeline"] = timeline

    db.execute(
        """
        UPDATE finvue_live_monitors
        SET anchor_name = %s, web_rid = %s, room_id = %s, sec_uid = %s,
            live_status = %s, room_title = %s, viewer_count = %s, stream_url = %s,
            current_session_id = %s, last_checked_at = %s, last_live_at = %s,
            last_error = %s, raw = %s, updated_at = CURRENT_TIMESTAMP
        WHERE id = %s
        """,
        (
            anchor_name[:128],
            web_rid[:128],
            room_id[:128],
            sec_uid[:256],
            new_status[:32],
            room_title[:512],
            viewer_count,
            stream_url,
            current_session_id[:64],
            now_dt,
            last_live_at,
            last_error,
            store._json(raw_obj),
            monitor_id,
        ),
    )

    capture_result: dict[str, Any] | None = None
    can_auto_capture = (
        (cfg.get("asrEnabled") and cfg.get("asrEndpoint"))
        or (cfg.get("recordWithoutAsr") and cfg.get("keepVideoClips", True))
    )
    if capture and new_status == "live" and bool(raw_monitor.get("auto_record")) and stream_url and can_auto_capture:
        try:
            capture_result = capture_monitor_slice(monitor_id, settings=cfg)
        except Exception as exc:
            capture_result = {"ok": False, "error": str(exc)}
            db.execute(
                "UPDATE finvue_live_monitors SET last_error = %s, updated_at = CURRENT_TIMESTAMP WHERE id = %s",
                (f"录播切片失败：{exc}", monitor_id),
            )

    return {
        "ok": True,
        "monitor": get_monitor(monitor_id),
        "probe": result,
        "capture": capture_result,
    }


def poll_due_monitors(*, source: str = "scheduler") -> dict[str, Any]:
    cfg = get_settings()
    if not cfg.get("enabled"):
        return {"ok": True, "skipped": True, "reason": "监控总开关未开启", "checked": 0}
    monitors = db.fetch_all("SELECT * FROM finvue_live_monitors WHERE enabled = 1 ORDER BY last_checked_at ASC")
    if not monitors:
        return {"ok": True, "skipped": True, "reason": "暂无已启用的监控主播", "checked": 0}

    checked = 0
    live_count = 0
    captured = 0
    blocked = 0
    errors = 0
    can_capture = bool((cfg.get("asrEnabled") and cfg.get("asrEndpoint")) or (cfg.get("recordWithoutAsr") and cfg.get("keepVideoClips", True)))
    for row in monitors:
        mid = store.text(row.get("id"))
        if not mid:
            continue
        try:
            res = probe_monitor(mid, capture=can_capture, settings=cfg)
            checked += 1
            mon = res.get("monitor") or {}
            if mon.get("liveStatus") == "live":
                live_count += 1
            elif mon.get("liveStatus") == "blocked":
                blocked += 1
            cap = res.get("capture") or {}
            if cap.get("ok") and not cap.get("skipped"):
                captured += 1
        except Exception as exc:
            errors += 1
            logger.warning("[live_monitor:%s] probe failed for %s: %s", source, mid, exc)
    return {
        "ok": True,
        "source": source,
        "checked": checked,
        "live": live_count,
        "captured": captured,
        "blocked": blocked,
        "errors": errors,
    }
