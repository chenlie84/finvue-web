"""FinVue store."_common" submodule (split from monolithic store.py). Domain: shared constants."""
from __future__ import annotations

import json
import os
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
import db

DEFAULT_SETTINGS: dict[str, Any] = {
    "promptPreset": "strict",
    "liveType": "advisory",
    "aiProviders": [
        {
            "id": "primary-volcengine",
            "label": "火山主路由",
            "baseUrl": "https://ark.cn-beijing.volces.com/api/v3/responses",
            "apiKey": "",
            "model": "doubao-seed-2-0-pro-250415",
            "enabled": False,
            "priority": 20,
            "apiKeyPlacement": "header",
            "useProxy": True,
            "maxOutputTokens": 8192,
        }
    ],
    "anchorRolePrompt": "你是一位资深的抖音直播运营分析专家和合规顾问，重点从直播结构、互动效率、合规边界、用户理解度和转化动作五个方面评估主播表现，并给出可直接复用的优化建议。",
    "systemPrompt": "所有结论必须引用逐字稿原文证据，不要空泛评价，建议要具体可执行。",
    "userPrompt": "请基于完整直播数据和逐字稿，生成一份结构化直播分析报告，覆盖直播概况、合规风险、内容结构、互动承接、转化动作、主播画像和改进建议。",
    "reportFormat": "输出 Markdown，标题清晰，表格优先，层级分明，短句为主。",
    "externalHotTopics": "",
}
LEGACY_INTERNAL_AI_PROVIDER_IDS = {
    "internal-qwen",
    "claude-opus-4-7",
    "claude-opus-4-7-prod",
}
LEGACY_INTERNAL_AI_PROVIDER_HOST_MARKERS = (
    ".corp",
    ".idc",
    ".internal",
    ".local",
)
PERMISSION_KEYS = [
    "home",
    "ai-chat",
    "live",
    "data-collection",
    "anchor-library",
    "customer-library",
    "operation",
    "transcript-library",
    "distill-library",
    "sop",
    "compliance-library",
    "case-library",
    "portrait",
    "hotspot",
    "market",
    "research",
    "backtest",
    "export",
    "notify",
    "admin-api",
]
