/* FinVue legacy module: 20-case-library (index.html 拆分产物, 顺序敏感, 勿单独调整顺序) */
function renderCaseLibraryStats(entries) {
  const list = Array.isArray(entries) ? entries : [];
  els.caseLibraryCount.textContent = String(list.length);
  els.caseSpeechCount.textContent = String(list.filter((item) => item.category === "优秀话术").length);
  els.caseLogicCount.textContent = String(list.filter((item) => item.category !== "优秀话术").length);
  els.caseLatestDate.textContent = list[0]?.updatedAt ? formatDateTime(list[0].updatedAt) : "—";
}

function setCaseForm(entry = null) {
  state.currentCaseEntryId = entry?.id || "";
  els.caseLibraryMeta.textContent = entry ? `${entry.category || "案例"} · ${formatDateTime(entry.updatedAt || entry.createdAt)}` : "新条目";
  els.caseTitle.value = entry?.title || "";
  els.caseCategory.value = entry?.category || "优秀话术";
  els.caseQuote.value = entry?.quote || "";
  els.caseContext.value = entry?.context || "";
  els.caseWhyItWorks.value = entry?.whyItWorks || "";
  els.caseReusableTemplate.value = entry?.reusableTemplate || "";
  els.caseSourceAnchor.value = entry?.anchorName || "";
  els.caseSourceTheme.value = entry?.sourceTheme || "";
  els.caseTags.value = Array.isArray(entry?.tags) ? entry.tags.join(", ") : "";
}

function newCaseEntry(prefill = null) {
  setCaseForm(prefill);
}

function openCaseEntry(entryId) {
  const safeId = decodeURIComponent(String(entryId || ""));
  const entry = state.caseEntries.find((item) => item.id === safeId) || null;
  setCaseForm(entry);
}

function renderCaseLibraryList() {
  const keyword = String(els.caseLibrarySearch?.value || "").trim().toLowerCase();
  const entries = (Array.isArray(state.caseEntries) ? state.caseEntries : []).filter((item) => {
    if (!keyword) return true;
    const haystack = [
      item.title,
      item.quote,
      item.context,
      item.whyItWorks,
      item.reusableTemplate,
      item.anchorName,
      item.sourceTheme,
      ...(Array.isArray(item.tags) ? item.tags : [])
    ].join(" ").toLowerCase();
    return haystack.includes(keyword);
  });
  renderCaseLibraryStats(state.caseEntries);
  if (!entries.length) {
    els.caseLibraryList.innerHTML = `<div class="muted">暂无案例。先从分析报告中沉淀一条优秀话术或优秀逻辑。</div>`;
    if (!keyword) setCaseForm(null);
    return;
  }
  els.caseLibraryList.innerHTML = entries.map((item) => {
    const isActive = item.id === state.currentCaseEntryId;
    const tagChips = (Array.isArray(item.tags) ? item.tags : []).slice(0, 4).map((tag) => `<span class="eval-tag">${escapeHtml(tag)}</span>`).join("");
    return `
      <button class="${libraryRowClass(isActive)}" onclick="openCaseEntry('${encodeURIComponent(item.id)}')">
        <div class="a-avatar">${escapeHtml(String(item.category || "案例").slice(0, 1))}</div>
        <div class="library-card-main">
          <div class="library-card-head">
            <div class="library-card-title">${escapeHtml(item.title || "未命名案例")}</div>
            <div class="library-card-side">
              <div style="font-size:12px;color:var(--color-text-1);">${escapeHtml(item.category || "案例")}</div>
              <div class="text-xs muted">${escapeHtml(formatDateTime(item.updatedAt || item.createdAt))}</div>
            </div>
          </div>
          <div class="library-card-summary">${escapeHtml(item.quote || "未填写案例原话")}</div>
          <div class="library-card-sub">${escapeHtml(item.whyItWorks || item.sourceTheme || "未填写借鉴说明")}</div>
          <div class="wrap-gap-sm-mt">${tagChips || `<span class="eval-tag">${escapeHtml(item.anchorName || "未指定主播")}</span>`}</div>
        </div>
      </button>
    `;
  }).join("");
  setCaseForm(entries.find((item) => item.id === (state.currentCaseEntryId || entries[0]?.id)) || entries[0]);
}

async function loadCaseLibrary() {
  try {
    const response = await apiFetch("/api/case-library");
    const payload = await response.json();
    state.caseEntries = Array.isArray(payload.entries) ? payload.entries : [];
    renderCaseLibraryList();
    refreshDerivedViews();
    updateAdminDashboardSummary();
  } catch (error) {
    els.caseLibraryList.innerHTML = `<div class="muted">${escapeHtml(error.message || "案例库加载失败")}</div>`;
    setCaseForm(null);
  }
}

async function saveCaseEntry() {
  try {
    const quote = String(els.caseQuote.value || "").trim();
    if (!quote) throw new Error("请先填写案例原话");
    els.saveCaseEntryBtn.disabled = true;
    const response = await apiFetch("/api/case-library", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        entry: {
          id: state.currentCaseEntryId || undefined,
          title: els.caseTitle.value,
          category: els.caseCategory.value,
          anchorName: els.caseSourceAnchor.value,
          sourceTheme: els.caseSourceTheme.value,
          quote,
          context: els.caseContext.value,
          whyItWorks: els.caseWhyItWorks.value,
          reusableTemplate: els.caseReusableTemplate.value,
          tags: String(els.caseTags.value || "").split(/[，,]/).map((item) => item.trim()).filter(Boolean)
        }
      })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "保存案例失败");
    state.caseEntries = Array.isArray(payload.entries) ? payload.entries : state.caseEntries;
    renderCaseLibraryList();
    if (payload.entry?.id) openCaseEntry(payload.entry.id);
    updateAdminDashboardSummary();
    showToast("案例已保存");
  } catch (error) {
    showToast(error.message);
  } finally {
    els.saveCaseEntryBtn.disabled = false;
  }
}

function extractPositiveQuoteCandidates(text) {
  const candidates = [...String(text || "").matchAll(/[“"]([^“”"\n]{6,80})[”"]/g)]
    .map((match) => cleanStructuredFieldValue(match[1]))
    .filter(Boolean);
  const seen = new Set();
  return candidates.filter((item) => {
    const key = item.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return !/必涨|稳赚|买入|卖出|私信|加微信|进群|跟单|抄底|梭哈/.test(item);
  });
}

function buildReusableCaseTemplate(quote, parsed) {
  const cleanQuote = String(quote || "").trim();
  if (!cleanQuote) return "";
  if (/[？?]/.test(cleanQuote)) {
    return "先用一个问题把观众注意力拉进来，再立刻补一句结论或判断依据，保持互动和信息密度平衡。";
  }
  if (/风险|谨慎|观察|仓位/.test(cleanQuote)) {
    return "先给风险边界，再给观点或路径，保留克制表达和风险提示，不直接给买卖点。";
  }
  if (parsed?.contentSchool) {
    return `保留“${parsed.contentSchool}”的分析框架，但把核心结论压缩成 1-2 句，后面再补展开解释。`;
  }
  return "保留这段表达的结构和节奏，再替换成当前直播主题下的具体观点。";
}

function extractCaseEntriesFromMarkdown(markdown) {
  const parsed = extractAnchorProfileFromMarkdown(markdown);
  const anchorName = parsed.anchorName || getDerivedAnchorName() || "未命名主播";
  const sourceTheme = getEvaluationNotesSummary();
  const transcript = String(mergeTextInputs(state.fileData.ts, els.tsText.value) || "").trim();
  const reportType = getSelectedReportType();
  const quoteCandidates = extractPositiveQuoteCandidates(`${markdown}\n${transcript}`);
  const bestQuote = quoteCandidates[0] || parsed.coreSummary || "";
  const entries = [];
  if (bestQuote) {
    entries.push({
      id: `case-${Date.now()}-speech`,
      title: `${anchorName}·可借鉴表达`,
      category: "优秀话术",
      anchorName,
      sourceTheme,
      quote: bestQuote,
      context: extractComplianceContext(transcript || markdown, bestQuote),
      whyItWorks: [
        parsed.contentSchool ? `分析流派：${parsed.contentSchool}` : "",
        parsed.personaEmpathy ? `人设特征：${parsed.personaEmpathy}` : "",
        parsed.complianceLevel ? `合规评级：${parsed.complianceLevel}` : ""
      ].filter(Boolean).join("；") || "这段表达兼顾信息传递和主播风格，适合做训练样本。",
      reusableTemplate: buildReusableCaseTemplate(bestQuote, parsed),
      tags: [...new Set([parsed.complianceLevel, parsed.contentSchool, parsed.personaEmpathy].flatMap((item) => splitTagLine(item)).filter(Boolean))]
    });
  }
  entries.push({
    id: `case-${Date.now()}-logic`,
    title: `${anchorName}·优秀逻辑`,
    category: "优秀逻辑",
    anchorName,
    sourceTheme,
    quote: parsed.coreSummary || `${anchorName} 的核心画像与逻辑框架`,
    context: sourceTheme || getCurrentReportTitle(),
    whyItWorks: [
      parsed.contentSchool ? `内容流派：${parsed.contentSchool}` : "",
      parsed.commercialLogic ? `转化逻辑：${parsed.commercialLogic}` : "",
      parsed.personaEmpathy ? `人设风格：${parsed.personaEmpathy}` : ""
    ].filter(Boolean).join("；") || "这次分析沉淀出一套可借鉴的表达和逻辑结构。",
    reusableTemplate: parsed.contentSchool
      ? `先用 ${parsed.contentSchool} 的逻辑开场，再补充风险边界和互动承接。`
      : "先给结论，再给依据，最后补风险边界和互动承接。",
    tags: [...new Set([parsed.contentSchool, parsed.commercialLogic, parsed.personaEmpathy].flatMap((item) => splitTagLine(item)).filter(Boolean))]
  });
  return entries.filter((item, index, arr) => item.quote && arr.findIndex((current) => current.category === item.category && current.quote === item.quote) === index)
    .map((item, index) => ({
      ...item,
      id: item.id || `case-${Date.now()}-${index}`,
      sourceReportType: reportType,
      sourceSnapshotAt: new Date().toISOString()
    }));
}

async function saveCurrentAnalysisToCaseLibrary(markdownInput = state.lastMarkdown, options = {}) {
  const { silent = false } = options;
  const sourceMarkdown = String(markdownInput || "").trim();
  if (!sourceMarkdown) {
    if (!silent) showToast("请先在直播分析页生成报告");
    return;
  }
  const entries = extractCaseEntriesFromMarkdown(sourceMarkdown);
  if (!entries.length) {
    if (!silent) showToast("当前报告里暂未识别到可沉淀的优秀案例");
    return;
  }
  try {
    for (const entry of entries) {
      const response = await apiFetch("/api/case-library", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entry })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "加入案例库失败");
      state.caseEntries = Array.isArray(payload.entries) ? payload.entries : state.caseEntries;
    }
    renderCaseLibraryList();
    refreshDerivedViews();
    if (!silent) showToast(`已加入案例库：${entries.length} 条`);
  } catch (error) {
    if (!silent) showToast(error.message);
    else console.warn("case-library-save-failed", error);
  }
}
