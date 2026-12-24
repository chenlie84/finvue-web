/* FinVue legacy module: 10-prompt-ui (index.html 拆分产物, 顺序敏感, 勿单独调整顺序) */
function setNav(el) {
  el.closest("nav").querySelectorAll(".nav-item").forEach((n) => n.classList.remove("active"));
  el.classList.add("active");
}

function selectRole(el) {
  document.querySelectorAll(".role-chip").forEach((c) => c.classList.remove("active"));
  el.classList.add("active");
}

function btChip(el) {
  el.closest("div").querySelectorAll(".bt-chip").forEach((c) => c.classList.remove("active"));
  el.classList.add("active");
}

function toggleAdvancedPromptSettings(forceExpanded) {
  const panel = document.getElementById("advancedPromptPanel");
  const body = document.getElementById("advancedPromptBody");
  const toggle = document.getElementById("advancedPromptToggle");
  const toggleLabel = document.getElementById("advancedPromptToggleLabel");
  if (!panel || !body) return;
  // 当前展开状态：body display !== "none"
  const isExpanded = body.style.display !== "none";
  const nextExpanded = typeof forceExpanded === "boolean" ? forceExpanded : !isExpanded;
  panel.querySelector(".task-config-row").hidden = !nextExpanded;
  body.style.display = nextExpanded ? "flex" : "none";
  if (toggle) toggle.classList.toggle("collapsed", !nextExpanded);
  if (toggleLabel) toggleLabel.textContent = nextExpanded ? "折叠" : "展开";
  // 同步 caret 方向
  const caret = toggle?.querySelector(".caret");
  if (caret) caret.textContent = nextExpanded ? "▴" : "▾";
}

function toggleTranscriptExpand(forceExpanded) {
  const body = document.getElementById("transcriptExpandBody");
  const btn = document.getElementById("transcriptExpandBtn");
  if (!body || !btn) return;
  const isCollapsed = body.classList.contains("hidden") || body.style.display === "none";
  const nextExpanded = typeof forceExpanded === "boolean" ? forceExpanded : isCollapsed;
  if (nextExpanded) {
    body.classList.remove("hidden");
    body.style.display = "block";
  } else {
    body.classList.add("hidden");
    body.style.display = "none";
  }
  btn.classList.toggle("collapsed", !nextExpanded);
  const caret = btn.querySelector(".caret");
  const label = document.getElementById("transcriptExpandLabel");
  if (caret) caret.textContent = nextExpanded ? "▾" : "▸";
  if (label) label.textContent = nextExpanded ? "折叠" : "展开";
}

function refreshPromptSourcePanels() {
  if (els.liveSystemPromptMirror && document.activeElement !== els.liveSystemPromptMirror) {
    els.liveSystemPromptMirror.value = els.systemPrompt.value || "";
  }
  updatePromptEditingStatus();
  updateTaskConfigSummary();
}

async function fetchMetricsAnchorPayload(options = {}) {
  const start = String(options.start || "").trim();
  const end = String(options.end || "").trim();
  if (window.AnchorDashboardApi?.fetchWeekly) {
    return window.AnchorDashboardApi.fetchWeekly({
      force: Boolean(options.force),
      start,
      end
    });
  }
  const params = new URLSearchParams();
  if (options.force) params.set("force", "1");
  if (start) params.set("start", start);
  if (end) params.set("end", end);
  const query = params.toString();
  const response = await fetch(`/api/anchor-dashboard/weekly${query ? `?${query}` : ""}`);
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "读取直播数据失败");
  return payload;
}

function renderMetricsAnchorOptions(options = []) {
  if (!els.metricsAnchorSelect) return;
  const currentValue = String(els.metricsAnchorSelect.value || "").trim();
  const nextOptions = Array.isArray(options) ? options.slice() : [];
  state.metricsAnchorOptions = nextOptions;
  const html = ['<option value="">请选择主播</option>'].concat(
    nextOptions.map((item) => `<option value="${escapeHtml(item.account || "")}">${escapeHtml(item.account || "未命名主播")}</option>`)
  ).join("");
  els.metricsAnchorSelect.innerHTML = html;
  const exists = nextOptions.some((item) => String(item.account || "") === currentValue);
  if (exists) {
    els.metricsAnchorSelect.value = currentValue;
  }
}

function setMetricsAnchorLoading(loading, message = "") {
  if (els.metricsAnchorRefreshBtn) {
    els.metricsAnchorRefreshBtn.disabled = loading;
    els.metricsAnchorRefreshBtn.textContent = loading ? "刷新中..." : "刷新主播";
  }
  if (els.metricsAnchorLoadBtn) {
    els.metricsAnchorLoadBtn.disabled = loading;
    els.metricsAnchorLoadBtn.textContent = loading ? "载入中..." : "载入数据";
  }
  if (message && els.metricsAnchorMeta) {
    els.metricsAnchorMeta.textContent = message;
  }
}

async function loadMetricsAnchorOptions(force = false) {
  try {
    ensureMetricsAnchorRangeDefaults();
    if (els.metricsAnchorStart && !els.metricsAnchorStart.value) els.metricsAnchorStart.value = state.metricsAnchorRange.start;
    if (els.metricsAnchorEnd && !els.metricsAnchorEnd.value) els.metricsAnchorEnd.value = state.metricsAnchorRange.end;
    const start = String(els.metricsAnchorStart?.value || state.metricsAnchorRange.start || "").trim();
    const end = String(els.metricsAnchorEnd?.value || state.metricsAnchorRange.end || "").trim();
    state.metricsAnchorRange = { start, end };
    setMetricsAnchorLoading(true, "正在读取已接入主播列表…");
    const payload = await fetchMetricsAnchorPayload({ force, start, end });
    const anchors = Array.isArray(payload.anchors) ? payload.anchors.slice() : [];
    anchors.sort((a, b) => String(a.account || "").localeCompare(String(b.account || ""), "zh-CN"));
    renderMetricsAnchorOptions(anchors);
    const latestText = payload.refresh_stats?.latest_live_time || payload.refresh_stats?.latest_live_date || "—";
    if (els.metricsAnchorMeta) {
      els.metricsAnchorMeta.textContent = `已接入 ${anchors.length} 位主播 · 最新抓取 ${latestText}`;
    }
    if (els.metricsAnchorHint) {
      els.metricsAnchorHint.textContent = anchors.length
        ? "选主播和时间段后，系统会把该主播区间内的大盘指标整理成摘要，直接参与本次分析。"
        : "当前时间段内没有读到主播数据，请调整日期后重试。";
    }
  } catch (error) {
    if (els.metricsAnchorMeta) els.metricsAnchorMeta.textContent = "主播数据读取失败";
    if (els.metricsAnchorHint) els.metricsAnchorHint.textContent = error.message || "读取失败";
    renderMetricsAnchorOptions([]);
  } finally {
    setMetricsAnchorLoading(false);
  }
}

function buildConnectedAnchorMetricsSummary(anchor, range = {}) {
  if (!anchor) return "";
  const lines = [
    `主播：${anchor.account || "未命名主播"}`,
    `统计区间：${range.start || "未指定"} 至 ${range.end || "未指定"}`,
    `最新统计周：${anchor.week_start || "未提供"} / 月份：${anchor.calendar_month || "未提供"}`,
    `平均在线（ACU）：${anchor.acu ?? "—"}`,
    `平均停留：${anchor.retention != null ? `${Number(anchor.retention).toFixed(2)} 分钟` : "—"}`,
    `转粉率：${anchor.follow_rate != null ? `${(Number(anchor.follow_rate) * 100).toFixed(2)}%` : "—"}`,
    `互动率：${anchor.interaction_rate != null ? `${(Number(anchor.interaction_rate) * 100).toFixed(2)}%` : "—"}`,
    `月观看人数：${anchor.monthly_watchUcnt ?? "—"}`,
    `月新增关注：${anchor.monthly_followUcnt ?? "—"}`,
    `月收入：${anchor.monthly_income ?? "—"}`,
    `当前粉丝：${anchor.current_fans ?? "—"}`,
    `违规次数：${anchor.violation_count ?? 0} / 合规 veto：${anchor.compliance_veto ? "是" : "否"}`,
    `系统状态：${anchor.system_status || "未判断"} / 系统动作：${anchor.system_action || "未给出"}`,
    `人工动作：${anchor.action || "未给出"} / 象限：${anchor.quadrant || "未划分"}`,
    `通过情况：${anchor.pass_ratio || "—"} / ROI：${anchor.roi ?? "—"} / 投流：${anchor.spend ?? 0}`
  ];
  const anomalies = Array.isArray(anchor.anomalies) ? anchor.anomalies : [];
  if (anomalies.length) {
    lines.push(`异常提醒：${anomalies.map((item) => `${item.title || "异常"}${item.detail ? `（${item.detail}）` : ""}`).join("；")}`);
  }
  const states = anchor.states && typeof anchor.states === "object" ? anchor.states : {};
  const statePairs = Object.entries(states).map(([key, value]) => `${key}=${value}`);
  if (statePairs.length) {
    lines.push(`阈值状态：${statePairs.join("；")}`);
  }
  return lines.join("\n");
}

async function loadConnectedAnchorMetrics() {
  try {
    ensureMetricsAnchorRangeDefaults();
    const account = String(els.metricsAnchorSelect?.value || "").trim();
    const start = String(els.metricsAnchorStart?.value || state.metricsAnchorRange.start || "").trim();
    const end = String(els.metricsAnchorEnd?.value || state.metricsAnchorRange.end || "").trim();
    if (!account) throw new Error("请先选择主播");
    if (!start || !end) throw new Error("请先选择完整日期范围");
    state.metricsAnchorRange = { start, end };
    setMetricsAnchorLoading(true, "正在载入主播直播数据…");
    const payload = await fetchMetricsAnchorPayload({ force: true, start, end });
    const anchors = Array.isArray(payload.anchors) ? payload.anchors : [];
    renderMetricsAnchorOptions(anchors);
    const anchor = anchors.find((item) => String(item.account || "").trim() === account);
    if (!anchor) throw new Error("当前日期范围内没有找到该主播数据");
    const summary = buildConnectedAnchorMetricsSummary(anchor, { start, end });
    state.fileData.metricsConnected = summary;
    rebuildMetricsRawText();
    if (els.metricsAnchorMeta) {
      els.metricsAnchorMeta.textContent = `${account} · ${start} 至 ${end}`;
    }
    showToast("已载入已接入直播数据");
  } catch (error) {
    showToast(error.message || "载入主播数据失败");
  } finally {
    setMetricsAnchorLoading(false);
  }
}

function updatePromptEditingStatus() {
  if (!els.promptEditingStatus) return;
  
  // 获取角色名字
  const roleLabel = getRoleDefinition(state.currentRoleKey)?.label || "未命名角色";
  
  // 获取提示词名字
  let taskLabel = "未选择提示词";
  if (state.currentTaskKey.startsWith('preset:')) {
    const presetId = state.currentTaskKey.replace('preset:', '');
    const preset = state.promptPresets.find(p => p.id === presetId);
    taskLabel = preset?.name || "预设提示词";
  } else if (state.currentTaskKey) {
    const taskDef = getTaskDefinition(state.currentTaskKey);
    taskLabel = taskDef?.label || "自定义提示词";
  }
  
  els.promptEditingStatus.textContent = `当前编辑：${roleLabel} / ${taskLabel}`;
}

// 顶部"任务配置"面板的摘要文字：当前模式 / 路由 / 提示词 一行
function updateTaskConfigSummary() {
  const el = document.getElementById("taskConfigSummary");
  if (!el) return;
  // 1. 分析模式
  const mode = getSelectedReportType();
  const modeLabel = mode === "newbieInterview" ? "新人面试" : "主播评价";
  // 2. AI 路由
  const modelSelect = document.getElementById("live-model-select");
  const modelLabel = modelSelect && modelSelect.value
    ? (modelSelect.options[modelSelect.selectedIndex]?.text || "自定义模型")
    : "默认路由池";
  // 3. 提示词
  const taskKey = state.currentTaskKey || "evaluation";
  let taskLabel = "内置分析提示词";
  if (taskKey.startsWith("preset:")) {
    const id = taskKey.replace("preset:", "");
    const preset = state.promptPresets.find(p => p.id === id);
    taskLabel = preset?.name || "我的提示词";
  } else if (taskKey.startsWith("builtin:")) {
    // 内置模板已下线，builtin 开头视为自定义
    taskLabel = "内置分析提示词";
  } else if (taskKey && taskKey !== "evaluation") {
    const def = getTaskDefinition(taskKey);
    if (def) taskLabel = def.label || "自定义提示词";
  }
  el.textContent = `${modeLabel} · ${modelLabel} · ${taskLabel}`;
}

function normalizeSectionTitle(title) {
  const value = String(title || "").trim();
  if (!value) return "";
  return value.startsWith("【") ? value : `【${value}】`;
}

function parseBracketSections(text) {
  const lines = String(text || "").replace(/\r/g, "").split("\n");
  const sections = [];
  let current = null;
  lines.forEach((line) => {
    const trimmed = line.trim();
    if (/^【.+】$/.test(trimmed)) {
      current = { title: trimmed, lines: [] };
      sections.push(current);
      return;
    }
    if (!current) {
      current = { title: "", lines: [] };
      sections.push(current);
    }
    current.lines.push(line);
  });
  return sections.map((section) => ({
    title: section.title,
    body: section.lines.join("\n").trim()
  })).filter((section) => section.title || section.body);
}

function extractManualMetricsNotes(rawText) {
  const text = String(rawText || "").trim();
  if (!text) return "";
  const sections = parseBracketSections(text);
  if (!sections.length) return text;
  const manualSection = sections.find((section) => section.title === "【手动补充直播数据说明】");
  if (manualSection) return manualSection.body;
  const autoTitles = new Set(["【已接入直播数据】", "【直播数据文件摘要】", "【追加融合报告补充】"]);
  const hasKnownAuto = sections.some((section) => autoTitles.has(section.title));
  if (!hasKnownAuto && sections.length === 1 && !sections[0].title) {
    return sections[0].body;
  }
  return sections
    .filter((section) => !autoTitles.has(section.title))
    .map((section) => section.body)
    .filter(Boolean)
    .join("\n\n")
    .trim();
}

function buildAutoMetricsSummary() {
  const sections = [
    { title: "已接入直播数据", value: state.fileData.metricsConnected },
    { title: "直播数据文件摘要", value: state.fileData.metricsFile },
    { title: "追加融合报告补充", value: state.fileData.metricsSupplement }
  ].filter((item) => String(item.value || "").trim());
  state.fileData.metrics = sections.map((item) => `${normalizeSectionTitle(item.title)}\n${String(item.value).trim()}`).join("\n\n").trim();
  return state.fileData.metrics;
}

function rebuildMetricsRawText(options = {}) {
  if (!els.metricsRawText) return;
  const preserveManual = options.preserveManual !== false;
  const manualNotes = preserveManual ? extractManualMetricsNotes(els.metricsRawText.value) : "";
  const autoSummary = buildAutoMetricsSummary();
  if (autoSummary && manualNotes) {
    els.metricsRawText.value = `${autoSummary}\n\n【手动补充直播数据说明】\n${manualNotes}`;
    return;
  }
  if (autoSummary) {
    els.metricsRawText.value = autoSummary;
    return;
  }
  els.metricsRawText.value = manualNotes;
}

function parseSupplementTrendRows(text) {
  const lines = String(text || "").replace(/\r/g, "").split("\n");
  const startIndex = lines.findIndex((line) => line.trim() === "## 趋势数据");
  if (startIndex === -1) return [];
  const collected = [];
  for (let index = startIndex + 1; index < lines.length; index += 1) {
    const line = lines[index];
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith("## ")) break;
    if (!trimmed.startsWith("|")) continue;
    const cells = trimmed.slice(1, trimmed.endsWith("|") ? -1 : undefined).split("|").map((item) => item.trim());
    if (!collected.length) {
      collected.push(cells);
      continue;
    }
    if (/^---+$/.test(cells[0].replace(/\s+/g, ""))) continue;
    if (cells.length === collected[0].length) {
      collected.push(cells);
    }
  }
  if (collected.length < 2) return [];
  const header = collected[0];
  return collected.slice(1).map((cells) => {
    const row = {};
    header.forEach((key, index) => {
      row[key] = cells[index] ?? "";
    });
    return row;
  });
}

function parseSupplementTranscriptSamples(text) {
  const lines = String(text || "").replace(/\r/g, "").split("\n");
  const startIndex = lines.findIndex((line) => line.trim() === "## 文字记录");
  if (startIndex === -1) return [];
  return lines
    .slice(startIndex + 1)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 5);
}

function extractMarkdownSection(text, heading) {
  const lines = String(text || "").replace(/\r/g, "").split("\n");
  const headingPattern = new RegExp(`^#{2,3}\\s+${heading}\\s*$`);
  const startIndex = lines.findIndex((line) => headingPattern.test(line.trim()));
  if (startIndex === -1) return "";
  const collected = [];
  for (let index = startIndex + 1; index < lines.length; index += 1) {
    const trimmed = lines[index].trim();
    if (/^#{1,3}\s+/.test(trimmed)) break;
    collected.push(lines[index]);
  }
  return collected.join("\n").trim();
}

function parseSupplementTranscriptText(text) {
  const directSection = extractMarkdownSection(text, "文字记录");
  if (directSection) return directSection;
  return "";
}

function parseNumberValue(value) {
  const cleaned = String(value ?? "").replace(/,/g, "").trim();
  if (!cleaned) return 0;
  const matched = cleaned.match(/-?\d+(\.\d+)?/);
  return matched ? Number(matched[0]) : 0;
}

function parseSupplementMetricsReport(text) {
  const rows = parseSupplementTrendRows(text);
  const transcriptSamples = parseSupplementTranscriptSamples(text);
  const transcriptText = parseSupplementTranscriptText(text);
  if (!rows.length) {
    return {
      summary: String(text || "").trim().slice(0, 4000),
      stats: {
        rowCount: 0,
        keyMomentCount: 0,
        interactionRows: 0,
        transcriptChars: transcriptText.length
      },
      transcriptText
    };
  }
  const stats = {
    rowCount: rows.length,
    startTime: rows[0]["时间"] || "",
    endTime: rows[rows.length - 1]["时间"] || "",
    peakOnline: 0,
    peakOnlineTime: "",
    totalInflow: 0,
    totalComments: 0,
    totalCommentUsers: 0,
    totalGiftScore: 0,
    totalGifters: 0,
    totalExposure: 0,
    totalFollowUp: 0,
    totalFollowDown: 0,
    keyMomentCount: 0,
    interactionRows: 0,
    transcriptChars: transcriptText.length,
    keyMoments: [],
    interactions: []
  };
  rows.forEach((row) => {
    const time = row["时间"] || "";
    const online = parseNumberValue(row["在线人数"]);
    const inflow = parseNumberValue(row["进房人数"]);
    const comments = parseNumberValue(row["评论次数"]);
    const commentUsers = parseNumberValue(row["评论人数"]);
    const giftScore = parseNumberValue(row["收获音浪"]);
    const gifters = parseNumberValue(row["送礼人数"]);
    const exposure = parseNumberValue(row["曝光次数"]);
    const followUp = parseNumberValue(row["涨粉"]);
    const followDown = parseNumberValue(row["掉粉"]);
    const keyMoment = String(row["关键时刻"] || "").trim();
    const interaction = String(row["互动玩法"] || "").trim();
    stats.totalInflow += inflow;
    stats.totalComments += comments;
    stats.totalCommentUsers += commentUsers;
    stats.totalGiftScore += giftScore;
    stats.totalGifters += gifters;
    stats.totalExposure += exposure;
    stats.totalFollowUp += followUp;
    stats.totalFollowDown += followDown;
    if (online >= stats.peakOnline) {
      stats.peakOnline = online;
      stats.peakOnlineTime = time;
    }
    if (keyMoment) {
      stats.keyMomentCount += 1;
      if (stats.keyMoments.length < 4) {
        stats.keyMoments.push(`${time}：${keyMoment}`);
      }
    }
    if (interaction) {
      stats.interactionRows += 1;
      if (stats.interactions.length < 4) {
        stats.interactions.push(`${time}：${interaction}`);
      }
    }
  });
  const summaryLines = [
    `报告区间：${stats.startTime || "未识别"} 至 ${stats.endTime || "未识别"}，共 ${stats.rowCount} 个分钟切片`,
    `在线峰值：${stats.peakOnline || 0}（${stats.peakOnlineTime || "未识别"}）`,
    `累计进房：${stats.totalInflow}；累计曝光：${stats.totalExposure}`,
    `累计评论：${stats.totalComments} 次 / ${stats.totalCommentUsers} 人；累计送礼：${stats.totalGiftScore} / ${stats.totalGifters} 人`,
    `累计涨粉：${stats.totalFollowUp}；累计掉粉：${stats.totalFollowDown}`,
    `关键时刻条数：${stats.keyMomentCount}；互动玩法条数：${stats.interactionRows}`
  ];
  if (stats.keyMoments.length) {
    summaryLines.push(`关键时刻样本：${stats.keyMoments.join("；")}`);
  }
  if (stats.interactions.length) {
    summaryLines.push(`互动玩法样本：${stats.interactions.join("；")}`);
  }
  if (transcriptSamples.length) {
    summaryLines.push(`文字记录样本：${transcriptSamples.join(" / ")}`);
  }
  return {
    summary: summaryLines.join("\n"),
    stats,
    transcriptText
  };
}

function importTranscriptFromSupplement(transcriptText, sourceFileName = "") {
  const text = String(transcriptText || "").trim();
  if (!text) return false;
  const existingManual = String(els.tsText?.value || "").trim();
  const existingFile = String(state.fileData.ts || "").trim();
  if (existingManual.includes(text) || existingFile.includes(text)) {
    return false;
  }
  const blockTitle = sourceFileName
    ? `【融合报告提取逐字稿｜${sourceFileName}】`
    : "【融合报告提取逐字稿】";
  const block = `${blockTitle}\n${text}`;
  if (!existingManual && !existingFile) {
    if (els.tsText) els.tsText.value = text;
  } else if (els.tsText) {
    els.tsText.value = [existingManual, block].filter(Boolean).join("\n\n");
  }
  return true;
}

function parseWatchDurationToSeconds(value) {
  const text = String(value || "").trim();
  if (!text) return 0;
  const zh = text.match(/(?:(\d+)\s*小时)?\s*(?:(\d+)\s*分(?:钟)?)?\s*(?:(\d+)\s*秒)?/);
  if (zh && zh[0].trim()) {
    const total = Number(zh[1] || 0) * 3600 + Number(zh[2] || 0) * 60 + Number(zh[3] || 0);
    if (total > 0) return total;
  }
  if (/^\d+:\d{1,2}(:\d{1,2})?$/.test(text)) {
    const parts = text.split(":").map((item) => Number(item || 0));
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  return parseNumberValue(text);
}

function formatWatchDuration(value, fallback = "未提供") {
  const seconds = Number(value || 0);
  if (!seconds) return fallback;
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remain = seconds % 60;
  if (hours > 0) return `${hours}小时${minutes}分${remain}秒`;
  if (minutes > 0) return `${minutes}分${remain}秒`;
  return `${remain}秒`;
}

function parseViewingDurationRows(text) {
  const lines = String(text || "").replace(/\r/g, "").split("\n");
  const tableBlocks = [];
  let currentBlock = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("|")) {
      currentBlock.push(trimmed);
      continue;
    }
    if (currentBlock.length) {
      tableBlocks.push(currentBlock);
      currentBlock = [];
    }
  }
  if (currentBlock.length) {
    tableBlocks.push(currentBlock);
  }
  const targetBlock = tableBlocks.find((block) => {
    if (block.length < 2) return false;
    const header = block[0].slice(1, -1).split("|").map((item) => item.trim());
    const hasUser = header.some((item) => /^(用户名|用户昵称|昵称|客户昵称)$/.test(item));
    const hasDuration = header.some((item) => /^(观看时长|停留时长|观看总时长|累计观看时长)$/.test(item));
    return hasUser && hasDuration;
  });
  if (!targetBlock || targetBlock.length < 2) return [];
  const header = targetBlock[0].slice(1, -1).split("|").map((item) => item.trim());
  const getCell = (row, aliases = []) => {
    const hit = header.find((name) => aliases.includes(name));
    return hit ? row[hit] ?? "" : "";
  };
  if (targetBlock && targetBlock.length >= 2) {
    return targetBlock.slice(2).map((line) => {
      const cells = line.slice(1, -1).split("|").map((item) => item.trim());
      const row = {};
      header.forEach((key, index) => {
        row[key] = cells[index] ?? "";
      });
      const watchDurationRaw = String(getCell(row, ["观看时长", "停留时长", "观看总时长", "累计观看时长"])).trim();
      return {
        rank: parseNumberValue(getCell(row, ["排名", "序号", "名次"])),
        customerName: String(getCell(row, ["用户名", "用户昵称", "昵称", "客户昵称"])).trim(),
        contributionValue: String(getCell(row, ["贡献值", "消费金额", "价值分"])).trim(),
        watchDurationRaw,
        watchDurationSeconds: parseWatchDurationToSeconds(watchDurationRaw),
        firstGift: String(getCell(row, ["首次送礼", "首次送礼时间", "首次互动"])).trim(),
        commentCount: String(getCell(row, ["评论次数", "评论数"])).trim(),
        likeCount: String(getCell(row, ["点赞次数", "点赞数"])).trim(),
        accompanyCount: String(getCell(row, ["近15天陪伴次数", "陪伴次数", "近15天观看次数"])).trim(),
        tags: String(getCell(row, ["标签", "用户标签", "分层标签"]) || "")
          .split(/[\/｜|]/)
        .map((item) => item.trim())
        .filter(Boolean)
      };
    }).filter((item) => item.customerName);
  }

  const sectionRows = [];
  let inTargetSection = false;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^##\s+/.test(line)) {
      inTargetSection = /^##\s*(观看时长|停留时长|观看总时长|累计观看时长)\s*$/.test(line);
      continue;
    }
    if (!inTargetSection) continue;
    if (!/^排名\s*\d+/.test(line)) continue;
    const tags = [];
    const readField = (label) => {
      const matched = line.match(new RegExp(`${label}\\s+([^|]*)`));
      return matched ? String(matched[1] || "").trim() : "";
    };
    const tagRaw = readField("标签");
    if (tagRaw) {
      tagRaw.split(/[\/｜|]/).map((item) => item.trim()).filter(Boolean).forEach((item) => tags.push(item));
    }
    const customerName = readField("用户名");
    if (!customerName) continue;
    const watchDurationRaw = readField("观看时长");
    sectionRows.push({
      rank: parseNumberValue(readField("排名")),
      customerName,
      contributionValue: readField("贡献值") || readField("值"),
      watchDurationRaw,
      watchDurationSeconds: parseWatchDurationToSeconds(watchDurationRaw),
      firstGift: readField("首次送礼"),
      commentCount: readField("评论次数") || readField("评论数"),
      likeCount: readField("点赞次数") || readField("点赞数"),
      accompanyCount: readField("近15天陪伴次数") || readField("陪伴次数"),
      tags
    });
  }
  return sectionRows.filter((item) => item.customerName);
}
