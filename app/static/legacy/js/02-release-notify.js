/* FinVue legacy module: 02-release-notify (index.html 拆分产物, 顺序敏感, 勿单独调整顺序) */
const DASHBOARD_PERMISSION_LABELS = {
  home: "今日运营",
  "ai-chat": "AI 对话",
  live: "直播分析",
  "data-collection": "数据采集",
  "anchor-library": "主播资料库",
  "customer-library": "客户库",
  operation: "运营数据中心",
  "transcript-library": "逐字稿库",
  "distill-library": "主播蒸馏库",
  sop: "带新SOP",
  "compliance-library": "合规库",
  "case-library": "案例库",
  portrait: "主播画像",
  hotspot: "热点追踪",
  market: "实时行情",
  "daily-review": "行情复盘",
  research: "研报库",
  backtest: "历史回测",
  export: "报告导出",
  notify: "通知中心",
  "admin-api": "管理后台：API 管理"
};

const APP_VERSION = window.FinVueReleaseData?.version || "—";
document.getElementById("lgVersion").textContent = `Build ${APP_VERSION}`;
const APP_RELEASES = Array.isArray(window.FinVueReleaseData?.releases) ? window.FinVueReleaseData.releases : [];
const DEFAULT_LOGIN_USERNAME = "admin";

function libraryRowClass(isActive = false) {
  return `analyst-row library-row${isActive ? " is-active" : ""}`;
}

function getAuthPermissions() {
  if (isAdmin()) return Object.fromEntries(Object.keys(DASHBOARD_PERMISSION_LABELS).map((key) => [key, true]));
  return state.authUser?.permissions && typeof state.authUser.permissions === "object" ? state.authUser.permissions : {};
}

function hasDashboardPermission(permissionKey) {
  if (isAdmin()) return true;
  return Boolean(getAuthPermissions()[permissionKey]);
}

function getCurrentUsername() {
  return state.authUser?.username || "guest";
}

function readJsonList(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function writeJsonList(key, values) {
  localStorage.setItem(key, JSON.stringify(Array.from(new Set(values))));
}

function getReleaseReadKey() {
  return `finvue-release-read:${getCurrentUsername()}`;
}

function getReadReleaseVersions() {
  return new Set(readJsonList(getReleaseReadKey()));
}

function markReleasesRead(versions) {
  const current = getReadReleaseVersions();
  versions.forEach((version) => current.add(version));
  writeJsonList(getReleaseReadKey(), Array.from(current));
}

function releaseMatchesCurrentUser(release) {
  if (isAdmin()) return true;
  const permissions = release.permissions || [];
  const granted = getAuthPermissions();
  return permissions.some((permission) => Boolean(granted[permission]));
}

function getRelevantReleases(includeRead = false) {
  const read = getReadReleaseVersions();
  return APP_RELEASES
    .filter((release) => releaseMatchesCurrentUser(release))
    .filter((release) => includeRead || !read.has(release.version));
}

function getNotifyReadKey() {
  return `finvue-notify-read:${getCurrentUsername()}`;
}

function getReadNotificationIds() {
  return new Set(readJsonList(getNotifyReadKey()));
}

function markNotificationsRead(ids) {
  const current = getReadNotificationIds();
  ids.forEach((id) => {
    if (id) current.add(id);
  });
  writeJsonList(getNotifyReadKey(), Array.from(current).slice(-600));
}
