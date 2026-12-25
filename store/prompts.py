"""FinVue store."prompts" submodule (split from monolithic store.py). Domain: prompt file loading."""
from __future__ import annotations

import json
import os
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
import db

# store/ lives one level below the repo root; prompts/ stays at the repo root.
PROMPTS_DIR = Path(__file__).resolve().parent.parent / "prompts"
PROMPT_PRESETS = {
    "strict": {
        "name": "严格版（上线前审稿）",
        "file": "主播分析提示词-去 AI 味的-v2-严格版.md",
        "description": "适合发布、投流、切片复用，合规尺度最严",
    },
    "standard": {
        "name": "标准版",
        "file": "主播分析提示词-去 AI 味的-v2-标准版.md",
        "description": "适合日常直播复盘，平衡合规与内容",
    },
    "loose": {
        "name": "宽松版",
        "file": "主播分析提示词-去 AI 味的-v2-宽松版.md",
        "description": "适合内部评估、培训反馈，尺度较宽",
    },
    "compliance-strict": {
        "name": "合规检测-严格版",
        "file": "财经直播合规检测提示词-v1-严格版.md",
        "description": "专注合规风险检测，上线前审稿口径",
    },
    "compliance-standard": {
        "name": "合规检测-标准版",
        "file": "财经直播合规检测提示词-v1-标准版.md",
        "description": "合规风险检测，日常复盘口径",
    },
    "compliance-loose": {
        "name": "合规检测-宽松版",
        "file": "财经直播合规检测提示词-v1-宽松版.md",
        "description": "合规风险检测，培训反馈口径",
    },
    "six-dimension": {
        "name": "六维评分",
        "file": "六维评分提示词.md",
        "description": "六维度评分框架分析",
    },
}
def _resolve_prompt_path(filename: str) -> Path | None:
    raw = str(filename or "").strip()
    if not raw or "/" in raw or "\\" in raw or Path(raw).name != raw:
        return None
    root = PROMPTS_DIR.resolve()
    filepath = (root / raw).resolve()
    if filepath.parent != root:
        return None
    return filepath


def _load_prompt_file(filename: str) -> str:
    """从 prompts 目录加载提示词文件内容."""
    filepath = _resolve_prompt_path(filename)
    if filepath and filepath.exists() and filepath.is_file():
        return filepath.read_text(encoding="utf-8")
    return ""
def get_available_prompts() -> list[dict[str, Any]]:
    """获取所有可用的提示词预设列表（扫描prompts目录下所有md文件）."""
    result = []
    # 先添加 PROMPT_PRESETS 中定义的预设
    for key, preset in PROMPT_PRESETS.items():
        content = _load_prompt_file(preset["file"])
        result.append({
            "id": key,
            "name": preset["name"],
            "description": preset.get("description", ""),
            "file": preset["file"],
            "hasContent": bool(content),
        })
    
    # 再扫描 prompts 目录下所有 .md 文件，添加未在 PROMPT_PRESETS 中定义的
    if PROMPTS_DIR.exists():
        for md_file in PROMPTS_DIR.glob("*.md"):
            filename = md_file.name
            # 检查是否已在 PROMPT_PRESETS 中定义
            already_defined = any(p.get("file") == filename for p in PROMPT_PRESETS.values())
            if not already_defined:
                content = _load_prompt_file(filename)
                # 使用文件名作为显示名称（去掉 .md 后缀）
                display_name = filename.replace(".md", "")
                result.append({
                    "id": filename,  # 用文件名作为 ID
                    "name": display_name,
                    "description": "",
                    "file": filename,
                    "hasContent": bool(content),
                })
    return result
def get_prompt_by_id(prompt_id: str) -> dict[str, Any]:
    """根据 ID 获取提示词内容."""
    # 先从 PROMPT_PRESETS 查找
    preset = PROMPT_PRESETS.get(prompt_id)
    if preset:
        content = _load_prompt_file(preset["file"])
        return {
            "id": prompt_id,
            "name": preset["name"],
            "description": preset.get("description", ""),
            "content": content,
        }
    
    # 如果不是预设 ID，尝试作为 prompts 目录内的 .md 文件名加载（禁止路径穿越）
    if prompt_id.endswith(".md"):
        if _resolve_prompt_path(prompt_id) is None:
            return {}
        content = _load_prompt_file(prompt_id)
        if content:
            display_name = prompt_id.replace(".md", "")
            return {
                "id": prompt_id,
                "name": display_name,
                "description": "",
                "content": content,
            }
    
    return {}
_DEFAULT_PROMPT_CONTENT = _load_prompt_file(PROMPT_PRESETS["strict"]["file"])
