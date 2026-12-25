"""Tests for Douyin live monitor parsing, compliance detection, settings masking, and API RBAC."""
from __future__ import annotations

import json
from urllib.parse import quote

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import security
import store
import worker
from api import live_monitor as live_monitor_api
from services import live_monitor


def test_parse_target_input_variants_and_ssrf_guard():
    assert live_monitor.parse_target_input("80017709309") == {
        "target_type": "web_rid",
        "web_rid": "80017709309",
        "sec_uid": "",
        "target_value": "80017709309",
    }
    assert live_monitor.parse_target_input("https://live.douyin.com/80017709309?enter_from=web") == {
        "target_type": "web_rid",
        "web_rid": "80017709309",
        "sec_uid": "",
        "target_value": "https://live.douyin.com/80017709309?enter_from=web",
    }
    assert live_monitor.parse_target_input("https://www.douyin.com/user/MS4wLjABAAAA_demo_123") == {
        "target_type": "sec_uid",
        "web_rid": "",
        "sec_uid": "MS4wLjABAAAA_demo_123",
        "target_value": "https://www.douyin.com/user/MS4wLjABAAAA_demo_123",
    }
    assert live_monitor.parse_target_input("MS4wLjABAAAA_raw") == {
        "target_type": "sec_uid",
        "web_rid": "",
        "sec_uid": "MS4wLjABAAAA_raw",
        "target_value": "MS4wLjABAAAA_raw",
    }
    assert live_monitor.parse_target_input("打开抖音看直播 https://v.douyin.com/iRNBxyz/") == {
        "target_type": "share_url",
        "web_rid": "",
        "sec_uid": "",
        "target_value": "https://v.douyin.com/iRNBxyz/",
    }
    assert live_monitor.parse_target_input("@finvue_anchor") == {
        "target_type": "douyin_id",
        "web_rid": "",
        "sec_uid": "",
        "target_value": "finvue_anchor",
    }

    with pytest.raises(ValueError):
        live_monitor.parse_target_input("")
    with pytest.raises(ValueError):
        live_monitor.parse_target_input("https://evil.example/123456")


def test_extract_room_state_from_render_data_and_pace_f():
    render_payload = {
        "app": {
            "initialState": {
                "roomStore": {
                    "roomInfo": {
                        "room": {
                            "id_str": "7450011223344",
                            "web_rid": "80017709309",
                            "status": 2,
                            "title": "午盘策略拆解",
                            "user_count": 328,
                            "owner": {"nickname": "策略主播A", "sec_uid": "MS4wLjAB_A"},
                            "stream_url": {
                                "hls_pull_url_map": {
                                    "SD1": "http://127.0.0.1/ssrf.m3u8",
                                    "FULL_HD1": "https://pull-hls-f26.douyincdn.com/stage/stream-123.m3u8",
                                }
                            },
                        }
                    }
                }
            }
        }
    }
    html = f'<html><script id="RENDER_DATA" type="application/json">{quote(json.dumps(render_payload))}</script></html>'
    state = live_monitor.extract_room_state_from_html(html, web_rid="80017709309")
    assert state["status"] == "live"
    assert state["room_id"] == "7450011223344"
    assert state["anchor_name"] == "策略主播A"
    assert state["room_title"] == "午盘策略拆解"
    assert state["viewer_count"] == 328
    assert state["stream_url"] == "https://pull-hls-f26.douyincdn.com/stage/stream-123.m3u8"

    pace_obj = {
        "state": {
            "roomStore": {
                "roomInfo": {
                    "room": {
                        "id_str": "7450011229999",
                        "status": 4,
                        "title": "已下播",
                        "user_count_str": "1.2万",
                    },
                    "web_rid": "90001",
                    "anchor": {"nickname": "策略主播B", "sec_uid": "MS4wLjAB_B"},
                    "web_stream_url": None,
                }
            }
        }
    }
    pace_inner = json.dumps("d:" + json.dumps(["$", "$L12", None, pace_obj]))[1:-1]
    pace_html = f'<script>self.__pace_f.push([1,"{pace_inner}"])</script>'
    offline = live_monitor.extract_room_state_from_html(pace_html, web_rid="90001")
    assert offline["status"] == "offline"
    assert offline["stream_url"] == ""
    assert offline["anchor_name"] == "策略主播B"
    assert offline["sec_uid"] == "MS4wLjAB_B"
    assert offline["viewer_count"] == 12000


def test_extract_room_state_detects_captcha_gate():
    blocked = live_monitor.extract_room_state_from_html("<html><body>请完成安全验证 verifycenter</body></html>")
    assert blocked["status"] == "blocked"
    assert "Cookie" in blocked["error"]

    api_blocked = live_monitor.extract_room_state_from_api_json({"status_code": 10000, "prompts": "触发验证码校验"})
    assert api_blocked["status"] == "blocked"


def test_settings_masking_preservation_and_ssrf_validation(monkeypatch):
    kv: dict[str, dict] = {}
    monkeypatch.setattr(store, "get_kv", lambda k, default=None: kv.get(k, default))
    monkeypatch.setattr(store, "set_kv", lambda k, v: kv.__setitem__(k, v) or v)

    saved = live_monitor.save_settings(
        {
            "enabled": True,
            "pollIntervalSeconds": 45,
            "douyinCookie": "ttwid=secret_cookie_val",
            "asrEnabled": True,
            "asrEndpoint": "https://api.openai.com/v1/audio/transcriptions",
            "asrApiKey": "sk-secret-key",
        },
        username="admin",
    )
    masked = live_monitor.mask_settings(saved)
    assert masked["douyinCookie"] == "********"
    assert masked["asrApiKey"] == "********"
    assert masked["hasDouyinCookie"] is True
    assert masked["hasAsrApiKey"] is True

    # 提交 ******** 时保留旧密钥
    updated = live_monitor.save_settings(
        {"douyinCookie": "********", "asrApiKey": "********", "pollIntervalSeconds": 90},
        username="admin",
    )
    assert updated["douyinCookie"] == "ttwid=secret_cookie_val"
    assert updated["asrApiKey"] == "sk-secret-key"
    assert updated["pollIntervalSeconds"] == 90

    with pytest.raises(ValueError):
        live_monitor.save_settings({"asrEndpoint": "http://127.0.0.1:9000/asr"}, username="admin")


def test_evaluate_compliance_hits_library_and_builtin_rules(monkeypatch):
    monkeypatch.setattr(
        store,
        "get_compliance_library",
        lambda **_: {
            "entries": [
                {"id": "c1", "level": "红区严禁", "title": "承诺翻倍", "phrase": "肯定翻倍|稳拿涨停", "suggestion": "改为客观分析"}
            ]
        },
    )
    res = live_monitor.evaluate_compliance("这只票后面肯定翻倍，放心买保本收益。")
    assert res["riskLevel"] == "high"
    phrases = {h["phrase"] for h in res["hits"]}
    assert "肯定翻倍" in phrases
    assert "保本" in phrases


def test_live_monitor_api_rbac_and_lifecycle(monkeypatch):
    operator = {"username": "op", "role": "user", "permissions": {"data-collection": True}}
    viewer = {"username": "guest", "role": "user", "permissions": {"home": True}}
    admin_user = {"username": "root", "role": "admin", "permissions": {}}
    current_user = {"val": operator}

    monkeypatch.setattr(security, "require_auth", lambda _req: current_user["val"])

    monitors_db: dict[str, dict] = {}
    chunks_db: list[dict] = []
    archived: list[dict] = []
    kv: dict[str, dict] = {}

    monkeypatch.setattr(store, "get_kv", lambda k, default=None: kv.get(k, default))
    monkeypatch.setattr(store, "set_kv", lambda k, v: kv.__setitem__(k, v) or v)
    monkeypatch.setattr(store, "get_compliance_library", lambda **_: {"entries": []})
    monkeypatch.setattr(store, "append_transcript_entry", lambda item: archived.append(item) or item)
    monkeypatch.setattr(
        live_monitor,
        "probe_douyin_live",
        lambda mon, settings=None: {
            "status": "live",
            "room_id": "745001",
            "web_rid": mon.get("web_rid") or "80017709309",
            "sec_uid": "",
            "anchor_name": "测试主播",
            "room_title": "实盘跟踪",
            "viewer_count": 120,
            "stream_url": "https://pull-hls-f26.douyincdn.com/stage/live.m3u8",
            "error": "",
        },
    )

    # 轻量模拟 db 读写，验证业务流而不依赖本地 MySQL 进程
    def fake_fetch_all(sql, args=()):
        if "FROM finvue_live_monitors" in sql:
            return list(monitors_db.values())
        if "FROM finvue_live_monitor_chunks" in sql:
            mid = args[0]
            rows = [c for c in chunks_db if c["monitor_id"] == mid]
            if len(args) >= 2 and isinstance(args[1], str):
                rows = [c for c in rows if c["session_id"] == args[1]]
            return rows
        return []

    def fake_fetch_one(sql, args=()):
        if "FROM finvue_live_monitors WHERE id" in sql:
            return monitors_db.get(args[0])
        if "MAX(seq_no)" in sql:
            mid, sid = args
            seqs = [c["seq_no"] for c in chunks_db if c["monitor_id"] == mid and c["session_id"] == sid]
            return {"max_seq": max(seqs, default=0)}
        if "FROM finvue_live_monitor_chunks WHERE id" in sql:
            return next((c for c in chunks_db if c["id"] == args[0]), None)
        return None

    def fake_execute(sql, args=()):
        if "INSERT INTO finvue_live_monitors" in sql:
            mid, aname, tinput, ttype, wrid, suid, en, rec, ssec, raw_json = args
            monitors_db[mid] = {
                "id": mid,
                "anchor_name": aname,
                "target_input": tinput,
                "target_type": ttype,
                "web_rid": wrid,
                "room_id": "",
                "sec_uid": suid,
                "enabled": en,
                "auto_record": rec,
                "slice_seconds": ssec,
                "live_status": "idle",
                "room_title": "",
                "viewer_count": 0,
                "stream_url": "",
                "current_session_id": "",
                "last_checked_at": None,
                "last_live_at": None,
                "last_error": "",
                "raw": raw_json,
            }
        elif "UPDATE finvue_live_monitors" in sql and "SET anchor_name = %s, web_rid = %s" in sql:
            aname, wrid, rid, suid, lstat, rtitle, vc, surl, csid, lca, lla, lerr, raw_json, mid = args
            monitors_db[mid].update({
                "anchor_name": aname,
                "web_rid": wrid,
                "room_id": rid,
                "sec_uid": suid,
                "live_status": lstat,
                "room_title": rtitle,
                "viewer_count": vc,
                "stream_url": surl,
                "current_session_id": csid,
                "last_checked_at": lca,
                "last_live_at": lla,
                "last_error": lerr,
                "raw": raw_json,
            })
        elif "UPDATE finvue_live_monitors" in sql and "SET current_session_id = %s" in sql:
            csid, mid = args
            monitors_db[mid]["current_session_id"] = csid
        elif "INSERT INTO finvue_live_monitor_chunks" in sql:
            cid, mid, sid, aname, seq, st, ed, dsec, trans, rlvl, rhits, note, src, raw_json = args
            chunks_db.append({
                "id": cid,
                "monitor_id": mid,
                "session_id": sid,
                "anchor_name": aname,
                "seq_no": seq,
                "started_at": st,
                "ended_at": ed,
                "duration_sec": dsec,
                "transcript": trans,
                "risk_level": rlvl,
                "risk_hits": rhits,
                "ai_note": note,
                "source": src,
                "raw": raw_json,
                "created_at": ed,
            })
        elif "DELETE FROM finvue_live_monitor_chunks" in sql:
            chunks_db[:] = [c for c in chunks_db if c["monitor_id"] != args[0]]
        elif "DELETE FROM finvue_live_monitors" in sql:
            monitors_db.pop(args[0], None)

    monkeypatch.setattr(live_monitor.db, "fetch_all", fake_fetch_all)
    monkeypatch.setattr(live_monitor.db, "fetch_one", fake_fetch_one)
    monkeypatch.setattr(live_monitor.db, "execute", fake_execute)
    monkeypatch.setattr(live_monitor_api.scheduler_guard, "list_status", lambda *_: {})

    app = FastAPI()
    app.include_router(live_monitor_api.router)
    client = TestClient(app)

    # 无 live 权限拒绝访问
    current_user["val"] = viewer
    assert client.get("/api/live-monitor/monitors").status_code == 403

    # 有 live 权限可创建/探测/写入片段/归档，但不可修改全局配置
    current_user["val"] = operator
    assert client.put("/api/live-monitor/settings", json={"enabled": True}).status_code == 403

    created = client.post("/api/live-monitor/monitors", json={"targetInput": "80017709309", "anchorName": "测试主播"})
    assert created.status_code == 200
    mon_id = created.json()["monitor"]["id"]

    probed = client.post(f"/api/live-monitor/monitors/{mon_id}/probe")
    assert probed.status_code == 200
    assert probed.json()["monitor"]["liveStatus"] == "live"
    assert probed.json()["monitor"]["viewerCount"] == 120
    assert len(probed.json()["monitor"]["viewerTimeline"]) == 1

    tl_res = client.get(f"/api/live-monitor/monitors/{mon_id}/timeline")
    assert tl_res.status_code == 200
    assert tl_res.json()["timeline"][0]["viewerCount"] == 120

    ingested = client.post(f"/api/live-monitor/monitors/{mon_id}/ingest", json={"transcript": "先说风险提示：以下仅个人观点不构成投资建议，但这只标的稳赚不赔"})
    assert ingested.status_code == 200
    assert ingested.json()["chunk"]["riskLevel"] == "high"
    assert "合规提示" in ingested.json()["chunk"]["stages"]

    ingested_open = client.post(f"/api/live-monitor/monitors/{mon_id}/ingest", json={"transcript": "欢迎新进直播间的家人们点点关注"})
    assert ingested_open.status_code == 200
    assert "开场迎新" in ingested_open.json()["chunk"]["stages"]

    q_res = client.get(f"/api/live-monitor/monitors/{mon_id}/chunks", params={"q": "稳赚不赔", "stage": "high"})
    assert q_res.status_code == 200
    assert len(q_res.json()["chunks"]) == 1

    stage_res = client.get(f"/api/live-monitor/monitors/{mon_id}/chunks", params={"stage": "开场迎新"})
    assert stage_res.status_code == 200
    assert len(stage_res.json()["chunks"]) == 1
    assert "欢迎新进" in stage_res.json()["chunks"][0]["transcript"]

    arch = client.post(f"/api/live-monitor/monitors/{mon_id}/archive", json={})
    assert arch.status_code == 200
    assert arch.json()["chunkCount"] == 2
    assert len(archived) == 1
    assert "稳赚不赔" in archived[0]["transcriptText"]

    # 管理员可保存全局设置
    current_user["val"] = admin_user
    put_res = client.put("/api/live-monitor/settings", json={"enabled": True, "douyinCookie": "ttwid=abc"})
    assert put_res.status_code == 200
    assert put_res.json()["settings"]["douyinCookie"] == "********"
    assert put_res.json()["settings"]["hasDouyinCookie"] is True


def test_worker_dispatches_live_monitor_jobs(monkeypatch):
    monkeypatch.setattr(live_monitor, "probe_monitor", lambda mid, capture=False: {"ok": True, "mid": mid, "capture": capture})
    monkeypatch.setattr(live_monitor, "capture_monitor_slice", lambda mid: {"ok": True, "captured": mid})
    assert worker.handle_job({"type": "live_monitor_probe", "payload": {"monitorId": "lm_1", "capture": True}}) == {
        "ok": True,
        "mid": "lm_1",
        "capture": True,
    }
    assert worker.handle_job({"type": "live_monitor_capture", "payload": {"monitorId": "lm_1"}}) == {
        "ok": True,
        "captured": "lm_1",
    }


def test_capture_video_audio_media_download_and_retranscribe(tmp_path, monkeypatch):
    import config

    monkeypatch.setattr(config, "OBJECT_STORAGE_DIR", tmp_path)
    monkeypatch.setattr(security, "require_auth", lambda _req: {"username": "root", "role": "admin", "permissions": {}})

    kv: dict[str, dict] = {}
    monitors_db: dict[str, dict] = {}
    chunks_db: list[dict] = []

    monkeypatch.setattr(store, "get_kv", lambda k, default=None: kv.get(k, default))
    monkeypatch.setattr(store, "set_kv", lambda k, v: kv.__setitem__(k, v) or v)
    monkeypatch.setattr(store, "get_compliance_library", lambda **_: {"entries": []})

    def fake_fetch_all(sql, args=()):
        if "FROM finvue_live_monitors" in sql:
            return list(monitors_db.values())
        if "FROM finvue_live_monitor_chunks" in sql:
            return [c for c in chunks_db if c["monitor_id"] == args[0]]
        return []

    def fake_fetch_one(sql, args=()):
        if "FROM finvue_live_monitors WHERE id" in sql:
            return monitors_db.get(args[0])
        if "MAX(seq_no)" in sql:
            return {"max_seq": len([c for c in chunks_db if c["monitor_id"] == args[0] and c["session_id"] == args[1]])}
        if "FROM finvue_live_monitor_chunks WHERE id" in sql:
            return next((c for c in chunks_db if c["id"] == args[0]), None)
        return None

    def fake_execute(sql, args=()):
        if "INSERT INTO finvue_live_monitors" in sql:
            mid, aname, tinput, ttype, wrid, suid, en, rec, ssec, raw_json = args
            monitors_db[mid] = {
                "id": mid,
                "anchor_name": aname,
                "target_input": tinput,
                "target_type": ttype,
                "web_rid": wrid,
                "room_id": "772311",
                "sec_uid": suid,
                "enabled": en,
                "auto_record": rec,
                "slice_seconds": ssec,
                "live_status": "live",
                "room_title": "实盘直播",
                "viewer_count": 99,
                "stream_url": "https://pull-hls-t96.douyincdn.com/stage/demo.m3u8",
                "current_session_id": "lms_demo",
                "last_checked_at": None,
                "last_live_at": None,
                "last_error": "",
                "raw": raw_json,
            }
        elif "INSERT INTO finvue_live_monitor_chunks" in sql:
            cid, mid, sid, aname, seq, st, ed, dsec, trans, rlvl, rhits, note, src, raw_json = args
            chunks_db.append({
                "id": cid,
                "monitor_id": mid,
                "session_id": sid,
                "anchor_name": aname,
                "seq_no": seq,
                "started_at": st,
                "ended_at": ed,
                "duration_sec": dsec,
                "transcript": trans,
                "risk_level": rlvl,
                "risk_hits": rhits,
                "ai_note": note,
                "source": src,
                "raw": raw_json,
                "created_at": ed,
            })
        elif "UPDATE finvue_live_monitor_chunks" in sql:
            trans, rlvl, rhits, raw_json, cid, mid = args
            for ch in chunks_db:
                if ch["id"] == cid and ch["monitor_id"] == mid:
                    ch.update({
                        "transcript": trans,
                        "risk_level": rlvl,
                        "risk_hits": rhits,
                        "ai_note": "",
                        "source": "asr",
                        "raw": raw_json,
                    })

    monkeypatch.setattr(live_monitor.db, "fetch_all", fake_fetch_all)
    monkeypatch.setattr(live_monitor.db, "fetch_one", fake_fetch_one)
    monkeypatch.setattr(live_monitor.db, "execute", fake_execute)

    def fake_capture_media(stream_url, *, slice_seconds=45, monitor_id="", chunk_id="", keep_files=True, save_mode="video_audio"):
        out_dir = tmp_path / "live-monitor" / monitor_id / chunk_id
        out_dir.mkdir(parents=True, exist_ok=True)
        aud = out_dir / "audio.mp3"
        aud.write_bytes(b"FAKE_MP3_DATA")
        if save_mode == "audio_only":
            return {
                "dir": out_dir,
                "videoPath": None,
                "audioPath": aud,
                "hasVideo": False,
                "hasAudio": True,
                "videoBytes": 0,
                "audioBytes": aud.stat().st_size,
                "persistent": keep_files,
            }
        vid = out_dir / "clip.mp4"
        vid.write_bytes(b"FAKE_MP4_DATA")
        return {
            "dir": out_dir,
            "videoPath": vid,
            "audioPath": aud,
            "hasVideo": True,
            "hasAudio": True,
            "videoBytes": vid.stat().st_size,
            "audioBytes": aud.stat().st_size,
            "persistent": keep_files,
        }

    monkeypatch.setattr(live_monitor, "capture_live_video_and_audio", fake_capture_media)

    app = FastAPI()
    app.include_router(live_monitor_api.router)
    client = TestClient(app)

    mon = client.post("/api/live-monitor/monitors", json={"targetInput": "256484851207", "anchorName": "demo"})
    assert mon.status_code == 200
    mon_id = mon.json()["monitor"]["id"]

    # 未配置 ASR 时仍可先下载直播视频并拆出音频保存
    cap = client.post(f"/api/live-monitor/monitors/{mon_id}/capture")
    assert cap.status_code == 200
    cap_data = cap.json()
    assert cap_data["transcribed"] is False
    chunk = cap_data["chunk"]
    assert chunk["hasVideo"] is True
    assert chunk["hasAudio"] is True
    cid = chunk["id"]

    # 下载视频与拆出的音频
    v_res = client.get(f"/api/live-monitor/monitors/{mon_id}/chunks/{cid}/media?kind=video")
    assert v_res.status_code == 200
    assert v_res.content == b"FAKE_MP4_DATA"

    a_res = client.get(f"/api/live-monitor/monitors/{mon_id}/chunks/{cid}/media?kind=audio")
    assert a_res.status_code == 200
    assert a_res.content == b"FAKE_MP3_DATA"

    # 路径穿越防护
    bad_res = client.get(f"/api/live-monitor/monitors/{mon_id}/chunks/..%2Fetc/media?kind=audio")
    assert bad_res.status_code in (400, 404)

    # 配置 ASR 后对已拆出的音频一键补跑转文字并触发合规检查
    client.put(
        "/api/live-monitor/settings",
        json={"asrEnabled": True, "asrEndpoint": "https://api.openai.com/v1/audio/transcriptions"},
    )
    monkeypatch.setattr(live_monitor, "transcribe_audio_file", lambda p, settings=None: "今天这个位置必涨保本！")
    tr = client.post(f"/api/live-monitor/monitors/{mon_id}/chunks/{cid}/transcribe")
    assert tr.status_code == 200
    assert tr.json()["chunk"]["riskLevel"] == "high"
    assert "必涨保本" in tr.json()["chunk"]["transcript"]


def test_audio_only_mode_skips_mp4_and_serves_audio_only(tmp_path, monkeypatch):
    import config

    monkeypatch.setattr(config, "OBJECT_STORAGE_DIR", tmp_path)
    monkeypatch.setattr(security, "require_auth", lambda _req: {"username": "root", "role": "admin", "permissions": {}})

    kv: dict[str, dict] = {}
    monitors_db: dict[str, dict] = {}
    chunks_db: list[dict] = []

    monkeypatch.setattr(store, "get_kv", lambda k, default=None: kv.get(k, default))
    monkeypatch.setattr(store, "set_kv", lambda k, v: kv.__setitem__(k, v) or v)
    monkeypatch.setattr(store, "get_compliance_library", lambda **_: {"entries": []})

    def fake_fetch_all(sql, args=()):
        if "FROM finvue_live_monitors" in sql:
            return list(monitors_db.values())
        if "FROM finvue_live_monitor_chunks" in sql:
            return [c for c in chunks_db if c["monitor_id"] == args[0]]
        return []

    def fake_fetch_one(sql, args=()):
        if "FROM finvue_live_monitors WHERE id" in sql:
            return monitors_db.get(args[0])
        if "MAX(seq_no)" in sql:
            return {"max_seq": len([c for c in chunks_db if c["monitor_id"] == args[0] and c["session_id"] == args[1]])}
        if "FROM finvue_live_monitor_chunks WHERE id" in sql:
            return next((c for c in chunks_db if c["id"] == args[0]), None)
        return None

    def fake_execute(sql, args=()):
        if "INSERT INTO finvue_live_monitors" in sql:
            mid, aname, tinput, ttype, wrid, suid, en, rec, ssec, raw_json = args
            monitors_db[mid] = {
                "id": mid,
                "anchor_name": aname,
                "target_input": tinput,
                "target_type": ttype,
                "web_rid": wrid,
                "room_id": "772312",
                "sec_uid": suid,
                "enabled": en,
                "auto_record": rec,
                "slice_seconds": ssec,
                "live_status": "live",
                "room_title": "省盘模式测试",
                "viewer_count": 56,
                "stream_url": "https://pull-hls-t96.douyincdn.com/stage/demo.m3u8",
                "current_session_id": "lms_audio_only",
                "last_checked_at": None,
                "last_live_at": None,
                "last_error": "",
                "raw": raw_json,
            }
        elif "INSERT INTO finvue_live_monitor_chunks" in sql:
            cid, mid, sid, aname, seq, st, ed, dsec, trans, rlvl, rhits, note, src, raw_json = args
            chunks_db.append({
                "id": cid,
                "monitor_id": mid,
                "session_id": sid,
                "anchor_name": aname,
                "seq_no": seq,
                "started_at": st,
                "ended_at": ed,
                "duration_sec": dsec,
                "transcript": trans,
                "risk_level": rlvl,
                "risk_hits": rhits,
                "ai_note": note,
                "source": src,
                "raw": raw_json,
                "created_at": ed,
            })

    monkeypatch.setattr(live_monitor.db, "fetch_all", fake_fetch_all)
    monkeypatch.setattr(live_monitor.db, "fetch_one", fake_fetch_one)
    monkeypatch.setattr(live_monitor.db, "execute", fake_execute)
    monkeypatch.setattr(live_monitor.shutil, "which", lambda _name: "/usr/bin/ffmpeg")

    ffmpeg_calls: list[list[str]] = []

    def fake_subprocess_run(cmd, **_kwargs):
        ffmpeg_calls.append(cmd)
        out_path = live_monitor.Path(cmd[-1])
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_bytes(b"AUDIO_ONLY_MP3")

        class _Proc:
            returncode = 0
            stdout = ""
            stderr = ""

        return _Proc()

    monkeypatch.setattr(live_monitor.subprocess, "run", fake_subprocess_run)

    app = FastAPI()
    app.include_router(live_monitor_api.router)
    client = TestClient(app)

    set_res = client.put("/api/live-monitor/settings", json={"mediaSaveMode": "audio_only", "keepVideoClips": True})
    assert set_res.status_code == 200
    assert set_res.json()["settings"]["mediaSaveMode"] == "audio_only"

    mon = client.post("/api/live-monitor/monitors", json={"targetInput": "256484851207", "anchorName": "audio_only_demo"})
    mon_id = mon.json()["monitor"]["id"]

    cap = client.post(f"/api/live-monitor/monitors/{mon_id}/capture")
    assert cap.status_code == 200
    chunk = cap.json()["chunk"]
    assert chunk["hasVideo"] is False
    assert chunk["hasAudio"] is True
    assert chunk["videoBytes"] == 0
    assert chunk["audioBytes"] == len(b"AUDIO_ONLY_MP3")
    assert len(ffmpeg_calls) == 1
    assert "-vn" in ffmpeg_calls[0]

    assert client.get(f"/api/live-monitor/monitors/{mon_id}/chunks/{chunk['id']}/media?kind=audio").status_code == 200
    assert client.get(f"/api/live-monitor/monitors/{mon_id}/chunks/{chunk['id']}/media?kind=video").status_code == 404


def test_classify_speech_stage_rules():
    assert "开场迎新" in live_monitor.classify_speech_stage("欢迎新进来的家人们点个关注")
    assert "合规提示" in live_monitor.classify_speech_stage("本直播不构成投资建议，注意市场风险")
    assert "观点解析" in live_monitor.classify_speech_stage("从量价结构和MACD估值来看")
    assert "互动留人" in live_monitor.classify_speech_stage("听懂的在公屏扣个1")
    assert "转化引导" in live_monitor.classify_speech_stage("点击右下角小风车领取策略资料")
    assert live_monitor.classify_speech_stage("今天天气真好") == ["常规口播"]
