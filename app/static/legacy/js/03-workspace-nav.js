/* FinVue legacy module: 03-workspace-nav (index.html 拆分产物, 顺序敏感, 勿单独调整顺序) */
const WORKSPACE_GROUPS = {
  market: {
    label: "市场与热点",
    tabs: [
      { sec: "hotspot", label: "热点追踪", permission: "hotspot" },
      { sec: "market", label: "实时行情", permission: "market" },
      { sec: "daily-review", label: "行情复盘", permission: "research" },
      { sec: "backtest", label: "历史回测", permission: "backtest" }
    ]
  },
  live: {
    label: "直播分析",
    tabs: [
      { sec: "live", label: "直播分析", permission: "live" },
      { sec: "data-collection", label: "短视频采集", permission: "data-collection" },
      { sec: "live-monitor", label: "直播采集", permission: "data-collection" },
      { sec: "live-monitor-config", label: "API 配置", permission: "data-collection" }
    ]
  },
  anchor: {
    label: "主播中心",
    tabs: [
      { sec: "anchor-library", label: "主播资料库", permission: "anchor-library" },
      { sec: "transcript-library", label: "逐字稿库", permission: "transcript-library" },
      { sec: "distill-library", label: "主播蒸馏库", permission: "distill-library" }
    ]
  },
  assets: {
    label: "话术资产库",
    tabs: [
      { sec: "compliance-library", label: "合规库", permission: "compliance-library" },
      { sec: "case-library", label: "案例库", permission: "case-library" }
    ]
  },
  customer: {
    label: "客户与运营",
    tabs: [
      { sec: "customer-library", label: "客户库", permission: "customer-library" },
      { sec: "sop", label: "带新 SOP", permission: "sop" },
      { sec: "operation", label: "运营数据中心", permission: "operation", external: true }
    ]
  }
};

const SECTION_TITLES = {
  home: "今日运营",
  hotspot: "市场与热点 / 热点追踪",
  market: "市场与热点 / 实时行情",
  "daily-review": "市场与热点 / 行情复盘",
  backtest: "市场与热点 / 历史回测",
  live: "直播分析",
  "data-collection": "数据采集 / 短视频采集",
  "live-monitor": "数据采集 / 直播采集",
  "live-monitor-config": "数据采集 / API 配置",
  "anchor-library": "主播中心 / 主播资料库",
  "transcript-library": "主播中心 / 逐字稿库",
  "distill-library": "主播中心 / 主播蒸馏库",
  "compliance-library": "话术资产库 / 合规库",
  "case-library": "话术资产库 / 案例库",
  "customer-library": "客户与运营 / 客户库",
  sop: "客户与运营 / 带新 SOP",
  "ai-chat": "AI 对话",
  venture: "创投雷达",
  notify: "通知中心"
};

const LEGACY_SECTION_REDIRECTS = {
  research: "daily-review",
  portrait: "anchor-library",
  compliance: "compliance-library",
  export: "live"
};

function findWorkspaceGroupBySec(secId) {
  for (const [groupKey, group] of Object.entries(WORKSPACE_GROUPS)) {
    if (group.tabs.some((tab) => tab.sec === secId)) {
      return { key: groupKey, group };
    }
  }
  return null;
}

function getSectionPermissionKey(secId) {
  const match = findWorkspaceGroupBySec(secId);
  if (match) {
    const tab = match.group.tabs.find((item) => item.sec === secId);
    if (tab?.permission) return tab.permission;
  }
  const directBtn = document.querySelector(`#pg-dashboard [data-sec="${secId}"][data-permission]`);
  return directBtn?.dataset?.permission || "";
}

const workspaceIcons = {
  hotspot:"M12 2c1 5-5 7-3 12 2-1 4-3 5-6 4 3 6 6 4 10-3 6-13 4-13-3 0-5 6-8 7-13Z",
  market:"M3 4v16h18M6 15l5-6 4 3 6-8",
  "daily-review":"M4 4h16v17H4zM8 2v4m8-4v4M4 9h16m-12 4h8m-8 4h5",
  backtest:"M3 4v6h6M3 10a9 9 0 1 1 2 8m7-11v5l3 2",
  live:"M3 5h18v14H3zM10 9l5 3-5 3z",
  "data-collection":"M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
  "live-monitor":"M4 6h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Zm14 3.5 4-2.5v10l-4-2.5",
  "live-monitor-config":"M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z",
  "anchor-library":"M15 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21a7 7 0 0 1 14 0M19 6v6m-3-3h6",
  "transcript-library":"M5 3h14v18H5zM9 8h6m-6 4h6m-6 4h4",
  "distill-library":"M12 3l2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4Z",
  "compliance-library":"M12 2l8 3v6c0 6-5 9-8 11-3-2-8-5-8-11V5zM8 11l3 3 5-5",
  "case-library":"M3 5h7l2 3h9v12H3zM3 11h18",
  "customer-library":"M13 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM2 20a7 6 0 0 1 14 0m0-16a4 4 0 0 1 0 8m1 3q5 0 5 5",
  sop:"M4 6l2 2 4-5m3 3h8M4 16l2 2 4-5m3 3h8"
};