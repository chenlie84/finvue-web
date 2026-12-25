from __future__ import annotations

import json
from functools import partial
from typing import Any, Dict

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse

import ai_router
import config
import security
import store
from services import pdf_export
from services import object_storage


router = APIRouter()


MASKED_API_KEY = "********"


def _resolve_saved_provider_api_key(provider_id: str, session: dict, base_url: str = "", api_format: str = "finvue") -> str:
    if not provider_id:
        return ""
    settings = store.get_settings() if session.get("role") == "admin" else store.get_effective_settings(session.get("username"))
    requested_url = ai_router.normalize_provider_url(base_url, api_format)
    for provider in settings.get("aiProviders") or []:
        if isinstance(provider, dict) and str(provider.get("id") or "") == str(provider_id):
            saved_url = ai_router.normalize_provider_url(
                str(provider.get("baseUrl") or provider.get("url") or ""),
                str(provider.get("apiFormat") or api_format or "finvue"),
            )
            if requested_url and saved_url and requested_url != saved_url:
                raise HTTPException(status_code=400, detail="修改上游地址后请重新输入 API Key，不能复用已保存路由的密钥")
            return str(provider.get("apiKey") or "").strip()
    return ""


# ══════════════ 兼容 API 端点 ══════════════

@router.post("/v1/chat/completions")
async def openai_compatible_chat(request: Request, session: dict = Depends(security.require_auth)) -> Dict[str, Any]:
    """OpenAI 兼容的 Chat Completions API"""
    body = await request.json()

    # 提取 messages
    messages = body.get("messages", [])
    if not messages:
        raise HTTPException(status_code=400, detail="messages is required")

    # 提取 system prompt
    system_prompt = ""
    filtered_messages = []
    for msg in messages:
        role = msg.get("role", "user")
        content = msg.get("content", "")
        if role == "system":
            system_prompt = content
        else:
            filtered_messages.append(msg)

    # 合并 user messages 为 user_prompt
    user_prompt = "\n".join(str(msg.get("content", "")) for msg in filtered_messages if msg.get("role") == "user")

    # 构建 FinVue 格式的 payload
    payload = {
        "systemPrompt": system_prompt,
        "userPrompt": user_prompt,
        "model": body.get("model", ""),
    }

    # 检查是否有内联 API Key / Base URL
    inline_url = str(body.get("baseUrl") or "").strip()
    if inline_url:
        try:
            security.validate_outbound_url(inline_url, allow_private=(session.get("role") == "admin"))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=f"AI 路由地址不合法：{exc}") from exc
        payload["baseUrl"] = inline_url
    if body.get("apiKey"):
        payload["apiKey"] = body.get("apiKey")
    for key in ("apiFormat", "apiKeyPlacement", "useProxy"):
        if key in body:
            payload[key] = body.get(key)

    try:
        result = await run_in_threadpool(partial(ai_router.generate, payload, username=session.get("username")))
        return {
            "id": f"chatcmpl-{hash(user_prompt) % 1000000}",
            "object": "chat.completion",
            "created": int(__import__("time").time()),
            "model": body.get("model", "unknown"),
            "choices": [
                {
                    "index": 0,
                    "message": {
                        "role": "assistant",
                        "content": result.get("markdown", "")
                    },
                    "finish_reason": "stop"
                }
            ],
            "usage": {
                "prompt_tokens": len(system_prompt + user_prompt) // 4,
                "completion_tokens": len(result.get("markdown", "")) // 4,
                "total_tokens": (len(system_prompt + user_prompt) + len(result.get("markdown", ""))) // 4
            }
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@router.post("/v1/messages")
async def anthropic_compatible_messages(request: Request, session: dict = Depends(security.require_auth)) -> Dict[str, Any]:
    """Anthropic 兼容的 Messages API"""
    body = await request.json()

    # 提取 model
    model = body.get("model", "claude-sonnet-4-20250514")

    # 提取 system prompt
    system_prompt = body.get("system", "")

    # 提取 messages
    messages = body.get("messages", [])
    if not messages:
        raise HTTPException(status_code=400, detail="messages is required")

    # 构建 user prompt（Anthropic 格式：消息可能是 content 数组）
    user_prompt_parts = []
    for msg in messages:
        role = msg.get("role", "user")
        content = msg.get("content", "")
        if isinstance(content, list):
            # 处理多模态内容（简化处理，只取 text）
            for item in content:
                if isinstance(item, dict) and item.get("type") == "text":
                    user_prompt_parts.append(str(item.get("text", "")))
        else:
            user_prompt_parts.append(str(content))

    user_prompt = "\n".join(user_prompt_parts)

    # 构建 FinVue 格式的 payload
    payload = {
        "systemPrompt": system_prompt,
        "userPrompt": user_prompt,
        "model": model,
    }

    # 检查是否有内联 API Key / Base URL
    inline_url = str(body.get("base_url") or "").strip()
    if inline_url:
        try:
            security.validate_outbound_url(inline_url, allow_private=(session.get("role") == "admin"))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=f"AI 路由地址不合法：{exc}") from exc
        payload["baseUrl"] = inline_url
    if body.get("api_key"):
        payload["apiKey"] = body.get("api_key")
    for key in ("apiFormat", "apiKeyPlacement", "useProxy"):
        if key in body:
            payload[key] = body.get(key)

    if body.get("max_tokens") is not None:
        payload["maxOutputTokens"] = body.get("max_tokens")

    try:
        result = await run_in_threadpool(partial(ai_router.generate, payload, username=session.get("username")))
        markdown = result.get("markdown", "")

        return {
            "id": f"msg_{hash(user_prompt) % 1000000}",
            "type": "message",
            "role": "assistant",
            "content": [
                {
                    "type": "text",
                    "text": markdown
                }
            ],
            "model": model,
            "stop_reason": "end_turn",
            "usage": {
                "input_tokens": len(system_prompt + user_prompt) // 4,
                "output_tokens": len(markdown) // 4
            }
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


# ══════════════ 测试 AI 路由接口 ══════════════

@router.post("/api/test-ai-provider")
async def test_ai_provider(request: Request, session: dict = Depends(security.require_any_permission("admin-api", "live", "ai-chat"))) -> Dict[str, Any]:
    """测试 AI 路由连接"""
    body = await request.json()

    # 提取配置
    base_url = body.get("baseUrl", "").strip()
    api_key = body.get("apiKey", "").strip()
    model = body.get("model", "").strip()
    api_format = body.get("apiFormat", "finvue")
    api_key_placement = body.get("apiKeyPlacement", "header")
    use_proxy = body.get("useProxy", True)

    if not base_url:
        return {"success": False, "error": "请填写上游地址"}
    try:
        security.validate_outbound_url(base_url, allow_private=(session.get("role") == "admin"))
    except ValueError as exc:
        return {"success": False, "error": f"上游地址不合法：{exc}"}
    if api_key == MASKED_API_KEY:
        try:
            api_key = _resolve_saved_provider_api_key(str(body.get("id") or ""), session, base_url=base_url, api_format=api_format)
        except HTTPException as exc:
            return {"success": False, "error": str(exc.detail)}

    if not api_key:
        return {"success": False, "error": "请填写 API Key"}
    if not model:
        return {"success": False, "error": "请填写模型名"}

    # 构造测试请求，与真实生成共用同一套 endpoint 规范化逻辑。
    test_prompt = "你好，请只回复：连接成功"
    provider = {
        **body,
        "baseUrl": base_url,
        "apiKey": api_key,
        "model": model,
        "apiFormat": api_format,
        "apiKeyPlacement": api_key_placement,
    }
    try:
        request_url, payload, headers = ai_router.build_provider_request(
            provider,
            "你是连接测试助手。",
            test_prompt,
            max_tokens=50,
        )
    except Exception as exc:
        return {"success": False, "error": str(exc)}

    if api_key_placement == "body":
        payload["api_key"] = api_key
    else:
        headers["Authorization"] = f"Bearer {api_key}"

    # 发送测试请求
    import requests as req
    proxy = None
    if use_proxy:
        import config
        proxy = config.HTTPS_PROXY or config.HTTP_PROXY
    proxies = {"http": proxy, "https": proxy} if proxy else None

    try:
        request_url = security.validate_outbound_url(request_url, allow_private=(session.get("role") == "admin"))
        response = await run_in_threadpool(
            partial(req.post, request_url, headers=headers, json=payload, timeout=30, proxies=proxies)
        )
        content_type = response.headers.get("content-type", "")
        if "text/html" in content_type:
            return {
                "success": False,
                "error": (
                    f"{response.status_code}: 上游返回 HTML 页面，不是模型 JSON 接口。"
                    f"实际请求地址：{request_url}"
                ),
            }

        if response.status_code >= 400:
            # 尝试解析错误信息（含 OpenRouter 的 error.metadata.raw 嵌套）
            error_msg = ""
            try:
                error_data = response.json()
                err = error_data.get("error")
                if isinstance(err, dict):
                    error_msg = err.get("message") or err.get("code") or ""
                    # OpenRouter 会把上游 provider 的原始错误塞在 metadata.raw 里
                    meta = err.get("metadata")
                    raw = meta.get("raw") if isinstance(meta, dict) else None
                    if raw:
                        try:
                            raw_obj = json.loads(raw) if isinstance(raw, str) else raw
                        except Exception:
                            raw_obj = None
                        if isinstance(raw_obj, dict):
                            detail = raw_obj.get("detail") or raw_obj.get("message") or raw_obj.get("title")
                            provider = meta.get("provider_name")
                            if detail:
                                error_msg = f"{error_msg}｜{provider + '：' if provider else ''}{detail}"
                        elif isinstance(raw, str):
                            error_msg = f"{error_msg}｜{raw[:200]}"
                elif isinstance(err, str):
                    error_msg = err
                else:
                    error_msg = error_data.get("message") or ""
            except Exception:
                pass
            if not error_msg:
                error_msg = response.text[:200]

            hint = ""
            low = f"{error_msg} {response.text[:400]}".lower()
            if response.status_code == 401:
                hint = f"（API Key、鉴权方式或套餐权限可能不正确；实际请求地址：{request_url}）"
            elif response.status_code == 402 or "overdue" in low or "insufficient" in low or "balance" in low or "quota" in low or "欠费" in low:
                hint = "（上游账户欠费或额度不足，请到对应平台充值/提额后再试）"
            elif response.status_code == 403:
                hint = "（API Key 无权限、模型未开通或账户欠费）"
            elif response.status_code == 404:
                hint = f"（请检查上游地址和模型名称；实际请求地址：{request_url}）"
                # 聚合网关（OpenRouter 等）的模型名通常是「作者/模型」。
                if "openrouter.ai" in request_url and "/" not in model:
                    hint += (
                        "。OpenRouter 的模型名必须是「作者/模型」格式，例如 "
                        "anthropic/claude-sonnet-5.6、openai/gpt-6.2-cyber、bytedance-seed/seed-2.1-turbo"
                        "（可在 https://openrouter.ai/models 查询）。"
                        f"当前模型名：{model}"
                    )

            return {"success": False, "error": f"{response.status_code}: {error_msg}{hint}"}

        # 检查是否是 SSE 流式响应
        response_text = response.text
        if response_text.startswith("event:") or "data:" in response_text[:100]:
            # 尝试从 SSE 流式响应中提取内容
            text_content = ""
            for line in response_text.strip().split("\n"):
                if line.startswith("data:"):
                    data_content = line[5:].strip()
                    if data_content and data_content != "[DONE]":
                        try:
                            data = json.loads(data_content)
                            # Anthropic 流式格式
                            if data.get("type") == "content_block_delta":
                                delta = data.get("delta", {})
                                if delta.get("type") == "text_delta":
                                    text_content += delta.get("text", "")
                            elif data.get("type") == "message_delta":
                                # 消息结束
                                pass
                            elif data.get("type") == "message_start":
                                # 消息开始
                                pass
                            # 检查非流式的 Anthropic 响应
                            if isinstance(data.get("content"), list):
                                for block in data["content"]:
                                    if block.get("type") == "text":
                                        text_content += block.get("text", "")
                        except Exception:
                            pass
            if text_content:
                return {"success": True, "message": f"连接成功（流式响应）"}
            return {"success": True, "message": "连接成功，收到流式响应"}

        # 普通 JSON 响应
        try:
            data = response.json()
            # 检查是否有有效内容
            if api_format == "anthropic" or "/v1/messages" in request_url:
                if isinstance(data.get("content"), list) and data["content"]:
                    return {"success": True, "message": "连接成功"}
            elif ai_router.is_openai_protocol_url(request_url, api_format):
                if data.get("choices"):
                    return {"success": True, "message": f"连接成功（{request_url}）"}
            elif data.get("output_text") or data.get("output"):
                return {"success": True, "message": f"连接成功（{request_url}）"}

            # 如果没有匹配到常见格式，但有响应数据，也视为成功
            if data:
                return {"success": True, "message": f"连接成功，收到响应: {str(data)[:100]}"}
        except Exception as exc:
            pass

        return {"success": False, "error": f"响应格式异常: {response.text[:200]}"}

    except req.exceptions.Timeout:
        return {"success": False, "error": "请求超时"}
    except req.exceptions.ConnectionError:
        return {"success": False, "error": "连接失败，请检查网络或代理设置"}
    except Exception as exc:
        return {"success": False, "error": str(exc)}


@router.post("/api/generate")
async def generate(request: Request, session: dict = Depends(security.require_permission("live"))) -> dict:
    body = await request.json()
    # ⚠️ ai_router.generate() 内部是**阻塞**的 requests.post（默认 180s/provider，且会串行 fallback
    # 多个路由，最坏 180+180=360s）。直接在事件循环里调用会把**整个应用**冻住：
    # 实测分析期间 /favicon.ico 的响应从 ~10ms 涨到 15s+，平台的健康检查因此超时并重置连接，
    # 前端只会看到 "Failed to fetch"。交给线程池执行，事件循环保持空闲。
    return await run_in_threadpool(partial(ai_router.generate, body, username=session.get("username")))


@router.post("/api/generate-stream")
async def generate_stream(request: Request, session: dict = Depends(security.require_permission("live"))) -> StreamingResponse:
    body = await request.json()
    # 注意：这里刻意传**同步**生成器。StreamingResponse 会把同步生成器放进线程池迭代，
    # 所以内部的阻塞 requests 不会占用事件循环；若改成 async 生成器，就会退化成阻塞全站。
    return StreamingResponse(
        ai_router.generate_stream_events(body, session.get("username")),
        media_type="application/x-ndjson; charset=utf-8",
    )


@router.post("/api/analysis-persist")
async def persist_analysis(request: Request, session: dict = Depends(security.require_permission("live"))) -> dict:
    body = await request.json()
    return await run_in_threadpool(partial(store.persist_analysis_bundle, body, created_by=str(session.get("username") or "")))


@router.post("/api/export-plugin")
async def export_plugin(request: Request, _: dict = Depends(security.require_permission("export"))) -> dict:
    body = await request.json()
    return {"ok": True, "content": body}


@router.post("/api/export-report-pdf")
async def export_report_pdf(request: Request, _: dict = Depends(security.require_any_permission("live", "export"))) -> StreamingResponse:
    body = await request.json()
    file_name = pdf_export.safe_pdf_filename(str(body.get("fileName") or body.get("filename") or "finvue-report"))
    try:
        data = await run_in_threadpool(pdf_export.render_pdf_bytes, str(body.get("html") or ""))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    headers = {"Content-Disposition": f'attachment; filename="{file_name}.pdf"'}
    if config.has_ceph_config():
        try:
            uploaded = await run_in_threadpool(
                partial(object_storage.upload_bytes, data, file_name=f"{file_name}.pdf", prefix=config.CEPH_KEY_PREFIX, content_type="application/pdf")
            )
            headers["X-FinVue-S3-Key"] = uploaded.get("key", "")
            headers["X-FinVue-S3-Url"] = uploaded.get("url", "")
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"PDF 已生成，但上传 S3 失败：{exc}") from exc
    return StreamingResponse(
        iter([data]),
        media_type="application/pdf",
        headers=headers,
    )


@router.post("/api/extract-pdf")
async def extract_pdf(_: Request, __: dict = Depends(security.require_permission("live"))) -> dict:
    return {"ok": False, "error": "服务端 PDF 文本提取未启用；页面会自动尝试浏览器端读取。若仍失败，请上传 txt/docx。"}
