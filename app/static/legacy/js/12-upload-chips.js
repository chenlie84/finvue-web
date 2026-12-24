/* FinVue legacy module: 12-upload-chips (index.html 拆分产物, 顺序敏感, 勿单独调整顺序) */
function renderHot() {
  els.hotTags.innerHTML = state.hotArr.map((tag, index) => `<span class="tag">${escapeHtml(tag)}<span class="tag-x" onclick="rmHot(${index})">×</span></span>`).join("");
}

function addHot() {
  const value = els.hotInp.value.trim();
  if (!value || state.hotArr.includes(value)) {
    els.hotInp.value = "";
    return;
  }
  state.hotArr.push(value);
  els.hotInp.value = "";
  renderHot();
}

function normalizeMetricHeader(value) {
  return String(value || "").trim().toLowerCase().replace(/\s+/g, "");
}

function findMetricValueFromRow(row, matcher) {
  const entries = Object.entries(row || {});
  for (const [key, value] of entries) {
    const normalized = normalizeMetricHeader(key);
    if (matcher(normalized, key)) {
      if (value === undefined || value === null || value === "") continue;
      return String(value).trim();
    }
  }
  return "";
}

function fillMetricField(input, value) {
  if (!input || !value) return;
  if (!String(input.value || "").trim()) {
    input.value = value;
  }
}

// 文件上传 chip 渲染：所有上传区（ts / rs / metrics / metricsSupplement）共用同一套状态展示
const UPLOAD_CHIP_META = {
  ts: { code: "DOC", label: "逐字稿", closeToast: "已移除逐字稿文件" },
  rs: { code: "BIO", label: "简历", closeToast: "已移除简历文件" },
  metrics: { code: "DATA", label: "直播数据", closeToast: "已移除直播数据文件" },
  metricsSupplement: { code: "NOTE", label: "补充融合报告", closeToast: "已移除补充融合报告" }
};

function getUploadChipMeta(key) {
  return UPLOAD_CHIP_META[key] || { code: "FILE", label: "文件", closeToast: "已移除已上传文件" };
}

function formatFileSize(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

function escapeAttr(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function renderUploadChip(key, options = {}) {
  const rowEl = document.getElementById(key + "ChipRow");
  if (!rowEl) return;
  const meta = getUploadChipMeta(key);
  const isLoading = Boolean(state.fileLoading[key]);
  const name = String(state.fileMeta[key] || "").trim();
  const size = state.fileChipSizes && state.fileChipSizes[key] ? state.fileChipSizes[key] : 0;
  const status = options.status || (isLoading ? "loading" : (name ? (options.errorMessage ? "error" : "ready") : "empty"));
  const note = options.note || (status === "loading" ? "读取中" : (status === "error" ? (options.errorMessage || "读取失败") : (options.meta || (size ? `${formatFileSize(size)} · ${meta.label}` : meta.label))));

  if (status === "empty") {
    rowEl.classList.remove("has-chip");
    rowEl.innerHTML = "";
    return;
  }

  rowEl.classList.add("has-chip");
  const stateClass = status === "loading" ? "is-loading" : (status === "error" ? "is-error" : "is-ready");
  const showClose = status !== "loading";
  rowEl.innerHTML =
    `<div class="upload-chip ${stateClass}" data-upload-key="${key}">` +
      `<span class="ucode">${escapeAttr(meta.code)}</span>` +
      `<span class="uname" title="${escapeAttr(name)}">${escapeAttr(name || meta.label)}</span>` +
      `<span class="umeta">${escapeAttr(note)}</span>` +
      (showClose ? `<button class="uclose" type="button" title="移除已上传文件" onclick="clearUploadedFile('${key}')">×</button>` : "") +
    `</div>`;
}

function updateUploadedFileUi(key) {
  renderUploadChip(key);
}

function triggerFileUpload(key) {
  const input =
    key === "metrics"
      ? els.metricsFileInput
      : key === "metricsSupplement"
        ? els.metricsSupplementFileInput
        : document.getElementById(key + "FileInput");
  if (input) {
    input.click();
  }
}

function clearUploadedFile(key) {
  if (key === "metrics") {
    state.fileMeta.metrics = "";
    state.fileData.metricsFile = "";
    state.fileLoading.metrics = false;
    if (els.metricsFileInput) {
      els.metricsFileInput.value = "";
    }
    if (state.fileChipSizes) delete state.fileChipSizes.metrics;
    updateUploadedFileUi("metrics");
    rebuildMetricsRawText();
    showToast(getUploadChipMeta("metrics").closeToast);
    return;
  }
  if (key === "metricsSupplement") {
    state.fileMeta.metricsSupplement = "";
    state.fileData.metricsSupplement = "";
    state.fileData.metricsSupplementRaw = "";
    FinOps.moments();
    state.fileLoading.metricsSupplement = false;
    if (els.metricsSupplementFileInput) {
      els.metricsSupplementFileInput.value = "";
    }
    if (state.fileChipSizes) delete state.fileChipSizes.metricsSupplement;
    updateUploadedFileUi("metricsSupplement");
    rebuildMetricsRawText();
    showToast(getUploadChipMeta("metricsSupplement").closeToast);
    return;
  }
  state.fileMeta[key] = "";
  state.fileData[key] = "";
  if (key === "ts") Insights.risks();
  state.fileLoading[key] = false;
  if (state.fileChipSizes) delete state.fileChipSizes[key];
  const input = key === "rs"
    ? document.querySelector('.upload-zone[data-upload-key="rs"] input[type="file"]')
    : document.getElementById(key + "FileInput");
  if (input) {
    input.value = "";
  }
  updateUploadedFileUi(key);
  showToast(getUploadChipMeta(key).closeToast);
}

async function handleMetricsFile(inp) {
  const file = inp.files?.[0];
  if (!file) return;
  state.fileLoading.metrics = true;
  state.fileMeta.metrics = file.name;
  state.fileChipSizes = state.fileChipSizes || {};
  state.fileChipSizes.metrics = file.size || 0;
  updateUploadedFileUi("metrics");
  try {
    await FinOps.vendor("XLSX");
    if (!window.XLSX) throw new Error("Excel 解析组件加载失败");
    const buffer = await file.arrayBuffer();
    let rows = [];
    if (/\.csv$/i.test(file.name)) {
      const text = new TextDecoder("utf-8").decode(buffer);
      const workbook = window.XLSX.read(text, { type: "string" });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      rows = window.XLSX.utils.sheet_to_json(firstSheet, { defval: "" });
    } else {
      const workbook = window.XLSX.read(buffer, { type: "array" });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      rows = window.XLSX.utils.sheet_to_json(firstSheet, { defval: "" });
    }
    if (!rows.length) {
      throw new Error("Excel 中没有读取到有效数据");
    }
    const preview = rows.slice(0, 5).map((item, index) => `第${index + 1}行：${Object.entries(item).map(([k, v]) => `${k}=${v}`).join("；")}`).join("\n");
    state.fileData.metricsFile = preview;
    renderUploadChip("metrics", { status: "ready", meta: `${rows.length} 行数据 · ${formatFileSize(file.size)}` });
    rebuildMetricsRawText();
    showToast("直播数据已读取");
  } catch (error) {
    state.fileMeta.metrics = "";
    state.fileData.metricsFile = "";
    if (state.fileChipSizes) delete state.fileChipSizes.metrics;
    renderUploadChip("metrics", { status: "error", errorMessage: error.message || "读取失败" });
    showToast(error.message);
  } finally {
    state.fileLoading.metrics = false;
    updateUploadedFileUi("metrics");
    if (inp) {
      inp.value = "";
    }
  }
}

async function handleMetricsSupplementFile(inp) {
  const file = inp.files?.[0];
  if (!file) return;
  state.fileLoading.metricsSupplement = true;
  state.fileMeta.metricsSupplement = file.name;
  state.fileChipSizes = state.fileChipSizes || {};
  state.fileChipSizes.metricsSupplement = file.size || 0;
  updateUploadedFileUi("metricsSupplement");
  try {
    const text = String(await readUploadedFile(file, "metricsSupplement") || "").trim();
    if (!text) {
      throw new Error("补充融合报告未读取到有效文本");
    }
    const parsed = parseSupplementMetricsReport(text);
    state.fileData.metricsSupplementRaw = text;
    FinOps.moments();
    state.fileData.metricsSupplement = parsed.summary;
    const transcriptImported = importTranscriptFromSupplement(parsed.transcriptText, file.name);
    Insights.risks();
    const rowText = parsed.stats?.rowCount ? ` · ${parsed.stats.rowCount} 条趋势` : "";
    renderUploadChip("metricsSupplement", { status: "ready", meta: `${formatFileSize(file.size)}${rowText}` });
    rebuildMetricsRawText();
    if (transcriptImported) {
      showToast("融合报告已并入直播数据摘要，并自动提取到逐字稿输入框");
    } else {
      showToast("融合报告补充已并入直播数据摘要");
    }
  } catch (error) {
    state.fileMeta.metricsSupplement = "";
    state.fileData.metricsSupplement = "";
    state.fileData.metricsSupplementRaw = "";
    FinOps.moments();
    if (state.fileChipSizes) delete state.fileChipSizes.metricsSupplement;
    renderUploadChip("metricsSupplement", { status: "error", errorMessage: error.message || "读取失败" });
    showToast(error.message || "补充融合报告读取失败");
  } finally {
    state.fileLoading.metricsSupplement = false;
    updateUploadedFileUi("metricsSupplement");
    if (inp) {
      inp.value = "";
    }
  }
}
