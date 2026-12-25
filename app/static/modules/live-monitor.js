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

  const ASR_PRESETS = {
    siliconflow: {
      label: "硅基流动 SenseVoiceSmall",
      endpoint: "https://api.siliconflow.cn/v1/audio/transcriptions",
      model: "FunAudioLLM/SenseVoiceSmall",
    },
    groq: {
      label: "Groq Whisper V3 Turbo",
      endpoint: "https://api.groq.com/openai/v1/audio/transcriptions",
      model: "whisper-large-v3-turbo",
    },
    openai: {
      label: "OpenAI Whisper",
      endpoint: "https://api.openai.com/v1/audio/transcriptions",
      model: "whisper-1",
    },
  };

  const STAGE_FILTERS = [
    { id: "", label: "全部" },
    { id: "high", label: "高风险" },
    { id: "risk", label: "全部风险" },
    { id: "开场迎新", label: "开场迎新" },
    { id: "合规提示", label: "合规提示" },
    { id: "观点解析", label: "观点解析" },
    { id: "互动留人", label: "互动留人" },
    { id: "转化引导", label: "转化引导" },
    { id: "常规口播", label: "常规口播" },
  ];

  const state = {
    loaded: false,
    loading: false,
    monitors: [],
    selectedId: "",
    chunks: [],
    settings: null,
    error: "",
    timer: null,
    searchQuery: "",
    stageFilter: "",
    focusedChunkId: "",
    openVideos: new Set(),
    searchTimer: null,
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
    const s = state.settings;
    if (!s) return;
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
    if ($("lmSetMediaMode")) $("lmSetMediaMode").value = s.mediaSaveMode || "video_audio";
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

    const audioOnlyMode = state.settings?.mediaSaveMode === "audio_only";
    const captureBtnText = audioOnlyMode ? "仅录音频" : "录视频拆音频";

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
              <button type="button" class="btn-outline-sm" onclick="window.FinVueLiveMonitor?.capture('${esc(m.id)}')">${captureBtnText}</button>
              <button type="button" class="btn-outline-sm" onclick="window.FinVueLiveMonitor?.toggleEnabled('${esc(m.id)}', ${m.enabled ? "false" : "true"})">${m.enabled ? "暂停" : "启用"}</button>
              <button type="button" class="btn-outline-sm" onclick="window.FinVueLiveMonitor?.remove('${esc(m.id)}')">删除</button>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function highlightText(text, query) {
    const raw = String(text || "");
    const kw = String(query || "").trim();
    if (!kw) return esc(raw);
    const escapedRe = kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`(${escapedRe})`, "gi");
    const lowerKw = kw.toLowerCase();
    return raw
      .split(re)
      .map((part) => (part.toLowerCase() === lowerKw ? `<mark class="lm-mark">${esc(part)}</mark>` : esc(part)))
      .join("");
  }

  function hasActiveMediaPlayback() {
    const listEl = $("lmChunkList");
    if (!listEl) return false;
    return Array.from(listEl.querySelectorAll("audio, video")).some((el) => !el.paused && !el.ended);
  }

  function renderViewerChart(selected) {
    const box = $("lmViewerChart");
    if (!box) return;
    if (!selected) {
      box.hidden = true;
      box.innerHTML = "";
      return;
    }
    box.hidden = false;
    const points = Array.isArray(selected.viewerTimeline) ? selected.viewerTimeline : [];
    if (!points.length) {
      box.innerHTML = `
        <div class="lm-chart-head">
          <span class="lm-chart-title">在线人数时序曲线</span>
          <span class="lm-chart-stats">主播开播后将自动记录在线曲线，点击节点可定位对应片段</span>
        </div>
      `;
      return;
    }
    const vals = points.map((p) => Number(p.viewerCount || 0));
    const maxVal = Math.max(...vals, 1);
    const minVal = Math.min(...vals);
    const latest = vals[vals.length - 1] || 0;
    const avg = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
    const low = minVal === maxVal ? 0 : Math.floor(minVal * 0.8);
    const span = Math.max(1, maxVal - low);

    const w = 600;
    const h = 96;
    const padL = 8;
    const padR = 8;
    const padT = 14;
    const padB = 18;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    const coords = points.map((p, idx) => {
      const val = Number(p.viewerCount || 0);
      const x = points.length === 1 ? w / 2 : padL + (idx / (points.length - 1)) * plotW;
      const y = padT + (1 - (val - low) / span) * plotH;
      return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), val, ts: p.ts || "" };
    });

    const linePts = coords.map((c) => `${c.x},${c.y}`).join(" ");
    const firstX = coords[0].x;
    const lastX = coords[coords.length - 1].x;
    const baseY = padT + plotH;
    const areaPts = `${firstX},${baseY} ${linePts} ${lastX},${baseY}`;

    const dotsHtml = coords
      .map(
        (c, idx) => `
          <circle
            class="lm-chart-dot${idx === coords.length - 1 ? " is-active" : ""}"
            cx="${c.x}"
            cy="${c.y}"
            r="4"
            tabindex="0"
            role="button"
            aria-label="${esc(fmtTime(c.ts))} 在线 ${c.val} 人，点击定位口播片段"
            onclick="window.FinVueLiveMonitor?.focusChunkAtTime('${esc(c.ts)}')"
            onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();window.FinVueLiveMonitor?.focusChunkAtTime('${esc(c.ts)}');}"
          >
            <title>${esc(fmtTime(c.ts))} · 在线 ${c.val.toLocaleString("zh-CN")} 人（点击定位片段）</title>
          </circle>
        `
      )
      .join("");

    const firstLabel = fmtTime(points[0]?.ts);
    const lastLabel = fmtTime(points[points.length - 1]?.ts);

    box.innerHTML = `
      <div class="lm-chart-head">
        <span class="lm-chart-title">在线人数曲线（点击节点定位口播）</span>
        <span class="lm-chart-stats">
          <span>当前 ${latest.toLocaleString("zh-CN")}</span>
          <span>峰值 ${maxVal.toLocaleString("zh-CN")}</span>
          <span>均值 ${avg.toLocaleString("zh-CN")}</span>
          <span>${points.length} 个采样</span>
        </span>
      </div>
      <svg class="lm-chart-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-label="在线人数趋势图">
        <line class="lm-chart-grid" x1="${padL}" y1="${padT}" x2="${w - padR}" y2="${padT}" />
        <line class="lm-chart-grid" x1="${padL}" y1="${(padT + baseY) / 2}" x2="${w - padR}" y2="${(padT + baseY) / 2}" />
        <line class="lm-chart-grid" x1="${padL}" y1="${baseY}" x2="${w - padR}" y2="${baseY}" />
        ${coords.length > 1 ? `<polygon class="lm-chart-area" points="${areaPts}" />` : ""}
        ${coords.length > 1 ? `<polyline class="lm-chart-line" points="${linePts}" />` : ""}
        ${dotsHtml}
        <text class="lm-chart-axis" x="${padL}" y="${h - 2}">${esc(firstLabel)}</text>
        <text class="lm-chart-axis" x="${w - padR}" y="${h - 2}" text-anchor="end">${esc(lastLabel)}</text>
      </svg>
    `;
  }

  function renderFilterBar(disabled) {
    const chipsEl = $("lmStageChips");
    const searchEl = $("lmSearchInput");
    const clearBtn = $("lmClearFilterBtn");
    if (searchEl && document.activeElement !== searchEl && searchEl.value !== state.searchQuery) {
      searchEl.value = state.searchQuery;
    }
    if (searchEl) searchEl.disabled = Boolean(disabled);
    if (clearBtn) {
      clearBtn.hidden = !state.searchQuery.trim() && !state.stageFilter;
    }
    if (!chipsEl) return;
    chipsEl.innerHTML = STAGE_FILTERS.map((item) => {
      const isActive = state.stageFilter === item.id;
      return `<button type="button" class="lm-stage-chip${isActive ? " active" : ""}" data-stage="${esc(item.id)}" ${disabled ? "disabled" : ""} onclick="window.FinVueLiveMonitor?.setStageFilter('${esc(item.id)}')">${esc(item.label)}</button>`;
    }).join("");
  }

  function renderChunkStream(options = {}) {
    const { preservePlayingMedia = false } = options;
    const titleEl = $("lmStreamTitle");
    const listEl = $("lmChunkList");
    const actionBtns = ["lmArchiveBtn", "lmUseInLiveBtn", "lmIngestBtn"];
    const selected = state.monitors.find((m) => m.id === state.selectedId) || null;

    renderViewerChart(selected);
    renderFilterBar(!selected);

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
    if (preservePlayingMedia && hasActiveMediaPlayback()) {
      return;
    }
    if (!state.chunks.length) {
      const hasFilter = Boolean(state.searchQuery.trim() || state.stageFilter);
      listEl.innerHTML = hasFilter
        ? '<div class="lm-empty">当前搜索词或筛选标签下暂无匹配片段，请尝试放宽关键词或点击「全部」。</div>'
        : '<div class="lm-empty">暂无监控切片。主播开播后点击「录视频拆音频 / 仅录音频」即可抓取切片；也可以在上方手动输入一段原话测试合规识别。</div>';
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
        const focusCls = state.focusedChunkId === ch.id ? " is-focused" : "";
        const riskLabel = ch.riskLevel === "high" ? "高风险" : (ch.riskLevel === "warn" ? "关注" : "正常");
        const stages = Array.isArray(ch.stages) ? ch.stages : [];
        const hits = Array.isArray(ch.riskHits) ? ch.riskHits : [];
        const tagBadges = [
          ...stages.map((st) => `<span class="lm-badge lm-stage-tag">${esc(st)}</span>`),
          ...hits.map(
            (h) =>
              `<span class="lm-badge ${h.level === "high" ? "is-high" : "is-warn"}" title="${esc(h.suggestion || "")}">${esc(h.title || h.phrase)}：${esc(h.phrase)}</span>`
          ),
        ];
        const hitHtml = tagBadges.length ? `<div class="lm-chunk-hits">${tagBadges.join("")}</div>` : "";
        const mediaPlayers = [];
        const mediaBtns = [];
        if (ch.hasAudio) {
          const audioUrl = `/api/live-monitor/monitors/${encodeURIComponent(ch.monitorId)}/chunks/${encodeURIComponent(ch.id)}/media?kind=audio`;
          mediaPlayers.push(`<audio class="lm-audio-player" controls preload="none" src="${audioUrl}"></audio>`);
          const aSize = fmtBytes(ch.audioBytes);
          mediaBtns.push(
            `<a class="btn-outline-sm lm-link-btn" href="${audioUrl}" download>下载音频${aSize ? ` (${esc(aSize)})` : ""}</a>`
          );
          mediaBtns.push(
            `<button type="button" class="btn-outline-sm" onclick="window.FinVueLiveMonitor?.transcribeChunk('${esc(ch.monitorId)}', '${esc(ch.id)}')">${ch.transcript ? "重新转文字" : "音频转文字"}</button>`
          );
        }
        if (ch.hasVideo) {
          const videoUrl = `/api/live-monitor/monitors/${encodeURIComponent(ch.monitorId)}/chunks/${encodeURIComponent(ch.id)}/media?kind=video`;
          const videoOpen = state.openVideos.has(ch.id);
          const vSize = fmtBytes(ch.videoBytes);
          mediaBtns.push(
            `<button type="button" class="btn-outline-sm" onclick="window.FinVueLiveMonitor?.toggleVideoPreview('${esc(ch.id)}')">${videoOpen ? "收起视频" : "播放视频"}</button>`
          );
          mediaBtns.push(
            `<a class="btn-outline-sm lm-link-btn" href="${videoUrl}" download>下载视频${vSize ? ` (${esc(vSize)})` : ""}</a>`
          );
          if (videoOpen) {
            mediaPlayers.push(`<div class="lm-video-wrap"><video class="lm-video-player" controls preload="metadata" src="${videoUrl}"></video></div>`);
          }
        }
        const footerHtml =
          mediaPlayers.length || mediaBtns.length
            ? `<div class="lm-chunk-footer">${mediaPlayers.join("")}<div class="lm-chunk-actions">${mediaBtns.join("")}</div></div>`
            : "";
        return `
          <div class="lm-chunk${riskCls}${focusCls}" data-chunk-id="${esc(ch.id)}">
            <div class="lm-chunk-meta">
              <span>#${ch.seqNo} · ${esc(fmtTime(ch.endedAt || ch.createdAt))} · ${esc(ch.source || "asr")}</span>
              <span class="lm-badge ${ch.riskLevel === "high" ? "is-high" : (ch.riskLevel === "warn" ? "is-warn" : "")}">${riskLabel}</span>
            </div>
            ${ch.transcript ? `<div class="lm-chunk-text">${highlightText(ch.transcript, state.searchQuery)}</div>` : ""}
            ${ch.aiNote ? `<div class="lm-chunk-note">${highlightText(ch.aiNote, state.searchQuery)}</div>` : ""}
            ${hitHtml}
            ${footerHtml}
          </div>
        `;
      })
      .join("");
  }

  function render(options = {}) {
    const pollNowBtn = $("lmPollNowBtn");
    if (pollNowBtn) pollNowBtn.hidden = !isAdminUser();

    renderSummaryBadges();
    renderErrorBanner();
    renderSettingsForm();
    renderMonitorList();
    renderChunkStream(options);
  }

  async function refreshChunks(options = {}) {
    if (!state.selectedId) {
      state.chunks = [];
      renderChunkStream(options);
      return;
    }
    try {
      const qs = new URLSearchParams({ limit: "80" });
      if (state.searchQuery.trim()) qs.set("q", state.searchQuery.trim());
      if (state.stageFilter) qs.set("stage", state.stageFilter);
      const data = await req(`/api/live-monitor/monitors/${encodeURIComponent(state.selectedId)}/chunks?${qs.toString()}`);
      state.chunks = Array.isArray(data.chunks) ? data.chunks : [];
    } catch (err) {
      state.error = err.message || "读取转写流水失败";
    }
    renderErrorBanner();
    renderChunkStream(options);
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
      state.loaded = true;
      await refreshChunks({ preservePlayingMedia: silent });
    } catch (err) {
      state.error = err.message || "加载直播监控失败";
    } finally {
      state.loading = false;
      render({ preservePlayingMedia: silent });
    }
  }

  function ensureLoaded() {
    if (!state.loaded) load(false);
    else load(true);
    if (!state.timer) {
      state.timer = setInterval(() => {
        const monSec = $("sec-live-monitor");
        const cfgSec = $("sec-live-monitor-config");
        if (monSec?.classList.contains("active") || cfgSec?.classList.contains("active")) {
          load(true);
        }
      }, 20000);
    }
  }

  function applyAsrPreset(key) {
    const preset = ASR_PRESETS[key];
    if (!preset) return;
    if ($("lmSetAsrEndpoint")) $("lmSetAsrEndpoint").value = preset.endpoint;
    if ($("lmSetAsrModel")) $("lmSetAsrModel").value = preset.model;
    if ($("lmSetAsrEnabled")) $("lmSetAsrEnabled").checked = true;
    toast(`已填入 ${preset.label}，请填入 API Key 并保存配置`);
  }

  async function select(monitorId) {
    state.selectedId = monitorId;
    state.focusedChunkId = "";
    renderMonitorList();
    await refreshChunks();
  }

  function setSearchQuery(q) {
    state.searchQuery = String(q || "");
    if (state.searchTimer) clearTimeout(state.searchTimer);
    state.searchTimer = setTimeout(() => {
      state.focusedChunkId = "";
      refreshChunks();
    }, 220);
  }

  function setStageFilter(stage) {
    state.stageFilter = String(stage || "");
    state.focusedChunkId = "";
    renderFilterBar(!state.selectedId);
    refreshChunks();
  }

  function clearFilters() {
    state.searchQuery = "";
    state.stageFilter = "";
    state.focusedChunkId = "";
    if ($("lmSearchInput")) $("lmSearchInput").value = "";
    refreshChunks();
  }

  function toggleVideoPreview(chunkId) {
    if (state.openVideos.has(chunkId)) state.openVideos.delete(chunkId);
    else state.openVideos.add(chunkId);
    renderChunkStream();
  }

  function focusChunkAtTime(ts) {
    if (!state.chunks.length) {
      toast("当前暂无切片记录可定位");
      return;
    }
    const targetMs = new Date(ts).getTime();
    let best = state.chunks[0];
    let bestDiff = Infinity;
    for (const ch of state.chunks) {
      const chMs = new Date(ch.endedAt || ch.createdAt).getTime();
      const diff = Number.isFinite(targetMs) && Number.isFinite(chMs) ? Math.abs(chMs - targetMs) : Infinity;
      if (diff < bestDiff) {
        bestDiff = diff;
        best = ch;
      }
    }
    state.focusedChunkId = best.id;
    renderChunkStream();
    requestAnimationFrame(() => {
      const listEl = $("lmChunkList");
      if (!listEl) return;
      const targetEl = Array.from(listEl.querySelectorAll("[data-chunk-id]")).find(
        (node) => node.getAttribute("data-chunk-id") === best.id
      );
      if (targetEl) targetEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
    toast(`已定位至 ${fmtTime(best.endedAt || best.createdAt)} 附近片段 (#${best.seqNo})`);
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
      const audioOnlyMode = state.settings?.mediaSaveMode === "audio_only";
      toast(audioOnlyMode ? "正在仅抽取直播音频切片…" : "正在下载直播视频并拆分音频…");
      const res = await req(`/api/live-monitor/monitors/${encodeURIComponent(monitorId)}/capture`, { method: "POST" });
      if (res.skipped) toast(res.reason || "未识别到语音");
      else if (res.transcribed) toast(audioOnlyMode ? "音频抓取与转写完成" : "视频下载、音频拆分与转写完成");
      else toast(audioOnlyMode ? "已仅录制并保存音频切片" : "已下载视频并拆分出音频");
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
        mediaSaveMode: String($("lmSetMediaMode")?.value || "video_audio").trim(),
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
      if (typeof window.showSec === "function") {
        window.showSec("live", null);
      }
      tsEl.focus();
      toast("已带入「直播分析」逐字稿正文，可直接点击开始分析");
    }
  }

  window.FinVueLiveMonitor = {
    load,
    ensureLoaded,
    applyAsrPreset,
    select,
    setSearchQuery,
    setStageFilter,
    clearFilters,
    toggleVideoPreview,
    focusChunkAtTime,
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
