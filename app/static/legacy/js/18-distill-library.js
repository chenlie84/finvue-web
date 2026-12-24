/* FinVue legacy module: 18-distill-library (index.html 拆分产物, 顺序敏感, 勿单独调整顺序) */
function buildDistillLibraryEntries() {
  // 同样按归一后的主播名聚合：一个主播的多个场次合成一份蒸馏档案，
  // 画像取最新的那一场，逐字稿全部保留。
  const profileMap = new Map();
  (Array.isArray(state.anchorProfiles) ? state.anchorProfiles : []).forEach((raw) => {
    const profile = hydrateAnchorProfile(raw);
    const name = profile.anchorDisplayName || String(profile?.anchorName || "").trim();
    if (!name) return;
    const existing = profileMap.get(name);
    const at = String(profile.latestAnalyzedAt || profile.snapshots?.slice(-1)[0]?.analyzedAt || "");
    if (!existing || at > existing.at) profileMap.set(name, { profile, at });
  });
  const transcriptMap = new Map();
  (Array.isArray(state.transcriptEntries) ? state.transcriptEntries : []).forEach((entry) => {
    const name = getAnchorDisplayBase(entry?.anchorName);
    if (!name) return;
    const list = transcriptMap.get(name) || [];
    list.push(entry);
    transcriptMap.set(name, list);
  });
  const allNames = [...new Set([...profileMap.keys(), ...transcriptMap.keys()])];
  return allNames.map((anchorName) => {
    const profile = profileMap.get(anchorName)?.profile || null;
    const transcripts = (transcriptMap.get(anchorName) || []).slice().sort((a, b) => new Date(b?.analyzedAt || 0) - new Date(a?.analyzedAt || 0));
    const reports = (Array.isArray(profile?.snapshots) ? profile.snapshots : []).slice().reverse();
    const latestAt = [
      profile?.latestAnalyzedAt,
      reports[0]?.analyzedAt,
      transcripts[0]?.analyzedAt
    ].filter(Boolean).sort().slice(-1)[0] || "";
    return {
      anchorName,
      profile,
      transcripts,
      reports,
      transcriptCount: transcripts.length,
      reportCount: reports.length,
      latestAt,
      coreSummary: profile?.coreSummary || extractSnapshotConclusion(reports[0]?.markdown || ""),
      contentSchool: profile?.contentSchool || "",
      complianceLevel: profile?.complianceLevel || reports[0]?.complianceLevel || "",
      tags: Array.isArray(profile?.tags) ? profile.tags : [],
      liveTheme: reports[0]?.liveTheme || transcripts[0]?.liveTheme || ""
    };
  }).sort((a, b) => String(b.latestAt || "").localeCompare(String(a.latestAt || "")));
}

function renderDistillLibraryStats(entries) {
  const list = Array.isArray(entries) ? entries : [];
  els.distillAnchorCount.textContent = String(list.length);
  els.distillTranscriptCount.textContent = String(list.reduce((sum, item) => sum + (item.transcriptCount || 0), 0));
  els.distillReportCount.textContent = String(list.reduce((sum, item) => sum + (item.reportCount || 0), 0));
  els.distillLatestDate.textContent = list[0]?.latestAt ? formatDateTime(list[0].latestAt) : "—";
}

function renderDistillLibraryDetail(anchorName) {
  const safeAnchorName = String(anchorName || "").trim();
  const entries = buildDistillLibraryEntries();
  const selected = entries.find((item) => item.anchorName === safeAnchorName) || null;
  if (!selected) {
    state.currentDistillAnchorName = "";
    state.currentDistillTranscriptId = "";
    state.currentDistillSnapshotKey = "";
    els.distillLibraryDetailMeta.textContent = "未选择";
    els.distillLibraryDetail.innerHTML = `
      <div class="col-gap-base">
        <div class="panel m-0">
          <div class="panel-hd"><div class="panel-title">蒸馏操作</div><span class="panel-act">先选择主播后启用</span></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <button class="btn btn-outline text-sm pad-sm" disabled>导出蒸馏包 HTML</button>
            <button class="btn btn-outline text-sm pad-sm" disabled>导出蒸馏包 PDF</button>
            <button class="btn btn-gold text-sm pad-sm" disabled>AI 蒸馏总结</button>
          </div>
          <div class="muted" style="font-size:12px;line-height:1.8;margin-top:10px;">先从左侧选择一个主播，系统会读取本地已保存的历史逐字稿与历史融合报告，然后这里会显示可点击操作。</div>
        </div>
      </div>
    `;
    return;
  }
  const distillInsight = state.currentDistillInsights[selected.anchorName] || null;
  state.currentDistillAnchorName = selected.anchorName;
  const activeTranscript = state.currentDistillTranscriptId
    ? (selected.transcripts.find((item) => item.id === state.currentDistillTranscriptId) || null)
    : null;
  const defaultTranscript = activeTranscript || selected.transcripts[0] || null;
  const activeReport = state.currentDistillSnapshotKey
    ? (selected.reports.find((item) => `${item.analyzedAt || ""}-${item.reportType || ""}` === state.currentDistillSnapshotKey) || null)
    : null;
  const defaultReport = activeReport || selected.reports[0] || null;
  if (activeTranscript) {
    state.currentDistillTranscriptId = activeTranscript.id;
  } else if (!state.currentDistillTranscriptId && defaultTranscript) {
    state.currentDistillTranscriptId = defaultTranscript.id;
  }
  if (activeReport) {
    state.currentDistillSnapshotKey = `${activeReport.analyzedAt || ""}-${activeReport.reportType || ""}`;
  } else if (!state.currentDistillSnapshotKey && defaultReport) {
    state.currentDistillSnapshotKey = `${defaultReport.analyzedAt || ""}-${defaultReport.reportType || ""}`;
  }
  els.distillLibraryDetailMeta.textContent = `${selected.anchorName} · ${formatDateTime(selected.latestAt)}`;
  const transcriptCards = selected.transcripts.length
    ? selected.transcripts.map((item) => {
        const isActive = item.id === state.currentDistillTranscriptId;
        return `
          <button class="${libraryRowClass(isActive)}" onclick="openDistillTranscript('${encodeURIComponent(selected.anchorName)}','${encodeURIComponent(item.id)}')">
            <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;">
              <div style="flex:1;min-width:0;">
                <div style="font-size:14px;font-weight:700;color:var(--color-text-0);line-height:1.4;">${escapeHtml(item.liveTheme || item.sourceFileName || "逐字稿记录")}</div>
                <div style="font-size:12px;color:var(--color-text-1);margin-top:6px;line-height:1.6;">${escapeHtml(item.sourceFileName || "手动粘贴逐字稿")}</div>
                <div style="font-size:12px;color:var(--color-text-2);margin-top:6px;">${escapeHtml(`${String(item.transcriptText || "").length} 字 · ${(Array.isArray(item.chapters) ? item.chapters.length : 0)} 章节`)}</div>
              </div>
              <div style="font-size:11px;color:var(--color-text-2);white-space:nowrap;">${escapeHtml(formatDateTime(item.analyzedAt))}</div>
            </div>
          </button>
        `;
      }).join("")
    : `<div class="muted">暂无历史逐字稿。</div>`;
  const reportCards = selected.reports.length
    ? selected.reports.map((item) => {
        const reportKey = `${item.analyzedAt || ""}-${item.reportType || ""}`;
        const isActive = reportKey === state.currentDistillSnapshotKey;
        return `
          <button class="${libraryRowClass(isActive)}" onclick="openDistillReport('${encodeURIComponent(selected.anchorName)}','${encodeURIComponent(reportKey)}')">
            <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;">
              <div style="flex:1;min-width:0;">
                <div style="font-size:14px;font-weight:700;color:var(--color-text-0);line-height:1.4;">${escapeHtml(REPORT_TYPE_META[item.reportType]?.title || item.reportType || "融合报告")}</div>
                <div style="font-size:13px;color:var(--color-text-1);margin-top:6px;line-height:1.6;">${escapeHtml(extractSnapshotConclusion(item.markdown))}</div>
                <div class="wrap-gap-sm-mt">
                  <span class="eval-tag">${escapeHtml(normalizeComplianceLevelLabel(item.complianceLevel) || "未识别等级")}</span>
                  ${item.liveTheme ? `<span class="eval-tag">${escapeHtml(item.liveTheme)}</span>` : ""}
                </div>
              </div>
              <div style="font-size:11px;color:var(--color-text-2);white-space:nowrap;">${escapeHtml(formatDateTime(item.analyzedAt))}</div>
            </div>
          </button>
        `;
      }).join("")
    : `<div class="muted">暂无历史融合报告。</div>`;
  const transcriptPreview = defaultTranscript
    ? `
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">逐字稿预览</div><span class="panel-act">${escapeHtml(formatDateTime(defaultTranscript.analyzedAt))}</span></div>
        <div style="font-size:12px;color:var(--color-text-1);margin-bottom:10px;line-height:1.7;">${escapeHtml(defaultTranscript.sourceFileName || "手动粘贴逐字稿")}</div>
        <div style="white-space:pre-wrap;line-height:1.8;font-size:13px;color:var(--color-text-0);max-height:300px;overflow:auto;">${escapeHtml(defaultTranscript.transcriptText || "")}</div>
      </div>
    `
    : `<div class="panel m-0"><div class="muted">暂无逐字稿可预览。</div></div>`;
  const reportPreview = defaultReport?.markdown
    ? `
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">融合报告预览</div><span class="panel-act">${escapeHtml(REPORT_TYPE_META[defaultReport.reportType]?.title || defaultReport.reportType || "报告")}</span></div>
        <div>${buildReportShellHtml(defaultReport.markdown, {
          title: `${selected.anchorName} · 历史融合报告`,
          timestamp: new Date(defaultReport.analyzedAt || Date.now()).toLocaleString("zh-CN"),
          model: defaultReport.aiMeta?.providerLabel
            ? `${defaultReport.aiMeta.providerLabel} / ${defaultReport.aiMeta.model}`
            : (defaultReport.aiMeta?.model || "后台路由"),
          badges: [
            "本地历史沉淀",
            `生成时间 ${new Date(defaultReport.analyzedAt || Date.now()).toLocaleString("zh-CN")}`
          ]
        })}</div>
      </div>
    `
    : `<div class="panel m-0"><div class="muted">暂无历史融合报告可预览。</div></div>`;
  els.distillLibraryDetail.innerHTML = `
    <div class="col-gap-base">
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">蒸馏操作</div><span class="panel-act">${escapeHtml(selected.anchorName)}</span></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <button class="btn btn-outline text-sm pad-sm" onclick="exportCurrentDistillPackage('html')">导出蒸馏包 HTML</button>
          <button class="btn btn-outline text-sm pad-sm" onclick="exportCurrentDistillPackage('pdf')">导出蒸馏包 PDF</button>
          <button class="btn btn-gold text-sm pad-sm" onclick="runCurrentDistillInsight()" ${distillInsight?.loading ? "disabled" : ""}>${distillInsight?.loading ? "AI 蒸馏中..." : "AI 蒸馏总结"}</button>
        </div>
      </div>
      <div>
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;">
          <div>
            <div style="font-size:18px;font-weight:600;margin-bottom:6px;">${escapeHtml(selected.anchorName)}</div>
            <div class="muted" style="font-size:12px;line-height:1.8;">${escapeHtml(selected.coreSummary || "暂无画像总结")} · ${escapeHtml(selected.contentSchool || "未识别流派")} · ${escapeHtml(normalizeComplianceLevelLabel(selected.complianceLevel) || "未识别合规等级")}</div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <span class="eval-tag">${escapeHtml(`${selected.transcriptCount} 份逐字稿`)}</span>
            <span class="eval-tag">${escapeHtml(`${selected.reportCount} 份融合报告`)}</span>
          </div>
        </div>
      </div>
      <div class="eval-tag-row" style="display:flex;">${(selected.tags || []).slice(0, 10).map((tag) => `<span class="eval-tag">${escapeHtml(tag)}</span>`).join("") || '<span class="muted">暂无标签</span>'}</div>
      <div class="g2" style="margin:0;align-items:start;">
        <div class="panel m-0">
          <div class="panel-hd"><div class="panel-title">历史逐字稿</div><span class="panel-act">${selected.transcriptCount} 份</span></div>
          <div style="display:flex;flex-direction:column;gap:10px;max-height:260px;overflow:auto;padding-right:4px;">${transcriptCards}</div>
        </div>
        <div class="panel m-0">
          <div class="panel-hd"><div class="panel-title">历史融合报告</div><span class="panel-act">${selected.reportCount} 份</span></div>
          <div style="display:flex;flex-direction:column;gap:10px;max-height:260px;overflow:auto;padding-right:4px;">${reportCards}</div>
        </div>
      </div>
      <div class="panel m-0">
        <div class="panel-hd">
          <div class="panel-title">AI 蒸馏总结</div>
          <div style="display:flex;align-items:center;gap:12px;">
            ${distillInsight?.markdown ? `<span class="panel-act" onclick="exportCurrentDistillInsight('html')">HTML</span>` : ""}
            ${distillInsight?.markdown ? `<span class="panel-act" onclick="exportCurrentDistillInsight('pdf')">PDF</span>` : ""}
            ${distillInsight?.createdAt ? `<span class="panel-act">${escapeHtml(formatDateTime(distillInsight.createdAt))}</span>` : ""}
          </div>
        </div>
        ${distillInsight?.markdown
          ? `<div>${buildReportShellHtml(distillInsight.markdown, {
              title: `${selected.anchorName} · 主播蒸馏总结`,
              timestamp: new Date(distillInsight.createdAt || Date.now()).toLocaleString("zh-CN"),
              model: distillInsight.aiMeta?.providerLabel
                ? `${distillInsight.aiMeta.providerLabel} / ${distillInsight.aiMeta.model}`
                : (distillInsight.aiMeta?.model || "后台路由"),
              badges: [
                "主播蒸馏总结",
                `生成时间 ${new Date(distillInsight.createdAt || Date.now()).toLocaleString("zh-CN")}`
              ]
            })}</div>`
          : `<div class="muted">${escapeHtml(distillInsight?.error || "点击右上角按钮，基于本地主播历史逐字稿和历史融合报告生成一段主播蒸馏总结。")}</div>`}
      </div>
      ${transcriptPreview}
      ${reportPreview}
    </div>
  `;
}

function renderDistillLibrary() {
  const keyword = String(els.distillLibrarySearch?.value || "").trim().toLowerCase();
  const allEntries = buildDistillLibraryEntries();
  renderDistillLibraryStats(allEntries);
  const entries = allEntries.filter((item) => {
    if (!keyword) return true;
    const haystack = [
      item.anchorName,
      item.coreSummary,
      item.contentSchool,
      item.complianceLevel,
      item.liveTheme,
      ...(Array.isArray(item.tags) ? item.tags : [])
    ].join(" ").toLowerCase();
    return haystack.includes(keyword);
  });
  if (!entries.length) {
    els.distillLibraryList.innerHTML = `<div class="muted">暂无匹配主播。先完成至少一次分析并保存逐字稿或主播画像。</div>`;
    if (!keyword) renderDistillLibraryDetail("");
    return;
  }
  const activeAnchorName = entries.some((item) => item.anchorName === state.currentDistillAnchorName)
    ? state.currentDistillAnchorName
    : (entries[0]?.anchorName || "");
  els.distillLibraryList.innerHTML = entries.map((item) => {
    const isActive = item.anchorName === activeAnchorName;
    return `
      <button class="${libraryRowClass(isActive)}" onclick="openDistillAnchor('${encodeURIComponent(item.anchorName)}')">
        <div class="a-avatar">${escapeHtml((item.anchorName || "蒸").slice(0, 1))}</div>
        <div class="library-card-main">
          <div class="library-card-head">
            <div class="library-card-title">${escapeHtml(item.anchorName)}</div>
            <div class="library-card-side">
              <div class="mono gold" style="font-size:13px;font-weight:700;">${escapeHtml(normalizeComplianceLevelLabel(item.complianceLevel) || "—")}</div>
              <div class="text-xs muted">${escapeHtml(formatDateTime(item.latestAt))}</div>
            </div>
          </div>
          <div class="library-card-summary">${escapeHtml(item.coreSummary || item.contentSchool || "暂无蒸馏摘要")}</div>
          <div class="library-card-sub">${escapeHtml(item.liveTheme || "未填写主题")}</div>
          <div class="wrap-gap-sm-mt">
            <span class="eval-tag">${escapeHtml(`${item.transcriptCount} 份逐字稿`)}</span>
            <span class="eval-tag">${escapeHtml(`${item.reportCount} 份融合报告`)}</span>
          </div>
        </div>
      </button>
    `;
  }).join("");
  renderDistillLibraryDetail(activeAnchorName);
}

function openDistillAnchor(anchorName) {
  const safeAnchorName = decodeURIComponent(String(anchorName || ""));
  if (state.currentDistillAnchorName === safeAnchorName) {
    state.currentDistillAnchorName = "";
    state.currentDistillTranscriptId = "";
    state.currentDistillSnapshotKey = "";
    renderDistillLibrary();
    return;
  }
  state.currentDistillAnchorName = safeAnchorName;
  state.currentDistillTranscriptId = "";
  state.currentDistillSnapshotKey = "";
  renderDistillLibrary();
}

function openDistillTranscript(anchorName, transcriptId) {
  state.currentDistillAnchorName = decodeURIComponent(String(anchorName || ""));
  const nextId = decodeURIComponent(String(transcriptId || ""));
  state.currentDistillTranscriptId = state.currentDistillTranscriptId === nextId ? "" : nextId;
  renderDistillLibrary();
}

function openDistillReport(anchorName, reportKey) {
  state.currentDistillAnchorName = decodeURIComponent(String(anchorName || ""));
  const nextKey = decodeURIComponent(String(reportKey || ""));
  state.currentDistillSnapshotKey = state.currentDistillSnapshotKey === nextKey ? "" : nextKey;
  renderDistillLibrary();
}

function getCurrentDistillEntry() {
  const anchorName = String(state.currentDistillAnchorName || "").trim();
  if (!anchorName) return null;
  return buildDistillLibraryEntries().find((item) => item.anchorName === anchorName) || null;
}

function getCurrentDistillPackageHtml() {
  const entry = getCurrentDistillEntry();
  if (!entry) return "";
  const transcriptBlocks = entry.transcripts.map((item, index) => `
    <section class="panel" style="margin:0 0 16px 0;">
      <div class="panel-hd">
        <div class="panel-title">逐字稿 ${index + 1} · ${escapeHtml(item.liveTheme || item.sourceFileName || "逐字稿记录")}</div>
        <span class="panel-act">${escapeHtml(formatDateTime(item.analyzedAt))}</span>
      </div>
      <div style="font-size:12px;color:var(--color-text-1);margin-bottom:10px;line-height:1.7;">${escapeHtml(item.sourceFileName || "手动粘贴逐字稿")}</div>
      <div style="white-space:pre-wrap;line-height:1.8;font-size:13px;color:var(--color-text-0);">${escapeHtml(item.transcriptText || "")}</div>
    </section>
  `).join("");
  const reportBlocks = entry.reports.map((item, index) => buildReportShellHtml(item.markdown || "", {
    title: `${entry.anchorName} · 历史融合报告 ${index + 1}`,
    timestamp: new Date(item.analyzedAt || Date.now()).toLocaleString("zh-CN"),
    model: item.aiMeta?.providerLabel
      ? `${item.aiMeta.providerLabel} / ${item.aiMeta.model}`
      : (item.aiMeta?.model || "后台路由"),
    badges: [
      REPORT_TYPE_META[item.reportType]?.title || item.reportType || "融合报告",
      `生成时间 ${new Date(item.analyzedAt || Date.now()).toLocaleString("zh-CN")}`
    ]
  })).join("<div style=\"height:20px;\"></div>");
  const shell = `
    <div style="display:flex;flex-direction:column;gap:20px;">
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">主播蒸馏包概览</div><span class="panel-act">${escapeHtml(formatDateTime(entry.latestAt))}</span></div>
        <div style="font-size:13px;color:var(--color-text-1);line-height:1.9;">
          主播：${escapeHtml(entry.anchorName)}<br>
          画像总结：${escapeHtml(entry.coreSummary || "暂无")}<br>
          主流派：${escapeHtml(entry.contentSchool || "未识别")}<br>
          合规等级：${escapeHtml(normalizeComplianceLevelLabel(entry.complianceLevel) || "未识别")}<br>
          本地逐字稿：${escapeHtml(String(entry.transcriptCount))} 份<br>
          本地融合报告：${escapeHtml(String(entry.reportCount))} 份
        </div>
        <div class="eval-tag-row" style="display:flex;margin-top:12px;">${(entry.tags || []).slice(0, 16).map((tag) => `<span class="eval-tag">${escapeHtml(tag)}</span>`).join("") || '<span class="muted">暂无标签</span>'}</div>
      </div>
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">历史逐字稿</div><span class="panel-act">${entry.transcriptCount} 份</span></div>
        ${transcriptBlocks || '<div class="muted">暂无逐字稿</div>'}
      </div>
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">历史融合报告</div><span class="panel-act">${entry.reportCount} 份</span></div>
        ${reportBlocks || '<div class="muted">暂无融合报告</div>'}
      </div>
    </div>
  `;
  return wrapExportDocument(`${entry.anchorName} · 主播蒸馏包`, shell);
}

async function exportCurrentDistillPackage(kind) {
  const entry = getCurrentDistillEntry();
  if (!entry) {
    showToast("请先选择一个主播");
    return;
  }
  const html = getCurrentDistillPackageHtml();
  if (!html) {
    showToast("当前没有可导出的蒸馏内容");
    return;
  }
  const base = `${String(entry.anchorName || "anchor-distill").replace(/[^\u4e00-\u9fa5a-zA-Z0-9_-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "") || "anchor-distill"}-distill-package`;
  if (kind === "html") {
    downloadBlob(new Blob([html], { type: "text/html;charset=utf-8" }), `${base}.html`);
    showToast("主播蒸馏包 HTML 下载成功");
    return;
  }
  try {
    showToast("正在生成主播蒸馏包 PDF...");
    const response = await apiFetch("/api/export-report-pdf", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ html, fileName: base })
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      throw new Error(payload.error || "PDF 导出失败");
    }
    const blob = await response.blob();
    downloadBlob(blob, `${base}.pdf`);
    showToast("主播蒸馏包 PDF 下载成功");
  } catch (error) {
    showToast(error.message || "PDF 导出失败");
  }
}

async function runCurrentDistillInsight() {
  const entry = getCurrentDistillEntry();
  if (!entry) {
    showToast("请先选择一个主播");
    return;
  }
  if (!entry.transcripts.length && !entry.reports.length) {
    showToast("当前主播还没有可用于蒸馏的历史内容");
    return;
  }
  try {
    state.currentDistillInsights[entry.anchorName] = {
      ...(state.currentDistillInsights[entry.anchorName] || {}),
      loading: true,
      error: ""
    };
    renderDistillLibraryDetail(entry.anchorName);
    const transcriptPayload = entry.transcripts.slice(0, 4).flatMap((item, index) => [
      `逐字稿 ${index + 1}：${item.liveTheme || item.sourceFileName || "逐字稿记录"} / ${formatDateTime(item.analyzedAt)}`,
      String(item.transcriptText || "").slice(0, 5000),
      ""
    ]);
    const reportPayload = entry.reports.slice(0, 4).flatMap((item, index) => [
      `融合报告 ${index + 1}：${REPORT_TYPE_META[item.reportType]?.title || item.reportType || "融合报告"} / ${formatDateTime(item.analyzedAt)}`,
      item.markdown || "",
      ""
    ]);
    const response = await apiFetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemPrompt: "你是一名主播孵化平台的内容策略专家。请基于同一主播的历史逐字稿与历史融合报告，蒸馏出其稳定人设、常用结构、表达风格、风险点、可复用优势和下一步训练方向。结论必须具体、可执行，不要重复粘贴原文。",
        userPrompt: [
          `请对主播 ${entry.anchorName} 做历史蒸馏总结。`,
          "",
          "输出要求：",
          "1. 先给出一句不超过40字的主播总判断。",
          "2. 再输出五部分：稳定人设、常用结构、可复用优势、主要风险点、下一步训练建议。",
          "3. 每一部分尽量给出简洁条目，不要重复整段报告原文。",
          "4. 不要输出代码块。",
          "",
          `当前已沉淀逐字稿 ${entry.transcriptCount} 份，融合报告 ${entry.reportCount} 份。`,
          "",
          "历史逐字稿：",
          ...transcriptPayload,
          "历史融合报告：",
          ...reportPayload
        ].join("\n")
      })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "主播蒸馏总结生成失败");
    state.currentDistillInsights[entry.anchorName] = {
      loading: false,
      markdown: sanitizeProgressInsightMarkdown(payload.markdown),
      aiMeta: payload.aiMeta || null,
      createdAt: new Date().toISOString()
    };
    showToast("主播蒸馏总结已生成");
  } catch (error) {
    state.currentDistillInsights[entry.anchorName] = {
      ...(state.currentDistillInsights[entry.anchorName] || {}),
      loading: false,
      error: error.message || "主播蒸馏总结生成失败"
    };
    showToast(error.message || "主播蒸馏总结生成失败");
  } finally {
    renderDistillLibraryDetail(entry.anchorName);
  }
}

function getCurrentDistillInsightExportHtml() {
  const entry = getCurrentDistillEntry();
  if (!entry) return "";
  const insight = state.currentDistillInsights[entry.anchorName] || null;
  if (!insight?.markdown) return "";
  const reportHtml = buildReportShellHtml(insight.markdown, {
    title: `${entry.anchorName} · 主播蒸馏总结`,
    timestamp: new Date(insight.createdAt || Date.now()).toLocaleString("zh-CN"),
    model: insight.aiMeta?.providerLabel
      ? `${insight.aiMeta.providerLabel} / ${insight.aiMeta.model}`
      : (insight.aiMeta?.model || "后台路由"),
    badges: [
      "主播蒸馏总结",
      `生成时间 ${new Date(insight.createdAt || Date.now()).toLocaleString("zh-CN")}`
    ]
  });
  return wrapExportDocument(`${entry.anchorName} · 主播蒸馏总结`, reportHtml);
}

async function exportCurrentDistillInsight(kind) {
  const entry = getCurrentDistillEntry();
  const insight = entry ? state.currentDistillInsights[entry.anchorName] || null : null;
  const html = getCurrentDistillInsightExportHtml();
  if (!entry || !insight?.markdown || !html) {
    showToast("请先生成主播蒸馏总结");
    return;
  }
  const base = `${String(entry.anchorName || "anchor-distill").replace(/[^\u4e00-\u9fa5a-zA-Z0-9_-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "") || "anchor-distill"}-distill-summary-${new Date(insight.createdAt || Date.now()).toISOString().replace(/[:T]/g, "-").slice(0, 16)}`;
  if (kind === "html") {
    downloadBlob(new Blob([html], { type: "text/html;charset=utf-8" }), `${base}.html`);
    showToast("主播蒸馏总结 HTML 下载成功");
    return;
  }
  try {
    showToast("正在生成主播蒸馏总结 PDF...");
    const response = await apiFetch("/api/export-report-pdf", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ html, fileName: base })
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      throw new Error(payload.error || "PDF 导出失败");
    }
    const blob = await response.blob();
    downloadBlob(blob, `${base}.pdf`);
    showToast("主播蒸馏总结 PDF 下载成功");
  } catch (error) {
    showToast(error.message || "PDF 导出失败");
  }
}

function openTranscriptEntry(entryId) {
  const safeId = decodeURIComponent(String(entryId || ""));
  const entry = state.transcriptEntries.find((item) => item.id === safeId) || null;
  // 用去后缀后的主播名做选中态，这样同一主播的多个场次点进去是同一份档案
  const anchorName = getAnchorDisplayBase(entry?.anchorName) || "";
  if (state.currentTranscriptAnchorName === anchorName && !state.currentTranscriptEntryId) {
    state.currentTranscriptAnchorName = "";
    state.currentTranscriptEntryId = "";
    renderTranscriptLibraryList();
    renderTranscriptLibraryDetail("");
    return;
  }
  state.currentTranscriptAnchorName = anchorName;
  state.currentTranscriptEntryId = "";
  resetTranscriptHitCursor();
  renderTranscriptLibraryList();
  renderTranscriptLibraryDetail(anchorName);
}

// 章节点击 → 跳到正文对应位置。优先按「第几个时间码」定位（seq 是渲染时按原文
// 顺序打上的序号，跟章节顺序一致），同名时间码也不会跳错行；拿不到再退回按值找。
function scrollTranscriptToTime(timeCode, seq) {
  const root = document.getElementById("transcriptPlainText");
  const safeCode = String(timeCode || "").trim();
  if (!root || !safeCode) return;
  const safeSeq = Number.isFinite(Number(seq)) ? Number(seq) : -1;
  const escaped = safeCode.replace(/["\\]/g, "");
  let target = null;
  if (safeSeq >= 0) {
    target = root.querySelector(`[data-ts-seq="${safeSeq}"]`);
    // 序号对不上（章节数和原文时间码行数不一致）时，校验一下时间码是否也对得上
    if (target && target.getAttribute("data-ts-time") !== escaped) target = null;
  }
  if (!target) target = root.querySelector(`[data-ts-time="${escaped}"]`);
  if (!target) {
    showToast(`原文里没找到 ${safeCode} 这个时间点`);
    return;
  }
  root.querySelectorAll(".ts-line.is-focused").forEach((el) => el.classList.remove("is-focused"));
  target.classList.add("is-focused");
  target.scrollIntoView({ block: "center", behavior: "smooth" });
}

function resetTranscriptHitCursor() {
  state.transcriptHitCursor = -1;
}

function jumpTranscriptHit(delta) {
  const marks = Array.from(document.querySelectorAll("#transcriptPlainText mark.ts-hit"));
  if (!marks.length) {
    showToast("正文里没有命中位置");
    return;
  }
  const step = Number(delta || 1);
  const next = ((state.transcriptHitCursor + step) % marks.length + marks.length) % marks.length;
  state.transcriptHitCursor = next;
  marks.forEach((mark, index) => mark.classList.toggle("is-current", index === next));
  marks[next].scrollIntoView({ block: "center", behavior: "smooth" });
}

function openTranscriptRecord(entryId) {
  const safeId = decodeURIComponent(String(entryId || ""));
  state.currentTranscriptEntryId = state.currentTranscriptEntryId === safeId ? "" : safeId;
  const anchorName = state.currentTranscriptAnchorName || "";
  renderTranscriptLibraryList();
  renderTranscriptLibraryDetail(anchorName);
}

async function loadTranscriptLibrary() {
  try {
    const response = await apiFetch("/api/transcript-library");
    const payload = await response.json();
    state.transcriptEntries = getDedupedTranscriptEntries(payload.entries);
    renderTranscriptLibraryList();
    refreshDerivedViews();
    updateAdminDashboardSummary();
  } catch (error) {
    els.transcriptLibraryList.innerHTML = `<div class="muted">${escapeHtml(error.message || "逐字稿库加载失败")}</div>`;
    renderTranscriptLibraryDetail(null);
  }
}

async function saveCurrentTranscriptToLibrary(markdown) {
  const entry = extractTranscriptLibraryPayload(markdown);
  if (!entry) return;
  try {
    const response = await apiFetch("/api/transcript-library", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entry })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "逐字稿入库失败");
    state.transcriptEntries = getDedupedTranscriptEntries(payload.entries);
    renderTranscriptLibraryList();
    refreshDerivedViews();
    updateAdminDashboardSummary();
  } catch (error) {
    console.warn("transcript-library-save-failed", error);
  }
}

async function deleteTranscriptEntry() {
  const entryId = String(state.currentTranscriptEntryId || "").trim();
  if (!entryId) {
    showToast("请先展开一条逐字稿记录");
    return;
  }
  if (!window.confirm("确认删除当前这条逐字稿记录？")) return;
  try {
    const response = await apiFetch("/api/transcript-library", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: entryId })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "删除逐字稿失败");
    state.transcriptEntries = getDedupedTranscriptEntries(payload.entries);
    const stillExists = state.transcriptEntries.some(
      (item) => getAnchorDisplayBase(item.anchorName) === state.currentTranscriptAnchorName
    );
    state.currentTranscriptEntryId = "";
    if (!stillExists) state.currentTranscriptAnchorName = "";
    renderTranscriptLibraryList();
    updateAdminDashboardSummary();
    showToast("逐字稿已删除");
  } catch (error) {
    showToast(error.message);
  }
}

async function deleteTranscriptAnchorGroup() {
  const baseName = String(state.currentTranscriptAnchorName || "").trim();
  const sessions = getTranscriptSessionsOf(baseName);
  if (!baseName || !sessions.length) {
    showToast("请先选择一组逐字稿");
    return;
  }
  // 一个主播可能对应多个原始场次名（价值探路_20260622 / _20260629），
  // 删除接口是按精确 anchor_name 删的，所以这里要逐个原名删干净。
  const rawNames = [...new Set(sessions.map((item) => String(item.anchorName || "")).filter(Boolean))];
  const hint = rawNames.length > 1 ? `（含 ${rawNames.length} 个场次名）` : "";
  if (!window.confirm(`确认删除“${baseName}”下面的全部 ${sessions.length} 份逐字稿？${hint}`)) return;
  try {
    let payload = null;
    for (const rawName of rawNames) {
      const response = await apiFetch("/api/transcript-library", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ anchorName: rawName })
      });
      payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "删除逐字稿分组失败");
    }
    state.transcriptEntries = getDedupedTranscriptEntries(payload?.entries || []);
    state.currentTranscriptEntryId = "";
    state.currentTranscriptAnchorName = "";
    renderTranscriptLibraryList();
    updateAdminDashboardSummary();
    showToast(`已删除 ${sessions.length} 份逐字稿${hint}`);
  } catch (error) {
    showToast(error.message);
  }
}

function setLibraryIdentityRenameLoading(kind, loading) {
  const button = document.getElementById(kind === "anchor" ? "anchorRenameBtn" : "transcriptRenameBtn");
  if (!button) return;
  button.disabled = loading;
  button.textContent = loading ? "合并中..." : "改名并合并";
}

async function renameLibraryIdentity(fromName, toName) {
  const sourceName = String(fromName || "").trim();
  const targetName = String(toName || "").trim();
  if (!sourceName || !targetName) {
    throw new Error("请先填写统一后的主播名称");
  }
  const response = await apiFetch("/api/library-identity", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fromName: sourceName,
      toName: targetName
    })
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "改名并档失败");
  state.anchorProfiles = Array.isArray(payload.profiles) ? payload.profiles : state.anchorProfiles;
  state.transcriptEntries = Array.isArray(payload.entries) ? getDedupedTranscriptEntries(payload.entries) : state.transcriptEntries;
  state.customerEntries = Array.isArray(payload.customers) ? payload.customers : state.customerEntries;
  const mergedProfile = state.anchorProfiles.find((item) => String(item.anchorName || "").trim() === targetName) || payload.profile || null;
  state.currentAnchorProfileId = mergedProfile?.id || state.currentAnchorProfileId;
  state.currentAnchorSnapshotKey = "";
  state.currentTranscriptAnchorName = targetName;
  state.currentTranscriptEntryId = "";
  renderAnchorLibraryList();
  renderTranscriptLibraryList();
  renderCustomerLibraryList();
  updateAdminDashboardSummary();
  return payload;
}

async function submitLibraryIdentityRename(kind) {
  const input = document.getElementById(kind === "anchor" ? "anchorRenameInput" : "transcriptRenameInput");
  const currentProfile = kind === "anchor"
    ? (state.anchorProfiles.map(hydrateAnchorProfile).find((item) => item.id === state.currentAnchorProfileId) || null)
    : null;
  const currentName = kind === "anchor"
    ? String(currentProfile?.anchorName || "").trim()
    : String(state.currentTranscriptAnchorName || "").trim();
  const nextName = String(input?.value || "").trim();
  try {
    setLibraryIdentityRenameLoading(kind, true);
    if (kind === "anchor") {
      // 列表按归一后的名字聚合了多个场次，但改名接口是按精确原始名改的，
      // 所以同主播的所有场次名都要改，否则改完只有一个场次跟过来。
      const baseName = currentProfile?.anchorDisplayName || currentName;
      const rawNames = [...new Set(
        getAnchorProfilesOf(baseName).map((item) => String(item.anchorName || "")).filter(Boolean)
      )];
      if (!rawNames.length) rawNames.push(currentName);
      for (const rawName of rawNames) {
        await renameLibraryIdentity(rawName, nextName);
      }
      showToast(rawNames.length > 1
        ? `已将 ${rawNames.length} 个场次名统一为 ${nextName}`
        : `已统一为 ${nextName}`);
    } else if (kind === "transcript") {
      // 显示层把「价值探路_20260622 / _20260629」并成了一个主播，
      // 改名接口是按精确原始名改的，所以这里要把同组所有原始名都改一遍，
      // 否则改完只有一个场次跟过来，另一个还挂在旧名下。
      const rawNames = [...new Set(
        getTranscriptSessionsOf(currentName).map((item) => String(item.anchorName || "")).filter(Boolean)
      )];
      if (!rawNames.length) rawNames.push(currentName);
      let lastPayload = null;
      for (const rawName of rawNames) {
        lastPayload = await renameLibraryIdentity(rawName, nextName);
      }
      showToast(rawNames.length > 1
        ? `已将 ${rawNames.length} 个场次名统一为 ${nextName}`
        : `已统一为 ${nextName}`);
      void lastPayload;
    } else {
      const payload = await renameLibraryIdentity(currentName, nextName);
      showToast(`已统一为 ${payload.newName || payload.targetName || nextName}`);
    }
  } catch (error) {
    showToast(error.message);
  } finally {
    setLibraryIdentityRenameLoading(kind, false);
  }
}
