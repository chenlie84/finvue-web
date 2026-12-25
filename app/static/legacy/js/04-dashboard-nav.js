/* FinVue legacy module: 04-dashboard-nav (index.html 拆分产物, 顺序敏感, 勿单独调整顺序) */
function renderWorkspaceSubtabs(activeSec) {
  const container = document.getElementById("workspaceSubtabs");
  if (!container) return;
  const match = findWorkspaceGroupBySec(activeSec);
  if (!match) {
    container.classList.remove("active");
    container.innerHTML = "";
    return;
  }
  const allowedTabs = match.group.tabs.filter((tab) => hasDashboardPermission(tab.permission));
  if (allowedTabs.length <= 1 && !allowedTabs.some((t) => t.external)) {
    container.classList.remove("active");
    container.innerHTML = "";
    return;
  }
  container.classList.add("active");
  container.innerHTML = allowedTabs.map((tab) => {
    if (tab.external) {
      return `<button class="ws-subtab" type="button" onclick="goOperationDashboard()">${escapeHtml(tab.label)} <span class="ws-ext">↗</span></button>`;
    }
    const isActive = tab.sec === activeSec;
    const icon = `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${workspaceIcons[tab.sec]}"/></svg>`;
    return `<button aria-current="${isActive ? 'page' : 'false'}" class="ws-subtab${isActive ? " active" : ""}" type="button" onclick="showSec('${escapeHtml(tab.sec)}',null)">${icon}${escapeHtml(tab.label)}</button>`;
  }).join("");
}

function openWorkspaceGroup(groupKey, btn) {
  const group = WORKSPACE_GROUPS[groupKey];
  if (!group) return;
  const firstAllowed = group.tabs.find((tab) => !tab.external && hasDashboardPermission(tab.permission));
  if (firstAllowed) {
    showSec(firstAllowed.sec, btn);
    return;
  }
  const extAllowed = group.tabs.find((tab) => tab.external && hasDashboardPermission(tab.permission));
  if (extAllowed) {
    goOperationDashboard();
    return;
  }
  showToast("当前账号没有访问该模块的权限");
}

function getFirstAllowedSection() {
  const candidates = [
    "home", "hotspot", "market", "daily-review", "backtest",
    "live", "data-collection", "live-monitor", "live-monitor-config",
    "anchor-library", "transcript-library", "distill-library",
    "compliance-library", "case-library",
    "customer-library", "sop", "ai-chat", "notify"
  ];
  return candidates.find((sec) => {
    const perm = getSectionPermissionKey(sec);
    return !perm || hasDashboardPermission(perm);
  }) || "";
}

function applyDashboardPermissions() {
  const navItems = Array.from(document.querySelectorAll("#pg-dashboard .sidebar .nav-item"));
  navItems.forEach((item) => {
    const groupKey = item.dataset.groupNav;
    if (groupKey && WORKSPACE_GROUPS[groupKey]) {
      const allowed = WORKSPACE_GROUPS[groupKey].tabs.some((tab) => hasDashboardPermission(tab.permission));
      item.style.display = allowed ? "flex" : "none";
      return;
    }
    const perm = item.dataset.permission || "";
    const allowed = !perm || hasDashboardPermission(perm);
    item.style.display = allowed ? "flex" : "none";
  });
  const notifyBtn = document.querySelector("#pg-dashboard .topnav [data-sec='notify']");
  if (notifyBtn) {
    notifyBtn.style.display = hasDashboardPermission("notify") ? "inline-flex" : "none";
  }
  const activeSecEl = document.querySelector("#pg-dashboard .sec.active");
  const activeSecId = activeSecEl ? activeSecEl.id.replace(/^sec-/, "") : "";
  const activePerm = activeSecId ? getSectionPermissionKey(activeSecId) : "";
  if (activeSecId && activePerm && !hasDashboardPermission(activePerm)) {
    const firstSec = getFirstAllowedSection();
    if (firstSec) {
      showSec(firstSec, null);
    } else {
      showToast("当前账号尚未分配任何模块权限，请联系管理员授权");
    }
  } else if (activeSecId) {
    renderWorkspaceSubtabs(activeSecId);
  }
}
