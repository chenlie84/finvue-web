// FinVue admin API route pool and config-bundle import/export.
// Kept as a classic script so legacy inline handlers can keep using global function names.

function getAiProviders() {
  return Array.isArray(state.globalSettings?.aiProviders) ? state.globalSettings.aiProviders : [];
}

/* ── 供应商预设 ────────────────────────────────────────────────────────────
   目标：新增 AI 路由时不要摊 8 个字段。选一个供应商，自动带出 baseUrl 与协议，
   只需填 API Key 和模型名；其余高级项（优先级/Key 位置/代理/输出上限）折叠。
   与后端解耦：仍然输出 data-ai-provider-* 属性，collectAiProvidersFromUi 不用改。
   ──────────────────────────────────────────────────────────────────────── */
const AI_PROVIDER_PRESETS = [
  {
    key: "deepseek",
    name: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    apiFormat: "openai",
    models: ["deepseek-chat", "deepseek-reasoner"],
    hint: "官方 API，OpenAI 兼容。地址填 /v1 即可，系统会补 /chat/completions。"
  },
  {
    key: "openrouter",
    name: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    apiFormat: "openai",
    models: ["anthropic/claude-sonnet-5.6", "openai/gpt-6.2-cyber", "bytedance-seed/seed-2.1-turbo"],
    hint: "聚合网关，模型名必须是「作者/模型」，可在 openrouter.ai/models 查询。"
  },
  {
    key: "volcengine",
    name: "火山方舟",
    baseUrl: "https://ark.cn-beijing.volces.com/api/v3/chat/completions",
    apiFormat: "finvue",
    models: ["doubao-seed-2-0-pro-250415"],
    hint: "字节火山方舟。apiFormat 用 FinVue 格式；欠费会返回 403。"
  },
  {
    key: "openai",
    name: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    apiFormat: "openai",
    models: ["gpt-4o", "gpt-4o-mini"],
    hint: "官方 OpenAI。地址填 /v1，系统会补 /chat/completions。"
  },
  {
    key: "anthropic",
    name: "Anthropic",
    baseUrl: "https://api.anthropic.com",
    apiFormat: "anthropic",
    models: ["claude-sonnet-5", "claude-opus-5"],
    hint: "Claude 官方，走 /v1/messages 协议。"
  },
  {
    key: "custom",
    name: "自建 / 其他兼容接口",
    baseUrl: "",
    apiFormat: "openai",
    models: [],
    hint: "自行填写上游地址；只要是 OpenAI 兼容接口就选 OpenAI 格式。"
  }
];

/** 根据 baseUrl / apiFormat 反推是哪家供应商（用于回显下拉）。 */
function detectProviderPreset(item = {}) {
  const url = String(item.baseUrl || "").toLowerCase();
  if (url.includes("openrouter.ai")) return "openrouter";
  if (url.includes("api.deepseek.com")) return "deepseek";
  if (url.includes("volces.com") || url.includes("volcengine")) return "volcengine";
  if (url.includes("api.openai.com")) return "openai";
  if (url.includes("api.anthropic.com")) return "anthropic";
  return "custom";
}

function normalizeAiProviderDraft(item = {}, index = 0) {
  return {
    id: String(item.id || `provider-${Date.now()}-${index}`),
    label: String(item.label || `路由 ${index + 1}`),
    baseUrl: String(item.baseUrl || "https://ark.cn-beijing.volces.com/api/v3/responses"),
    apiKey: String(item.apiKey || ""),
    model: String(item.model || ""),
    enabled: item.enabled !== false,
    priority: Number.isFinite(Number(item.priority)) ? Number(item.priority) : index + 1,
    apiFormat: String(item.apiFormat || "finvue"),
    apiKeyPlacement: String(item.apiKeyPlacement || "header"),
    useProxy: item.useProxy === undefined ? true : Boolean(item.useProxy),
    maxOutputTokens: Math.max(1024, Math.min(32768, Number(item.maxOutputTokens) || 8192))
  };
}

function renderAiRouteSummary() {
  const providers = getAiProviders().map(normalizeAiProviderDraft).filter((item) => item.enabled);
  const summaryText = !providers.length
    ? "后台还没有可用 AI 路由。请去管理后台至少启用一条 API Key 和模型。"
    : providers
        .sort((a, b) => a.priority - b.priority)
        .map((item, index) => `${index === 0 ? "主路由" : `备用 ${index}`}：${item.label} / ${item.model}`)
        .join("；");
  if (els.aiRouteSummary) els.aiRouteSummary.textContent = summaryText;
  if (els.aiRouteSummaryInlineText) els.aiRouteSummaryInlineText.textContent = summaryText;

  // 同时更新直播分析页的模型选择下拉框
  const liveModelSelect = document.getElementById("live-model-select");
  if (liveModelSelect) {
    const sortedProviders = providers.sort((a, b) => (a.priority || 0) - (b.priority || 0));
    liveModelSelect.innerHTML = '<option value="">使用默认路由池</option>';
    sortedProviders.forEach(p => {
      const label = p.label || p.model || "未知模型";
      liveModelSelect.innerHTML += `<option value="${p.id}">${escapeHtml(label)} (${escapeHtml(p.model)})</option>`;
    });
  }
}

function renderAdminAiProviders() {
  if (!els.adminAiProviders) return;
  const providers = getAiProviders().map(normalizeAiProviderDraft);
  if (!providers.length) {
    els.adminAiProviders.innerHTML = `
      <div class="aip-empty">
        <p>还没有配置模型供应商。</p>
        <button class="btn btn-outline" data-ai-provider-add="1">＋ 添加供应商</button>
      </div>`;
    renderAiRouteSummary();
    return;
  }
  els.adminAiProviders.innerHTML = providers.map((item, index) => {
    const presetKey = detectProviderPreset(item);
    const preset = AI_PROVIDER_PRESETS.find((x) => x.key === presetKey) || AI_PROVIDER_PRESETS[AI_PROVIDER_PRESETS.length - 1];
    const options = AI_PROVIDER_PRESETS
      .map((x) => `<option value="${x.key}" ${x.key === presetKey ? "selected" : ""}>${escapeHtml(x.name)}</option>`)
      .join("");
    const modelList = (preset.models || []).map((m) => `<option value="${escapeHtml(m)}"></option>`).join("");
    const hasKey = Boolean(item.apiKey);
    const statusDot = item.enabled
      ? (hasKey ? '<span class="aip-dot ok" title="已启用"></span>' : '<span class="aip-dot warn" title="已启用但缺 API Key"></span>')
      : '<span class="aip-dot off" title="未启用"></span>';

    return `
    <div class="aip-card" data-aip-card="${item.id}">
      <div class="aip-head">
        <div class="aip-title">
          ${statusDot}
          <input class="inp aip-name" data-ai-provider-label="${item.id}" value="${escapeHtml(item.label)}" placeholder="给这条供应商起个名字">
          <span class="aip-model-tag">${escapeHtml(item.model || "未设置模型")}</span>
        </div>
        <div class="aip-head-actions">
          <label class="aip-switch" title="启用这条供应商">
            <input type="checkbox" data-ai-provider-enabled="${item.id}" ${item.enabled ? "checked" : ""}/>
            <span>启用</span>
          </label>
          <button class="btn btn-outline aip-del" data-ai-provider-remove="${item.id}" title="删除">删除</button>
        </div>
      </div>

      <div class="aip-body">
        <div class="aip-row">
          <label class="aip-field">
            <span class="aip-lb">供应商</span>
            <select class="sel" data-ai-provider-preset="${item.id}">${options}</select>
          </label>
          <label class="aip-field aip-grow">
            <span class="aip-lb">模型</span>
            <input class="inp" data-ai-provider-model="${item.id}" value="${escapeHtml(item.model)}"
                   placeholder="选择或输入模型名" list="aip-models-${item.id}">
            <datalist id="aip-models-${item.id}">${modelList}</datalist>
          </label>
        </div>

        <div class="aip-row">
          <label class="aip-field aip-grow">
            <span class="aip-lb">API Key${hasKey ? ' <em class="aip-ok">已配置</em>' : ""}</span>
            <input class="inp" data-ai-provider-key="${item.id}" type="password"
                   value="${escapeHtml(item.apiKey)}" placeholder="粘贴 API Key" autocomplete="off">
          </label>
          <div class="aip-field aip-actions">
            <button class="btn btn-outline" data-ai-provider-test="${item.id}">测试连接</button>
            <span class="aip-test-result" data-ai-provider-test-result="${item.id}" style="display:none;"></span>
          </div>
        </div>

        <p class="aip-hint" data-aip-hint="${item.id}">${escapeHtml(preset.hint)}</p>

        <details class="aip-adv" ${item.apiFormat === "finvue" || presetKey === "custom" || item.apiKeyPlacement === "body" || !item.useProxy ? "" : ""}>
          <summary>高级设置</summary>
          <div class="aip-adv-grid">
            <label class="aip-field">
              <span class="aip-lb">上游地址</span>
              <input class="inp" data-ai-provider-base="${item.id}" value="${escapeHtml(item.baseUrl)}" placeholder="https://...">
            </label>
            <label class="aip-field">
              <span class="aip-lb">协议</span>
              <select class="sel" data-ai-provider-format="${item.id}">
                <option value="openai" ${item.apiFormat === "openai" ? "selected" : ""}>OpenAI 兼容</option>
                <option value="finvue" ${item.apiFormat !== "openai" && item.apiFormat !== "anthropic" ? "selected" : ""}>FinVue 格式</option>
                <option value="anthropic" ${item.apiFormat === "anthropic" ? "selected" : ""}>Anthropic</option>
              </select>
            </label>
            <label class="aip-field">
              <span class="aip-lb">优先级</span>
              <input class="inp" data-ai-provider-priority="${item.id}" type="number" min="1" value="${escapeHtml(String(item.priority))}">
            </label>
            <label class="aip-field">
              <span class="aip-lb">Key 位置</span>
              <select class="sel" data-ai-provider-key-placement="${item.id}">
                <option value="header" ${item.apiKeyPlacement !== "body" ? "selected" : ""}>Header</option>
                <option value="body" ${item.apiKeyPlacement === "body" ? "selected" : ""}>Body(api_key)</option>
              </select>
            </label>
            <label class="aip-field">
              <span class="aip-lb">最大输出 Token</span>
              <input class="inp" data-ai-provider-max-output="${item.id}" type="number" min="1024" max="32768" step="256" value="${escapeHtml(String(item.maxOutputTokens))}">
            </label>
            <label class="aip-field aip-check">
              <input type="checkbox" data-ai-provider-proxy="${item.id}" ${item.useProxy ? "checked" : ""}/>
              <span>外部接口走代理</span>
            </label>
          </div>
        </details>
      </div>
    </div>`;
  }).join("");
  renderAiRouteSummary();
}

function downloadAdminConfigUrl(url) {
  const link = document.createElement("a");
  link.href = url;
  link.download = "";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

async function importAiConfigFile(file) {
  if (!file) return;
  try {
    if (!isAdmin()) throw new Error("需要管理员权限");
    if (els.adminStatus) els.adminStatus.textContent = "正在导入 AI 配置文件...";
    const form = new FormData();
    form.append("file", file);
    const response = await fetch("/api/admin/ai-config/import", {
      method: "POST",
      credentials: "include",
      body: form
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.detail || payload.error || "AI 配置文件导入失败");
    state.globalSettings = payload.settings || state.globalSettings || {};
    state.globalSettings.aiProviders = (Array.isArray(state.globalSettings.aiProviders) ? state.globalSettings.aiProviders : []).map(normalizeAiProviderDraft);
    renderAdminAiProviders();
    updateAdminDashboardSummary();
    if (els.adminStatus) els.adminStatus.textContent = payload.message || "AI 配置已导入";
    const imported = payload.imported || {};
    showToast(`AI 配置已导入：${imported.providerCount || 0} 条路由，${imported.enabledCount || 0} 条启用`);
  } catch (error) {
    if (els.adminStatus) els.adminStatus.textContent = error.message;
    showToast(error.message);
  } finally {
    const input = document.getElementById("aiConfigFileInput");
    if (input) input.value = "";
  }
}

async function importConfigBundleFile(file) {
  if (!file) return;
  const status = document.getElementById("configBundleStatus");
  try {
    if (!isAdmin()) throw new Error("需要管理员权限");
    if (status) status.textContent = `正在导入总配置文件：${file.name}...`;
    const form = new FormData();
    form.append("file", file);
    const response = await fetch("/api/admin/config/import", {
      method: "POST",
      credentials: "include",
      body: form
    });
    // 专门处理 401：不在此处弹 login，而是给用户明确提示
    if (response.status === 401) {
      state.authUser = null;
      if (status) status.textContent = "登录已失效，请重新登录";
      showToast("登录已失效，请重新登录");
      showPage("login");
      return;
    }
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.detail || payload.error || "总配置文件导入失败");
    state.globalSettings = payload.settings || state.globalSettings || {};
    state.globalSettings.aiProviders = (Array.isArray(state.globalSettings.aiProviders) ? state.globalSettings.aiProviders : []).map(normalizeAiProviderDraft);
    renderAdminAiProviders();
    updateAdminDashboardSummary();
    window.FinVueMarketAdmin?.load?.();
    window.FinVueFeishuAdmin?.load?.();
    const imported = payload.imported || {};
    const parts = [];
    if (imported.tushare) parts.push(`TuShare：${imported.tushare.indexCount || 0} 个指数 / ${imported.tushare.stockCount || 0} 只股票`);
    if (imported.feishu) parts.push(`飞书：${imported.feishu.hasWebhook ? "Webhook 已配置" : "未含 Webhook"}`);
    if (imported.ai) parts.push(`AI：${imported.ai.providerCount || 0} 条路由 / ${imported.ai.enabledCount || 0} 条启用`);
    if (imported.dailyReview) parts.push(`复盘定时：${imported.dailyReview.schedulerEnabled ? "已启用" : "未启用"} / ${imported.dailyReview.dailyRunTime || "--"}`);
    if (status) status.textContent = `${payload.message || "总配置已导入"}。${parts.join("；") || "未返回导入摘要"}`;
    showToast("FinVue 总配置已导入");
  } catch (error) {
    if (status) status.textContent = error.message;
    showToast(error.message);
  } finally {
    const input = document.getElementById("configBundleFileInput");
    if (input) input.value = "";
  }
}

function collectAiProvidersFromUi() {
  const providers = getAiProviders().map(normalizeAiProviderDraft);
  return providers.map((item, index) => ({
    id: item.id,
    label: String(document.querySelector(`[data-ai-provider-label="${CSS.escape(item.id)}"]`)?.value || item.label).trim() || `路由 ${index + 1}`,
    baseUrl: String(document.querySelector(`[data-ai-provider-base="${CSS.escape(item.id)}"]`)?.value || item.baseUrl).trim() || "https://ark.cn-beijing.volces.com/api/v3/responses",
    apiKey: String(document.querySelector(`[data-ai-provider-key="${CSS.escape(item.id)}"]`)?.value || item.apiKey).trim(),
    model: String(document.querySelector(`[data-ai-provider-model="${CSS.escape(item.id)}"]`)?.value || item.model).trim(),
    enabled: Boolean(document.querySelector(`[data-ai-provider-enabled="${CSS.escape(item.id)}"]`)?.checked),
    priority: Number(document.querySelector(`[data-ai-provider-priority="${CSS.escape(item.id)}"]`)?.value || item.priority || index + 1),
    apiFormat: String(document.querySelector(`[data-ai-provider-format="${CSS.escape(item.id)}"]`)?.value || item.apiFormat || "finvue"),
    apiKeyPlacement: String(document.querySelector(`[data-ai-provider-key-placement="${CSS.escape(item.id)}"]`)?.value || item.apiKeyPlacement || "header"),
    useProxy: Boolean(document.querySelector(`[data-ai-provider-proxy="${CSS.escape(item.id)}"]`)?.checked),
    maxOutputTokens: Math.max(1024, Math.min(32768, Number(document.querySelector(`[data-ai-provider-max-output="${CSS.escape(item.id)}"]`)?.value || item.maxOutputTokens || 8192)))
  }));
}

/** 新增一条供应商；presetKey 决定初始 baseUrl / apiFormat / 模型。 */
function addAiProviderDraft(presetKey = "custom") {
  if (!state.globalSettings) state.globalSettings = {};
  // 先收集当前 UI 中的修改，避免丢失用户编辑的内容
  state.globalSettings.aiProviders = collectAiProvidersFromUi();
  const next = getAiProviders().map(normalizeAiProviderDraft);
  const preset = AI_PROVIDER_PRESETS.find((x) => x.key === presetKey) || AI_PROVIDER_PRESETS[0];
  next.push(normalizeAiProviderDraft({
    label: presetKey === "custom" ? "" : preset.name,
    baseUrl: preset.baseUrl || "https://ark.cn-beijing.volces.com/api/v3/responses",
    apiFormat: preset.apiFormat || "finvue",
    model: (preset.models && preset.models[0]) || "",
    enabled: true,
    priority: next.length + 1,
    apiKey: ""
  }, next.length));
  state.globalSettings.aiProviders = next;
  renderAdminAiProviders();
  updateAdminDashboardSummary();
  // 新增后聚焦到 API Key，引导用户直接粘贴
  const cards = els.adminAiProviders?.querySelectorAll("[data-aip-card]");
  const last = cards && cards[cards.length - 1];
  last?.querySelector("[data-ai-provider-key]")?.focus();
}

/** 切换供应商下拉：回填地址、协议、默认模型与名称，并更新提示文案。 */
function applyProviderPreset(providerId, presetKey) {
  const preset = AI_PROVIDER_PRESETS.find((x) => x.key === presetKey);
  if (!preset) return;
  // 先把当前 UI 的其它编辑存下来（否则重绘会丢）
  state.globalSettings.aiProviders = collectAiProvidersFromUi();
  const list = getAiProviders().map(normalizeAiProviderDraft);
  const target = list.find((x) => x.id === providerId);
  if (target) {
    // 仅在用户还没自定义过地址时才覆盖，避免抹掉手填内容
    if (preset.baseUrl) target.baseUrl = preset.baseUrl;
    target.apiFormat = preset.apiFormat || target.apiFormat;
    // 名称没被用户改过（空 / 「路由 N」/ 仍是别的供应商名）时，跟着预设换
    const presetNames = AI_PROVIDER_PRESETS.map((x) => x.name);
    const isAutoName = !target.label || !target.label.trim()
      || /^路由\s*\d+$/.test(target.label.trim())
      || presetNames.includes(target.label);
    if (isAutoName) target.label = preset.name;
    // 模型为空、或仍是「其它供应商的默认模型」时，换成新预设的首选模型；
    // 用户自己填过的模型名保持不动。
    const allDefaultModels = AI_PROVIDER_PRESETS.flatMap((x) => x.models || []);
    if (!target.model || !target.model.trim() || allDefaultModels.includes(target.model)) {
      target.model = (preset.models && preset.models[0]) || target.model;
    }
  }
  state.globalSettings.aiProviders = list;
  renderAdminAiProviders();
  updateAdminDashboardSummary();
}

function removeAiProviderDraft(providerId) {
  // 先收集当前 UI 中的修改，避免丢失用户编辑的内容
  state.globalSettings.aiProviders = collectAiProvidersFromUi();
  state.globalSettings.aiProviders = getAiProviders()
    .map(normalizeAiProviderDraft)
    .filter((item) => item.id !== providerId);
  renderAdminAiProviders();
  updateAdminDashboardSummary();
}

function bindAdminConfigEvents() {
  els.addAiProviderBtn?.addEventListener("click", () => addAiProviderDraft("custom"));
  document.getElementById("aiConfigImportBtn")?.addEventListener("click", () => document.getElementById("aiConfigFileInput")?.click());
  document.getElementById("aiConfigExportBtn")?.addEventListener("click", () => downloadAdminConfigUrl("/api/admin/ai-config/export"));
  document.getElementById("aiConfigTemplateBtn")?.addEventListener("click", () => downloadAdminConfigUrl("/api/admin/ai-config/template"));
  document.getElementById("aiConfigFileInput")?.addEventListener("change", (event) => importAiConfigFile(event.target.files?.[0]));
  document.getElementById("configBundleImportBtn")?.addEventListener("click", () => document.getElementById("configBundleFileInput")?.click());
  document.getElementById("configBundleExportBtn")?.addEventListener("click", () => downloadAdminConfigUrl("/api/admin/config/export"));
  document.getElementById("configBundleTemplateBtn")?.addEventListener("click", () => downloadAdminConfigUrl("/api/admin/config/template"));
  document.getElementById("configBundleFileInput")?.addEventListener("change", (event) => importConfigBundleFile(event.target.files?.[0]));
  els.adminAiProviders?.addEventListener("click", async (event) => {
    // 空状态里的「添加供应商」
    const addBtn = event.target.closest("[data-ai-provider-add]");
    if (addBtn) { addAiProviderDraft("custom"); return; }

    // 删除按钮
    const removeBtn = event.target.closest("[data-ai-provider-remove]");
    if (removeBtn) {
      removeAiProviderDraft(removeBtn.dataset.aiProviderRemove || "");
      return;
    }
    // 测试连接按钮
    const testBtn = event.target.closest("[data-ai-provider-test]");
    if (testBtn) {
      const providerId = testBtn.dataset.aiProviderTest;
      const resultSpan = document.querySelector(`[data-ai-provider-test-result="${providerId}"]`);
      const btn = testBtn;

      if (resultSpan) {
        resultSpan.style.display = "flex";
        resultSpan.textContent = "测试中...";
        resultSpan.style.color = "#f59e0b";
      }
      btn.disabled = true;

      try {
        // 收集当前路由配置
        const providers = collectAiProvidersFromUi();
        const provider = providers.find(p => p.id === providerId);
        if (!provider) throw new Error("未找到路由配置");

        // 调用测试接口
        const response = await fetch("/api/test-ai-provider", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(provider)
        });
        const result = await response.json();

        if (result.success) {
          resultSpan.textContent = "✓ " + (result.message || "连接成功");
          resultSpan.style.color = "#10b981";
        } else {
          resultSpan.textContent = "✗ " + (result.error || "连接失败");
          resultSpan.style.color = "#ef4444";
        }
      } catch (exc) {
        resultSpan.textContent = "✗ " + (exc.message || "连接失败");
        resultSpan.style.color = "#ef4444";
      } finally {
        btn.disabled = false;
      }
    }
  });
  els.adminAiProviders?.addEventListener("input", () => {
    renderAiRouteSummary();
    updateAdminDashboardSummary();
  });
  els.adminAiProviders?.addEventListener("change", (event) => {
    const presetSel = event.target.closest("[data-ai-provider-preset]");
    if (presetSel) { applyProviderPreset(presetSel.dataset.aiProviderPreset, presetSel.value); return; }
    renderAiRouteSummary();
    updateAdminDashboardSummary();
  });
}

bindAdminConfigEvents();
