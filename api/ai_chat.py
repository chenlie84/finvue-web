from __future__ import annotations

import asyncio
import json
import os
import uuid
from typing import Any, Dict, List, Optional

import ai_router
import config
import db
import security
from fastapi import APIRouter, Depends, HTTPException, Request, UploadFile, File
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse

router = APIRouter()


# ══════════════ 主播蒸馏库知识库辅助函数 ══════════════

def _get_anchor_profile_knowledge(anchor_name: str) -> str:
    """获取主播资料库的知识库内容"""
    if not anchor_name:
        return ""
    
    try:
        profile = db.fetch_one(
            "SELECT raw FROM finvue_anchor_profiles WHERE anchor_name = %s ORDER BY updated_at DESC LIMIT 1",
            (anchor_name,)
        )
        if not profile:
            return ""
        
        raw_str = profile.get("raw") or "{}"
        if not raw_str.strip():
            return ""
        
        try:
            raw = json.loads(raw_str)
        except json.JSONDecodeError:
            return f"【主播资料：{anchor_name}】（数据格式错误，无法解析）"
        
        content_parts = []
        
        content_parts.append(f"【主播资料：{anchor_name}】")
        
        # 基本信息
        if raw.get("anchorName"):
            content_parts.append(f"主播名称：{raw['anchorName']}")
        if raw.get("contentSchool"):
            content_parts.append(f"流派标签：{raw['contentSchool']}")
        if raw.get("complianceLevel"):
            content_parts.append(f"合规等级：{raw['complianceLevel']}")
        if raw.get("sixDimensionScore"):
            content_parts.append(f"六维评分：{json.dumps(raw['sixDimensionScore'], ensure_ascii=False)}")
        if raw.get("classifications"):
            classifications = raw['classifications']
            if isinstance(classifications, list):
                content_parts.append(f"画像标签：{', '.join(str(c) for c in classifications[:10])}")
        
        # 分析报告快照（限制内容长度）
        snapshots = raw.get("snapshots", [])
        if snapshots and isinstance(snapshots, list):
            content_parts.append("\n【历史分析报告】")
            for i, snapshot in enumerate(snapshots[:3]):  # 只取最近3份报告，减少长度
                if not isinstance(snapshot, dict):
                    continue
                content_parts.append(f"\n--- 报告 {i+1} ---")
                if snapshot.get("title"):
                    content_parts.append(f"标题：{str(snapshot['title'])[:100]}")
                if snapshot.get("analyzedAt"):
                    content_parts.append(f"分析时间：{str(snapshot['analyzedAt'])}")
                if snapshot.get("summary"):
                    content_parts.append(f"摘要：{str(snapshot['summary'])[:500]}")
                if snapshot.get("markdown"):
                    # 截取报告内容的前1000字符
                    md_content = str(snapshot['markdown'])[:1000]
                    content_parts.append(f"报告内容片段：\n{md_content}")
        
        return "\n".join(content_parts)
    
    except Exception as e:
        print(f"[anchor_profile_knowledge] Error: {e}")
        return f"【主播资料：{anchor_name}】（获取失败：{str(e)}）"


def _get_transcript_knowledge(anchor_name: str) -> str:
    """获取逐字稿库的知识库内容"""
    if not anchor_name:
        return ""
    
    try:
        transcripts = db.fetch_all(
            "SELECT raw FROM finvue_transcripts WHERE anchor_name = %s ORDER BY updated_at DESC LIMIT 5",
            (anchor_name,)
        )
        if not transcripts:
            return ""
        
        content_parts = []
        content_parts.append(f"【逐字稿库：{anchor_name}】")
        content_parts.append(f"共 {len(transcripts)} 份逐字稿记录\n")
        
        for i, t in enumerate(transcripts):
            raw_str = t.get("raw") or "{}"
            if not raw_str.strip():
                continue
            
            try:
                raw = json.loads(raw_str)
            except json.JSONDecodeError:
                content_parts.append(f"\n--- 逐字稿 {i+1} ---（数据格式错误）")
                continue
            
            content_parts.append(f"\n--- 逐字稿 {i+1} ---")
            if raw.get("liveTheme"):
                content_parts.append(f"直播主题：{str(raw['liveTheme'])[:100]}")
            if raw.get("updatedAt"):
                content_parts.append(f"更新时间：{str(raw['updatedAt'])}")
            elif raw.get("analyzedAt"):
                content_parts.append(f"分析时间：{str(raw['analyzedAt'])}")
            if raw.get("sourceFileName"):
                content_parts.append(f"来源文件：{str(raw['sourceFileName'])[:50]}")
            
            # 章节（限制数量）
            chapters = raw.get("chapters", [])
            if chapters and isinstance(chapters, list):
                content_parts.append(f"章节结构（{len(chapters)} 个章节）：")
                for ch in chapters[:5]:  # 只显示前5个章节
                    if isinstance(ch, dict) and ch.get("title"):
                        preview = str(ch.get('preview', ''))[:80]
                        content_parts.append(f"  - {str(ch['title'])[:50]}: {preview}")
            
            # 逐字稿内容（更短的截取）
            transcript_text = raw.get("transcriptText", "")
            if transcript_text:
                content_parts.append(f"逐字稿内容片段：\n{str(transcript_text)[:1500]}")
        
        return "\n".join(content_parts)
    
    except Exception as e:
        print(f"[transcript_knowledge] Error: {e}")
        return f"【逐字稿库：{anchor_name}】（获取失败：{str(e)}）"


def _get_distill_knowledge(anchor_name: str) -> str:
    """获取主播蒸馏库的知识库内容（主播资料 + 逐字稿）"""
    profile_knowledge = _get_anchor_profile_knowledge(anchor_name)
    transcript_knowledge = _get_transcript_knowledge(anchor_name)
    
    if not profile_knowledge and not transcript_knowledge:
        return ""
    
    content_parts = ["【主播蒸馏库知识】"]
    if profile_knowledge:
        content_parts.append(profile_knowledge)
    if transcript_knowledge:
        content_parts.append("\n" + transcript_knowledge)
    
    return "\n".join(content_parts)


def _get_distill_anchor_list() -> List[Dict[str, Any]]:
    """获取主播蒸馏库的主播列表（用于知识库选项）"""
    # 从主播资料库获取主播列表
    profiles = db.fetch_all(
        "SELECT anchor_name, updated_at FROM finvue_anchor_profiles ORDER BY updated_at DESC LIMIT 50"
    )
    
    # 从逐字稿库获取主播列表
    transcripts = db.fetch_all(
        "SELECT anchor_name, COUNT(*) as transcript_count FROM finvue_transcripts GROUP BY anchor_name ORDER BY MAX(updated_at) DESC LIMIT 50"
    )
    
    # 合并去重
    anchor_set = set()
    anchors = []
    
    for p in profiles or []:
        name = p.get("anchor_name")
        if name and name not in anchor_set:
            anchor_set.add(name)
            anchors.append({
                "anchorName": name,
                "hasProfile": True,
                "transcriptCount": 0
            })
    
    # 补充逐字稿数量
    for t in transcripts or []:
        name = t.get("anchor_name")
        count = t.get("transcript_count", 0)
        if name:
            if name in anchor_set:
                # 更新已有主播的逐字稿数量
                for a in anchors:
                    if a["anchorName"] == name:
                        a["transcriptCount"] = count
                        break
            else:
                anchor_set.add(name)
                anchors.append({
                    "anchorName": name,
                    "hasProfile": False,
                    "transcriptCount": count
                })
    
    return anchors


# ══════════════ 会话管理 ══════════════

@router.get("/api/ai-chat/sessions")
async def list_sessions(session: dict = Depends(security.require_permission("ai-chat"))) -> List[Dict[str, Any]]:
    """获取用户的会话列表"""
    username = session.get("username")
    sql = """
        SELECT session_id, title, system_prompt, model, created_at, updated_at
        FROM finvue_ai_chat_sessions
        WHERE created_by = %s AND is_deleted = 0
        ORDER BY updated_at DESC
        LIMIT 50
    """
    return db.fetch_all(sql, (username,))


@router.post("/api/ai-chat/sessions")
async def create_session(request: Request, session: dict = Depends(security.require_permission("ai-chat"))) -> Dict[str, Any]:
    """创建新会话"""
    body = await request.json()
    username = session.get("username")
    session_id = f"chat_{uuid.uuid4().hex[:16]}"
    
    sql = """
        INSERT INTO finvue_ai_chat_sessions (session_id, title, system_prompt, model, created_by)
        VALUES (%s, %s, %s, %s, %s)
    """
    db.execute(sql, (
        session_id,
        body.get("title", "新对话"),
        body.get("systemPrompt", ""),
        body.get("model", ""),
        username
    ))
    
    return {"sessionId": session_id, "title": body.get("title", "新对话")}


@router.put("/api/ai-chat/sessions/{session_id}")
async def update_session(session_id: str, request: Request, session: dict = Depends(security.require_permission("ai-chat"))) -> Dict[str, Any]:
    """更新会话"""
    body = await request.json()
    username = session.get("username")
    
    sql = """
        UPDATE finvue_ai_chat_sessions 
        SET title = %s, system_prompt = %s, model = %s
        WHERE session_id = %s AND created_by = %s AND is_deleted = 0
    """
    db.execute(sql, (
        body.get("title"),
        body.get("systemPrompt"),
        body.get("model"),
        session_id,
        username
    ))
    
    return {"ok": True}


@router.delete("/api/ai-chat/sessions/{session_id}")
async def delete_session(session_id: str, session: dict = Depends(security.require_permission("ai-chat"))) -> Dict[str, Any]:
    """删除会话"""
    username = session.get("username")
    sql = "UPDATE finvue_ai_chat_sessions SET is_deleted = 1 WHERE session_id = %s AND created_by = %s"
    db.execute(sql, (session_id, username))
    return {"ok": True}


# ══════════════ 消息管理 ══════════════

@router.get("/api/ai-chat/messages/{session_id}")
async def get_messages(session_id: str, session: dict = Depends(security.require_permission("ai-chat"))) -> List[Dict[str, Any]]:
    """获取会话消息"""
    username = session.get("username")
    
    # 验证会话属于当前用户
    check_sql = "SELECT session_id FROM finvue_ai_chat_sessions WHERE session_id = %s AND created_by = %s AND is_deleted = 0"
    if not db.fetch_one(check_sql, (session_id, username)):
        raise HTTPException(status_code=404, detail="会话不存在")
    
    sql = """
        SELECT id, role, content, model, tokens, created_at
        FROM finvue_ai_chat_messages
        WHERE session_id = %s
        ORDER BY created_at ASC
    """
    return db.fetch_all(sql, (session_id,))


@router.post("/api/ai-chat/messages")
async def send_message(request: Request, session: dict = Depends(security.require_permission("ai-chat"))) -> Dict[str, Any]:
    """发送消息并获取AI回复"""
    body = await request.json()
    username = session.get("username")
    
    session_id = body.get("sessionId")
    user_message = body.get("message", "").strip()
    
    if not user_message:
        raise HTTPException(status_code=400, detail="消息不能为空")
    
    # 如果没有session_id，创建新会话
    if not session_id:
        session_id = f"chat_{uuid.uuid4().hex[:16]}"
        db.execute("""
            INSERT INTO finvue_ai_chat_sessions (session_id, title, system_prompt, created_by)
            VALUES (%s, %s, %s, %s)
        """, (session_id, "新对话", body.get("systemPrompt", ""), username))
    
    # 验证会话属于当前用户
    check_sql = "SELECT session_id, system_prompt FROM finvue_ai_chat_sessions WHERE session_id = %s AND created_by = %s AND is_deleted = 0"
    chat_session = db.fetch_one(check_sql, (session_id, username))
    if not chat_session:
        raise HTTPException(status_code=404, detail="会话不存在")
    
    # 先检查是否首轮对话及历史上下文（避免插入当前消息后 len(history) 恒 >= 1）
    prior_history_sql = """
        SELECT role, content FROM finvue_ai_chat_messages
        WHERE session_id = %s
        ORDER BY created_at ASC
    """
    history = db.fetch_all(prior_history_sql, (session_id,))
    is_first_turn = len(history) == 0

    # 保存用户消息
    db.execute("""
        INSERT INTO finvue_ai_chat_messages (session_id, role, content)
        VALUES (%s, 'user', %s)
    """, (session_id, user_message))
    
    # 构建系统提示词
    system_prompt = body.get("systemPrompt") or chat_session.get("system_prompt") or ""
    
    # 如果有知识库内容，附加到系统提示词
    knowledge_context = ""
    kb_id = body.get("knowledgeBaseId")
    if kb_id:
        # 检查是否是主播蒸馏库的特殊 ID
        if kb_id.startswith("distill:"):
            anchor_name = kb_id.replace("distill:", "")
            knowledge_context = _get_distill_knowledge(anchor_name)
        elif kb_id.startswith("anchor:"):
            anchor_name = kb_id.replace("anchor:", "")
            knowledge_context = _get_anchor_profile_knowledge(anchor_name)
        elif kb_id.startswith("transcript:"):
            anchor_name = kb_id.replace("transcript:", "")
            knowledge_context = _get_transcript_knowledge(anchor_name)
        else:
            # 普通知识库
            kb_sql = "SELECT content FROM finvue_ai_knowledge_base WHERE id = %s AND created_by = %s AND status = 'ready'"
            kb = db.fetch_one(kb_sql, (kb_id, username))
            if kb and kb.get("content"):
                knowledge_context = f"\n\n【知识库内容】\n{kb['content']}\n"
    
    # 调用AI生成回复
    try:
        payload = {
            "systemPrompt": system_prompt + knowledge_context,
            "userPrompt": user_message,
            "model": body.get("model", ""),
        }
        
        # 添加历史消息作为上下文
        if history:
            context_parts = []
            for msg in history[-10:]:  # 保留最近10条消息
                role = msg.get("role", "user")
                content = msg.get("content", "")
                context_parts.append(f"{role}: {content}")
            payload["userPrompt"] = f"【对话历史】\n" + "\n".join(context_parts) + f"\n\n【当前问题】\n{user_message}"
        
        result = await asyncio.to_thread(ai_router.generate, payload, username=username)
        ai_response = result.get("markdown", "")
        
    except Exception as e:
        ai_response = f"抱歉，发生错误：{str(e)}"
    
    # 保存AI回复
    db.execute("""
        INSERT INTO finvue_ai_chat_messages (session_id, role, content, model)
        VALUES (%s, 'assistant', %s, %s)
    """, (session_id, ai_response, body.get("model", "")))
    
    # 更新会话标题（仅首轮消息）
    if is_first_turn:
        title = user_message[:30] + ("..." if len(user_message) > 30 else "")
        db.execute("UPDATE finvue_ai_chat_sessions SET title = %s WHERE session_id = %s", (title, session_id))
    
    # 更新会话时间
    db.execute("UPDATE finvue_ai_chat_sessions SET updated_at = NOW() WHERE session_id = %s", (session_id,))
    
    return {
        "sessionId": session_id,
        "message": ai_response,
        "history": history + [{"role": "user", "content": user_message}, {"role": "assistant", "content": ai_response}]
    }


@router.post("/api/ai-chat/messages/stream")
async def stream_message(request: Request, session: dict = Depends(security.require_permission("ai-chat"))) -> StreamingResponse:
    """流式发送消息"""
    body = await request.json()
    username = session.get("username")
    
    session_id = body.get("sessionId")
    user_message = body.get("message", "").strip()
    
    if not user_message:
        raise HTTPException(status_code=400, detail="消息不能为空")
    
    # 如果没有session_id，创建新会话
    if not session_id:
        session_id = f"chat_{uuid.uuid4().hex[:16]}"
        db.execute("""
            INSERT INTO finvue_ai_chat_sessions (session_id, title, system_prompt, created_by)
            VALUES (%s, %s, %s, %s)
        """, (session_id, "新对话", body.get("systemPrompt", ""), username))

    # 验证会话属于当前用户（防止 IDOR 篡改他人会话）
    chat_session = db.fetch_one(
        "SELECT session_id, system_prompt FROM finvue_ai_chat_sessions WHERE session_id = %s AND created_by = %s AND is_deleted = 0",
        (session_id, username),
    )
    if not chat_session:
        raise HTTPException(status_code=404, detail="会话不存在")

    history = db.fetch_all(
        """
        SELECT role, content FROM finvue_ai_chat_messages
        WHERE session_id = %s
        ORDER BY created_at ASC
        """,
        (session_id,),
    )
    is_first_turn = len(history) == 0

    # 保存用户消息
    db.execute("""
        INSERT INTO finvue_ai_chat_messages (session_id, role, content)
        VALUES (%s, 'user', %s)
    """, (session_id, user_message))
    
    # 构建提示词
    system_prompt = body.get("systemPrompt") or chat_session.get("system_prompt") or ""
    knowledge_context = ""
    kb_id = body.get("knowledgeBaseId")
    if kb_id:
        # 检查是否是主播蒸馏库的特殊 ID
        if kb_id.startswith("distill:"):
            anchor_name = kb_id.replace("distill:", "")
            knowledge_context = _get_distill_knowledge(anchor_name)
        elif kb_id.startswith("anchor:"):
            anchor_name = kb_id.replace("anchor:", "")
            knowledge_context = _get_anchor_profile_knowledge(anchor_name)
        elif kb_id.startswith("transcript:"):
            anchor_name = kb_id.replace("transcript:", "")
            knowledge_context = _get_transcript_knowledge(anchor_name)
        else:
            # 普通知识库
            kb_sql = "SELECT content FROM finvue_ai_knowledge_base WHERE id = %s AND created_by = %s AND status = 'ready'"
            kb = db.fetch_one(kb_sql, (kb_id, username))
            if kb and kb.get("content"):
                knowledge_context = f"\n\n【知识库内容】\n{kb['content']}\n"

    prompt_text = user_message
    if history:
        context_parts = [f"{msg.get('role', 'user')}: {msg.get('content', '')}" for msg in history[-10:]]
        prompt_text = "【对话历史】\n" + "\n".join(context_parts) + f"\n\n【当前问题】\n{user_message}"
    
    def events():
        full_response_parts: list[str] = []
        try:
            payload = {
                "systemPrompt": system_prompt + knowledge_context,
                "userPrompt": prompt_text,
                "model": body.get("model", ""),
            }
            for raw_line in ai_router.generate_stream_events(payload, username=username):
                try:
                    evt = json.loads(raw_line)
                except Exception:
                    continue
                etype = evt.get("type")
                if etype == "chunk":
                    chunk = str(evt.get("content") or evt.get("delta") or "")
                    if chunk:
                        full_response_parts.append(chunk)
                        yield f"data: {json.dumps({'type': 'chunk', 'content': chunk}, ensure_ascii=False)}\n\n"
                elif etype == "error":
                    yield f"data: {json.dumps({'type': 'error', 'message': evt.get('error') or '生成失败'}, ensure_ascii=False)}\n\n"
                    return

            full_response = "".join(full_response_parts)
            # 保存AI回复
            db.execute("""
                INSERT INTO finvue_ai_chat_messages (session_id, role, content, model)
                VALUES (%s, 'assistant', %s, %s)
            """, (session_id, full_response, body.get("model", "")))

            # 更新会话标题（仅首轮消息）
            if is_first_turn:
                title = user_message[:30] + ("..." if len(user_message) > 30 else "")
                db.execute("UPDATE finvue_ai_chat_sessions SET title = %s WHERE session_id = %s", (title, session_id))
            db.execute("UPDATE finvue_ai_chat_sessions SET updated_at = NOW() WHERE session_id = %s", (session_id,))

            yield f"data: {json.dumps({'type': 'done', 'sessionId': session_id}, ensure_ascii=False)}\n\n"
            
        except Exception as e:
            error_msg = str(e)
            yield f"data: {json.dumps({'type': 'error', 'message': error_msg}, ensure_ascii=False)}\n\n"
    
    return StreamingResponse(events(), media_type="text/event-stream; charset=utf-8", headers={"Cache-Control": "no-cache"})


# ══════════════ 提示词模板管理 ══════════════

@router.get("/api/ai-chat/prompts")
async def list_prompts(session: dict = Depends(security.require_permission("ai-chat"))) -> List[Dict[str, Any]]:
    """获取提示词模板列表"""
    username = session.get("username")
    sql = """
        SELECT id, name, description, content, category, is_system, is_default
        FROM finvue_ai_prompt_templates
        WHERE created_by = %s OR is_system = 1
        ORDER BY is_system DESC, is_default DESC, created_at DESC
    """
    return db.fetch_all(sql, (username,))


@router.post("/api/ai-chat/prompts")
async def create_prompt(request: Request, session: dict = Depends(security.require_permission("ai-chat"))) -> Dict[str, Any]:
    """创建提示词模板"""
    body = await request.json()
    username = session.get("username")
    
    sql = """
        INSERT INTO finvue_ai_prompt_templates (name, description, content, category, is_system, created_by)
        VALUES (%s, %s, %s, %s, 0, %s)
    """
    result = db.execute(sql, (
        body.get("name"),
        body.get("description", ""),
        body.get("content", ""),
        body.get("category", "general"),
        username
    ))
    
    return {"id": result, "name": body.get("name")}


@router.put("/api/ai-chat/prompts/{prompt_id}")
async def update_prompt(prompt_id: int, request: Request, session: dict = Depends(security.require_permission("ai-chat"))) -> Dict[str, Any]:
    """更新提示词模板"""
    body = await request.json()
    username = session.get("username")
    
    sql = """
        UPDATE finvue_ai_prompt_templates 
        SET name = %s, description = %s, content = %s, category = %s
        WHERE id = %s AND created_by = %s
    """
    db.execute(sql, (
        body.get("name"),
        body.get("description", ""),
        body.get("content", ""),
        body.get("category", "general"),
        prompt_id,
        username
    ))
    
    return {"ok": True}


@router.delete("/api/ai-chat/prompts/{prompt_id}")
async def delete_prompt(prompt_id: int, session: dict = Depends(security.require_permission("ai-chat"))) -> Dict[str, Any]:
    """删除提示词模板"""
    username = session.get("username")
    sql = "DELETE FROM finvue_ai_prompt_templates WHERE id = %s AND created_by = %s AND is_system = 0"
    db.execute(sql, (prompt_id, username))
    return {"ok": True}


# ══════════════ 知识库管理 ══════════════

@router.get("/api/ai-chat/knowledge")
async def list_knowledge(session: dict = Depends(security.require_permission("ai-chat"))) -> List[Dict[str, Any]]:
    """获取知识库列表（包括普通知识库和主播蒸馏库）"""
    username = session.get("username")
    
    # 1. 普通知识库
    sql = """
        SELECT id, name, description, file_name, file_type, file_size, status, created_at
        FROM finvue_ai_knowledge_base
        WHERE created_by = %s
        ORDER BY created_at DESC
    """
    kb_list = db.fetch_all(sql, (username,))
    
    # 2. 主播蒸馏库（作为虚拟知识库）
    distill_anchors = _get_distill_anchor_list()
    for anchor in distill_anchors:
        kb_list.append({
            "id": f"distill:{anchor['anchorName']}",
            "name": f"主播蒸馏：{anchor['anchorName']}",
            "description": f"主播资料 + {anchor['transcriptCount']}份逐字稿",
            "file_name": None,
            "file_type": "distill",
            "file_size": None,
            "status": "ready",
            "created_at": None,
            "is_distill": True,
            "has_profile": anchor.get("hasProfile", False),
            "transcript_count": anchor.get("transcriptCount", 0)
        })
    
    return kb_list


@router.post("/api/ai-chat/knowledge")
async def upload_knowledge(
    request: Request,
    file: UploadFile = File(...),
    session: dict = Depends(security.require_permission("ai-chat"))
) -> Dict[str, Any]:
    """上传知识库文件"""
    username = session.get("username")
    
    # 读取文件内容并限制体积
    content = await file.read()
    file_size = len(content)
    if file_size > config.MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail=f"文件超过限制：{config.MAX_UPLOAD_BYTES} bytes")
    filename = file.filename or "knowledge.txt"
    file_type = filename.split(".")[-1].lower() if "." in filename else ""
    
    # 尝试提取文本内容
    text_content = ""
    try:
        if file_type in ["txt", "md", "markdown"]:
            text_content = content.decode("utf-8")
        elif file_type == "json":
            text_content = content.decode("utf-8")
        else:
            # 其他类型只存储基本信息
            text_content = f"[{file_type.upper()} 文件，大小 {file_size} bytes]"
    except:
        text_content = f"[文件，大小 {file_size} bytes]"
    
    # 截取前10000字符作为摘要
    content_summary = text_content[:10000] if len(text_content) > 10000 else text_content
    
    sql = """
        INSERT INTO finvue_ai_knowledge_base (name, description, file_name, file_type, file_size, content, status, created_by)
        VALUES (%s, %s, %s, %s, %s, %s, 'ready', %s)
    """
    with db.cursor() as cur:
        cur.execute(
            sql,
            (
                filename,
                "",
                filename,
                file_type,
                file_size,
                content_summary,
                username,
            ),
        )
        inserted_id = cur.lastrowid

    return {"id": inserted_id, "name": filename, "status": "ready"}


@router.delete("/api/ai-chat/knowledge/{knowledge_id}")
async def delete_knowledge(knowledge_id: int, session: dict = Depends(security.require_permission("ai-chat"))) -> Dict[str, Any]:
    """删除知识库"""
    username = session.get("username")
    sql = "DELETE FROM finvue_ai_knowledge_base WHERE id = %s AND created_by = %s"
    db.execute(sql, (knowledge_id, username))
    return {"ok": True}


@router.get("/api/ai-chat/knowledge/{knowledge_id}/content")
async def get_knowledge_content(knowledge_id: int, session: dict = Depends(security.require_permission("ai-chat"))) -> Dict[str, Any]:
    """获取知识库详细内容"""
    username = session.get("username")
    sql = "SELECT id, name, content, file_name FROM finvue_ai_knowledge_base WHERE id = %s AND created_by = %s"
    kb = db.fetch_one(sql, (knowledge_id, username))
    
    if not kb:
        raise HTTPException(status_code=404, detail="知识库不存在")
    
    return {"id": kb["id"], "name": kb["name"], "content": kb["content"]}


# ══════════════ 系统提示词 ══════════════

@router.get("/api/ai-chat/system-prompts")
async def get_system_prompts(_: dict = Depends(security.require_permission("ai-chat"))) -> List[Dict[str, Any]]:
    """获取系统预置提示词（无需登录）"""
    sql = """
        SELECT id, name, description, content, category
        FROM finvue_ai_prompt_templates
        WHERE is_system = 1
        ORDER BY category, name
    """
    return db.fetch_all(sql, ())


# ══════════════ 兼容 OpenAI Chat API ══════════════

@router.post("/api/ai-chat/chat")
async def chat_completion(request: Request, session: dict = Depends(security.require_permission("ai-chat"))) -> Dict[str, Any]:
    """OpenAI 兼容的 Chat API"""
    body = await request.json()
    username = session.get("username")
    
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
    
    # 构建用户消息
    user_prompt = "\n".join(str(msg.get("content", "")) for msg in filtered_messages if msg.get("role") == "user")
    
    # 调用AI
    try:
        payload = {
            "systemPrompt": system_prompt,
            "userPrompt": user_prompt,
            "model": body.get("model", ""),
        }
        result = await asyncio.to_thread(ai_router.generate, payload, username=username)
        ai_response = result.get("markdown", "")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    
    return {
        "id": f"chatcmpl-{uuid.uuid4().hex[:12]}",
        "object": "chat.completion",
        "created": int(__import__("time").time()),
        "model": body.get("model", "gpt-3.5-turbo"),
        "choices": [
            {
                "index": 0,
                "message": {
                    "role": "assistant",
                    "content": ai_response
                },
                "finish_reason": "stop"
            }
        ],
        "usage": {
            "prompt_tokens": len(system_prompt + user_prompt) // 4,
            "completion_tokens": len(ai_response) // 4,
            "total_tokens": (len(system_prompt + user_prompt) + len(ai_response)) // 4
        }
    }
