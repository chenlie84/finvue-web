/* FinVue legacy module: 16-analysis-extract (index.html 拆分产物, 顺序敏感, 勿单独调整顺序) */
function updateScoreCards(markdown) {
  const text = String(markdown || "");
  const extractScore = (patterns, max = 10) => {
    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (!match) continue;
      const value = Number(match[1]);
      if (Number.isFinite(value) && value >= 0 && value <= max) {
        return String(value);
      }
    }
    return "—";
  };

  const scoreValues = [
    extractScore([
      /内容专业(?:度|性)\s*[:：]\s*(\d+(?:\.\d+)?)/,
      /内容专业(?:度|性)[^\n]{0,20}?(\d+(?:\.\d+)?)\s*分/
    ]),
    extractScore([
      /合规(?:安全|风险|性)?\s*[:：]\s*(\d+(?:\.\d+)?)/,
      /合规(?:安全|风险|性)?[^\n]{0,20}?(\d+(?:\.\d+)?)\s*分/
    ]),
    extractScore([
      /结构节奏\s*[:：]\s*(\d+(?:\.\d+)?)/,
      /结构节奏[^\n]{0,20}?(\d+(?:\.\d+)?)\s*分/
    ]),
    extractScore([
      /表达呈现\s*[:：]\s*(\d+(?:\.\d+)?)/,
      /表达呈现[^\n]{0,20}?(\d+(?:\.\d+)?)\s*分/
    ]),
    extractScore([
      /互动承接\s*[:：]\s*(\d+(?:\.\d+)?)/,
      /互动(?:能力|承接)[^\n]{0,20}?(\d+(?:\.\d+)?)\s*分/
    ]),
    extractScore([
      /转化效率\s*[:：]\s*(\d+(?:\.\d+)?)/,
      /转化(?:效率|能力)?[^\n]{0,20}?(\d+(?:\.\d+)?)\s*分/
    ])
  ];

  [els.s1, els.s2, els.s3, els.s4, els.s5, els.s6].forEach((el, index) => {
    if (el) el.textContent = scoreValues[index];
  });
}

function updateEvaluationTags(markdown) {
  const text = String(markdown || "");
  const tags = [];
  const matchLine = (label) => {
    const match = text.match(new RegExp(`${label}\\s*[:：]\\s*([^\\n]+)`));
    return match ? match[1] : "";
  };
  const imageTypes = matchLine("主播画像归类");
  const styleTags = matchLine("风格标签");
  const commercialTags = matchLine("商业模式标签");
  const complianceLevel = matchLine("合规风控评级") || matchLine("Compliance_Level \\(合规风控评级\\)") || matchLine("Compliance_Level");
  const contentSchool = matchLine("流派与结构") || matchLine("Content_School \\(流派与结构\\)") || matchLine("Content_School");
  const personaEmpathy = matchLine("人设与共情能力") || matchLine("Persona_Empathy \\(人设与共情能力\\)") || matchLine("Persona_Empathy");
  const commercialLogic = matchLine("逼单与转化逻辑") || matchLine("Commercial_Logic \\(逼单与转化逻辑\\)") || matchLine("Commercial_Logic");
  const coreSummary = matchLine("一句话画像总结") || matchLine("Core_Summary \\(一句话画像总结\\)") || matchLine("Core_Summary");
  const primarySchool = normalizeAnchorPrimarySchool(contentSchool, [imageTypes, styleTags, commercialTags, personaEmpathy, commercialLogic, coreSummary, text.slice(0, 2000)].join(" "));
  if (primarySchool) tags.push(primarySchool);
  [styleTags, commercialTags, complianceLevel, personaEmpathy, commercialLogic, coreSummary]
    .filter(Boolean)
    .forEach((line) => {
      splitTagLine(line).forEach((item) => tags.push(item));
    });
  const uniqueTags = [...new Set(tags)].slice(0, 8);
  if (!uniqueTags.length) {
    els.evalTagRow.style.display = "none";
    els.evalTagRow.innerHTML = "";
    return;
  }
  els.evalTagRow.style.display = "flex";
  els.evalTagRow.innerHTML = uniqueTags.map((tag) => `<span class="eval-tag">${escapeHtml(tag)}</span>`).join("");
}

function splitTagLine(line) {
  return String(line || "")
    .split(/[、，,|／/]+/)
    .map((item) => cleanStructuredFieldValue(item))
    .filter(Boolean);
}

function cleanStructuredFieldValue(value) {
  let text = String(value || "").trim();
  if (!text) return "";
  text = text
    .replace(/^\s*[-*]\s*/, "")
    .replace(/\*\*/g, "")
    .replace(/^["'`]+|["'`]+$/g, "")
    .trim();
  while (/^[\[(【「『].*[\])】」』]$/.test(text)) {
    text = text.slice(1, -1).trim();
  }
  text = text
    .replace(/^[\[(【「『]\s*/, "")
    .replace(/\s*[\])】」』]$/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!text || /^未识别$|^暂无$|^null$|^undefined$/i.test(text)) return "";
  return text;
}

function normalizeComplianceLevelLabel(value) {
  const text = cleanStructuredFieldValue(value);
  if (!text) return "未识别";
  const normalized = text.toLowerCase();
  if (normalized === "high_risk" || normalized === "high-risk" || text === "高危" || text === "红区") return "红区";
  if (normalized === "gray_area" || normalized === "gray-area" || text === "灰区") return "灰区";
  if (normalized === "compliant" || text === "合规" || text === "绿区") return "绿区";
  if (normalized === "benchmark" || text === "标杆") return "标杆";
  return text;
}

function normalizeAnchorPrimarySchool(value, fallbackText = "") {
  const raw = cleanStructuredFieldValue(value);
  const haystack = `${raw} ${cleanStructuredFieldValue(fallbackText)}`.toLowerCase();
  if (!haystack.trim()) return "";
  for (const school of ANCHOR_PRIMARY_SCHOOLS) {
    if (haystack.includes(school.label.toLowerCase()) || haystack.includes(school.short.toLowerCase())) {
      return school.label;
    }
  }
  const scored = ANCHOR_PRIMARY_SCHOOLS
    .map((school) => ({
      label: school.label,
      score: school.aliases.reduce((sum, alias) => sum + (haystack.includes(String(alias).toLowerCase()) ? 1 : 0), 0)
    }))
    .sort((a, b) => b.score - a.score);
  return scored[0]?.score ? scored[0].label : raw;
}

function normalizeAnchorProfileTags(profile) {
  const primarySchool = normalizeAnchorPrimarySchool(
    profile?.contentSchool,
    [
      profile?.coreSummary,
      profile?.personaEmpathy,
      profile?.commercialLogic,
      ...(Array.isArray(profile?.classifications) ? profile.classifications : []),
      ...(Array.isArray(profile?.tags) ? profile.tags : [])
    ].join(" ")
  );
  const secondaryTags = [
    normalizeComplianceLevelLabel(profile?.complianceLevel),
    profile?.personaEmpathy,
    profile?.commercialLogic,
    profile?.coreSummary,
    ...(Array.isArray(profile?.tags) ? profile.tags : [])
  ].flatMap((item) => {
    const clean = cleanStructuredFieldValue(item);
    if (!clean || clean === primarySchool || normalizeAnchorPrimarySchool(clean) === primarySchool) return [];
    return splitTagLine(clean);
  }).filter((item) => item && item !== "未识别" && item !== primarySchool);
  const tags = [...new Set([primarySchool, ...secondaryTags].filter(Boolean))].slice(0, 8);
  return {
    contentSchool: primarySchool,
    classifications: primarySchool ? [primarySchool] : [],
    tags
  };
}

function normalizeMarkdownFieldLine(line) {
  return String(line || "")
    .replace(/^\s*[-*]\s*/, "")
    .replace(/\*\*/g, "")
    .trim();
}

function matchMarkdownField(text, label) {
  const lines = String(text || "").split(/\r?\n/);
  for (const rawLine of lines) {
    const line = normalizeMarkdownFieldLine(rawLine);
    const pattern = new RegExp(`^${label}\\s*[:：]\\s*(.+)$`);
    const match = line.match(pattern);
    if (match) return cleanStructuredFieldValue(match[1]);
  }
  return "";
}

function extractScoreMapFromMarkdown(markdown) {
  const text = String(markdown || "");
  const byLabel = (label) => {
    const escapedLabel = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const tableMatch = text.match(new RegExp(`\\|\\s*${escapedLabel}\\s*\\|\\s*([0-9]+(?:\\.[0-9]+)?)\\s*\\|`));
    if (tableMatch) return tableMatch[1];
    const lineMatch = text.match(new RegExp(`${escapedLabel}\\s*[:：]\\s*([0-9]+(?:\\.[0-9]+)?)`));
    return lineMatch ? lineMatch[1] : "—";
  };
  return {
    professional: byLabel("内容专业度"),
    compliance: byLabel("合规安全"),
    structure: byLabel("结构节奏"),
    delivery: byLabel("表达呈现"),
    interaction: byLabel("互动承接"),
    conversion: byLabel("转化效率")
  };
}

function extractAnchorProfileFromMarkdown(markdown) {
  const text = String(markdown || "");
  const scoreMap = extractScoreMapFromMarkdown(text);
  // 在解析源头就归一，下面 4 个调用点（主播档案 / 逐字稿 / 合规 / 案例）自动生效，
  // 不必逐个补丁 —— 也就不会再有人漏改。
  const anchorName = normalizeAnchorName(cleanStructuredFieldValue(
    matchMarkdownField(text, "主播名称") ||
    matchMarkdownField(text, "候选人名称") ||
    matchMarkdownField(text, "候选人") ||
    matchMarkdownField(text, "主播") ||
    ""
  ));
  const complianceLevel = cleanStructuredFieldValue(matchMarkdownField(text, "合规风控评级") || matchMarkdownField(text, "Compliance_Level \\(合规风控评级\\)") || matchMarkdownField(text, "Compliance_Level"));
  const rawContentSchool = cleanStructuredFieldValue(matchMarkdownField(text, "主流派标签") || matchMarkdownField(text, "流派与结构") || matchMarkdownField(text, "Content_School \\(流派与结构\\)") || matchMarkdownField(text, "Content_School"));
  const personaEmpathy = cleanStructuredFieldValue(matchMarkdownField(text, "人设与共情能力") || matchMarkdownField(text, "Persona_Empathy \\(人设与共情能力\\)") || matchMarkdownField(text, "Persona_Empathy"));
  const commercialLogic = cleanStructuredFieldValue(matchMarkdownField(text, "逼单与转化逻辑") || matchMarkdownField(text, "Commercial_Logic \\(逼单与转化逻辑\\)") || matchMarkdownField(text, "Commercial_Logic"));
  const coreSummary = cleanStructuredFieldValue(
    matchMarkdownField(text, "一句话画像总结") ||
    matchMarkdownField(text, "Core_Summary \\(一句话画像总结\\)") ||
    matchMarkdownField(text, "Core_Summary") ||
    matchMarkdownField(text, "面试结论") ||
    matchMarkdownField(text, "录用建议") ||
    matchMarkdownField(text, "综合结论")
  );
  const imageTypes = splitTagLine(matchMarkdownField(text, "主播画像归类"));
  const styleTags = splitTagLine(matchMarkdownField(text, "风格标签"));
  const commercialTags = splitTagLine(matchMarkdownField(text, "商业模式标签"));
  const contentSchool = normalizeAnchorPrimarySchool(rawContentSchool, [imageTypes.join(" "), styleTags.join(" "), commercialTags.join(" "), personaEmpathy, commercialLogic, coreSummary, text.slice(0, 3000)].join(" "));
  const structuredTags = [
    ...splitTagLine(complianceLevel),
    ...(contentSchool ? [contentSchool] : []),
    ...splitTagLine(personaEmpathy),
    ...splitTagLine(commercialLogic),
    ...splitTagLine(coreSummary)
  ];
  const evidenceLine = matchMarkdownField(text, "合规/违规证据") || matchMarkdownField(text, "Compliance_Evidence \\(合规/违规证据\\)") || matchMarkdownField(text, "Compliance_Evidence");
  return {
    anchorName,
    complianceLevel,
    contentSchool,
    personaEmpathy,
    commercialLogic,
    coreSummary,
    classifications: contentSchool ? [contentSchool] : imageTypes,
    tags: [...new Set([contentSchool, ...styleTags, ...commercialTags, ...structuredTags].filter(Boolean))].slice(0, 8),
    scores: scoreMap,
    evidence: {
      compliance: splitTagLine(String(evidenceLine || "").replace(/"/g, "")),
      summary: coreSummary ? [coreSummary] : []
    }
  };
}

// 入库用的主播名归一。
//
// 根因：AI 分析输出里的「主播名称」字段常直接抄上传文件名（形如
// 「价值探路_20260629_音频」），而 parsed.anchorName 的优先级高于所有兜底，
// 于是把下面这个本来就会去后缀的 deriveAnchorNameFromFileName 整个绕过去了 ——
// 这才是主播名被拆成多组的根因，光在展示层聚合只是治标。
//
// 与展示层共用 splitAnchorDisplayName 的同一套规则，保证「入库的名字」和
// 「展示层聚合出来的 base」始终相等，两边不会再跑偏。
function normalizeAnchorName(rawName) {
  const source = String(rawName || "").trim();
  if (!source) return "";
  // 去掉文件扩展名（AI 有时会把 .txt / .srt 一起吐出来）
  const withoutExt = source.replace(/\.[A-Za-z0-9]{1,5}$/, "").trim();
  const base = splitAnchorDisplayName(withoutExt).base;
  // 再清掉结尾的括号备注与残留分隔符
  const cleaned = base
    .replace(/[（(][^)）]*[）)]\s*$/, "")
    .replace(/[-_—–\s]+$/, "")
    .trim();
  // 逐级兜底，别把名字削没
  return cleaned || base || withoutExt;
}

function deriveAnchorNameFromFileName(fileName) {
  return normalizeAnchorName(fileName);
}

function extractEntityNameFromNotes(...sources) {
  const patterns = [
    /(?:主播名称|主播名|主播|候选人名称|候选人名|候选人|姓名)\s*[:：]\s*([^\n，,；;。]+)/i,
    /(?:本场主播|分析对象|面试对象)\s*[:：]\s*([^\n，,；;。]+)/i
  ];
  for (const source of sources) {
    const text = String(source || "").trim();
    if (!text) continue;
    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (match?.[1]) {
        const name = cleanStructuredFieldValue(match[1]).replace(/\s+/g, "");
        if (name && name.length <= 24) return name;
      }
    }
    const firstLine = text.split(/\r?\n/).map((line) => line.trim()).find(Boolean) || "";
    const firstLineName = firstLine.match(/^(?:主播名称|主播名|主播|候选人名称|候选人名|候选人|姓名)?\s*[:：]?\s*([\u4e00-\u9fa5A-Za-z0-9·]{2,16}(?:老师|哥|姐|先生|女士)?)$/);
    if (firstLineName?.[1]) {
      return cleanStructuredFieldValue(firstLineName[1]).replace(/\s+/g, "");
    }
  }
  return "";
}

function getDerivedAnchorName() {
  const fromNotes = extractEntityNameFromNotes(
    els.transcriptNotes?.value,
    els.evaluationNotes?.value,
    els.rsText?.value
  );
  if (fromNotes) return fromNotes;
  const fromTranscriptFile = deriveAnchorNameFromFileName(state.fileMeta.ts);
  if (fromTranscriptFile) return fromTranscriptFile;
  const fromResumeFile = deriveAnchorNameFromFileName(state.fileMeta.rs);
  if (fromResumeFile) return fromResumeFile;
  return "";
}

function getCurrentEntityName(reportType = getSelectedReportType()) {
  const fromNotes = extractEntityNameFromNotes(
    els.transcriptNotes?.value,
    els.evaluationNotes?.value,
    els.rsText?.value
  );
  if (fromNotes) return fromNotes;
  if (reportType === "newbieInterview") {
    const fromResumeFile = deriveAnchorNameFromFileName(state.fileMeta.rs);
    if (fromResumeFile) return fromResumeFile;
    const fromTranscriptFile = deriveAnchorNameFromFileName(state.fileMeta.ts);
    if (fromTranscriptFile) return fromTranscriptFile;
    return "";
  }
  return getDerivedAnchorName();
}

function getEvaluationNotesSummary() {
  const raw = String(els.evaluationNotes?.value || "").trim();
  if (!raw) return "";
  const firstLine = raw.split(/\r?\n/).map((line) => line.trim()).find(Boolean) || "";
  return firstLine.replace(/^[-*]\s*/, "").slice(0, 80);
}

function getTranscriptNotesSummary() {
  const raw = String(els.transcriptNotes?.value || "").trim();
  if (!raw) return "";
  const firstLine = raw.split(/\r?\n/).map((line) => line.trim()).find(Boolean) || "";
  return firstLine.replace(/^[-*]\s*/, "").slice(0, 80);
}

function extractAnchorProfilePayload(markdown) {
  const reportType = getSelectedReportType();
  const parsed = extractAnchorProfileFromMarkdown(markdown);
  const anchorName = parsed.anchorName || getCurrentEntityName(reportType) || (reportType === "newbieInterview" ? "未命名候选人" : "未命名主播");
  const safeBaseId = normalizeMarkdownFieldLine(anchorName).replace(/[^\u4e00-\u9fa5a-zA-Z0-9_-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  return {
    anchorName,
    analyzedAt: new Date().toISOString(),
    reportType,
    aiMeta: state.lastAiMeta ? {
      providerId: state.lastAiMeta.providerId || "",
      providerLabel: state.lastAiMeta.providerLabel || "",
      model: state.lastAiMeta.model || "",
      fallbackCount: Number(state.lastAiMeta.fallbackCount || 0)
    } : null,
    institutionScene: reportType === "anchorEvaluation" ? (els.evaluationNotes?.value?.trim() || "") : (els.transcriptNotes?.value?.trim() || ""),
    liveTheme: reportType === "anchorEvaluation" ? getEvaluationNotesSummary() : (getTranscriptNotesSummary() || "新人面试分析"),
    complianceLevel: parsed.complianceLevel,
    contentSchool: parsed.contentSchool,
    personaEmpathy: parsed.personaEmpathy,
    commercialLogic: parsed.commercialLogic,
    coreSummary: parsed.coreSummary,
    classifications: parsed.classifications,
    tags: parsed.tags,
    scores: parsed.scores,
    evidence: parsed.evidence,
    markdown,
    id: safeBaseId || `anchor-${Date.now()}`
  };
}

function extractComplianceContext(markdown, phrase) {
  const text = String(markdown || "");
  const cleanPhrase = String(phrase || "").trim();
  if (!cleanPhrase) return "";
  const reportBody = text.includes("\n---\n") ? text.split("\n---\n").slice(1).join("\n---\n") : text;
  const normalizedBody = reportBody
    .replace(/\*\*/g, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\|/g, " ")
    .replace(/\r/g, "");
  const candidates = normalizedBody
    .split(/\n{2,}/)
    .map((block) => block.replace(/\n/g, " ").replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const matchedBlock = candidates.find((block) => block.includes(cleanPhrase));
  if (matchedBlock) {
    const idx = matchedBlock.indexOf(cleanPhrase);
    const start = Math.max(0, idx - 40);
    const end = Math.min(matchedBlock.length, idx + cleanPhrase.length + 60);
    return matchedBlock.slice(start, end).trim();
  }
  const index = normalizedBody.indexOf(cleanPhrase);
  if (index < 0) return cleanPhrase;
  const start = Math.max(0, index - 40);
  const end = Math.min(normalizedBody.length, index + cleanPhrase.length + 60);
  return normalizedBody.slice(start, end).replace(/\s+/g, " ").trim();
}

function normalizeComplianceContextDisplay(context, phrase) {
  const cleanContext = String(context || "")
    .replace(/\*\*/g, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\|/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const cleanPhrase = String(phrase || "").trim();
  if (!cleanContext) return cleanPhrase;
  if (!cleanPhrase) return cleanContext;
  const index = cleanContext.indexOf(cleanPhrase);
  if (index < 0) return cleanContext;
  const start = Math.max(0, index - 40);
  const end = Math.min(cleanContext.length, index + cleanPhrase.length + 60);
  return cleanContext.slice(start, end).trim();
}

function hydrateAnchorProfile(profile) {
  const latestSnapshot = Array.isArray(profile?.snapshots) && profile.snapshots.length
    ? profile.snapshots[profile.snapshots.length - 1]
    : null;
  const derived = latestSnapshot?.markdown ? extractAnchorProfileFromMarkdown(latestSnapshot.markdown) : null;
  const cleanedTags = [...new Set((Array.isArray(profile?.tags) ? profile.tags : []).map((item) => cleanStructuredFieldValue(item)).filter(Boolean))];
  const cleanedEvidence = Array.isArray(profile?.evidence?.compliance)
    ? profile.evidence.compliance.map((item) => cleanStructuredFieldValue(item)).filter(Boolean)
    : [];
  const baseProfile = {
    ...profile,
    complianceLevel: cleanStructuredFieldValue(profile?.complianceLevel || derived?.complianceLevel || ""),
    contentSchool: cleanStructuredFieldValue(profile?.contentSchool || derived?.contentSchool || ""),
    personaEmpathy: cleanStructuredFieldValue(profile?.personaEmpathy || derived?.personaEmpathy || ""),
    commercialLogic: cleanStructuredFieldValue(profile?.commercialLogic || derived?.commercialLogic || ""),
    coreSummary: cleanStructuredFieldValue(profile?.coreSummary || derived?.coreSummary || ""),
    classifications: (Array.isArray(profile?.classifications) && profile.classifications.length)
      ? profile.classifications.map((item) => cleanStructuredFieldValue(item)).filter(Boolean)
      : (derived?.classifications || []),
    tags: cleanedTags.length ? cleanedTags : (derived?.tags || []),
    scores: Object.values(profile?.scores || {}).some((value) => value && value !== "—") ? profile.scores : (derived?.scores || profile?.scores || {}),
    evidence: cleanedEvidence.length
      ? { ...(profile?.evidence || {}), compliance: cleanedEvidence, summary: (Array.isArray(profile?.evidence?.summary) ? profile.evidence.summary : []).map((item) => cleanStructuredFieldValue(item)).filter(Boolean) }
      : (derived?.evidence || profile?.evidence || {})
  };
  const normalized = normalizeAnchorProfileTags(baseProfile);
  // 展示用的主播名：剥掉「_20260629_早场_音频」这类场次后缀，
  // 让同一主播的不同场次在列表里能聚合到一起（数据库里的 anchorName 不动）
  const nameParts = splitAnchorDisplayName(baseProfile.anchorName);
  return {
    ...baseProfile,
    contentSchool: normalized.contentSchool || baseProfile.contentSchool,
    classifications: normalized.classifications.length ? normalized.classifications : baseProfile.classifications,
    tags: normalized.tags.length ? normalized.tags : baseProfile.tags,
    anchorDisplayName: nameParts.base,
    anchorSessionDate: nameParts.sessionDate
  };
}

// 取同属一个主播（同名不同场次）的全部档案
function getAnchorProfilesOf(baseName) {
  const target = String(baseName || "").trim();
  if (!target) return [];
  return (Array.isArray(state.anchorProfiles) ? state.anchorProfiles : [])
    .map(hydrateAnchorProfile)
    .filter((item) => item.anchorDisplayName === target);
}

function formatDateTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  const hh = String(date.getHours()).padStart(2, "0");
  const mi = String(date.getMinutes()).padStart(2, "0");
  return `${mm}-${dd} ${hh}:${mi}`;
}

function extractSnapshotConclusion(markdown) {
  const text = String(markdown || "");
  if (!text.trim()) return "暂无本次分析摘要";
  if (isHtmlReportContent(text)) {
    const html = unwrapHtmlReportContent(text)
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
      .replace(/<!doctype[^>]*>/gi, "")
      .replace(/<\/?(html|head|body|meta|link)[^>]*>/gi, "");
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const headingMatch = html.match(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i);
    const textSource = (titleMatch?.[1] || headingMatch?.[1] || html)
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/\s+/g, " ")
      .trim();
    if (textSource && !/^<!doctype html>?$/i.test(textSource)) {
      return textSource.slice(0, 56);
    }
    return "HTML 报告已生成";
  }
  const preferredLabels = [
    "一句话画像总结",
    "核心总结",
    "综合结论",
    "总体结论",
    "面试结论",
    "结论"
  ];
  for (const label of preferredLabels) {
    const value = cleanStructuredFieldValue(matchMarkdownField(text, label));
    if (value) return value;
  }
  const cleaned = text
    .replace(/\*\*/g, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\|/g, " ")
    .replace(/\r/g, "")
    .split(/\n+/)
    .map((line) => line.trim())
    .filter((line) => line && !/^第.+步/.test(line) && !/^表\d+/.test(line));
  const firstSentence = cleaned.find((line) => line.length >= 12) || "";
  return firstSentence ? firstSentence.slice(0, 48) : "暂无本次分析摘要";
}

function splitTranscriptBlocks(text) {
  const normalized = String(text || "").replace(/\r/g, "").trim();
  if (!normalized) return [];
  const paragraphBlocks = normalized
    .split(/\n{2,}/)
    .map((block) => block.split("\n").map((line) => line.trim()).filter(Boolean).join(" "))
    .map((block) => block.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  if (paragraphBlocks.length >= 3) return paragraphBlocks;

  const lines = normalized
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length >= 6) {
    const groups = [];
    let current = "";
    for (const line of lines) {
      if ((current + " " + line).length > 220 && current) {
        groups.push(current.trim());
        current = line;
      } else {
        current += (current ? " " : "") + line;
      }
    }
    if (current) groups.push(current.trim());
    if (groups.length >= 2) return groups;
  }

  const sentences = normalized
    .split(/(?<=[。！？!?])/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (sentences.length <= 4) return [normalized];
  const groups = [];
  let current = "";
  for (const sentence of sentences) {
    if ((current + sentence).length > 240 && current) {
      groups.push(current.trim());
      current = sentence;
    } else {
      current += (current ? "" : "") + sentence;
    }
  }
  if (current) groups.push(current.trim());
  return groups.length ? groups : [normalized];
}

function inferTranscriptChapterTitle(text, index, total) {
  const block = String(text || "");
  if (!block) return `章节 ${index + 1}`;
  if (index === 0 && /(大家好|晚上好|欢迎|开播|先说|今天聊|早上好)/.test(block)) return "开场定调";
  if (/(评论|弹幕|有人问|你们问|回复|答疑|讲到这里)/.test(block)) return "互动答疑";
  if (/(点赞|关注|灯牌|福袋|留资|私信|预约|进群|点个)/.test(block)) return "互动转化";
  if (/(风险|不构成投资建议|仅供参考|仓位|止损|控制风险)/.test(block)) return "风险提示";
  if (/(黄金|美股|A股|指数|板块|市场|宏观|资金|情绪|走势|成交量|题材)/.test(block)) return "行情观点";
  if (index === total - 1 && /(总结|收一下|最后|回到|结尾|今天就到这)/.test(block)) return "收口总结";
  return `章节 ${index + 1}`;
}

function extractTranscriptChapters(text) {
  const blocks = splitTranscriptBlocks(text).slice(0, 24);
  return blocks.map((block, index) => ({
    id: `chapter-${index + 1}`,
    order: index + 1,
    title: inferTranscriptChapterTitle(block, index, blocks.length),
    preview: block.slice(0, 72),
    text: block,
    charCount: block.length
  }));
}

// ── 行标识指纹 ───────────────────────────────────────────────────────────────
// 逐字稿 / 分析报告的 id 原本写成 `transcript-${Date.now()}`、`report-${...}-${Date.now()}`，
// 时间戳每次都变 → 后端虽然用的是 ON DUPLICATE KEY UPDATE，主键却永远撞不上，
// 于是「同一个主播的同一份逐字稿」每分析一次就新增一行：报告库曾积出 7 条同源报告，
// 逐字稿库也曾积出重复行。后端本来就是按 id 做 upsert 的，缺的只是一个稳定 id。
//
// 改用「正文内容指纹」作为行标识：同一份逐字稿 → 同一个 id → 命中 upsert 就地更新，
// 不同逐字稿 → 不同 id → 各自独立成行。
// 哈希前先剥掉全部空白字符：同一份稿子换个换行/缩进再入库不该被当成新稿子。
// （中文逐字稿里空白不承载语义，去掉不会把两篇不同的稿子误判成同一篇。）
function stableTextFingerprint(value) {
  const source = String(value || "").replace(/\s+/g, "");
  if (!source) return "";
  // FNV-1a 32 位：纯整数运算，跨浏览器/跨次运行结果一致
  let hash = 0x811c9dc5;
  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36);
}

function extractTranscriptLibraryPayload(markdown) {
  const reportType = getSelectedReportType();
  if (!["anchorEvaluation", "newbieInterview"].includes(reportType)) return null;
  const transcriptText = String(mergeTextInputs(state.fileData.ts, els.tsText.value) || "").trim();
  if (!transcriptText) return null;
  const parsed = extractAnchorProfileFromMarkdown(markdown || "");
  const anchorName = parsed.anchorName || getCurrentEntityName(reportType) || (reportType === "newbieInterview" ? "未命名候选人" : "未命名主播");
  const transcriptFingerprint = stableTextFingerprint(transcriptText);
  return {
    id: `transcript-${transcriptFingerprint || Date.now()}`,
    anchorName,
    analyzedAt: new Date().toISOString(),
    reportType,
    institutionScene: reportType === "anchorEvaluation" ? (els.evaluationNotes?.value?.trim() || "") : (els.transcriptNotes?.value?.trim() || ""),
    liveTheme: reportType === "anchorEvaluation" ? getEvaluationNotesSummary() : (getTranscriptNotesSummary() || "新人面试分析"),
    sourceFileName: state.fileMeta.ts || "",
    transcriptText,
    chapters: extractTranscriptChapters(transcriptText)
  };
}

// ── 显示层主播名归一（逐字稿库 / 主播资料库 / 蒸馏库共用）─────────────────
// 入库时主播名直接取了文件名，形如「价值探路_20260629_音频」「旗帜鲜明_20260629_早场_音频」。
// 同一个主播的不同场次因此被拆成多组：价值探路 0622 / 0629 在列表里是两个主播。
// 这里只在展示层把日期、场次、介质这些噪声段剥掉，用来聚合和显示，不动数据库。
const TRANSCRIPT_NAME_NOISE = new Set([
  "音频", "视频", "原文", "转录", "转写", "录音", "录屏", "txt", "srt", "mp3", "mp4",
  "早场", "午场", "晚场", "上午场", "下午场", "夜场", "盘前", "盘中", "盘后", "加场"
]);

function splitAnchorDisplayName(rawName) {
  const source = String(rawName || "").trim();
  if (!source) return { base: "", sessionDate: "", raw: source };
  // 必须先把日期整体抠出来、再按分隔符切段 —— 否则 "2026-06-22" 会被 - 切成
  // 2026 / 06 / 22 三段，每段都认不出是日期，反倒留在名字里变成「XX_2026_06_22」。
  let sessionDate = "";
  const rest = source.replace(
    /(?:20\d{2}年\d{1,2}月\d{1,2}日(?:\d{1,2}时(?:\d{1,2}分)?(?:\d{1,2}秒)?)?|20\d{2}[-_.]\d{1,2}[-_.]\d{1,2}|20\d{6})/,
    (matched) => {
      if (!sessionDate) sessionDate = matched;
      return "_";
    }
  );
  const parts = rest.split(/[_\s\-—–]+/).filter(Boolean);
  const baseParts = [];
  for (const part of parts) {
    if (/^\d{6}$/.test(part)) {
      if (!sessionDate) sessionDate = part;
      continue;
    }
    if (TRANSCRIPT_NAME_NOISE.has(part.toLowerCase())) continue;
    baseParts.push(part);
  }
  // 全是噪声段（极端情况）时退回原名，别把名字削没了
  return {
    base: baseParts.join("_") || source,
    sessionDate,
    raw: source
  };
}

function getAnchorDisplayBase(rawName) {
  return splitAnchorDisplayName(rawName).base;
}

function getTranscriptSessionsOf(baseName) {
  return (Array.isArray(state.transcriptEntries) ? state.transcriptEntries : [])
    .filter((item) => getAnchorDisplayBase(item.anchorName) === baseName);
}

// 逐字稿里每段发言都带「发言人   00:20」时间码，章节结构里也保留了它。
// 原来只渲染文字，时间信息白白丢掉；提取出来既能显示在章节卡上，
// 也能作为「点击章节跳到原文」的锚点（比按文本匹配稳得多）。
function extractChapterTimeCode(text) {
  const source = String(text || "");
  const patterns = [
    /发言人\s*(\d{1,2}:\d{2}(?::\d{2})?)/,
    /\[(\d{1,2}:\d{2}(?::\d{2})?)\]/,
    /(?:^|\s)(\d{1,2}:\d{2}:\d{2})(?=\s|$)/,
    /(?:^|\s)(\d{1,2}:\d{2})(?=\s)/
  ];
  for (const pattern of patterns) {
    const matched = source.match(pattern);
    if (matched?.[1]) return matched[1];
  }
  return "";
}

function escapeRegExp(value) {
  return String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// 把逐字稿正文渲染成可定位、可高亮的 HTML。
// 逐行渲染（而不是整块 pre-wrap）是为了给带时间码的行打上 data-time，
// 章节点击时直接 querySelector 定位，不用做模糊文本匹配。
function buildTranscriptBodyHtml(text, keyword) {
  const raw = String(text || "");
  if (!raw) return { html: "", hits: 0 };
  const needle = String(keyword || "").trim();
  const lines = raw.replace(/\r/g, "").split("\n");
  let hits = 0;
  let timeSeq = 0;
  const html = lines.map((line) => {
    if (!line.trim()) return `<div class="ts-line-gap"></div>`;
    const timeMatch = line.match(/^\s*(?:发言人\s*)?(\d{1,2}:\d{2}(?::\d{2})?)\s*$/)
      || line.match(/发言人\s*(\d{1,2}:\d{2}(?::\d{2})?)/);
    // 时间码可能重复（多段都是 00:00 起头），只按值定位会跳错行。
    // 章节本来就是按原文顺序切出来的，所以额外记一个「第几个时间码」，
    // 定位时用序号而不是值，重复时间码也能跳准。
    let timeAttr = "";
    if (timeMatch?.[1]) {
      timeAttr = ` data-ts-time="${escapeHtml(timeMatch[1])}" data-ts-seq="${timeSeq}"`;
      timeSeq += 1;
    }
    let body = escapeHtml(line);
    if (needle) {
      const pattern = new RegExp(`(${escapeRegExp(needle)})`, "gi");
      body = body.replace(pattern, (matched) => {
        hits += 1;
        // body 已经过 escapeHtml，matched 里不可能带标签，直接包 mark 是安全的
        return `<mark class="ts-hit">${matched}</mark>`;
      });
    }
    return `<div class="ts-line"${timeAttr}>${body}</div>`;
  }).join("");
  return { html, hits };
}

function getDedupedTranscriptEntries(entries) {
  const list = Array.isArray(entries) ? entries.slice() : [];
  const ordered = list.sort((a, b) => new Date(b?.analyzedAt || b?.updatedAt || 0) - new Date(a?.analyzedAt || a?.updatedAt || 0));
  const seen = new Set();
  const deduped = [];
  for (const item of ordered) {
    const transcriptKey = String(item?.transcriptText || "").replace(/\s+/g, " ").trim();
    const fallbackKey = [
      String(item?.anchorName || "").trim().toLowerCase(),
      String(item?.sourceFileName || "").trim().toLowerCase()
    ].join("::");
    const key = transcriptKey || fallbackKey;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
  }
  return deduped;
}
