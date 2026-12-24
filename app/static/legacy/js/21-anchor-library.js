/* FinVue legacy module: 21-anchor-library (index.html 拆分产物, 顺序敏感, 勿单独调整顺序) */
function getComparedAnchorProfiles() {
  const ids = Array.isArray(state.currentAnchorCompareIds) ? state.currentAnchorCompareIds : [];
  return ids
    .map((id) => state.anchorProfiles.find((item) => item.id === id))
    .filter(Boolean)
    .map(hydrateAnchorProfile);
}

function getAnchorCompareKey(ids = state.currentAnchorCompareIds) {
  return (Array.isArray(ids) ? ids : []).slice().sort().join("::");
}

function parseNumericScore(value) {
  const n = Number(String(value || "").trim());
  return Number.isFinite(n) ? n : null;
}

function getSnapshotScoreMap(snapshot) {
  if (!snapshot?.markdown) {
    return {
      professional: null,
      compliance: null,
      structure: null,
      delivery: null,
      interaction: null,
      conversion: null
    };
  }
  const raw = extractScoreMapFromMarkdown(snapshot.markdown);
  return {
    professional: parseNumericScore(raw.professional),
    compliance: parseNumericScore(raw.compliance),
    structure: parseNumericScore(raw.structure),
    delivery: parseNumericScore(raw.delivery),
    interaction: parseNumericScore(raw.interaction),
    conversion: parseNumericScore(raw.conversion)
  };
}

function buildAnchorProgressSummary(profile) {
  const snapshots = (Array.isArray(profile?.snapshots) ? profile.snapshots.slice() : [])
    .sort((a, b) => String(a.analyzedAt || "").localeCompare(String(b.analyzedAt || "")));
  if (snapshots.length < 2) return null;
  const configuredWindow = Number(state.currentAnchorProgressWindows?.[profile?.id] || 2);
  const window = Math.min(Math.max(2, configuredWindow), snapshots.length);
  const selectedSnapshots = snapshots.slice(-window);
  const latest = selectedSnapshots[selectedSnapshots.length - 1];
  const prev = selectedSnapshots[0];
  const latestScores = getSnapshotScoreMap(latest);
  const prevScores = getSnapshotScoreMap(prev);
  const dimensions = [
    ["内容专业度", "professional"],
    ["合规安全", "compliance"],
    ["结构节奏", "structure"],
    ["表达呈现", "delivery"],
    ["互动承接", "interaction"],
    ["转化效率", "conversion"]
  ];
  const improvements = [];
  const regressions = [];
  const stable = [];
  dimensions.forEach(([label, key]) => {
    const before = prevScores[key];
    const after = latestScores[key];
    if (before == null || after == null) return;
    const delta = Number((after - before).toFixed(1));
    if (delta >= 0.5) improvements.push({ label, delta, after });
    else if (delta <= -0.5) regressions.push({ label, delta, after });
    else stable.push({ label, delta, after });
  });
  const prevCompliance = normalizeComplianceLevelLabel(extractAnchorProfileFromMarkdown(prev.markdown || "").complianceLevel);
  const latestCompliance = normalizeComplianceLevelLabel(extractAnchorProfileFromMarkdown(latest.markdown || "").complianceLevel);
  const complianceChanged = prevCompliance && latestCompliance && prevCompliance !== latestCompliance;
  let headline = "最近两次分析整体稳定，暂无明显提升或回落。";
  if (improvements.length || regressions.length) {
    headline = `较上一轮，提升 ${improvements.length} 项，回落 ${regressions.length} 项。`;
  }
  if (complianceChanged) {
    headline += ` 合规等级由 ${prevCompliance} 调整为 ${latestCompliance}。`;
  }
  return {
    window,
    selectedSnapshots,
    latest,
    prev,
    headline,
    improvements,
    regressions,
    stable
  };
}

function getAnchorProgressInsightKey(profile, progressSummary) {
  if (!profile?.id || !progressSummary?.latest || !progressSummary?.prev) return "";
  return [
    profile.id,
    progressSummary.window || 2,
    progressSummary.prev.analyzedAt || "",
    progressSummary.latest.analyzedAt || ""
  ].join("::");
}

function setAnchorProgressWindow(profileId, value) {
  const safeId = decodeURIComponent(String(profileId || ""));
  const profile = state.anchorProfiles.find((item) => item.id === safeId) || null;
  if (!profile) return;
  const nextWindow = Math.max(2, Number(value || 2));
  state.currentAnchorProgressWindows[safeId] = nextWindow;
  renderAnchorLibraryDetail(profile);
}

async function runAnchorProgressInsight(profileId) {
  const safeId = decodeURIComponent(String(profileId || ""));
  const profile = state.anchorProfiles.find((item) => item.id === safeId) || null;
  if (!profile) {
    showToast("未找到主播资料");
    return;
  }
  const progressSummary = buildAnchorProgressSummary(profile);
  if (!progressSummary) {
    showToast("至少需要两次分析记录，才能生成 AI 提升总结");
    return;
  }
  const insightKey = getAnchorProgressInsightKey(profile, progressSummary);
  try {
    state.currentAnchorProgressInsights[insightKey] = {
      ...(state.currentAnchorProgressInsights[insightKey] || {}),
      loading: true
    };
    renderAnchorLibraryDetail(profile);
    const response = await apiFetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemPrompt: "你是一名主播孵化平台的运营复盘专家。请根据同一主播最近两次分析结果，总结其优化提升、仍然存在的问题，以及下一步最值得优先训练的方向。结论必须具体、简洁、可执行。",
        userPrompt: [
          `请对同一位主播最近 ${progressSummary.window} 次分析做进步复盘。`,
          "",
          "输出要求：",
          "1. 先给出一句不超过40字的总体判断。",
          "2. 再分三部分输出：已经改善、仍待优化、下次训练建议。",
          "3. 不要重复整段原报告，不要输出代码块。",
          "",
          `主播：${profile.anchorName || "未命名主播"}`,
          ...progressSummary.selectedSnapshots.flatMap((snapshot, index) => [
            `第 ${index + 1} 次分析时间：${formatDateTime(snapshot.analyzedAt)}`,
            snapshot.markdown || "",
            ""
          ])
        ].join("\n")
      })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "AI 提升总结生成失败");
    state.currentAnchorProgressInsights[insightKey] = {
      loading: false,
      markdown: sanitizeProgressInsightMarkdown(payload.markdown),
      aiMeta: payload.aiMeta || null,
      createdAt: new Date().toISOString()
    };
    showToast("AI 提升总结已生成");
  } catch (error) {
    state.currentAnchorProgressInsights[insightKey] = {
      ...(state.currentAnchorProgressInsights[insightKey] || {}),
      loading: false,
      error: error.message || "AI 提升总结生成失败"
    };
    showToast(error.message || "AI 提升总结生成失败");
  } finally {
    renderAnchorLibraryDetail(profile);
  }
}

function renderAnchorCompareSummary() {
  if (!els.anchorLibraryCompareSummary) return;
  const profiles = getComparedAnchorProfiles();
  if (!profiles.length) {
    els.anchorLibraryCompareSummary.textContent = "未选择对比主播";
    return;
  }
  if (profiles.length === 1) {
    els.anchorLibraryCompareSummary.textContent = `已选择 1 位主播：${profiles[0].anchorName}，再选 1 位即可对比`;
    return;
  }
  els.anchorLibraryCompareSummary.textContent = `对比中：${profiles[0].anchorName} vs ${profiles[1].anchorName}`;
}

function clearAnchorCompare() {
  state.currentAnchorCompareIds = [];
  state.currentAnchorCompareResult = null;
  state.currentAnchorCompareLoading = false;
  renderAnchorLibraryList();
}

function toggleAnchorCompare(profileId) {
  const safeId = decodeURIComponent(String(profileId || ""));
  const current = Array.isArray(state.currentAnchorCompareIds) ? [...state.currentAnchorCompareIds] : [];
  const prevKey = getAnchorCompareKey(current);
  const existingIndex = current.indexOf(safeId);
  if (existingIndex >= 0) {
    current.splice(existingIndex, 1);
  } else if (current.length >= 2) {
    showToast("最多选择两个主播进行对比");
    return;
  } else {
    current.push(safeId);
  }
  state.currentAnchorCompareIds = current;
  if (getAnchorCompareKey(current) !== prevKey) {
    state.currentAnchorCompareResult = null;
    state.currentAnchorCompareLoading = false;
  }
  renderAnchorLibraryList();
}

function getLatestAnchorSnapshot(profile) {
  const snapshots = Array.isArray(profile?.snapshots) ? profile.snapshots.slice() : [];
  return snapshots.sort((a, b) => String(b.analyzedAt || "").localeCompare(String(a.analyzedAt || "")))[0] || null;
}

async function runAnchorCompareAnalysis() {
  const profiles = getComparedAnchorProfiles();
  if (profiles.length !== 2) {
    showToast("请先选择两个主播进行对比");
    return;
  }
  const compareKey = getAnchorCompareKey();
  const leftSnapshot = getLatestAnchorSnapshot(profiles[0]);
  const rightSnapshot = getLatestAnchorSnapshot(profiles[1]);
  if (!leftSnapshot?.markdown || !rightSnapshot?.markdown) {
    showToast("需要两位主播都有至少一份历史分析报告才能进行 AI 对比");
    return;
  }
  try {
    state.currentAnchorCompareLoading = true;
    renderAnchorLibraryDetail(null);
    const response = await apiFetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemPrompt: "你是一名主播孵化平台的对比分析专家。请基于两位主播已有分析报告，输出一份面向运营管理的对比结论。不要重复贴原报告，不要编造未提供的数据，结论必须具体、可执行。",
        userPrompt: [
          `请对比以下两位主播的历史分析报告，并输出中文 Markdown 结论。`,
          "",
          "输出要求：",
          "1. 先给出一段不超过60字的总体结论。",
          "2. 分别总结两位主播的核心优势与主要短板。",
          "3. 明确指出两人最关键的3个差异点。",
          "4. 最后给出运营建议：谁更适合先重点孵化，谁更适合先做合规/表达/转化训练。",
          "5. 不要输出代码块，不要重复原文大段摘抄。",
          "",
          `主播A：${profiles[0].anchorName}`,
          leftSnapshot.markdown,
          "",
          `主播B：${profiles[1].anchorName}`,
          rightSnapshot.markdown
        ].join("\n")
      })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "AI 对比分析失败");
    state.currentAnchorCompareResult = {
      key: compareKey,
      markdown: String(payload.markdown || "").trim(),
      aiMeta: payload.aiMeta || null,
      createdAt: new Date().toISOString()
    };
    showToast("AI 对比结论已生成");
  } catch (error) {
    showToast(error.message || "AI 对比分析失败");
  } finally {
    state.currentAnchorCompareLoading = false;
    renderAnchorLibraryDetail(null);
  }
}

function renderAnchorCompareDetail(profiles) {
  const left = profiles[0];
  const right = profiles[1];
  const compareKey = getAnchorCompareKey(profiles.map((item) => item.id));
  const compareResult = state.currentAnchorCompareResult?.key === compareKey ? state.currentAnchorCompareResult : null;
  const dimensions = [
    ["内容专业度", "professional"],
    ["合规安全", "compliance"],
    ["结构节奏", "structure"],
    ["表达呈现", "delivery"],
    ["互动承接", "interaction"],
    ["转化效率", "conversion"]
  ];
  const scoreRows = dimensions.map(([label, key]) => `
    <tr>
      <td>${escapeHtml(label)}</td>
      <td class="mono">${escapeHtml(String(left.scores?.[key] || "—"))}</td>
      <td class="mono">${escapeHtml(String(right.scores?.[key] || "—"))}</td>
    </tr>
  `).join("");
  const renderTagRow = (profile) => {
    const tags = Array.isArray(profile.tags) ? profile.tags.slice(0, 8) : [];
    return tags.length
      ? tags.map((tag) => `<span class="eval-tag">${escapeHtml(tag)}</span>`).join("")
      : `<span class="muted">暂无标签</span>`;
  };
  const renderEvidence = (profile) => {
    const evidence = Array.isArray(profile.evidence?.compliance) ? profile.evidence.compliance.slice(0, 3) : [];
    return evidence.length
      ? `<ul style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:6px;">${evidence.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>`
      : `<div class="muted">暂无关键证据</div>`;
  };
  return `
    <div class="col-gap-base">
      <div class="panel m-0">
        <div class="panel-hd">
          <div class="panel-title">主播对比</div>
          <div style="display:flex;gap:8px;align-items:center;">
            <button class="btn btn-gold text-sm pad-sm" onclick="runAnchorCompareAnalysis()" ${state.currentAnchorCompareLoading ? "disabled" : ""}>${state.currentAnchorCompareLoading ? "AI 对比中..." : "AI 对比分析"}</button>
            <span class="panel-act">${escapeHtml(left.anchorName)} vs ${escapeHtml(right.anchorName)}</span>
          </div>
        </div>
        <div class="g2 m-0">
          ${[left, right].map((profile) => `
            <div class="panel m-0">
              <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:10px;">
                <div>
                  <div style="font-size:18px;font-weight:600;">${escapeHtml(profile.anchorName)}</div>
                  <div class="muted" style="font-size:12px;margin-top:6px;">${escapeHtml(profile.coreSummary || "暂无一句话画像")}</div>
                </div>
                <button class="btn btn-outline text-sm pad-sm" onclick="toggleAnchorCompare('${encodeURIComponent(profile.id || "")}')">移出对比</button>
              </div>
              <div style="display:flex;flex-direction:column;gap:8px;font-size:13px;">
                <div><span class="muted">合规等级：</span>${escapeHtml(normalizeComplianceLevelLabel(profile.complianceLevel))}</div>
                <div><span class="muted">主流派：</span>${escapeHtml(profile.contentSchool || "未识别")}</div>
                <div><span class="muted">人设与共情：</span>${escapeHtml(profile.personaEmpathy || "未识别")}</div>
                <div><span class="muted">转化逻辑：</span>${escapeHtml(profile.commercialLogic || "未识别")}</div>
                <div><span class="muted">最近分析：</span>${escapeHtml(formatDateTime(profile.latestAnalyzedAt))}</div>
              </div>
              <div class="eval-tag-row" style="display:flex;margin-top:10px;">${renderTagRow(profile)}</div>
            </div>
          `).join("")}
        </div>
      </div>
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">六维评分对比</div></div>
        <table class="tbl">
          <tr><th>维度</th><th>${escapeHtml(left.anchorName)}</th><th>${escapeHtml(right.anchorName)}</th></tr>
          ${scoreRows}
        </table>
      </div>
      <div class="panel m-0">
        <div class="panel-hd">
          <div class="panel-title">AI 对比结论</div>
          <div class="panel-act">${escapeHtml(compareResult ? formatDateTime(compareResult.createdAt) : "未生成")}</div>
        </div>
        <div>
          ${compareResult?.markdown
            ? buildReportShellHtml(compareResult.markdown, {
                title: `${left.anchorName} vs ${right.anchorName} · 对比分析`,
                timestamp: new Date(compareResult.createdAt || Date.now()).toLocaleString("zh-CN"),
                model: compareResult.aiMeta?.providerLabel
                  ? `${compareResult.aiMeta.providerLabel} / ${compareResult.aiMeta.model}`
                  : (compareResult.aiMeta?.model || "后台路由"),
                badges: [
                  "主播对比分析",
                  `生成时间 ${new Date(compareResult.createdAt || Date.now()).toLocaleString("zh-CN")}`
                ]
              })
            : `<div class="muted">点击上方“AI 对比分析”，基于两位主播最近一份报告生成运营结论。</div>`}
        </div>
      </div>
      <div class="g2 m-0">
        <div class="panel m-0">
          <div class="panel-hd"><div class="panel-title">${escapeHtml(left.anchorName)} · 关键证据</div></div>
          ${renderEvidence(left)}
        </div>
        <div class="panel m-0">
          <div class="panel-hd"><div class="panel-title">${escapeHtml(right.anchorName)} · 关键证据</div></div>
          ${renderEvidence(right)}
        </div>
      </div>
    </div>
  `;
}

function renderAnchorLibraryDetail(profile) {
  const compareProfiles = getComparedAnchorProfiles();
  if (compareProfiles.length === 2) {
    state.currentAnchorSnapshotKey = "";
    els.anchorLibraryDetailMeta.textContent = `${getAnchorDisplayBase(compareProfiles[0].anchorName)} vs ${getAnchorDisplayBase(compareProfiles[1].anchorName)}`;
    els.anchorLibraryDetail.innerHTML = renderAnchorCompareDetail(compareProfiles);
    return;
  }
  if (!profile) {
    state.currentAnchorProfileId = "";
    state.currentAnchorSnapshotKey = "";
    els.anchorLibraryDetailMeta.textContent = "未选择";
    els.anchorLibraryDetail.innerHTML = `<div class="muted">暂无资料，请先在直播分析页生成并保存一份主播评价结果。</div>`;
    return;
  }
  state.currentAnchorProfileId = profile.id || "";
  const effectiveProfile = hydrateAnchorProfile(profile);
  // 归一后的主播名（多场次共用）
  const anchorBase = effectiveProfile.anchorDisplayName || profile.anchorName || "";
  // 同主播的其他场次，用于头部切换
  const siblingProfiles = getAnchorProfilesOf(anchorBase).filter((item) => item.id !== profile.id);
  // 直播数据是按主播统计的（与场次无关），所以缓存 key 用归一后的名字：
  // 同一主播切换场次时不会重复请求，换主播才重新拉。
  if (state.currentAnchorLiveDataCache.key && state.currentAnchorLiveDataCache.key !== anchorBase) {
    state.currentAnchorLiveDataCache = { key: "", summary: null, recentLives: [] };
  }
  const snapshotList = (Array.isArray(profile.snapshots) ? profile.snapshots : []).slice().reverse();
  const activeSnapshot = snapshotList.find((item) => `${item.analyzedAt || ""}-${item.reportType || ""}` === state.currentAnchorSnapshotKey) || null;
  const progressSummary = buildAnchorProgressSummary(profile);
  const progressInsightKey = getAnchorProgressInsightKey(profile, progressSummary);
  const progressInsight = progressInsightKey ? state.currentAnchorProgressInsights[progressInsightKey] || null : null;
  const customerSummary = buildAnchorCustomerSummary(profile.anchorName);
  state.currentAnchorSnapshotKey = activeSnapshot ? `${activeSnapshot.analyzedAt || ""}-${activeSnapshot.reportType || ""}` : "";
  els.anchorLibraryDetailMeta.textContent = `${anchorBase} · ${formatDateTime(profile.latestAnalyzedAt)}`;
  // 详情页 Tab 化：9 个面板一次性纵向铺开会有 1400~2300px 高，找内容全靠滚轮。
  // 按「看什么」切成 5 个 Tab，切换只改 display，不重渲染（保住报告滚动位置和已加载的数据）。
  const customerCount = customerSummary.totalCustomers || 0;
  const ANCHOR_DETAIL_TABS = [
    { key: "overview", label: "画像概览" },
    { key: "customer", label: "客户结构", badge: customerCount ? String(customerCount) : "" },
    { key: "progress", label: "优化趋势", badge: progressSummary ? `${progressSummary.window || 2}` : "" },
    { key: "live", label: "直播数据" },
    { key: "report", label: "历史报告", badge: snapshotList.length ? String(snapshotList.length) : "" }
  ];
  const activeTab = ANCHOR_DETAIL_TABS.some((tab) => tab.key === state.currentAnchorLibraryTab)
    ? state.currentAnchorLibraryTab
    : "overview";
  const tabBtnHtml = ANCHOR_DETAIL_TABS.map((tab) => `
    <button type="button" class="anchor-detail-tab${tab.key === activeTab ? " is-active" : ""}" data-anchor-tab="${tab.key}" onclick="switchAnchorLibraryTab('${tab.key}')">
      <span>${escapeHtml(tab.label)}</span>${tab.badge ? `<span class="anchor-detail-tab-badge">${escapeHtml(tab.badge)}</span>` : ""}
    </button>`).join("");
  const paneAttrs = (key) => `class="anchor-detail-pane" data-anchor-pane="${key}"${key === activeTab ? "" : ' style="display:none;"'}`;
  // 关键指标：优先用报告里能稳定提取到的实测指标；结构化标签字典那类报告
  // 没有实测指标，但有真正的六维分数，这时退化成评分条。
  const liveMetrics = (Array.isArray(effectiveProfile.liveMetrics) ? effectiveProfile.liveMetrics : [])
    .filter((m) => m && m.label && m.value);
  const metricsHtml = liveMetrics.length
    ? `<div class="anchor-metric-list">${liveMetrics.map((m) => `
        <div class="anchor-metric-row">
          <span class="anchor-metric-label">${escapeHtml(m.label)}</span>
          <span class="anchor-metric-value">${escapeHtml(String(m.value))}</span>
        </div>`).join("")}</div>`
    : "";
  const scoreEntries = [
    ["内容专业度", effectiveProfile.scores?.professional || "—"],
    ["合规安全", effectiveProfile.scores?.compliance || "—"],
    ["结构节奏", effectiveProfile.scores?.structure || "—"],
    ["表达呈现", effectiveProfile.scores?.delivery || "—"],
    ["互动承接", effectiveProfile.scores?.interaction || "—"],
    ["转化效率", effectiveProfile.scores?.conversion || "—"]
  ];
  const scoredEntries = scoreEntries
    .map(([label, value]) => [label, Number(value)])
    .filter(([, num]) => Number.isFinite(num) && num > 0);
  const scoresHtml = scoredEntries.length
    ? `<div class="anchor-score-list">${scoredEntries.map(([label, num]) => `
        <div class="anchor-score-row">
          <span class="anchor-score-name">${escapeHtml(label)}</span>
          <span class="anchor-score-bar"><i style="width:${Math.round(Math.min(Math.max(num, 0), 10) * 10)}%"></i></span>
          <span class="anchor-score-num">${escapeHtml(String(num))}</span>
        </div>`).join("")}</div>`
    : "";
  const tagHtml = (Array.isArray(effectiveProfile.tags) ? effectiveProfile.tags : []).slice(0, 16).map((tag) => `<span class="eval-tag">${escapeHtml(tag)}</span>`).join("");
  const evidenceHtml = (Array.isArray(effectiveProfile.evidence?.compliance) ? effectiveProfile.evidence.compliance : []).slice(0, 4).map((line) => `<li>${escapeHtml(line)}</li>`).join("");
  const snapshots = snapshotList.slice(0, 8).map((item) => {
    const snapshotKey = `${item.analyzedAt || ""}-${item.reportType || ""}`;
    const isActive = snapshotKey === state.currentAnchorSnapshotKey;
    const conclusion = extractSnapshotConclusion(item.markdown);
    return `
      <button class="${libraryRowClass(isActive)}" onclick="openAnchorSnapshot('${encodeURIComponent(profile.id || "")}','${encodeURIComponent(snapshotKey)}')">
        <div class="flex-1">
          <div style="font-size:14px;font-weight:700;color:var(--color-text-0);line-height:1.4;">${escapeHtml(REPORT_TYPE_META[item.reportType]?.title || item.reportType || "未命名报告")}</div>
          <div style="font-size:13px;color:var(--color-text-1);margin-top:6px;line-height:1.6;">${escapeHtml(conclusion)}</div>
          <div style="font-size:12px;color:var(--color-text-2);margin-top:4px;line-height:1.5;">${escapeHtml(item.liveTheme || "未填写主题")}</div>
        </div>
        <div style="text-align:right;">
          <div style="font-size:12px;color:var(--color-text-1);">${escapeHtml(normalizeComplianceLevelLabel(item.complianceLevel) || "—")}</div>
          <div style="font-size:11px;color:var(--color-text-2);margin-top:6px;">${escapeHtml(formatDateTime(item.analyzedAt))}</div>
        </div>
      </button>
    `;
  }).join("");
  const activeReportHtml = activeSnapshot?.markdown
    ? buildReportShellHtml(activeSnapshot.markdown, {
        title: REPORT_TYPE_META[activeSnapshot.reportType]?.title || activeSnapshot.reportType || "主播分析报告",
        timestamp: new Date(activeSnapshot.analyzedAt || Date.now()).toLocaleString("zh-CN"),
        model: activeSnapshot.aiMeta?.providerLabel
          ? `${activeSnapshot.aiMeta.providerLabel} / ${activeSnapshot.aiMeta.model}`
          : (activeSnapshot.aiMeta?.model || "后台路由"),
        badges: [
          "历史分析报告",
          `生成时间 ${new Date(activeSnapshot.analyzedAt || Date.now()).toLocaleString("zh-CN")}`,
          `模型 ${activeSnapshot.aiMeta?.providerLabel ? `${activeSnapshot.aiMeta.providerLabel} / ${activeSnapshot.aiMeta.model}` : (activeSnapshot.aiMeta?.model || "后台路由")}`
        ]
      })
    : `<div class="muted">点击上方任意一条历史报告，查看完整内容。</div>`;
  const isCompared = compareProfiles.some((item) => item.id === profile.id);
  els.anchorLibraryDetail.innerHTML = `
    <div class="col-gap-base">
      <div>
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;">
          <div>
            <div style="font-size:18px;font-weight:600;margin-bottom:6px;">${escapeHtml(anchorBase)}</div>
            <div class="muted text-sm">${escapeHtml(effectiveProfile.coreSummary || "暂无一句话画像")} · ${escapeHtml(effectiveProfile.contentSchool || "未识别流派")} · ${escapeHtml(normalizeComplianceLevelLabel(effectiveProfile.complianceLevel) || "未识别合规评级")}</div>
          </div>
          <div class="row-gap-sm">
            <button class="btn btn-outline text-sm pad-sm" onclick="toggleAnchorCompare('${encodeURIComponent(profile.id || "")}')">${isCompared ? "移出对比" : "加入对比"}</button>
            <button class="btn btn-danger-sm text-sm pad-sm" onclick="deleteAnchorProfile('${encodeURIComponent(profile.id || "")}', '${encodeURIComponent(profile.anchorName || "")}')">删除主播</button>
          </div>
        </div>
        ${siblingProfiles.length ? `
        <div class="anchor-session-bar">
          <span class="anchor-session-lbl">场次</span>
          <div class="anchor-session-list">
            <button type="button" class="anchor-session-chip is-active">${escapeHtml(effectiveProfile.anchorSessionDate || "当前")}</button>
            ${siblingProfiles.map((item) => `
              <button type="button" class="anchor-session-chip" onclick="openAnchorProfile('${encodeURIComponent(item.id)}')">${escapeHtml(item.anchorSessionDate || formatDateTime(item.latestAnalyzedAt))}</button>
            `).join("")}
          </div>
          <span class="muted text-xs">共 ${siblingProfiles.length + 1} 个场次</span>
        </div>` : ""}
      </div>
      <div class="anchor-detail-tabs" role="tablist">${tabBtnHtml}</div>
      <div ${paneAttrs("overview")}>
      <div class="col-gap-base">
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">名称归并</div><span class="panel-act">${siblingProfiles.length ? `会对 ${siblingProfiles.length + 1} 个场次名逐个改名` : "改名后会同步合并逐字稿与历史报告"}</span></div>
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
          <input class="inp" id="anchorRenameInput" value="${escapeHtml(anchorBase)}" placeholder="输入统一后的主播名称" style="flex:1;min-width:220px;" />
          <button class="btn btn-gold" id="anchorRenameBtn" onclick="submitLibraryIdentityRename('anchor')">改名并合并</button>
        </div>
      </div>
      <div class="eval-tag-row" style="display:flex;">${tagHtml || '<span class="muted">暂无标签</span>'}</div>
      <div class="g2 m-0">
        <div class="panel m-0">
          <div class="panel-hd"><div class="panel-title">关键指标</div><span class="panel-act">${liveMetrics.length ? "本场实测" : (scoredEntries.length ? "满分 10" : "暂无数据")}</span></div>
          ${metricsHtml}${scoresHtml}${metricsHtml || scoresHtml ? "" : '<div class="muted" style="padding:6px 0 2px;">该报告没有可提取的量化指标</div>'}
        </div>
        <div class="panel m-0">
          <div class="panel-hd"><div class="panel-title">结构化画像</div></div>
          <div style="display:flex;flex-direction:column;gap:8px;font-size:13px;">
            <div><span class="muted">主播画像：</span>${escapeHtml((effectiveProfile.classifications || []).join(" / ") || "未识别")}</div>
            <div><span class="muted">人设与共情：</span>${escapeHtml(effectiveProfile.personaEmpathy || "未识别")}</div>
            <div><span class="muted">转化逻辑：</span>${escapeHtml(effectiveProfile.commercialLogic || "未识别")}</div>
            <div><span class="muted">合规等级：</span>${escapeHtml(normalizeComplianceLevelLabel(effectiveProfile.complianceLevel) || "未识别")}</div>
          </div>
        </div>
      </div>
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">关键证据</div></div>
        <ul style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:6px;">${evidenceHtml || '<li class="muted">暂无合规证据样本</li>'}</ul>
      </div>
      </div>
      </div>
      <div ${paneAttrs("customer")}>
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">客户结构摘要</div><div class="panel-act">${customerSummary.totalCustomers ? `${customerSummary.totalCustomers} 位客户 / ${customerSummary.totalSessions} 条记录` : "暂无客户记录"}</div></div>
        ${customerSummary.totalCustomers ? `
          <div class="col-gap-md">
            <div class="wrap-gap-sm">
              ${Object.entries(customerSummary.segmentCounts)
                .sort((a, b) => b[1] - a[1])
                .map(([segment, count]) => `<span class="eval-tag">${escapeHtml(segment)} ${escapeHtml(String(count))}</span>`)
                .join("")}
            </div>
            <div class="g2" style="margin:0;align-items:start;">
              <div class="panel m-0">
                <div class="panel-hd"><div class="panel-title">核心客户样本</div></div>
                <div class="col-gap-sm">
                  ${customerSummary.topCustomers.slice(0, 4).map((item) => `
                    <div style="padding:10px 12px;border:1px solid var(--color-border);border-radius:var(--radius-sm);background:var(--color-bg-2);">
                      <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap;">
                        <div style="font-size:13px;font-weight:700;color:var(--color-text-0);">${escapeHtml(item.customerName)}</div>
                        <div class="text-xs muted">Top ${escapeHtml(String(item.bestRank || "—"))} · ${escapeHtml(item.latestWatchDuration || formatWatchDuration(item.avgWatchSeconds))}</div>
                      </div>
                      <div style="font-size:12px;color:var(--color-text-1);margin-top:6px;line-height:1.7;">${escapeHtml(item.persona.summary)}</div>
                      <div class="wrap-gap-sm-mt">${item.persona.segments.slice(0, 3).map((segment) => `<span class="eval-tag">${escapeHtml(segment)}</span>`).join("")}</div>
                    </div>
                  `).join("")}
                </div>
              </div>
              <div class="panel m-0">
                <div class="panel-hd"><div class="panel-title">运营提示</div></div>
                <div style="font-size:12px;color:var(--color-text-1);line-height:1.9;">
                  - 如果“高陪伴客户”多，说明直播留存基础不错，后续应补强转化钩子。<br>
                  - 如果“高互动客户”多，说明评论区活跃，可进一步做提问承接和名单领取。<br>
                  - 如果“付费潜力客户”少，说明当前承接链路偏弱，需要在结尾加明确动作。<br>
                  - 如果“待观察客户”占多数，说明只拿到了榜单信息，后续建议补真实观看时长和成交数据。
                </div>
              </div>
            </div>
          </div>
        ` : `<div class="muted">当前主播还没有从融合报告中沉淀到客户观看榜单。后续上传含“观看时长”榜单的补充报告后，这里会自动展示。</div>`}
      </div>
      </div>
      <div ${paneAttrs("progress")}>
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">最近几次优化趋势</div><div class="panel-act">${progressSummary ? `${formatDateTime(progressSummary.prev.analyzedAt)} → ${formatDateTime(progressSummary.latest.analyzedAt)}` : "历史记录不足"}</div></div>
        ${progressSummary ? `
          <div class="col-gap-md">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
              <div class="muted text-sm">基于最近 ${progressSummary.window} 次历史报告进行判断</div>
              <div class="row-gap-sm">
                <span class="muted text-sm">分析范围</span>
                <select class="sel" style="width:auto;min-width:120px;" onchange="setAnchorProgressWindow('${encodeURIComponent(profile.id || "")}', this.value)">
                  ${Array.from({ length: Math.max(0, snapshotList.length - 1) }, (_, index) => index + 2)
                    .map((count) => `<option value="${count}" ${count === progressSummary.window ? "selected" : ""}>最近 ${count} 次</option>`)
                    .join("")}
                </select>
              </div>
            </div>
            <div style="font-size:13px;line-height:1.8;color:var(--color-text-1);">${escapeHtml(progressSummary.headline)}</div>
            <div class="g2 m-0">
              <div class="panel m-0">
                <div class="panel-hd"><div class="panel-title">有提升的部分</div></div>
                ${progressSummary.improvements.length
                  ? `<div class="flex-wrap gap-sm">${progressSummary.improvements.map((item) => `<span class="eval-tag eval-tag-positive">${escapeHtml(item.label)} +${escapeHtml(String(item.delta))}</span>`).join("")}</div>`
                  : `<div class="muted">最近两次没有明显提升项。</div>`}
              </div>
              <div class="panel m-0">
                <div class="panel-hd"><div class="panel-title">仍需继续优化</div></div>
                ${progressSummary.regressions.length
                  ? `<div class="flex-wrap gap-sm">${progressSummary.regressions.map((item) => `<span class="eval-tag" style="border-color:rgba(224,82,82,0.42);color:var(--color-red);">${escapeHtml(item.label)} ${escapeHtml(String(item.delta))}</span>`).join("")}</div>`
                  : `<div class="muted">最近两次没有明显回落项。</div>`}
              </div>
            </div>
            <div class="panel m-0">
              <div class="panel-hd">
                <div class="panel-title">AI 总结提升点</div>
                <div style="display:flex;align-items:center;gap:12px;">
                  ${progressInsight?.markdown ? `<span class="panel-act" onclick="exportCurrentAnchorProgressInsight('html')">HTML</span>` : ""}
                  ${progressInsight?.markdown ? `<span class="panel-act" onclick="exportCurrentAnchorProgressInsight('pdf')">PDF</span>` : ""}
                  ${progressInsight?.createdAt ? `<span class="panel-act">${escapeHtml(formatDateTime(progressInsight.createdAt))}</span>` : ""}
                  <button class="btn btn-outline text-sm pad-sm" onclick="runAnchorProgressInsight('${encodeURIComponent(profile.id || "")}')" ${progressInsight?.loading ? "disabled" : ""}>${progressInsight?.loading ? "AI 总结中..." : "AI 总结提升点"}</button>
                </div>
              </div>
              ${progressInsight?.markdown
                ? `<div>${buildReportShellHtml(progressInsight.markdown, {
                    title: `${profile.anchorName} · 提升复盘`,
                    timestamp: new Date(progressInsight.createdAt || Date.now()).toLocaleString("zh-CN"),
                    model: progressInsight.aiMeta?.providerLabel
                      ? `${progressInsight.aiMeta.providerLabel} / ${progressInsight.aiMeta.model}`
                      : (progressInsight.aiMeta?.model || "后台路由"),
                    badges: [
                      "历史优化复盘",
                      `生成时间 ${new Date(progressInsight.createdAt || Date.now()).toLocaleString("zh-CN")}`
                    ]
                  })}</div>`
                : `<div class="muted">${escapeHtml(progressInsight?.error || "点击右上角按钮，基于最近两次历史报告生成一段 AI 提升总结。")}</div>`}
            </div>
          </div>
        ` : `<div class="muted">至少需要两次分析记录，系统才能判断这个主播最近有没有明显改善。</div>`}
      </div>
      </div>
      <div ${paneAttrs("live")}>
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">直播数据统计</div><span class="panel-act" id="anchorLiveDataMeta">待加载</span></div>
        <div id="anchorLiveDataContent" class="muted">切换到本页签时自动加载直播数据统计。</div>
      </div>
      </div>
      <div ${paneAttrs("report")}>
      <div class="col-gap-base">
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">最近快照</div></div>
        <div class="col-gap-sm">${snapshots || '<div class="muted">暂无历史快照</div>'}</div>
      </div>
      <div class="panel m-0">
        <div class="panel-hd">
          <div class="panel-title">主播分析报告</div>
          <div style="display:flex;align-items:center;gap:14px;">
            ${activeSnapshot ? '<span class="panel-act" onclick="exportCurrentAnchorSnapshotReport(\'html\')">HTML</span><span class="panel-act" onclick="exportCurrentAnchorSnapshotReport(\'pdf\')">PDF</span>' : ""}
            <div class="panel-act">${escapeHtml(activeSnapshot ? `${REPORT_TYPE_META[activeSnapshot.reportType]?.title || activeSnapshot.reportType || "报告"} · ${formatDateTime(activeSnapshot.analyzedAt)}` : "点击快照查看")}</div>
          </div>
        </div>
        <div>${activeReportHtml}</div>
      </div>
      </div>
      </div>
    </div>`;
  
  // 直播数据改成懒加载：只有「直播数据」页签激活时才发请求。
  // 原来每次渲染详情页都会打一次运营接口，而滚动列表/改名都会触发重渲染。
  if (activeTab === "live" && state.currentAnchorLiveDataCache.key !== profile.anchorName) {
    loadAnchorLiveData(profile.anchorName);
  } else {
    paintAnchorLiveData();
  }
}

function switchAnchorLibraryTab(tab) {
  state.currentAnchorLibraryTab = String(tab || "overview");
  try {
    localStorage.setItem("finvue.anchorLibrary.tab", state.currentAnchorLibraryTab);
  } catch (error) {
    void error;
  }
  const root = els.anchorLibraryDetail;
  if (!root) return;
  root.querySelectorAll("[data-anchor-tab]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.getAttribute("data-anchor-tab") === state.currentAnchorLibraryTab);
  });
  root.querySelectorAll("[data-anchor-pane]").forEach((pane) => {
    pane.style.display = pane.getAttribute("data-anchor-pane") === state.currentAnchorLibraryTab ? "" : "none";
  });
  if (state.currentAnchorLibraryTab === "live") {
    const profile = state.anchorProfiles.find((item) => item.id === state.currentAnchorProfileId) || null;
    const anchorName = profile?.anchorName || "";
    if (anchorName && state.currentAnchorLiveDataCache.key !== anchorName) {
      loadAnchorLiveData(anchorName);
    }
  }
}

function restoreAnchorLibraryTab() {
  try {
    const saved = String(localStorage.getItem("finvue.anchorLibrary.tab") || "");
    if (["overview", "customer", "progress", "live", "report"].includes(saved)) {
      state.currentAnchorLibraryTab = saved;
    }
  } catch (error) {
    void error;
  }
}

async function loadAnchorLiveData(anchorName) {
  const metaEl = document.getElementById('anchorLiveDataMeta');
  const contentEl = document.getElementById('anchorLiveDataContent');
  
  if (!anchorName) {
    if (metaEl) metaEl.textContent = '未选择主播';
    if (contentEl) contentEl.innerHTML = '<div class="muted">请先选择主播</div>';
    return;
  }
  
  if (metaEl) metaEl.textContent = '加载中...';
  if (contentEl) contentEl.innerHTML = '<div class="muted">正在获取直播数据...</div>';
  
  try {
    const res = await fetch(`/api/operation/anchor-summary?account=${encodeURIComponent(anchorName)}`, { credentials: 'include' });
    const data = await res.json();
    
    if (!data.ok) {
      state.currentAnchorLiveDataCache = { key: anchorName, summary: null, recentLives: [], error: data.error || '暂无直播数据' };
      paintAnchorLiveData();
      return;
    }
    
    state.currentAnchorLiveDataCache = {
      key: anchorName,
      summary: data.summary || {},
      recentLives: data.recent_lives || [],
      error: ""
    };
    paintAnchorLiveData();
  } catch (e) {
    state.currentAnchorLiveDataCache = { key: anchorName, summary: null, recentLives: [], error: e.message || '网络错误' };
    paintAnchorLiveData();
  }
}

// 把缓存里的直播数据画到「直播数据」页签。渲染详情页后也会调一次，
// 这样已有缓存的主播切走再切回，内容不会变回占位文案。
function paintAnchorLiveData() {
  const metaEl = document.getElementById('anchorLiveDataMeta');
  const contentEl = document.getElementById('anchorLiveDataContent');
  if (!metaEl || !contentEl) return;
  const cache = state.currentAnchorLiveDataCache || {};
  const anchorName = cache.key || "";
  
  if (!anchorName) {
    metaEl.textContent = '待加载';
    contentEl.innerHTML = '<div class="muted">切换到本页签时自动加载直播数据统计。</div>';
    return;
  }
  
  if (cache.error) {
    metaEl.textContent = '获取失败';
    contentEl.innerHTML = `<div class="muted">${escapeHtml(cache.error)}</div>`;
    return;
  }
  
  const summary = cache.summary || {};
  const recentLives = cache.recentLives || [];
  
  if (!summary.total_lives) {
    metaEl.textContent = '暂无数据';
    contentEl.innerHTML = '<div class="muted">该主播暂无直播数据记录，可在运营数据中心导入</div>';
    return;
  }
  
  metaEl.textContent = `${summary.total_lives || 0} 场直播 · ${summary.first_live || '—'} ~ ${summary.last_live || '—'}`;
  
  contentEl.innerHTML = `
      <div class="g4" style="margin-bottom:16px;">
        <div class="kpi" style="--accent:var(--color-accent)">
          <div class="kpi-lbl">总直播场次</div>
          <div class="kpi-val gold">${summary.total_lives || 0}</div>
        </div>
        <div class="kpi" style="--accent:var(--color-blue)">
          <div class="kpi-lbl">总直播时长</div>
          <div class="kpi-val">${Math.round((summary.total_duration || 0) / 60)}小时</div>
        </div>
        <div class="kpi" style="--accent:var(--color-green)">
          <div class="kpi-lbl">总观看人数</div>
          <div class="kpi-val green">${fmt(summary.total_watch || 0)}</div>
        </div>
        <div class="kpi" style="--accent:var(--color-purple)">
          <div class="kpi-lbl">总涨粉数</div>
          <div class="kpi-val">${fmt(summary.total_follow || 0)}</div>
        </div>
      </div>
      <div class="g2" style="margin:0;align-items:start;">
        <div class="flex-1">
          <div style="font-size:12px;color:var(--color-text-2);margin-bottom:8px;">平均数据</div>
          <table class="tbl text-sm">
            <tr><td>场均时长</td><td class="mono">${Math.round(summary.avg_duration || 0)}分钟</td></tr>
            <tr><td>场均观看</td><td class="mono">${fmt(Math.round(summary.avg_watch || 0))}</td></tr>
            <tr><td>场均涨粉</td><td class="mono green">${fmt(Math.round(summary.avg_follow || 0))}</td></tr>
            <tr><td>场均音浪</td><td class="mono">${fmt(Math.round(summary.avg_earn || 0))}</td></tr>
            <tr><td>峰值人数</td><td class="mono">${fmt(summary.max_pcu || 0)}</td></tr>
          </table>
        </div>
        <div class="flex-1">
          <div style="font-size:12px;color:var(--color-text-2);margin-bottom:8px;">最近10场直播</div>
          ${recentLives.length ? `
            <table class="tbl text-sm">
              <tr><th>时间</th><th>时长</th><th>观看</th><th>涨粉</th></tr>
              ${recentLives.map(l => `
                <tr>
                  <td class="mono">${l.start_time || '—'}</td>
                  <td class="mono">${l.duration || 0}分</td>
                  <td class="mono">${fmt(l.watch_ucnt || 0)}</td>
                  <td class="mono green">${fmt(l.follow_ucnt || 0)}</td>
                </tr>
              `).join('')}
            </table>
          ` : '<div class="muted">暂无直播记录</div>'}
        </div>
      </div>
    `;
}

function openAnchorSnapshot(profileId, snapshotKey) {
  state.currentAnchorProfileId = decodeURIComponent(String(profileId || ""));
  const nextKey = decodeURIComponent(String(snapshotKey || ""));
  state.currentAnchorSnapshotKey = state.currentAnchorSnapshotKey === nextKey ? "" : nextKey;
  // 点了历史快照，用户想看的就是报告本身，顺手切到「历史报告」页签
  if (state.currentAnchorSnapshotKey) switchAnchorLibraryTab("report");
  const profile = state.anchorProfiles.find((item) => item.id === state.currentAnchorProfileId) || null;
  renderAnchorLibraryList();
  renderAnchorLibraryDetail(profile);
}

function getCurrentAnchorSnapshot() {
  const profile = state.anchorProfiles.find((item) => item.id === state.currentAnchorProfileId) || null;
  if (!profile) return { profile: null, snapshot: null };
  const snapshot = (Array.isArray(profile.snapshots) ? profile.snapshots : []).find(
    (item) => `${item.analyzedAt || ""}-${item.reportType || ""}` === state.currentAnchorSnapshotKey
  ) || null;
  return { profile, snapshot };
}

function renderAnchorLibraryList() {
  const keyword = String(els.anchorLibrarySearch?.value || "").trim().toLowerCase();
  const hydratedProfiles = state.anchorProfiles.map(hydrateAnchorProfile);
  state.currentAnchorCompareIds = (Array.isArray(state.currentAnchorCompareIds) ? state.currentAnchorCompareIds : [])
    .filter((id) => hydratedProfiles.some((item) => item.id === id));
  const profiles = hydratedProfiles.filter((item) => {
    if (!keyword) return true;
    const haystack = [
      item.anchorName,
      item.coreSummary,
      item.contentSchool,
      item.complianceLevel,
      ...(Array.isArray(item.tags) ? item.tags : [])
    ].join(" ").toLowerCase();
    return haystack.includes(keyword);
  });
  renderAnchorLibraryStats(hydratedProfiles);
  renderAnchorCompareSummary();
  if (!profiles.length) {
    els.anchorLibraryList.innerHTML = `<div class="muted">暂无匹配主播。先去直播分析页生成一份主播评价报告试试。</div>`;
    if (!keyword) renderAnchorLibraryDetail(hydratedProfiles[0] || null);
    return;
  }
  // 按主播聚合：同一主播的多个场次（价值探路_20260622 / _20260629）合成一张卡，
  // 卡片展示最新一场的画像，进详情页可以切换场次。
  const anchorGroups = Array.from(profiles.reduce((map, item) => {
    const base = item.anchorDisplayName || item.anchorName || "未命名主播";
    const group = map.get(base);
    if (!group) {
      map.set(base, { base, latest: item, items: [item] });
      return map;
    }
    group.items.push(item);
    if (new Date(item?.latestAnalyzedAt || 0) > new Date(group.latest?.latestAnalyzedAt || 0)) {
      group.latest = item;
    }
    return map;
  }, new Map()).values()).sort((a, b) => new Date(b.latest?.latestAnalyzedAt || 0) - new Date(a.latest?.latestAnalyzedAt || 0));

  const activeId = state.currentAnchorProfileId || profiles[0]?.id || "";
  const activeProfile = profiles.find((item) => item.id === activeId) || null;
  const activeBase = activeProfile?.anchorDisplayName || anchorGroups[0]?.base || "";
  els.anchorLibraryList.innerHTML = anchorGroups.map((group) => {
    const item = group.latest;
    const isActive = group.base === activeBase;
    const isCompared = group.items.some((entry) => state.currentAnchorCompareIds.includes(entry.id));
    return `
    <button class="${libraryRowClass(isActive)}" onclick="openAnchorProfile('${encodeURIComponent(item.id)}')">
      <div class="a-avatar">${escapeHtml((group.base || "未").slice(0, 1))}</div>
      <div class="library-card-main">
        <div class="library-card-head">
          <div class="library-card-title">${escapeHtml(group.base)}</div>
          <div class="library-card-side">
            <div class="mono gold" style="font-size:14px;font-weight:700;">${escapeHtml(normalizeComplianceLevelLabel(item.complianceLevel) || "—")}</div>
            <div class="text-xs muted">${escapeHtml(formatDateTime(item.latestAnalyzedAt))}</div>
          </div>
        </div>
        <div class="library-card-summary">${escapeHtml(item.coreSummary || item.contentSchool || "暂无画像总结")}</div>
        <div class="library-card-sub">${escapeHtml(item.liveTheme || (item.anchorSessionDate ? `${item.anchorSessionDate} 场次` : "未填写主题"))}</div>
        <div class="wrap-gap-sm-mt">
          ${group.items.length > 1 ? `<span class="eval-tag">${escapeHtml(`${group.items.length} 个场次`)}</span>` : ""}
          ${(Array.isArray(item.tags) ? item.tags : []).slice(0, 5).map((tag) => `<span class="eval-tag">${escapeHtml(tag)}</span>`).join("")}
          ${isCompared ? '<span class="eval-tag eval-tag-positive">对比中</span>' : ""}
        </div>
      </div>
    </button>
  `;
  }).join("");
  const compareProfiles = getComparedAnchorProfiles();
  renderAnchorLibraryDetail(compareProfiles.length === 2 ? null : (activeProfile || anchorGroups[0]?.latest || profiles[0]));
}
