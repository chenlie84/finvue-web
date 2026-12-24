"""AI 配置导入的「非破坏式」行为测试。

背景：曾出现「下载模板 → 上传」把用户真实可用的路由整条冲成火山示例，
导致模型测试 404（OpenRouter 上不存在 doubao-seed-2-0-pro-250415）。
本测试锁定修复后的行为：
1. 模板占位/示例值不覆盖已有非空配置；
2. 模板里未提及的既有路由会被保留，而不是被删除；
3. 新增路由（无既有同 id）仍可正常使用模板值。
"""
from __future__ import annotations

import json

from api import settings as S


def _ai_template(provider: dict | None = None) -> bytes:
    provider = provider or {
        "id": "primary-volcengine",
        "label": "火山主路由",
        "baseUrl": "https://ark.cn-beijing.volces.com/api/v3/responses",
        "apiKey": "填入你的 API Key",
        "model": "doubao-seed-2-0-pro-250415",
        "enabled": True,
        "priority": 20,
        "apiFormat": "finvue",
        "apiKeyPlacement": "header",
        "useProxy": True,
    }
    return json.dumps(
        {"type": "finvue-ai-config", "version": 1, "ai": {"providers": [provider]}},
        ensure_ascii=False,
    ).encode()


def _real_openrouter() -> dict:
    return {
        "id": "primary-volcengine",
        "label": "OpenRouter",
        "baseUrl": "https://openrouter.ai/api/v1/chat/completions",
        "apiKey": "sk-or-real-key",
        "model": "anthropic/claude-sonnet-5.6",
        "enabled": True,
        "priority": 1,
        "apiFormat": "openai",
        "apiKeyPlacement": "header",
        "useProxy": True,
    }


def test_template_does_not_overwrite_real_provider():
    existing = {"primary-volcengine": _real_openrouter()}
    out = S._parse_uploaded_ai_config(_ai_template(), "finvue-ai-config-template.json", existing)
    p = out["aiProviders"][0]
    # 真实值必须原样保留
    assert p["baseUrl"] == "https://openrouter.ai/api/v1/chat/completions"
    assert p["model"] == "anthropic/claude-sonnet-5.6"
    assert p["apiFormat"] == "openai"
    assert p["apiKey"] == "sk-or-real-key"


def test_unknown_existing_provider_is_preserved():
    """模板 id 与现有 id 不同时，现有路由不能被删掉。"""
    existing = {
        "my-openrouter": {
            "id": "my-openrouter",
            "label": "我的 OpenRouter",
            "baseUrl": "https://openrouter.ai/api/v1/chat/completions",
            "apiKey": "sk-or-keep-me",
            "model": "openai/gpt-6.2-cyber",
            "enabled": True,
            "priority": 1,
            "apiFormat": "openai",
            "apiKeyPlacement": "header",
            "useProxy": True,
        }
    }
    out = S._parse_uploaded_ai_config(_ai_template(), "finvue-ai-config-template.json", existing)
    ids = [p["id"] for p in out["aiProviders"]]
    assert "my-openrouter" in ids, "既有路由被模板冲掉了"
    kept = next(p for p in out["aiProviders"] if p["id"] == "my-openrouter")
    assert kept["model"] == "openai/gpt-6.2-cyber"
    assert kept["apiKey"] == "sk-or-keep-me"


def test_new_provider_still_uses_template_values():
    """没有既有同 id 时，模板值应正常作为新路由写入（占位 key 仍为空）。"""
    out = S._parse_uploaded_ai_config(_ai_template(), "finvue-ai-config-template.json", {})
    p = out["aiProviders"][0]
    assert p["id"] == "primary-volcengine"
    assert p["model"] == "doubao-seed-2-0-pro-250415"
    assert p["baseUrl"] == "https://ark.cn-beijing.volces.com/api/v3/responses"
    # 占位符不应被当成真实 key
    assert p["apiKey"] == ""


def test_explicit_real_values_still_win_over_existing():
    """用户显式填写的真实值（非模板示例）应当覆盖旧值。"""
    existing = {"primary-volcengine": _real_openrouter()}
    override = {
        "id": "primary-volcengine",
        "label": "新网关",
        "baseUrl": "https://my-gateway.example.com/v1/chat/completions",
        "apiKey": "sk-new-key",
        "model": "my-model-v2",
        "apiFormat": "openai",
    }
    out = S._parse_uploaded_ai_config(_ai_template(override), "custom.json", existing)
    p = out["aiProviders"][0]
    assert p["baseUrl"] == "https://my-gateway.example.com/v1/chat/completions"
    assert p["model"] == "my-model-v2"
    assert p["apiKey"] == "sk-new-key"
