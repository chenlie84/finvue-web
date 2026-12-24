/* FinVue legacy module: 14-auth-login (index.html 拆分产物, 顺序敏感, 勿单独调整顺序) */
async function apiFetch(url, options = {}) {
  let response;
  try {
    response = await fetch(url, options);
  } catch (error) {
    throw new Error(formatFriendlyFetchError(url, error));
  }
  if (response.status === 401) {
    FinOps.reset();
    state.authUser = null;
    showPage("login");
    throw new Error("登录已失效，请重新登录");
  }
  return response;
}

/* ── 登录页交互（原型：四步联动时间线 + 密码显隐 + 登录/注册切换） ── */
const lgState = { mode: "login", step: 0 };

function lgStatus(text, tone) {
  if (!els.loginStatus) return;
  els.loginStatus.textContent = text || "";
  if (tone) els.loginStatus.dataset.state = tone;
  else delete els.loginStatus.dataset.state;
}

function lgSelectStep(index) {
  lgState.step = index;
  document.querySelectorAll("#pg-login .lg-steps button").forEach((btn) => {
    const on = Number(btn.dataset.step) === index;
    btn.classList.toggle("on", on);
    btn.setAttribute("aria-pressed", on ? "true" : "false");
  });
  document.querySelectorAll("#pg-login .lg-tl-row").forEach((row) => {
    row.classList.toggle("on", Number(row.dataset.step) === index);
  });
}

function lgTogglePwd() {
  const eye = document.getElementById("lgEye");
  const inputs = [els.password, document.getElementById("inp-p2")].filter(Boolean);
  const show = inputs[0] && inputs[0].type === "password";
  inputs.forEach((input) => { input.type = show ? "text" : "password"; });
  if (eye) {
    eye.textContent = show ? "隐藏" : "显示";
    eye.setAttribute("aria-label", show ? "隐藏密码" : "显示密码");
  }
}

function lgSetMode(mode) {
  lgState.mode = mode === "register" ? "register" : "login";
  const reg = lgState.mode === "register";
  const map = {
    lgEyebrow: reg ? "Sign up" : "Sign in",
    lgHeading: reg ? "注册投研账号" : "登录投研工作台",
    lgHint: reg ? "创建账号后进入投研工作台" : "使用已有账号登录系统",
    lgBtnText: reg ? "注册" : "登录",
    lgSwitchHint: reg ? "已有账号？" : "还没有账号？"
  };
  Object.entries(map).forEach(([id, text]) => {
    const node = document.getElementById(id);
    if (node) node.textContent = text;
  });
  const confirmWrap = document.getElementById("lgConfirm");
  if (confirmWrap) confirmWrap.hidden = !reg;
  const regBtn = document.getElementById("registerBtn");
  if (regBtn) regBtn.textContent = reg ? "去登录" : "注册新账号";
  const pwd2 = document.getElementById("inp-p2");
  if (pwd2) pwd2.value = "";
  lgStatus(reg ? "注册后由管理员分配权限。" : "输入已有账号登录，或注册新账号。");
}

function lgToggleMode() {
  lgSetMode(lgState.mode === "register" ? "login" : "register");
  if (lgState.mode === "register") document.getElementById("inp-p2")?.focus();
}

function lgSubmit() {
  if (lgState.mode === "register") {
    const pwd = els.password ? els.password.value : "";
    const pwd2 = document.getElementById("inp-p2");
    if (!pwd2 || pwd !== pwd2.value) {
      lgStatus("两次输入的密码不一致", "error");
      return;
    }
    doRegister();
    return;
  }
  doLogin();
}

document.querySelectorAll("#pg-login .lg-steps button").forEach((btn) => {
  btn.addEventListener("click", () => lgSelectStep(Number(btn.dataset.step)));
});
lgSelectStep(0);

async function doLogin() {
  try {
    if (!els.loginBtn || !els.loginStatus || !els.username || !els.password) {
      console.error("login form not ready", { loginBtn: !!els.loginBtn, loginStatus: !!els.loginStatus, username: !!els.username, password: !!els.password });
      return;
    }
    els.loginBtn.disabled = true;
    if (els.registerBtn) els.registerBtn.disabled = true;
    lgStatus("正在登录…");
    const username = els.username.value.trim();
    const password = els.password.value;
    if (!username || !password) {
      throw new Error("请输入账号和密码");
    }
    const response = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || payload.detail || "登录失败");
    applyAuthUser(payload.user);
    await afterAuth();
    lgStatus("登录成功，正在进入…", "ok");
    showToast("登录成功");
  } catch (error) {
    lgStatus(`登录失败：${error.message}`, "error");
    showToast(error.message);
    console.error("doLogin error:", error);
  } finally {
    if (els.loginBtn) els.loginBtn.disabled = false;
    if (els.registerBtn) if (els.registerBtn) els.registerBtn.disabled = false;
  }
}

async function doRegister() {
  try {
    if (!state.registrationEnabled) {
      throw new Error("公开注册已关闭，请联系管理员开通账号");
    }
    els.loginBtn.disabled = true;
    if (els.registerBtn) els.registerBtn.disabled = true;
    lgStatus("正在注册…");
    const response = await fetch("/api/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: els.username.value.trim(),
        password: els.password.value
      })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "注册失败");
    applyAuthUser(payload.user);
    await afterAuth();
    showToast("注册成功");
  } catch (error) {
    lgStatus(error.message, "error");
    showToast(error.message);
  } finally {
    els.loginBtn.disabled = false;
    if (els.registerBtn) els.registerBtn.disabled = false;
  }
}

async function logout() {
  try {
    await fetch("/api/logout", { method: "POST" });
  } finally {
    FinOps.reset();
    state.authUser = null;
    showPage("login");
    els.loginStatus.textContent = "已退出登录";
  }
}

function resetPasswordModal() {
  if (els.currentPasswordInput) els.currentPasswordInput.value = "";
  if (els.newPasswordInput) els.newPasswordInput.value = "";
  if (els.confirmPasswordInput) els.confirmPasswordInput.value = "";
  if (els.passwordStatus) els.passwordStatus.textContent = "";
}

function openPasswordModal() {
  if (!els.passwordModal) return;
  resetPasswordModal();
  if (els.passwordModalUser) {
    els.passwordModalUser.textContent = `当前账号：${state.authUser?.username || "未登录"}`;
  }
  els.passwordModal.classList.add("active");
  window.setTimeout(() => els.currentPasswordInput?.focus(), 40);
}

function closePasswordModal() {
  if (!els.passwordModal) return;
  els.passwordModal.classList.remove("active");
  resetPasswordModal();
}

async function changeOwnPassword() {
  const currentPassword = els.currentPasswordInput?.value || "";
  const newPassword = els.newPasswordInput?.value || "";
  const confirmPassword = els.confirmPasswordInput?.value || "";
  try {
    if (!currentPassword) throw new Error("请输入当前密码");
    if (newPassword.length < 6) throw new Error("新密码至少需要 6 位");
    if (newPassword !== confirmPassword) throw new Error("两次输入的新密码不一致");
    if (newPassword === currentPassword) throw new Error("新密码不能和当前密码相同");
    if (els.passwordSaveBtn) els.passwordSaveBtn.disabled = true;
    if (els.passwordStatus) els.passwordStatus.textContent = "正在保存…";
    const response = await apiFetch("/api/me/password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword, newPassword })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload.ok) throw new Error(payload.detail || payload.error || "密码修改失败");
    closePasswordModal();
    showToast("密码已更新");
  } catch (error) {
    if (els.passwordStatus) els.passwordStatus.textContent = error.message;
    showToast(error.message);
  } finally {
    if (els.passwordSaveBtn) els.passwordSaveBtn.disabled = false;
  }
}

function isAdmin() {
  return state.authUser?.role === "admin";
}

function applyAuthUser(user) {
  state.authUser = user;
  const username = user?.username || "guest";
  const initial = username.slice(0, 1).toUpperCase();
  els.dashboardUser.textContent = username;
  els.dashboardAvatar.textContent = initial;
  if (els.adminUser) els.adminUser.textContent = isAdmin() ? "超级管理员" : username;
  if (els.adminAvatar) els.adminAvatar.textContent = initial;
  els.dashboardAdminBtn.style.display = canAccessAdmin() ? "inline-flex" : "none";
  els.dashboardAdminBtn.textContent = isAdmin() ? "管理后台" : "API 管理";
  applyDashboardPermissions();
  els.loginStatus.textContent = "";
}

function syncRegistrationUi() {
  const wrap = document.getElementById("lgSwitch");
  if (wrap) wrap.style.display = state.registrationEnabled ? "flex" : "none";
  if (els.registerBtn) els.registerBtn.style.display = state.registrationEnabled ? "inline-flex" : "none";
  if (!state.registrationEnabled) lgSetMode("login");
}

els.passwordSaveBtn?.addEventListener("click", changeOwnPassword);
els.passwordCancelBtn?.addEventListener("click", closePasswordModal);
els.passwordModalClose?.addEventListener("click", closePasswordModal);
els.passwordModal?.addEventListener("click", (event) => {
  if (event.target === els.passwordModal) closePasswordModal();
});
[els.currentPasswordInput, els.newPasswordInput, els.confirmPasswordInput].forEach((input) => {
  input?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") changeOwnPassword();
  });
});

async function loadHealth() {
  try {
    const response = await fetch("/api/health");
    const payload = await response.json();
    els.dashboardHealth.textContent = `● ${payload.message || "系统正常"}`;
    els.dashboardHealth.className = "badge green";
  } catch {
    els.dashboardHealth.textContent = "● 服务异常";
    els.dashboardHealth.className = "badge red";
  }
}

async function afterAuth() {
  showPage("dashboard");
  applyDashboardPermissions();

  // Dashboard 初始化（仅在登录后执行）
  if (els.apiKey) els.apiKey.value = "";
  if (els.model) els.model.value = "";
  toggleAdvancedPromptSettings(false);
  refreshPromptSourcePanels();
  syncLiveInputCopy();
  renderLibraryExtractPromptOptions("compliance");
  renderLibraryExtractPromptOptions("case");
  updateUploadedFileUi("ts");
  updateUploadedFileUi("metrics");
  updateUploadedFileUi("metricsSupplement");
  drawSpark("homeChart");

  const firstAllowedSection = getFirstAllowedSection();
  if (firstAllowedSection) {
    showSec(firstAllowedSection, document.querySelector(`#pg-dashboard .sidebar .nav-item[data-sec="${firstAllowedSection}"]`));
  } else if (!isAdmin()) {
    showToast("当前账号尚未分配模块权限，请联系管理员授权");
  }
  const user = state.authUser;
  state.hotArr = [];
  renderHot();
  state.customerLibraryStats = null;
  FinOps.start();
  await Promise.all([loadHealth(), loadSettings()]);
  if (!user || state.authUser !== user) return;

  // 各分库之间互不依赖。原先串行 await 会把首屏「忙」的时间拉成全部之和（实测末尾要到 1.8s），
  // 现改成并发发起 + allSettled：单个失败既不中断其余，也不会冒泡成「登录失效」。
  const libraryLoaders = [];
  if (hasDashboardPermission("anchor-library")) libraryLoaders.push(loadAnchorProfiles());
  if (hasDashboardPermission("customer-library")) libraryLoaders.push(loadCustomerLibrary());
  if (hasDashboardPermission("transcript-library")) libraryLoaders.push(loadTranscriptLibrary());
  if (hasDashboardPermission("compliance-library")) libraryLoaders.push(loadComplianceLibrary());
  if (hasDashboardPermission("case-library")) libraryLoaders.push(loadCaseLibrary());
  if (isAdmin()) {
    libraryLoaders.push(loadAdminUsers(), loadRemoteDbSettings());
  } else {
    els.adminStatus.textContent = "当前账号不是管理员。";
  }
  await Promise.allSettled(libraryLoaders);
  updateAdminDashboardSummary();
  updateNotifyBadge();
  FinOps.tasks();
}

// Load market snapshot for home dashboard