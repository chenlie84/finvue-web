/* FinVue 抖音主播直播监控前端模块 */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const esc = (v) =>
    String(v ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

  const STATUS_META = {
    live: { label: "直播中", cls: "is-live" },
    offline: { label: "未开播", cls: "" },
    blocked: { label: "风控/待Cookie", cls: "is-blocked" },
    error: { label: "异常", cls: "is-warn" },
    idle: { label: "待检测", cls: "" },
  };

  const state = {
    loaded: false,
    loading: false,
    expanded: false,
    settingsOpen: false,
    monitors: [],
    selectedId: "",
    chunks: [],
    settings: null,
    error: "",
    timer: null,
  };

  function toast(msg) {
    if (typeof window.showToast === "function") window.showToast(msg);
    else if (window.FinVueUI?.toast) window.FinVueUI.toast(msg);
  }

  function isAdminUser() {
    if (typeof window.isAdmin === "function") return Boolean(window.isAdmin());
    return window.state?.authUser?.role === "admin";
  }

  function fmtTime(iso) {
    if (!iso) return "--";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleString("zh-CN", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  }

  async function req(url, options = {}) {
    const res = await fetch(url, {
      credentials: "include",
      headers: {
        ...(options.body && !(options.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
        ...(options.headers || {}),
      },
      ...options,
    });
    let data = {};
    try {
      data = await res.json();
    } catch (_) {
      data = {};
    }
    if (!res.ok) {
      const msg = data.detail || data.message || data.error || `请求失败 (${res.status})`;
      throw new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
    }
    return data;
  }

  function renderSummaryBadges() {
    const el = $("lmSummaryBadges");
    if (!el) return;
    const total = state.monitors.length;
    const liveCount = state.monitors.filter((m) => m.liveStatus === "live").length;
    const blockedCount = state.monitors.filter((m) => m.liveStatus === "blocked").length;
    const enabledOn = Boolean(state.settings?.enabled);
    const asrOn = Boolean(state.settings?.asrEnabled && state.settings?.asrEndpoint);

    const parts = [
      `<span class="lm-badge">共 ${total} 位主播</span>`,
      liveCount > 0
        ? `<span class="lm-badge is-live"><i class="lm-dot"></i>${liveCount} 直播中</span>`
        : `<span class="lm-badge">0 在播</span>`,
      `<span class="lm-badge ${enabledOn ? "is-accent" : ""}">${enabledOn ? "自动巡检已开启" : "自动巡检未开启"}</span>`,
      `<span class="lm-badge ${asrOn ? "is-accent" : ""}">${asrOn ? "ASR 已就绪" : "ASR 未配置"}</span>`,
    ];
    if (blockedCount > 0) {
      parts.push(`<span class="lm-badge is-blocked">${blockedCount} 需刷新 Cookie</span>`);
    }
    el.innerHTML = parts.join("");
  }

  function renderErrorBanner() {
    const el = $("lmErrorBanner");
    if (!el) return;
    if (!state.error) {
      el.hidden = true;
      el.textContent = "";
      return;
    }
    el.hidden = false;
    el.textContent = state.error;
  }

  function renderSettingsForm() {
    const box = $("lmSettingsBox");
    if (!box) return;
    box.hidden = !state.settingsOpen;
    if (!state.settingsOpen || !state.settings) return;
    const s = state.settings;
    const admin = isAdminUser();

    if ($("lmSetEnabled")) $("lmSetEnabled").checked = Boolean(s.enabled);
    if ($("lmSetPollSec")) $("lmSetPollSec").value = String(s.pollIntervalSeconds || 60);
    if ($("lmSetSliceSec")) $("lmSetSliceSec").value = String(s.sliceSeconds || 45);
    if ($("lmSetCookie")) {
      $("lmSetCookie").value = s.hasDouyinCookie ? "********" : "";
      $("lmSetCookie").placeholder = s.hasDouyinCookie ? "已保存 Cookie（留空或保持 ******** 不覆盖）" : "粘贴 live.douyin.com 请求头 Cookie（可选，降低风控）";
    }
    if ($("lmSetAsrEnabled")) $("lmSetAsrEnabled").checked = Boolean(s.asrEnabled);
    if ($("lmSetAsrEndpoint")) $("lmSetAsrEndpoint").value = s.asrEndpoint || "";
    if ($("lmSetAsrKey")) {
      $("lmSetAsrKey").value = s.hasAsrApiKey ? "********" : "";
    }
    if ($("lmSetAsrModel")) $("lmSetAsrModel").value = s.asrModel || "whisper-1";
    if ($("lmSetKeepClips")) $("lmSetKeepClips").checked = Boolean(s.keepVideoClips ?? true);
    if ($("lmSetRecordWithoutAsr")) $("lmSetRecordWithoutAsr").checked = Boolean(s.recordWithoutAsr);
    if ($("lmSetNotifyLive")) $("lmSetNotifyLive").checked = Boolean(s.feishuNotifyLiveStart);
    if ($("lmSetNotifyRisk")) $("lmSetNotifyRisk").checked = Boolean(s.feishuNotifyComplianceRisk);
    if ($("lmSetAutoArchive")) $("lmSetAutoArchive").checked = Boolean(s.autoArchiveOnOffline);

    const saveBtn = $("lmSaveSettingsBtn");
    if (saveBtn) {
      saveBtn.disabled = !admin;
      saveBtn.title = admin ? "保存全局监控配置" : "仅管理员可修改全局监控与 Cookie/ASR 配置";
    }
  }

  function renderMonitorList() {
    const listEl = $("lmMonitorList");
    if (!listEl) return;
    if (state.loading && !state.monitors.length) {
      listEl.innerHTML = '<div class="lm-empty">正在读取抖音监控列表…</div>';
      return;
    }
    if (!state.monitors.length) {
      listEl.innerHTML =
        '<div class="lm-empty">暂无监控主播。上方可输入抖音直播间房间号（如 <code>80017709309</code>）、抖音号 ID 或 <code>live.douyin.com/...</code> 链接添加监控。</div>';
      return;
    }

    listEl.innerHTML = state.monitors
      .map((m) => {
        const meta = STATUS_META[m.liveStatus] || STATUS_META.idle;
        const active = m.id === state.selectedId ? " active" : "";
        const ridText = m.webRid ? `房间号 ${m.webRid}` : (m.secUid ? "主页目标" : m.targetInput);
        return `
          <article class="lm-card${active}" data-monitor-id="${esc(m.id)}" onclick="window.FinVueLiveMonitor?.select('${esc(m.id)}')">
            <div class="lm-card-top">
              <div class="lm-card-name">${esc(m.anchorName || m.targetInput)}</div>
              <span class="lm-badge ${meta.cls}">${m.liveStatus === "live" ? '<i class="lm-dot"></i>' : ""}${esc(meta.label)}</span>
            </div>
            <div class="lm-card-title">${esc(m.roomTitle || "暂无开播标题")}</div>
            <div class="lm-card-meta">
              <span>${esc(ridText)}</span>
              <span>在线 ${Number(m.viewerCount || 0).toLocaleString("zh-CN")}</span>
              <span>检测 ${esc(fmtTime(m.lastCheckedAt))}</span>
              <span>${m.enabled ? "巡检中" : "已暂停"}</span>
            </div>
            ${m.lastError ? `<div class="lm-card-err">${esc(m.lastError)}</div>` : ""}
            <div class="lm-card-actions" onclick="event.stopPropagation()">
              <button type="button" class="btn-outline-sm" onclick="window.FinVueLiveMonitor?.probe('${esc(m.id)}', false)">立即探测</button>
              <button type="button" class="btn-outline-sm" onclick="window.FinVueLiveMonitor?.capture('${esc(m.id)}')">录视频拆音频</button>
              <button type="button" class="btn-outline-sm" onclick="window.FinVueLiveMonitor?.toggleEnabled('${esc(m.id)}', ${m.enabled ? "false" : "true"})">${m.enabled ? "暂停" : "启用"}</button>
              <button type="button" class="btn-outline-sm" onclick="window.FinVueLiveMonitor?.remove('${esc(m.id)}')">删除</button>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function renderChunkStream() {
    const titleEl = $("lmStreamTitle");
    const listEl = $("lmChunkList");
    const actionBtns = ["lmArchiveBtn", "lmUseInLiveBtn", "lmIngestBtn"];
    const selected = state.monitors.find((m) => m.id === state.selectedId) || null;

    if (!selected) {
      if (titleEl) titleEl.textContent = "实时口播与合规流水（请选择左侧主播）";
      actionBtns.forEach((id) => {
        if ($(id)) $(id).disabled = true;
      });
      if (listEl) {
        listEl.innerHTML = '<div class="lm-empty">选择左侧一位监控主播后，可查看实时转写流水、合规词命中记录或直接归档至逐字稿库。</div>';
      }
      return;
    }

    if (titleEl) {
      titleEl.textContent = `${selected.anchorName || selected.targetInput} · 实时转写流水`;
    }
    actionBtns.forEach((id) => {
      if ($(id)) $(id).disabled = false;
    });

    if (!listEl) return;
    if (!state.chunks.length) {
      listEl.innerHTML =
        '<div class="lm-empty">暂无监控切片。主播开播后点「录视频拆音频」即可下载视频并拆出音频（配置 ASR 后自动转文字）；也可以在上方手动输入一段原话测试合规识别。</div>';
      return;
    }

    const fmtBytes = (n) => {
      const num = Number(n || 0);
      if (!num) return "";
      if (num >= 1024 * 1024) return `${(num / (1024 * 1024)).toFixed(1)} MB`;
      return `${Math.max(1, Math.round(num / 1024))} KB`;
    };

    listEl.innerHTML = state.chunks
      .map((ch) => {
        const riskCls = ch.riskLevel === "high" ? " is-high" : (ch.riskLevel === "warn" ? " is-warn" : "");
        const riskLabel = ch.riskLevel === "high" ? "高风险" : (ch.riskLevel === "warn" ? "关注" : "正常");
        const hits = Array.isArray(ch.riskHits) ? ch.riskHits : [];
        const hitHtml = hits.length
          ? `<div class="lm-chunk-hits">${hits
              .map(
                (h) =>
                  `<span class="lm-badge ${h.level === "high" ? "is-high" : "is-warn"}" title="${esc(h.suggestion || "")}">${esc(h.title || h.phrase)}：${esc(h.phrase)}</span>`
              )
              .join("")}</div>`
          : "";
        const mediaBtns = [];
        if (ch.hasVideo) {
          const vSize = fmtBytes(ch.videoBytes);
          mediaBtns.push(
            `<a class="btn-outline-sm lm-link-btn" href="/api/live-monitor/monitors/${encodeURIComponent(ch.monitorId)}/chunks/${encodeURIComponent(ch.id)}/media?kind=video" download>下载视频${vSize ? ` (${esc(vSize)})` : ""}</a>`
          );
        }
        if (ch.hasAudio) {
          const aSize = fmtBytes(ch.audioBytes);
          mediaBtns.push(
            `<a class="btn-outline-sm lm-link-btn" href="/api/live-monitor/monitors/${encodeURIComponent(ch.monitorId)}/chunks/${encodeURIComponent(ch.id)}/media?kind=audio" download>下载音频${aSize ? ` (${esc(aSize)})` : ""}</a>`
          );
          mediaBtns.push(
            `<button type="button" class="btn-outline-sm" onclick="window.FinVueLiveMonitor?.transcribeChunk('${esc(ch.monitorId)}', '${esc(ch.id)}')">${ch.transcript ? "重新转文字" : "音频转文字"}</button>`
          );
        }
        const footerHtml = mediaBtns.length
          ? `<div class="lm-chunk-footer"><div class="lm-chunk-actions">${mediaBtns.join("")}</div></div>`
          : "";
        return `
          <div class="lm-chunk${riskCls}">
            <div class="lm-chunk-meta">
              <span>#${ch.seqNo} · ${esc(fmtTime(ch.endedAt || ch.createdAt))} · ${esc(ch.source || "asr")}</span>
              <span class="lm-badge ${ch.riskLevel === "high" ? "is-high" : (ch.riskLevel === "warn" ? "is-warn" : "")}">${riskLabel}</span>
            </div>
            ${ch.transcript ? `<div class="lm-chunk-text">${esc(ch.transcript)}</div>` : ""}
            ${ch.aiNote ? `<div class="lm-chunk-note">${esc(ch.aiNote)}</div>` : ""}
            ${hitHtml}
            ${footerHtml}
          </div>
        `;
      })
      .join("");
  }

  function render() {
    const body = $("lmBody");
    const caret = $("lmCollapseCaret");
    const label = $("lmCollapseLabel");
    if (body) body.hidden = !state.expanded;
    if (caret) caret.textContent = state.expanded ? "▾" : "▸";
    if (label) label.textContent = state.expanded ? "收起" : "展开";
    const pollNowBtn = $("lmPollNowBtn");
    if (pollNowBtn) pollNowBtn.hidden = !isAdminUser();

    renderSummaryBadges();
    renderErrorBanner();
    renderSettingsForm();
    renderMonitorList();
    renderChunkStream();
  }

  async function refreshChunks() {
    if (!state.selectedId) {
      state.chunks = [];
      renderChunkStream();
      return;
    }
    try {
      const data = await req(`/api/live-monitor/monitors/${encodeURIComponent(state.selectedId)}/chunks?limit=80`);
      state.chunks = Array.isArray(data.chunks) ? data.chunks : [];
    } catch (err) {
      state.error = err.message || "读取转写流水失败";
    }
    renderErrorBanner();
    renderChunkStream();
  }

  async function load(silent = false) {
    if (!silent) {
      state.loading = true;
      render();
    }
    state.error = "";
    try {
      const [monRes, setRes] = await Promise.all([
        req("/api/live-monitor/monitors"),
        req("/api/live-monitor/settings"),
      ]);
      state.monitors = Array.isArray(monRes.monitors) ? monRes.monitors : [];
      state.settings = setRes.settings || state.settings;
      if (!state.selectedId || !state.monitors.some((m) => m.id === state.selectedId)) {
        state.selectedId = state.monitors[0]?.id || "";
      }
      if (state.monitors.some((m) => m.liveStatus === "live") && !state.loaded) {
        state.expanded = true;
      }
      state.loaded = true;
      await refreshChunks();
    } catch (err) {
      state.error = err.message || "加载直播监控失败";
    } finally {
      state.loading = false;
      render();
    }
  }

  function ensureLoaded() {
    if (!state.loaded) load(false);
    else load(true);
    if (!state.timer) {
      state.timer = setInterval(() => {
        const sec = $("sec-live");
        if (sec?.classList.contains("active") && state.expanded) {
          load(true);
        }
      }, 20000);
    }
  }

  function toggleExpand() {
    state.expanded = !state.expanded;
    render();
    if (state.expanded && !state.loaded) ensureLoaded();
  }

  function toggleSettings() {
    state.settingsOpen = !state.settingsOpen;
    if (state.settingsOpen && !state.expanded) state.expanded = true;
    render();
  }

  async function select(monitorId) {
    state.selectedId = monitorId;
    renderMonitorList();
    await refreshChunks();
  }

  async function addMonitor() {
    const targetInput = String($("lmTargetInput")?.value || "").trim();
    const anchorName = String($("lmAnchorName")?.value || "").trim();
    const autoRecord = Boolean($("lmAutoRecord")?.checked);
    if (!targetInput) {
      toast("请填写直播间房间号、抖音号 ID 或链接");
      return;
    }
    try {
      const res = await req("/api/live-monitor/monitors", {
        method: "POST",
        body: JSON.stringify({ anchorName, targetInput, autoRecord, enabled: true }),
      });
      if ($("lmTargetInput")) $("lmTargetInput").value = "";
      if ($("lmAnchorName")) $("lmAnchorName").value = "";
      state.expanded = true;
      state.selectedId = res.monitor?.id || state.selectedId;
      toast("已添加监控主播，正在进行首次探测…");
      await load(true);
      if (res.monitor?.id) {
        await probe(res.monitor.id, false);
      }
    } catch (err) {
      toast(err.message || "添加失败");
    }
  }

  async function probe(monitorId, capture = false) {
    try {
      toast("正在探测直播状态…");
      const res = await req(
        `/api/live-monitor/monitors/${encodeURIComponent(monitorId)}/probe?capture=${capture ? "true" : "false"}`,
        { method: "POST" }
      );
      const status = res.monitor?.liveStatus || "offline";
      const label = (STATUS_META[status] || STATUS_META.idle).label;
      toast(`探测完成：${label}${res.monitor?.lastError ? "（" + res.monitor.lastError + "）" : ""}`);
      await load(true);
    } catch (err) {
      toast(err.message || "探测失败");
    }
  }

  async function capture(monitorId) {
    try {
      toast("正在下载直播视频并拆分音频…");
      const res = await req(`/api/live-monitor/monitors/${encodeURIComponent(monitorId)}/capture`, { method: "POST" });
      if (res.skipped) toast(res.reason || "未识别到语音");
      else if (res.transcribed) toast("视频下载、音频拆分与转写完成");
      else toast("已下载视频并拆分出音频");
      state.selectedId = monitorId;
      await load(true);
    } catch (err) {
      toast(err.message || "录制拆分失败");
    }
  }

  async function transcribeChunk(monitorId, chunkId) {
    try {
      toast("正在将拆分音频转写为文字…");
      const res = await req(
        `/api/live-monitor/monitors/${encodeURIComponent(monitorId)}/chunks/${encodeURIComponent(chunkId)}/transcribe`,
        { method: "POST" }
      );
      toast(res.skipped ? (res.reason || "未识别到语音内容") : "音频转文字完成");
      await refreshChunks();
    } catch (err) {
      toast(err.message || "转文字失败");
    }
  }

  async function toggleEnabled(monitorId, nextEnabled) {
    try {
      await req(`/api/live-monitor/monitors/${encodeURIComponent(monitorId)}`, {
        method: "PATCH",
        body: JSON.stringify({ enabled: Boolean(nextEnabled) }),
      });
      toast(nextEnabled ? "已启用监控" : "已暂停监控");
      await load(true);
    } catch (err) {
      toast(err.message || "操作失败");
    }
  }

  async function remove(monitorId) {
    try {
      await req(`/api/live-monitor/monitors/${encodeURIComponent(monitorId)}`, { method: "DELETE" });
      if (state.selectedId === monitorId) state.selectedId = "";
      toast("已删除监控");
      await load(true);
    } catch (err) {
      toast(err.message || "删除失败");
    }
  }

  async function pollNow() {
    try {
      toast("正在触发一轮全量巡检…");
      const res = await req("/api/live-monitor/poll-now", { method: "POST" });
      const r = res.result || {};
      toast(`巡检完成：检查 ${r.checked || 0} 位，在播 ${r.live || 0} 位`);
      await load(true);
    } catch (err) {
      toast(err.message || "巡检失败");
    }
  }

  async function saveSettings() {
    try {
      const payload = {
        enabled: Boolean($("lmSetEnabled")?.checked),
        pollIntervalSeconds: Number($("lmSetPollSec")?.value || 60),
        sliceSeconds: Number($("lmSetSliceSec")?.value || 45),
        douyinCookie: String($("lmSetCookie")?.value || "").trim(),
        asrEnabled: Boolean($("lmSetAsrEnabled")?.checked),
        asrEndpoint: String($("lmSetAsrEndpoint")?.value || "").trim(),
        asrApiKey: String($("lmSetAsrKey")?.value || "").trim(),
        asrModel: String($("lmSetAsrModel")?.value || "whisper-1").trim(),
        keepVideoClips: Boolean($("lmSetKeepClips")?.checked),
        recordWithoutAsr: Boolean($("lmSetRecordWithoutAsr")?.checked),
        feishuNotifyLiveStart: Boolean($("lmSetNotifyLive")?.checked),
        feishuNotifyComplianceRisk: Boolean($("lmSetNotifyRisk")?.checked),
        autoArchiveOnOffline: Boolean($("lmSetAutoArchive")?.checked),
      };
      const res = await req("/api/live-monitor/settings", {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      state.settings = res.settings;
      render();
      toast("直播监控设置已保存");
    } catch (err) {
      toast(err.message || "保存配置失败");
    }
  }

  async function ingestManual() {
    if (!state.selectedId) return;
    const text = String($("lmIngestInput")?.value || "").trim();
    if (!text) {
      toast("请先输入一段直播口播原话");
      return;
    }
    try {
      await req(`/api/live-monitor/monitors/${encodeURIComponent(state.selectedId)}/ingest`, {
        method: "POST",
        body: JSON.stringify({ transcript: text, source: "manual" }),
      });
      if ($("lmIngestInput")) $("lmIngestInput").value = "";
      toast("已写入实时流并完成合规检测");
      await refreshChunks();
    } catch (err) {
      toast(err.message || "录入失败");
    }
  }

  async function archiveCurrent() {
    if (!state.selectedId) return;
    try {
      const res = await req(`/api/live-monitor/monitors/${encodeURIComponent(state.selectedId)}/archive`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      toast(`已归档 ${res.chunkCount || 0} 条片段至逐字稿库`);
      if (typeof window.renderTranscriptLibrary === "function") {
        try { window.renderTranscriptLibrary(); } catch (_) {}
      }
    } catch (err) {
      toast(err.message || "归档失败");
    }
  }

  function useInLiveAnalysis() {
    const valid = state.chunks.filter((ch) => String(ch.transcript || "").trim());
    if (!valid.length) {
      toast("当前主播暂无已转写文本可带入（可先点击音频转文字）");
      return;
    }
    const ordered = valid.slice().reverse();
    const lines = ordered.map((ch) => `[${fmtTime(ch.endedAt || ch.createdAt)}] ${ch.transcript}`).join("\n");
    const tsEl = $("tsText");
    if (tsEl) {
      tsEl.value = lines;
      tsEl.dispatchEvent(new Event("input", { bubbles: true }));
      tsEl.focus();
      toast("已将实时逐字稿带入「直播分析」正文，可直接开始 AI 分析");
    }
  }

  window.FinVueLiveMonitor = {
    load,
    ensureLoaded,
    toggleExpand,
    toggleSettings,
    select,
    addMonitor,
    probe,
    capture,
    transcribeChunk,
    toggleEnabled,
    remove,
    pollNow,
    saveSettings,
    ingestManual,
    archiveCurrent,
    useInLiveAnalysis,
  };
})();
