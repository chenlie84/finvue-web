/* FinVue legacy module: 11-preset-library (index.html 拆分产物, 顺序敏感, 勿单独调整顺序) */
function renderRolePresetButtons() {
  const definitions = Object.values(getRoleDefinitions());
  const container = document.getElementById("rolePresetButtons");
  if (!container) return;
  
  container.innerHTML = definitions.map((item) => `
    <button
      class="btn btn-outline-sm${item.key === state.currentRoleKey ? " active" : ""}"
      onclick="selectRolePresetByKey('${item.key}')"
      style="font-size:12px;padding:5px 10px;${item.key === state.currentRoleKey ? 'background:var(--color-accent);color:#fff;border-color:var(--color-accent);' : ''}"
    >${escapeHtml(item.label)}</button>
  `).join("");
}

function renderTaskPresetButtons() {
  const definitions = Object.values(getTaskDefinitions());

  if (els.taskPresetSelect) {
    let options = '<option value="">选择预设提示词...</option>';
    // 预设提示词（md文件）
    if (state.promptPresets.length > 0) {
      options += '<optgroup label="预设提示词">';
      for (const p of state.promptPresets) {
        const isSelected = state.currentTaskKey === `preset:${p.id}`;
        options += `<option value="preset:${escapeHtml(p.id)}" ${isSelected ? 'selected' : ''}>${escapeHtml(p.name)}</option>`;
      }
      options += '</optgroup>';
    }
    // 自定义任务
    const customDefinitions = definitions.filter(d => !d.builtin);
    if (customDefinitions.length > 0) {
      options += '<optgroup label="自定义">';
      for (const d of customDefinitions) {
        const isSelected = state.currentTaskKey === d.key;
        options += `<option value="${escapeHtml(d.key)}" ${isSelected ? 'selected' : ''}>${escapeHtml(d.label)}</option>`;
      }
      options += '</optgroup>';
    }
    // 内置任务
    const builtinDefinitions = definitions.filter(d => d.builtin);
    if (builtinDefinitions.length > 0) {
      options += '<optgroup label="内置">';
      for (const d of builtinDefinitions) {
        const isSelected = state.currentTaskKey === d.key;
        options += `<option value="${escapeHtml(d.key)}" ${isSelected ? 'selected' : ''}>${escapeHtml(d.label)}</option>`;
      }
      options += '</optgroup>';
    }
    els.taskPresetSelect.innerHTML = options;
  }
}

function setTaskByKey(key) {
  // 处理预设提示词选择（md文件）
  if (key.startsWith('preset:')) {
    const presetId = key.replace('preset:', '');
    state.currentTaskKey = key;
    state.currentPromptPresetId = presetId;

    // 加载预设提示词内容
    loadPresetContent(presetId);
    updatePromptEditingStatus();
    return;
  }

  // 处理普通任务类型选择
  state.currentTaskKey = key;
  state.currentPromptPresetId = "";
  const taskDefinition = getTaskDefinition(key);
  if (els.taskPrompt) {
    els.taskPrompt.value = taskDefinition?.prompt || TASK_SOURCE_DOCS.evaluation;
  }

  refreshPromptSourcePanels();
  renderTaskPresetButtons();
  updatePromptEditingStatus();
}

async function loadPresetContent(presetId) {
  try {
    const response = await apiFetch(`/api/prompts/${encodeURIComponent(presetId)}`);
    const data = await response.json();
    if (data.ok) {
      const prompt = data.prompt;
      if (prompt.content && els.taskPrompt) {
        els.taskPrompt.value = prompt.taskPrompt || prompt.content;
      }
      showToast(`已加载预设：${prompt.name}`);
      refreshPromptSourcePanels();
      renderTaskPresetButtons();
      updatePromptEditingStatus();
    }
  } catch (e) {
    showToast("加载预设失败: " + e.message);
  }
}

function selectRolePreset(button, key) {
  selectRolePresetByKey(key);
}

function selectRolePresetByKey(key) {
  state.currentRoleKey = key;
  const roleDefinition = getRoleDefinition(key);
  if (els.rolePrompt) els.rolePrompt.value = roleDefinition.prompt || ROLE_PRESETS.expert;
  refreshPromptSourcePanels();
  renderRolePresetButtons();
  updatePromptEditingStatus();
}

function getSelectedReportType() {
  return document.querySelector('input[name="liveReportType"]:checked')?.value || "anchorEvaluation";
}

function syncReportModeUi() {
  document.querySelectorAll(".report-mode-option").forEach((option) => {
    const input = option.querySelector('input[name="liveReportType"]');
    option.classList.toggle("active", Boolean(input?.checked));
  });
}

function syncLiveInputCopy() {
  if (!els.taskPrompt) return;
  const reportType = getSelectedReportType();
  const isNewbieInterview = reportType === "newbieInterview";
  const isAnchorEvaluation = reportType === "anchorEvaluation";
  if (isAnchorEvaluation && state.currentTaskKey !== "evaluation") {
    state.currentTaskKey = "evaluation";
    renderTaskPresetButtons();
  } else if (isNewbieInterview && state.currentTaskKey !== "newbie") {
    state.currentTaskKey = "newbie";
    renderTaskPresetButtons();
  }
  const taskDefinition = getTaskDefinition(state.currentTaskKey);
  els.taskPrompt.value = taskDefinition.prompt || TASK_SOURCE_DOCS.evaluation;
  syncReportModeUi();
  els.transcriptPanelTitle.textContent = isNewbieInterview ? "面试逐字稿" : "逐字稿上传";
  els.transcriptUploadHint.textContent = isNewbieInterview ? "上传面试逐字稿或问答记录" : "点击上传 / 拖拽文件";
  els.transcriptLabel.textContent = isNewbieInterview ? "面试逐字稿正文（可直接补充或修正）" : "逐字稿正文（可直接补充或修正）";
  els.transcriptNotesLabel.textContent = "补充备注（可选）";
  els.tsText.placeholder = isNewbieInterview
    ? "将面试逐字稿、问答记录或复盘纪要粘贴于此；如果已上传文件，这里也可以继续补充正文片段…"
    : (isAnchorEvaluation ? "将主播逐字稿、评论互动、关键口播内容粘贴于此；如果已上传文件，这里也可以继续补充正文片段…" : "将逐字稿粘贴于此；如果已上传文件，这里也可以继续补充正文片段…");
  els.transcriptNotes.placeholder = isNewbieInterview
    ? "补充备注会和面试逐字稿一起发给模型，例如：岗位说明、面试背景、你想重点判断的问题…"
    : "补充备注会和逐字稿一起发给模型，例如：机构背景、主播状态、直播目标、你想重点关注的问题…";
  els.resumePanel.style.display = isNewbieInterview ? "block" : "none";
  els.evaluationDataBlock.style.display = isAnchorEvaluation ? "block" : "none";
  if (isAnchorEvaluation) {
    ensureMetricsAnchorRangeDefaults();
    if (els.metricsAnchorStart && !els.metricsAnchorStart.value) els.metricsAnchorStart.value = state.metricsAnchorRange.start;
    if (els.metricsAnchorEnd && !els.metricsAnchorEnd.value) els.metricsAnchorEnd.value = state.metricsAnchorRange.end;
    if (!state.metricsAnchorOptions.length) {
      loadMetricsAnchorOptions().catch(() => {});
    }
  }
  els.resumePanelTitle.textContent = "候选人简历";
  els.resumeUploadHint.textContent = "上传候选人简历文件";
  els.rsText.placeholder = "或粘贴候选人简历信息：教育经历、实习经历、投顾/金融背景、表达亮点…";
}

function mergeTextInputs(fileText, manualText) {
  const filePart = String(fileText || "").trim();
  const manualPart = String(manualText || "").trim();
  if (!filePart) return manualPart;
  if (!manualPart) return filePart;
  if (filePart === manualPart) return filePart;
  if (filePart.includes(manualPart)) return filePart;
  if (manualPart.includes(filePart)) return manualPart;
  return `${filePart}\n\n【手动补充正文】\n${manualPart}`;
}

function formatDateInputValue(date) {
  const value = new Date(date);
  if (Number.isNaN(value.getTime())) return "";
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function ensureMetricsAnchorRangeDefaults() {
  if (state.metricsAnchorRange.start && state.metricsAnchorRange.end) return;
  const end = new Date();
  const start = new Date(end);
  start.setDate(end.getDate() - 13);
  state.metricsAnchorRange = {
    start: formatDateInputValue(start),
    end: formatDateInputValue(end)
  };
}

async function loadMetricsAnchorHistory(account) {
  const historyEl = document.getElementById('metricsAnchorHistory');
  if (!historyEl) return;
  
  if (!account) {
    historyEl.style.display = 'none';
    historyEl.innerHTML = '';
    return;
  }
  
  historyEl.style.display = 'block';
  historyEl.innerHTML = '<div class="muted text-sm">正在加载历史数据...</div>';
  
  try {
    const res = await fetch(`/api/operation/anchor-summary?account=${encodeURIComponent(account)}`, { credentials: 'include' });
    const data = await res.json();
    
    if (!data.ok || !data.summary?.total_lives) {
      historyEl.innerHTML = `<div class="muted" style="font-size:12px;color:var(--color-text-2);">暂无历史直播数据，可在运营数据中心导入</div>`;
      return;
    }
    
    const summary = data.summary;
    const recentLives = data.recent_lives || [];
    
    historyEl.innerHTML = `
      <div style="background:var(--color-bg-2);border:1px solid var(--color-border);border-radius:var(--radius-sm);padding:12px;">
        <div style="font-size:12px;color:var(--color-text-1);margin-bottom:8px;">
          <span style="color:var(--color-accent);font-family:var(--font-mono);font-size:11px;font-weight:800;">LIVE DATA</span> ·
          ${summary.total_lives} 场直播 · 
          ${summary.first_live || '—'} ~ ${summary.last_live || '—'}
        </div>
        <div style="display:flex;gap:12px;font-size:11px;flex-wrap:wrap;">
          <span>总时长 <b class="mono">${Math.round((summary.total_duration || 0) / 60)}小时</b></span>
          <span>总观看 <b class="mono">${fmt(summary.total_watch || 0)}</b></span>
          <span>总涨粉 <b class="mono green">${fmt(summary.total_follow || 0)}</b></span>
          <span>场均时长 <b class="mono">${Math.round(summary.avg_duration || 0)}分</b></span>
          <span>峰值 <b class="mono">${fmt(summary.max_pcu || 0)}</b></span>
        </div>
        ${recentLives.length ? `
          <div class="mt-10">
            <div style="font-size:11px;color:var(--color-text-2);margin-bottom:4px;">最近直播</div>
            <div style="display:flex;gap:6px;font-size:11px;flex-wrap:wrap;">
              ${recentLives.slice(0, 5).map(l => `
                <span style="background:var(--color-bg-1);padding:3px 8px;border-radius:var(--radius-sm);">
                  <span class="mono">${l.start_time?.split(' ')[0]?.slice(5) || '—'}</span>
                  <span class="muted">${l.duration || 0}分</span>
                  <span class="green">${fmt(l.follow_ucnt || 0)}粉</span>
                </span>
              `).join('')}
            </div>
          </div>
        ` : ''}
      </div>
    `;
  } catch (e) {
    historyEl.innerHTML = `<div class="muted" style="font-size:12px;color:var(--color-red);">加载失败: ${escapeHtml(e.message)}</div>`;
  }
}

function extractJsonObject(text) {
  const raw = String(text || "").trim();
  if (!raw) return null;
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = (fenced ? fenced[1] : raw).trim();
  try {
    return JSON.parse(candidate);
  } catch {}
  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    try {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    } catch {}
  }
  return null;
}

function renderLibraryExtractPromptOptions(kind) {
  const select = kind === "compliance" ? els.complianceExtractPromptSelect : els.caseExtractPromptSelect;
  const textarea = kind === "compliance" ? els.complianceExtractPrompt : els.caseExtractPrompt;
  if (!select || !textarea) return;
  const presets = LIBRARY_EXTRACT_PROMPTS[kind] || {};
  select.innerHTML = Object.entries(presets).map(([key, item]) => `
    <option value="${escapeHtml(key)}">${escapeHtml(item.label)}</option>
  `).join("");
  const firstKey = Object.keys(presets)[0];
  textarea.value = firstKey ? presets[firstKey].prompt : "";
}

function setLibraryExtractPrompt(kind, key) {
  const textarea = kind === "compliance" ? els.complianceExtractPrompt : els.caseExtractPrompt;
  const preset = LIBRARY_EXTRACT_PROMPTS[kind]?.[key];
  if (textarea && preset) textarea.value = preset.prompt;
}

function toggleLibraryExtractPrompt(kind) {
  const detail = kind === "compliance" ? els.complianceExtractPromptDetail : els.caseExtractPromptDetail;
  if (!detail) return;
  detail.open = !detail.open;
}

async function readTextUpload(file) {
  if (!file) throw new Error("请选择文件");
  const name = String(file.name || "");
  if (!/\.(md|markdown|txt)$/i.test(name)) {
    throw new Error("当前只支持 md / txt 文件");
  }
  const text = await file.text();
  if (!String(text || "").trim()) {
    throw new Error("文件内容为空");
  }
  return { name, text };
}

async function handlePromptFileUpload(input, target = "task") {
  try {
    const item = await readTextUpload(input.files?.[0]);
    const text = item.text.trim();
    
    if (target === "task" && els.taskPrompt) {
      // 填充内容
      els.taskPrompt.value = text;
      
      // 弹窗让用户输入名称保存
      const defaultName = item.name.replace(/\.(md|txt|markdown)$/i, "");
      const saveName = window.prompt(`保存到预设提示词？输入名称：`, defaultName);
      
      if (saveName && saveName.trim()) {
        const key = `custom_${Date.now()}`;
        const trimmedName = saveName.trim();
        
        state.globalSettings.customTaskDefinitions = {
          ...(state.globalSettings.customTaskDefinitions || {}),
          [key]: {
            key,
            label: trimmedName,
            prompt: text,
            builtin: false
          }
        };
        
        state.currentTaskKey = key;
        state.currentPromptPresetId = "";
        
        await persistPromptSettings({
          ...state.globalSettings,
          customTaskDefinitions: state.globalSettings.customTaskDefinitions
        });
        
        renderTaskPresetButtons();
        if (els.taskPresetSelect) {
          els.taskPresetSelect.value = key;
        }
        
        showToast(`已保存为「${trimmedName}」`);
      } else {
        // 用户不保存，只填充内容
        const detail = els.taskPrompt.closest("details");
        if (detail) detail.open = true;
        showToast(`已从 ${item.name} 读取内容，未保存到预设`);
      }
    }
  } catch (error) {
    showToast(error.message || "文件读取失败");
  } finally {
    if (input) input.value = "";
  }
}

function normalizeLiveAnalysisPrompt(prompt) {
  const text = String(prompt || "").trim();
  if (!text) return "";
  const templateMatch = text.match(/##\s*提示词模板[\s\S]*?```(?:markdown|md|text|txt)?\s*\n([\s\S]*?)```/i);
  if (templateMatch?.[1]?.trim()) {
    return templateMatch[1].trim();
  }
  const singleBlockMatch = text.match(/^```(?:markdown|md|text|txt)?\s*\n([\s\S]*?)```\s*$/i);
  if (singleBlockMatch?.[1]?.trim()) {
    return singleBlockMatch[1].trim();
  }
  return text;
}

async function handleLibraryExtractFile(input, kind) {
  const status = kind === "compliance" ? els.complianceExtractStatus : els.caseExtractStatus;
  try {
    const item = await readTextUpload(input.files?.[0]);
    state.libraryExtractFiles[kind] = item;
    if (status) status.textContent = `已读取：${item.name}（${item.text.length} 字）`;
    showToast("资料文件已读取");
  } catch (error) {
    if (status) status.textContent = error.message || "资料文件读取失败";
    showToast(error.message || "资料文件读取失败");
  } finally {
    if (input) input.value = "";
  }
}

function setLibraryExtractLoading(kind, loading) {
  const button = kind === "compliance" ? els.complianceExtractRunBtn : els.caseExtractRunBtn;
  const status = kind === "compliance" ? els.complianceExtractStatus : els.caseExtractStatus;
  if (button) {
    button.disabled = loading;
    button.textContent = loading ? "AI 提取中..." : "AI 提取并入库";
  }
  if (status && loading) status.textContent = "AI 正在提取，请稍等。";
}

async function runLibraryExtract(kind) {
  const file = state.libraryExtractFiles[kind] || {};
  const prompt = kind === "compliance" ? els.complianceExtractPrompt?.value : els.caseExtractPrompt?.value;
  const status = kind === "compliance" ? els.complianceExtractStatus : els.caseExtractStatus;
  if (!file.text) {
    showToast("请先上传 md / txt 资料文件");
    return;
  }
  try {
    setLibraryExtractLoading(kind, true);
    const response = await apiFetch("/api/library-extract", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind,
        fileName: file.name,
        content: file.text,
        prompt: String(prompt || "").trim()
      })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.detail || payload.error || "AI 提取失败");
    if (kind === "compliance") {
      state.complianceEntries = [...(payload.entries || []), ...(state.complianceEntries || [])];
      renderComplianceLibraryList();
      if (status) status.textContent = `提取完成：已入库 ${payload.count || 0} 条合规条目。`;
    } else {
      state.caseEntries = [...(payload.entries || []), ...(state.caseEntries || [])];
      renderCaseLibraryList();
      if (status) status.textContent = `提取完成：已入库 ${payload.count || 0} 条案例。`;
    }
    updateAdminDashboardSummary();
    showToast(`AI 提取完成，已入库 ${payload.count || 0} 条`);
  } catch (error) {
    if (status) status.textContent = error.message || "AI 提取失败";
    showToast(error.message || "AI 提取失败");
  } finally {
    setLibraryExtractLoading(kind, false);
  }
}

function setPromptOptimizeLoading(loading) {
  if (!els.optimizePromptLibraryBtn) return;
  els.optimizePromptLibraryBtn.disabled = loading;
  els.optimizePromptLibraryBtn.textContent = loading ? "AI 优化中..." : "AI 优化提示词";
}

async function optimizePromptLibraryWithAi() {
  try {
    setPromptOptimizeLoading(true);
    const reportType = getSelectedReportType();
    const reportMeta = REPORT_TYPE_META[reportType] || REPORT_TYPE_META.anchorEvaluation;
    const currentTaskPreset = PROMPT_PRESETS[state.currentTaskKey] || "";
    const optimizePrompt = [
      "你是一位中文提示词优化专家，目标是优化业务可执行性，而不是改写业务含义。",
      "请基于我提供的原始提示词，输出一份更稳定、更清晰、更不容易重复生成报告的版本。",
      "要求：",
      "1. 保留原始业务意图和角色定位，不要改业务方向。",
      "2. 降低重复输出、重复章节、重复报告的概率。",
      "3. 语言要更适合直接给大模型执行，结构清晰，但不要堆太多层标题。",
      "4. 输出必须是严格 JSON，不要输出任何解释、前后缀、Markdown。",
      '5. JSON 结构固定为 {"anchorRolePrompt":"...","systemPrompt":"...","userPrompt":"..."}。',
      `当前角色：${state.currentRoleKey}`,
      `当前任务按钮：${state.currentTaskKey}`,
      `当前报告模式：${reportMeta.title} / ${reportMeta.description}`,
      currentTaskPreset ? `当前任务模式补充：${currentTaskPreset}` : "",
      "以下是待优化内容：",
      `【当前角色设定】\n${els.rolePrompt.value.trim()}`,
      `【当前系统提示词】\n${els.systemPrompt.value.trim()}`,
      `【当前任务提示词】\n${els.taskPrompt.value.trim()}`
    ].filter(Boolean).join("\n\n");

    const response = await apiFetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemPrompt: "你只返回合法 JSON。",
        userPrompt: optimizePrompt
      })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(payload.error || "AI 优化失败");
    }
    const optimized = extractJsonObject(payload.markdown || payload.text || "");
    if (!optimized || typeof optimized !== "object") {
      throw new Error("AI 返回内容无法解析为 JSON");
    }
    if (typeof optimized.anchorRolePrompt === "string" && optimized.anchorRolePrompt.trim()) {
      els.rolePrompt.value = optimized.anchorRolePrompt.trim();
    }
    if (typeof optimized.systemPrompt === "string" && optimized.systemPrompt.trim()) {
      els.systemPrompt.value = optimized.systemPrompt.trim();
      refreshPromptSourcePanels();
    }
    if (typeof optimized.userPrompt === "string" && optimized.userPrompt.trim()) {
      els.taskPrompt.value = optimized.userPrompt.trim();
    }
    showToast("AI 已完成当前提示词优化，请确认后保存");
  } catch (error) {
    showToast(error.message);
  } finally {
    setPromptOptimizeLoading(false);
  }
}

async function persistPromptSettings(nextSettings) {
  const response = await apiFetch("/api/settings", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ settings: nextSettings })
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "保存失败");
  state.globalSettings = payload.settings || nextSettings;
  return state.globalSettings;
}

async function saveCurrentRolePreset() {
  try {
    if (!isAdmin()) throw new Error("需要管理员权限");
    els.saveRolePresetBtn.disabled = true;
    saveRoleDefinitionLocally(state.currentRoleKey, {
      prompt: els.rolePrompt.value.trim()
    });
    const nextSettings = {
      ...state.globalSettings,
      roleDefinitions: state.globalSettings.roleDefinitions,
      customRoleDefinitions: state.globalSettings.customRoleDefinitions
    };
    await persistPromptSettings(nextSettings);
    renderRolePresetButtons();
    showToast("角色提示词已保存");
  } catch (error) {
    showToast(error.message);
  } finally {
    els.saveRolePresetBtn.disabled = false;
  }
}

async function saveCurrentTaskPreset() {
  try {
    if (!isAdmin()) throw new Error("需要管理员权限");
    els.saveTaskPresetBtn.disabled = true;
    saveTaskDefinitionLocally(state.currentTaskKey, {
      prompt: els.taskPrompt.value.trim()
    });
    const nextSettings = {
      ...state.globalSettings,
      taskDefinitions: state.globalSettings.taskDefinitions,
      customTaskDefinitions: state.globalSettings.customTaskDefinitions
    };
    await persistPromptSettings(nextSettings);
    renderTaskPresetButtons();
    showToast("任务提示词已保存");
  } catch (error) {
    showToast(error.message);
  } finally {
    els.saveTaskPresetBtn.disabled = false;
  }
}

function normalizePromptKey(prefix, label) {
  return `${prefix}_${String(label || "").trim().replace(/\s+/g, "_").replace(/[^\u4e00-\u9fa5a-zA-Z0-9_]/g, "").slice(0, 24)}_${Date.now().toString(36)}`;
}

async function createRolePreset() {
  const label = window.prompt("输入新角色名称");
  if (!label || !label.trim()) return;
  const key = normalizePromptKey("role", label);
  state.globalSettings.customRoleDefinitions = {
    ...(state.globalSettings.customRoleDefinitions || {}),
    [key]: {
      label: label.trim(),
      prompt: els.rolePrompt.value.trim() || `你是${label.trim()}。`
    }
  };
  await persistPromptSettings({
    ...state.globalSettings,
    customRoleDefinitions: state.globalSettings.customRoleDefinitions
  });
  state.currentRoleKey = key;
  renderRolePresetButtons();
  selectRolePresetByKey(key);
  showToast("已创建新角色");
}

async function createTaskPreset() {
  const name = window.prompt("输入新预设名称");
  if (!name || !name.trim()) return;
  
  const key = `custom_${Date.now()}`;
  const trimmedName = name.trim();
  
  // 清空提示词内容，让用户填写
  if (els.taskPrompt) {
    els.taskPrompt.value = "";
  }
  
  // 展开编辑框
  const detail = els.taskPrompt?.closest("details");
  if (detail) detail.open = true;
  
  // 创建空的预设，用户编辑后保存
  state.globalSettings.customTaskDefinitions = {
    ...(state.globalSettings.customTaskDefinitions || {}),
    [key]: {
      key,
      label: trimmedName,
      prompt: "",
      builtin: false
    }
  };
  
  state.currentTaskKey = key;
  state.currentPromptPresetId = "";
  
  // 立即保存到服务器
  await persistPromptSettings({
    ...state.globalSettings,
    customTaskDefinitions: state.globalSettings.customTaskDefinitions
  });
  
  // 更新下拉框显示新建的名字
  renderTaskPresetButtons();
  
  // 设置下拉框选中新建项
  if (els.taskPresetSelect) {
    els.taskPresetSelect.value = key;
  }
  
  updatePromptEditingStatus();
  showToast(`已创建「${trimmedName}」，请编辑提示词后点击保存`);
}

async function deleteCurrentRolePreset() {
  const current = getRoleDefinition(state.currentRoleKey);
  if (!current || current.builtin) {
    showToast("内置角色不能删除，可修改后保存");
    return;
  }
  removeRoleDefinitionLocally(state.currentRoleKey);
  await persistPromptSettings({
    ...state.globalSettings,
    customRoleDefinitions: state.globalSettings.customRoleDefinitions
  });
  state.currentRoleKey = "expert";
  renderRolePresetButtons();
  selectRolePresetByKey("expert");
  showToast("角色已删除");
}

async function deleteCurrentTaskPreset() {
  const current = getTaskDefinition(state.currentTaskKey);
  if (!current || current.builtin) {
    showToast("内置任务不能删除，可修改后保存");
    return;
  }
  removeTaskDefinitionLocally(state.currentTaskKey);
  await persistPromptSettings({
    ...state.globalSettings,
    customTaskDefinitions: state.globalSettings.customTaskDefinitions
  });
  state.currentTaskKey = "evaluation";
  renderTaskPresetButtons();
  setTaskByKey("evaluation");
  showToast("任务已删除");
}
