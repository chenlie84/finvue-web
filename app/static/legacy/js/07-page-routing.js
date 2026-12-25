/* FinVue legacy module: 07-page-routing (index.html 拆分产物, 顺序敏感, 勿单独调整顺序) */
function showPage(id) {
  document.querySelectorAll(".app-page").forEach((p) => p.classList.remove("active"));
  document.getElementById("pg-" + id).classList.add("active");
  if (id === "login") {
    clearLoginForm();
  }
}

function clearLoginForm() {
  if (els.username) {
    delete els.username.dataset.userEdited;
    setDefaultLoginUsername(true);
  }
  if (els.password) els.password.value = "";
}

function setDefaultLoginUsername(force = false) {
  if (!els.username) return;
  if (!force && els.username.dataset.userEdited === "1") return;
  els.username.value = DEFAULT_LOGIN_USERNAME;
}

function keepDefaultLoginUsernameAgainstAutofill() {
  [80, 350, 900].forEach((delay) => {
    setTimeout(() => {
      const loginPage = document.getElementById("pg-login");
      if (!loginPage?.classList.contains("active")) return;
      setDefaultLoginUsername(false);
    }, delay);
  });
}

function goDashboard() {
  showPage("dashboard");
}

function goAdmin() {
  if (!canAccessAdmin()) {
    showToast("需要管理员或 API 管理权限");
    return;
  }
  showPage("admin");
  applyAdminPermissions();
  showAdminSec(isAdmin() ? "console" : "api");
  try {
    updateAdminDashboardSummary();
  } catch (error) {
    console.error("后台概览初始化失败", error);
    showToast("后台概览加载失败，已进入基础页");
  }
}

function toggleNavGroup(btn) {
  // 方案 A 已将侧边栏精简为扁平一级导航，保留空函数兼容旧调用
}

/* 创投雷达：父页面先取数，再 postMessage 注入 iframe，
   避免 iframe 内的请求因浏览器第三方存储策略拿不到会话凭证。 */
function pushVentureTheme() {
  const frame = document.getElementById("ventureFrame");
  if (!frame || !frame.contentWindow) return;
  const t = document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
  try { frame.contentWindow.postMessage({ type: "venture:theme", theme: t }, location.origin); } catch (err) {}
}
window.pushVentureTheme = pushVentureTheme;

async function pushVentureData() {
  const frame = document.getElementById("ventureFrame");
  if (!frame || !frame.contentWindow) return;
  pushVentureTheme();
  try {
    const res = await fetch("/api/venture/overview", { credentials: "include" });
    if (!res.ok) return;
    const data = await res.json();
    frame.contentWindow.postMessage({ type: "venture:data", data: data }, location.origin);
  } catch (err) {
    /* 静默失败，iframe 会用自己的 fetch 兜底 */
  }
}
window.pushVentureData = pushVentureData;

function showSec(id, btn) {
  if (LEGACY_SECTION_REDIRECTS[id]) {
    id = LEGACY_SECTION_REDIRECTS[id];
    btn = null;
  }
  if (id === "operation-import") {
    if (canAccessAdmin()) {
      goAdmin();
      showAdminSec("operation-import", null);
    } else {
      showToast("需要管理员权限才能导入数据");
    }
    return;
  }
  const permissionKey = getSectionPermissionKey(id);
  if (permissionKey && !hasDashboardPermission(permissionKey)) {
    showToast("当前账号没有访问该模块的权限");
    return;
  }
  const targetSec = document.getElementById("sec-" + id);
  if (!targetSec) return;
  if (!targetSec.classList.contains("active")) targetSec.closest(".main-content").scrollTop = 0;
  document.querySelectorAll("#pg-dashboard .sec").forEach((s) => s.classList.remove("active"));
  targetSec.classList.add("active");
  const frame = targetSec.querySelector("iframe[data-src]");
  if (frame && !frame.hasAttribute("src")) frame.src = frame.dataset.src;
  FinOps.navigation(id);

  // 高亮对应的 7 项精简侧栏入口
  const groupMatch = findWorkspaceGroupBySec(id);
  const sidebarTarget = btn
    || (groupMatch ? document.querySelector(`#pg-dashboard .sidebar .nav-item[data-group-nav="${groupMatch.key}"]`) : null)
    || document.querySelector(`#pg-dashboard .sidebar .nav-item[data-sec="${id}"]`);
  document.querySelectorAll("#pg-dashboard .sidebar .nav-item").forEach((n) => n.classList.remove("active"));
  if (sidebarTarget) sidebarTarget.classList.add("active");

  renderWorkspaceSubtabs(id);
  const crumbEl = document.getElementById("topnavCurrentTitle");
  if (crumbEl) crumbEl.textContent = SECTION_TITLES[id] || "工作台";

  if (id === "home") drawSpark("homeChart");
  if (id === "live") FinOps.moments();
  if (id === "live" && ["done", "error"].includes(state.liveAnalysisNavStatus)) {
    updateLiveAnalysisNavBadge("");
  }
  if (id === "hotspot") loadHotspotMain();
  if (id === "market") window.FinVueMarket?.load?.();
  if (id === "venture") pushVentureTheme();
  if (id === "daily-review") window.FinVueDailyReview?.load?.();
  if (id === "backtest") window.FinVueBacktest?.load?.();
  if (id === "data-collection") window.FinVueDataCollection?.ensureLoaded?.();
  if (id === "live-monitor" || id === "live-monitor-config") window.FinVueLiveMonitor?.ensureLoaded?.();
  if (id === "distill-library") renderDistillLibrary();
  if (id === "ai-chat") initAiChat();
  if (id === "export") renderExportCenter();
  if (id === "notify") renderNotifyCenter();
  // hash 路由同步
  if (typeof history !== "undefined" && history.replaceState) {
    try { history.replaceState(null, "", "#sec-" + id); } catch (e) {}
  }
}

// hash 路由 — 启动时读 #sec-xxx 切换到对应页面
function _fvApplyHashRoute() {
  var h = (location.hash || "").replace(/^#/, "");
  if (!h) return;
  var id = h.indexOf("sec-") === 0 ? h.slice(4) : h;
  if (!id) return;
  if (LEGACY_SECTION_REDIRECTS[id]) id = LEGACY_SECTION_REDIRECTS[id];
  if (typeof window.showSec !== "function") return;
  if (!state.authUser) {
    setTimeout(_fvApplyHashRoute, 150);
    return;
  }
  var permissionKey = getSectionPermissionKey(id);
  if (permissionKey && typeof hasDashboardPermission === "function" && !hasDashboardPermission(permissionKey)) {
    var firstSec = typeof getFirstAllowedSection === "function" ? getFirstAllowedSection() : "";
    if (firstSec && firstSec !== id) {
      try { history.replaceState(null, "", "#sec-" + firstSec); } catch (e) {}
      window.showSec(firstSec, null);
    }
    return;
  }
  try { window.showSec(id, null); } catch (e) {}
}
window.addEventListener("hashchange", _fvApplyHashRoute);
document.addEventListener("DOMContentLoaded", _fvApplyHashRoute);
