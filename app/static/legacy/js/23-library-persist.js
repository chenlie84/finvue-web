/* FinVue legacy module: 23-library-persist (index.html 拆分产物, 顺序敏感, 勿单独调整顺序) */
async function saveCurrentAnalysisToLibrary(markdown) {
  const reportType = getSelectedReportType();
  if (!["anchorEvaluation", "newbieInterview"].includes(reportType)) return;
  const profilePayload = extractAnchorProfilePayload(markdown);
  if (!profilePayload.anchorName || /未命名(主播|候选人)/.test(profilePayload.anchorName)) return;
  try {
    const response = await apiFetch("/api/anchor-profiles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ profile: profilePayload })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "主播资料入库失败");
    state.anchorProfiles = Array.isArray(payload.profiles) ? payload.profiles : state.anchorProfiles;
    renderAnchorLibraryList();
    refreshDerivedViews();
    updateAdminDashboardSummary();
    showToast("主播资料已入库");
  } catch (error) {
    console.warn("anchor-library-save-failed", error);
  }
}

async function persistCurrentAnalysisBundle(markdown) {
  const sourceMarkdown = String(markdown || "").trim();
  if (!sourceMarkdown) return;
  const reportType = getSelectedReportType();
  const profilePayload = extractAnchorProfilePayload(sourceMarkdown);
  const transcriptEntry = extractTranscriptLibraryPayload(sourceMarkdown);
  const customerEntries = reportType === "newbieInterview" ? [] : buildCustomerEntriesFromSupplement(sourceMarkdown);
  const reportTitle = getCurrentReportTitle();
  // 行标识末段原来是 Date.now()，每次保存都生成新主键，后端的 ON DUPLICATE KEY UPDATE
  // 形同虚设 —— 同一份逐字稿重跑分析就会多一条报告（实测积到 7 条）。
  // 换成「逐字稿正文指纹」：同一份稿子 → 同一主键 → 就地覆盖更新。
  // 注意必须用逐字稿正文而不是分析产出的 markdown：markdown 每次生成都不同，拿它做指纹等于没换。
  const reportIdentity = stableTextFingerprint(transcriptEntry?.transcriptText) || Date.now();
  const reportIdBase = `${profilePayload.anchorName || "analysis"}-${reportType}-${reportIdentity}`
    .replace(/[^\u4e00-\u9fa5a-zA-Z0-9_-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  const payload = {
    report: {
      id: `report-${reportIdBase || Date.now()}`,
      title: reportTitle,
      reportType,
      anchorName: profilePayload.anchorName || "",
      liveTheme: profilePayload.liveTheme || "",
      summary: extractSnapshotConclusion(sourceMarkdown),
      markdown: sourceMarkdown,
      html: els.liveResult?.innerHTML || "",
      aiMeta: state.lastAiMeta || null,
      createdAt: new Date().toISOString()
    },
    transcriptEntry,
    anchorProfile: ["anchorEvaluation", "newbieInterview"].includes(reportType) ? profilePayload : null,
    customerEntries,
    complianceEntries: extractComplianceEntriesFromMarkdown(sourceMarkdown),
    caseEntries: extractCaseEntriesFromMarkdown(sourceMarkdown)
  };
  try {
    const response = await apiFetch("/api/analysis-persist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "分析结果沉淀失败");
    if (result.transcriptEntry && hasDashboardPermission("transcript-library")) {
      state.transcriptEntries = getDedupedTranscriptEntries([result.transcriptEntry, ...(state.transcriptEntries || [])]);
      renderTranscriptLibraryList();
    }
    if (result.complianceEntries?.length && hasDashboardPermission("compliance-library")) {
      state.complianceEntries = [...result.complianceEntries, ...(state.complianceEntries || [])];
      renderComplianceLibraryList();
    }
    if (result.caseEntries?.length && hasDashboardPermission("case-library")) {
      state.caseEntries = [...result.caseEntries, ...(state.caseEntries || [])];
      renderCaseLibraryList();
    }
    if (hasDashboardPermission("anchor-library")) {
      await loadAnchorProfiles().catch((error) => console.warn("anchor-library-refresh-failed", error));
    }
    if (customerEntries.length && hasDashboardPermission("customer-library")) {
      await loadCustomerLibrary().catch((error) => console.warn("customer-library-refresh-failed", error));
    }
    refreshDerivedViews();
    updateAdminDashboardSummary();
    showToast("分析结果已沉淀到平台共享库");
  } catch (error) {
    console.warn("analysis-persist-failed", error);
    showToast(error.message || "分析结果沉淀失败");
  }
}
