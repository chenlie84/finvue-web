"""FinVue operation API: _common (shared router & helpers). Split from monolithic api/operation.py."""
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


router = APIRouter()
def get_client_ip(request: Request) -> str:
    """获取客户端IP地址."""
    forwarded = request.headers.get("X-Forwarded-For", "")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else ""
def _to_int(value: Any, default: int = 0) -> int:
    raw = str(value or "").replace(",", "").strip()
    if not raw:
        return default
    import re

    match = re.search(r"-?\d+(\.\d+)?", raw)
    if not match:
        return default
    try:
        return int(float(match.group(0)))
    except (TypeError, ValueError):
        return default
