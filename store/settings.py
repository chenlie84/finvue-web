"""FinVue store."settings" submodule (split from monolithic store.py). Domain: settings/kv/ai prefs."""
from __future__ import annotations

import json
import os
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
import db
from ._common import DEFAULT_SETTINGS
from .prompts import PROMPT_PRESETS, get_prompt_by_id
from .utils import parse_json, safe_object, safe_array, text, to_int, merge_ai_providers, get_kv, set_kv

def get_settings() -> dict[str, Any]:
    saved = get_kv("settings", {})
    settings = {**DEFAULT_SETTINGS, **safe_object(saved)}
    settings["aiProviders"] = merge_ai_providers(settings.get("aiProviders"))
    
    # 动态加载提示词：如果选择了预设，则从文件加载内容
    preset_id = settings.get("promptPreset", "strict")
    if preset_id != "custom" and preset_id in PROMPT_PRESETS:
        prompt_data = get_prompt_by_id(preset_id)
        if prompt_data.get("content"):
            settings["systemPrompt"] = prompt_data["content"]
            settings["promptPresetName"] = prompt_data.get("name", "")
    
    return settings
def save_settings(payload: dict[str, Any]) -> dict[str, Any]:
    current = safe_object(get_kv("settings", {}))
    value = {**DEFAULT_SETTINGS, **current, **safe_object(payload), "updatedAt": datetime.now(timezone.utc).isoformat()}
    value["aiProviders"] = merge_ai_providers(value.get("aiProviders"))
    return set_kv("settings", value)
def get_remote_db_settings() -> dict[str, Any]:
    saved = safe_object(get_kv("remote-db-settings", {}))
    return {
        "enabled": bool(saved.get("enabled", True)),
        "host": text(saved.get("host")),
        "port": to_int(saved.get("port"), 3306) or 3306,
        "database": text(saved.get("database")),
        "user": text(saved.get("user")),
        "password": str(saved.get("password") or ""),
        "updatedAt": text(saved.get("updatedAt")),
        "updatedBy": text(saved.get("updatedBy")),
    }
def save_remote_db_settings(payload: dict[str, Any], username: str = "") -> dict[str, Any]:
    current = get_remote_db_settings()
    incoming = safe_object(payload)
    password = str(incoming.get("password") or "")
    if password == "********":
        password = current.get("password", "")
    value = {
        "enabled": bool(incoming.get("enabled", True)),
        "host": text(incoming.get("host")),
        "port": to_int(incoming.get("port"), 3306) or 3306,
        "database": text(incoming.get("database")),
        "user": text(incoming.get("user")),
        "password": password,
        "updatedAt": datetime.now(timezone.utc).isoformat(),
        "updatedBy": text(username),
    }
    return set_kv("remote-db-settings", value)
def get_access_settings(default_open_registration: bool = True) -> dict[str, Any]:
    saved = safe_object(get_kv("access-settings", {}))
    return {
        "openRegistration": bool(saved.get("openRegistration", default_open_registration)),
        "updatedAt": text(saved.get("updatedAt")),
        "updatedBy": text(saved.get("updatedBy")),
    }
def save_access_settings(payload: dict[str, Any], username: str = "", default_open_registration: bool = True) -> dict[str, Any]:
    current = get_access_settings(default_open_registration)
    incoming = safe_object(payload)
    value = {
        "openRegistration": bool(incoming.get("openRegistration", current.get("openRegistration"))),
        "updatedAt": datetime.now(timezone.utc).isoformat(),
        "updatedBy": text(username),
    }
    return set_kv("access-settings", value)
def get_user_ai_settings(username: str) -> dict[str, Any]:
    key = f"user-ai-settings:{text(username).lower()}"
    saved = get_kv(key, {})
    return safe_object(saved)
def save_user_ai_settings(username: str, payload: dict[str, Any]) -> dict[str, Any]:
    key = f"user-ai-settings:{text(username).lower()}"
    value = {
        "aiProviders": safe_array(payload.get("aiProviders")),
        "updatedAt": datetime.now(timezone.utc).isoformat(),
    }
    return set_kv(key, value)
def get_effective_settings(username: str | None = None) -> dict[str, Any]:
    settings = get_settings()
    if not username:
        return settings
    user_settings = get_user_ai_settings(username)
    providers = safe_array(user_settings.get("aiProviders"))
    if providers:
        return {**settings, "aiProviders": merge_ai_providers(providers), "userAiSettings": user_settings}
    return settings
