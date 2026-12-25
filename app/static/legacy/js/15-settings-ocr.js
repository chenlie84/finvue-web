/* FinVue legacy module: 15-settings-ocr (index.html 拆分产物, 顺序敏感, 勿单独调整顺序) */
async function loadHomeMarket(signal) {
  try {
    const res = await fetch('/api/market/overview', { credentials: 'include', signal });
    if (!res.ok) throw new Error('API unavailable');
    const data = await res.json();
    if (signal?.aborted) return;
    const snapshot = data.snapshot || {};
    const indices = (snapshot.indexes || []).slice(0, 6);
    const grid = document.getElementById('homeMarketGrid');
    const timeEl = document.getElementById('homeMarketTime');
    if (timeEl) timeEl.textContent = snapshot.updatedAt ? '更新于 ' + formatDateTime(snapshot.updatedAt) : '';

    if (!indices.length) {
      grid.innerHTML = '<div class="home-market-item muted" style="grid-column:1/-1;font-size:12px;">暂无行情数据</div>';
      return;
    }
    grid.innerHTML = indices.map(idx => {
      const change = parseFloat(idx.pctChange || 0);
      const cls = change >= 0 ? 'up' : 'down';
      const sign = change >= 0 ? '+' : '';
      return `<div class="home-market-item">
        <div class="idx-name">${escapeHtml(idx.name || idx.code)}</div>
        <div class="idx-price">${Number(idx.close || 0).toFixed(2)}</div>
        <div class="idx-change ${cls}">${sign}${change.toFixed(2)}%</div>
      </div>`;
    }).join('');
  } catch (e) {
    if (signal?.aborted) return;
    document.getElementById('homeMarketGrid').innerHTML = '<div class="home-market-item muted" style="grid-column:1/-1;font-size:12px;">行情数据暂不可用</div>';
  }
}

async function bootstrap() {
  let payload = null;
  try {
    const response = await fetch("/api/session");
    payload = await response.json();
  } catch (error) {
    // 「连不上后端」不等于「未登录」：只提示，不要让用户以为自己被登出了
    state.registrationEnabled = false;
    syncRegistrationUi();
    showPage("login");
    if (els.loginStatus) els.loginStatus.textContent = "无法连接服务，请确认后端已启动后刷新重试";
    return;
  }
  state.registrationEnabled = Boolean(payload.registrationEnabled);
  syncRegistrationUi();
  if (!payload.authenticated) {
    showPage("login");
    return;
  }
  applyAuthUser(payload.user);
  // ⚠️ afterAuth 里任何一个分库/模块初始化抛错，都不能等同于「登录失效」。
  // 否则已登录用户会被莫名弹回登录页（「返回首页却看到登录界面」就是这个原因）。
  try {
    await afterAuth();
  } catch (error) {
    console.error("[bootstrap] 工作台初始化未全部完成：", error);
    showToast("部分模块加载失败，可刷新页面重试");
  }
}

async function loadSettings() {
  try {
    const response = await apiFetch("/api/settings");
    const payload = await response.json();
    const settings = payload.settings || {};
    state.globalSettings = settings;
    const currentLibrary = getStoredPromptLibraryForRole(state.currentRoleKey, state.currentTaskKey);
    state.globalSettings.aiProviders = (Array.isArray(settings.aiProviders) ? settings.aiProviders : []).map(normalizeAiProviderDraft);
    els.reportFormat.value = settings.reportFormat || "";
    els.externalHotTopics.value = settings.externalHotTopics || "";
    els.systemPrompt.value = settings.systemPrompt || ROLE_SOURCE_DOCS[state.currentRoleKey] || ROLE_SOURCE_DOCS.expert;
    els.liveSystemPromptMirror.value = els.systemPrompt.value;
    els.rolePrompt.value = currentLibrary.anchorRolePrompt || ROLE_PRESETS.expert;
    els.taskPrompt.value = currentLibrary.userPrompt || TASK_SOURCE_DOCS[state.currentTaskKey] || els.taskPrompt.value;
    if (els.anchorRolePrompt) els.anchorRolePrompt.value = els.rolePrompt.value;
    if (els.userPrompt) els.userPrompt.value = els.taskPrompt.value;
    
    // 显示当前提示词预设
    if (settings.promptPreset && settings.promptPresetName) {
      const presetSelect = document.getElementById('promptPresetSelect');
      const presetNameEl = document.getElementById('promptPresetName');
      const presetDescEl = document.getElementById('promptPresetDesc');
      if (presetSelect) presetSelect.value = settings.promptPreset;
      if (presetNameEl) {
        presetNameEl.textContent = settings.promptPresetName;
        presetNameEl.style.display = 'inline-flex';
      }
      if (presetDescEl) presetDescEl.textContent = '当前使用预设提示词，切换预设会覆盖系统提示词内容';
    }
    
    // 加载预设列表
    fetchPromptPresets();
    
    renderRolePresetButtons();
    renderTaskPresetButtons();
    refreshPromptSourcePanels();
    renderAdminAiProviders();
    const enteredTopics = state.hotArr;
    state.hotArr = String(settings.externalHotTopics || "")
      .split(/\r?\n/)
      .map((item) => item.trim())
      .filter(Boolean);
    state.hotArr = [...new Set([...state.hotArr, ...enteredTopics])];
    renderHot();
    updateAdminDashboardSummary();
    if (isAdmin()) {
      els.adminStatus.textContent = "设置已加载，可编辑并保存。";
    }
  } catch (error) {
    if (isAdmin()) els.adminStatus.textContent = error.message;
  }
}

// 提示词预设相关函数
async function fetchPromptPresets() {
  try {
    const response = await apiFetch("/api/prompts");
    const data = await response.json();
    if (!data.ok) throw new Error(data.error || "获取预设失败");

    const select = document.getElementById('promptPresetSelect');
    if (!select) return;

    // 清空并重建选项（显示所有 md 文件）
    select.innerHTML = '<option value="">加载预设...</option>';
    data.prompts.forEach(p => {
      const option = document.createElement('option');
      option.value = p.id;
      option.textContent = p.name;
      select.appendChild(option);
    });

    // 更新 state 并重新渲染任务下拉框
    state.promptPresets = data.prompts || [];
    renderTaskPresetButtons();
  } catch (e) {
    console.error("获取提示词预设失败:", e);
  }
}

async function loadPromptPreset() {
  const select = document.getElementById('promptPresetSelect');
  const presetId = select?.value;
  if (!presetId) return;

  try {
    const response = await apiFetch(`/api/prompts/${encodeURIComponent(presetId)}`);
    const data = await response.json();
    if (!data.ok) throw new Error(data.error || "获取提示词失败");

    const prompt = data.prompt;
    // 填充系统提示词
    if (els.systemPrompt && prompt.content) {
      els.systemPrompt.value = prompt.content;
      els.liveSystemPromptMirror.value = prompt.content;
    }
    // 填充任务提示词（预设没有单独的taskPrompt，用content作为任务提示词）
    if (els.taskPrompt) {
      els.taskPrompt.value = prompt.taskPrompt || prompt.content;
    }

    // 更新当前任务为预设
    state.currentTaskKey = 'preset:' + presetId;
    state.currentPromptPresetId = presetId;

    // 显示预设名称
    const presetNameEl = document.getElementById('promptPresetName');
    const presetDescEl = document.getElementById('promptPresetDesc');
    if (presetNameEl) {
      presetNameEl.textContent = prompt.name;
      presetNameEl.style.display = 'inline-flex';
    }
    if (presetDescEl) {
      presetDescEl.textContent = prompt.description || '';
    }

    showToast(`已加载提示词预设：${prompt.name}`);

    // 仅管理员保存为全站默认预设，普通用户仅在当前会话内生效
    if (typeof isAdmin === "function" && isAdmin()) {
      await savePromptPresetSelection(presetId);
    }

    // 更新任务下拉框选中状态
    renderTaskPresetButtons();
  } catch (e) {
    showToast("加载预设失败: " + e.message);
  }
}

async function savePromptPresetSelection(presetId) {
  try {
    const response = await apiFetch("/api/settings/prompt", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ presetId })
    });
    const data = await response.json();
    if (!data.ok) throw new Error(data.error || "保存失败");
    state.globalSettings = data.settings;
  } catch (e) {
    console.error("保存预设选择失败:", e);
  }
}

async function saveSettings() {
  try {
    if (!isAdmin() && !hasDashboardPermission("admin-api")) throw new Error("需要 API 管理权限");
    if (els.saveSettingsBtn) els.saveSettingsBtn.disabled = true;
    if (els.adminStatus) els.adminStatus.textContent = "正在保存设置…";
    const adminRolePrompt = els.anchorRolePrompt?.value?.trim() || els.rolePrompt?.value?.trim() || "";
    const adminTaskPrompt = els.userPrompt?.value?.trim() || els.taskPrompt?.value?.trim() || "";
    if (isAdmin() && els.rolePrompt) {
      els.rolePrompt.value = adminRolePrompt;
    }
    if (isAdmin() && els.taskPrompt) {
      els.taskPrompt.value = adminTaskPrompt;
    }
    const settingsPayload = isAdmin()
      ? {
          aiProviders: collectAiProvidersFromUi(),
          anchorRolePrompt: adminRolePrompt,
          systemPrompt: els.systemPrompt?.value || "",
          userPrompt: adminTaskPrompt,
          externalHotTopics: els.externalHotTopics?.value || "",
          reportFormat: els.reportFormat?.value || ""
        }
      : {
          aiProviders: collectAiProvidersFromUi()
        };
    const response = await apiFetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        settings: settingsPayload
      })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "保存失败");
    state.globalSettings = payload.settings || state.globalSettings;
    renderAdminAiProviders();
    if (els.adminStatus) els.adminStatus.textContent = isAdmin() ? "设置已保存" : "个人 API 配置已保存";
    updateAdminDashboardSummary();
    showToast(isAdmin() ? "设置已保存" : "个人 API 配置已保存");
    // 保存成功给一次撒花反馈（尊重减少动效设置）
    if (window.FinMotion && window.FinMotion.burst) {
      window.FinMotion.burst(els.saveSettingsBtn || document.body, { count: 16 });
    }
  } catch (error) {
    if (els.adminStatus) els.adminStatus.textContent = error.message;
    showToast(error.message);
  } finally {
    if (els.saveSettingsBtn) els.saveSettingsBtn.disabled = false;
  }
}

async function readUploadedFile(file, key) {
  if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    const contentBase64 = btoa(binary);
    try {
      const response = await apiFetch("/api/extract-pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileName: file.name, contentBase64 })
      });
      const payload = await response.json().catch(() => ({}));
      const extracted = String(payload.text || "").trim();
      if (extracted) {
        return extracted;
      }
    } catch (error) {
      console.warn("server pdf extract failed, falling back to browser OCR", error);
    }
    return await extractPdfWithBrowserOcr(buffer, file.name, key);
  }
  return await file.text();
}

// tesseract.js 自托管配置：worker / core / 语言包全部走本站 /static/vendor/，
// 不再请求 jsDelivr 与 tessdata CDN。core 按浏览器是否支持 WASM SIMD 显式二选一
// （两个文件都在 vendor 里；不依赖库内部的自动判定，避免升级 tesseract.js 后静默 404）。
// 语言包是 tessdata_fast 版（chi_sim+eng 共 3.7MB，比标准版小 27MB，速度约快 4 倍）。
const TESSERACT_LOCAL = (() => {
  let supportsSimd = false;
  try {
    supportsSimd = WebAssembly.validate(new Uint8Array([
      0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11,
    ]));
  } catch (error) {
    supportsSimd = false;
  }
  return {
    workerPath: "/static/vendor/tesseract/worker.min.js?v=20260915b",
    corePath: `/static/vendor/tesseract/tesseract-core${supportsSimd ? "-simd" : ""}.wasm.js?v=20260915b`,
    langPath: "/static/vendor/tesseract/tessdata",
  };
})();

function ensurePdfOcrRuntime() {
  if (!window.pdfjsLib) {
    throw new Error("PDF 解析组件加载失败");
  }
  if (!window.Tesseract) {
    throw new Error("OCR 组件加载失败");
  }
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = "/static/vendor/pdf-3.11.174.worker.min.js?v=20260915b";
}

async function extractPdfWithBrowserOcr(buffer, fileName, key) {
  await Promise.all([FinOps.vendor("pdfjsLib"), FinOps.vendor("Tesseract")]);
  ensurePdfOcrRuntime();
  const loadingTask = window.pdfjsLib.getDocument({ data: buffer });
  const pdf = await loadingTask.promise;
  const maxPages = Math.min(pdf.numPages, 5);
  const pageTexts = [];
  for (let pageNumber = 1; pageNumber <= maxPages; pageNumber += 1) {
    document.getElementById(key + "Name").textContent = `OCR 识别中：${fileName}（第 ${pageNumber}/${maxPages} 页）`;
    const page = await pdf.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1.8 });
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { willReadFrequently: true });
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvasContext: context, viewport }).promise;
    const result = await window.Tesseract.recognize(canvas, "chi_sim+eng", {
      ...TESSERACT_LOCAL,
      logger: (message) => {
        if (message.status === "recognizing text" && typeof message.progress === "number") {
          const percent = Math.round(message.progress * 100);
          document.getElementById(key + "Name").textContent = `OCR 识别中：${fileName}（第 ${pageNumber}/${maxPages} 页 ${percent}%）`;
        }
      }
    });
    const text = String(result?.data?.text || "").trim();
    if (text) {
      pageTexts.push(text);
    }
  }
  const merged = pageTexts.join("\n\n").trim();
  if (!merged) {
    throw new Error("PDF 已读取，但 OCR 仍未识别出文本");
  }
  return merged;
}

async function handleFile(key, inp) {
  const files = Array.from(inp.files || []);
  if (!files.length) return;
  const file = files[0];
  state.fileLoading[key] = true;
  state.fileMeta[key] = file.name;
  state.fileData[key] = "";
  if (key === "ts") Insights.risks();
  state.fileChipSizes = state.fileChipSizes || {};
  state.fileChipSizes[key] = file.size || 0;
  updateUploadedFileUi(key);
  try {
    const text = String(await readUploadedFile(file, key) || "").trim();
    if (!text) {
      state.fileMeta[key] = "";
      if (state.fileChipSizes) delete state.fileChipSizes[key];
      renderUploadChip(key, { status: "error", errorMessage: "未提取到文本" });
      showToast(`${file.name} 未提取到文本，请改用 txt/docx 或直接粘贴内容`);
      return;
    }
    state.fileData[key] = text;
    if (key === "ts") Insights.risks();
    renderUploadChip(key, { status: "ready", meta: `${text.length} 字 · ${formatFileSize(file.size)}` });
    showToast(`${file.name} 已读取`);
  } catch (error) {
    state.fileMeta[key] = "";
    if (state.fileChipSizes) delete state.fileChipSizes[key];
    renderUploadChip(key, { status: "error", errorMessage: error.message || "读取失败" });
    showToast(`文件读取失败：${error.message}`);
  } finally {
    state.fileLoading[key] = false;
    updateUploadedFileUi(key);
    if (inp) {
      inp.value = "";
    }
  }
}
