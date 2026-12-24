/* FinVue legacy module: 01-app-state (index.html 拆分产物, 顺序敏感, 勿单独调整顺序) */
const state = {
  authUser: null,
  adminUsers: [],
  anchorProfiles: [],
  customerEntries: [],
  customerAnchorGroups: [],
  customerLibraryStats: null,
  caseEntries: [],
  complianceEntries: [],
  transcriptEntries: [],
  hotArr: [],
  transcriptBatchQueue: [],
  batchRunResults: [],
  currentBatchResultId: "",
  fileData: {},
  fileMeta: {},
  libraryExtractFiles: {
    compliance: { name: "", text: "" },
    case: { name: "", text: "" }
  },
  fileLoading: { ts: false, rs: false, metrics: false, metricsSupplement: false },
  globalSettings: {},
  lastMarkdown: "",
  lastAiMeta: null,
  liveAnalysisNavStatus: "",
  registrationEnabled: false,
  accessSettings: { openRegistration: false },
  currentRoleKey: "expert",
  currentTaskKey: "evaluation",
  currentReportStyle: "evaluation", // 当前报告风格
  currentPromptPresetId: "", // 当前选择的预设提示词ID
  promptPresets: [], // 预设提示词列表
  currentCaseEntryId: "",
  currentComplianceEntryId: "",
  currentTranscriptEntryId: "",
  currentTranscriptAnchorName: "",
  // 逐字稿正文关键词命中的跳转游标（-1 表示还没开始跳）
  transcriptHitCursor: -1,
  currentDistillAnchorName: "",
  currentDistillTranscriptId: "",
  currentDistillSnapshotKey: "",
  currentDistillInsights: {},
  currentAnchorProfileId: "",
  currentCustomerAnchorName: "",
  currentCustomerEntryId: "",
  currentAnchorSnapshotKey: "",
  // 主播资料库详情页当前激活的 Tab（overview/customer/progress/live/report）
  currentAnchorLibraryTab: "overview",
  // 「直播数据」Tab 的懒加载缓存：{ key: 主播名, summary, recentLives }。
  // 换主播时 key 不匹配会重新拉；同一主播切走再切回直接复用，不再打接口。
  currentAnchorLiveDataCache: { key: "", summary: null, recentLives: [] },
  currentAnchorCompareIds: [],
  currentAnchorCompareResult: null,
  currentAnchorCompareLoading: false,
  currentAnchorProgressInsights: {},
  currentAnchorProgressWindows: {},
  currentExportRecordKey: "",
  currentNotifyFilter: "all",
  permissionEditorUsername: "",
  pendingReleaseVersions: [],
  metricsAnchorOptions: [],
  metricsAnchorRange: { start: "", end: "" }
};
