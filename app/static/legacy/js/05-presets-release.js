/* FinVue legacy module: 05-presets-release (index.html 拆分产物, 顺序敏感, 勿单独调整顺序) */
function goOperationDashboard() {
  if (!hasDashboardPermission("operation")) {
    showToast("当前账号没有“运营数据中心”模块权限");
    return;
  }
  // 「运营数据」是唯一的整页跳转（其它导航都是页内切分节），给个即时反馈，
  // 免得点了没动静、像是卡住（首屏若还在加载，浏览器要等当前解析完成才提交导航）
  showToast("正在打开运营数据中心…");
  window.location.href = "/operation-dashboard.html";
}

function getDefaultPromptLibraryForRole(roleKey, taskKey = state?.currentTaskKey || "evaluation") {
  return {
    anchorRolePrompt: getRoleDefinition(roleKey).prompt,
    systemPrompt: state.globalSettings.systemPrompt || ROLE_SOURCE_DOCS[roleKey] || ROLE_SOURCE_DOCS.expert,
    userPrompt: getTaskDefinition(taskKey).prompt
  };
}

function getStoredPromptLibraryForRole(roleKey, taskKey = state.currentTaskKey) {
  return {
    ...getDefaultPromptLibraryForRole(roleKey, taskKey),
  };
}

function setStoredPromptLibraryForRole(roleKey, taskKey = state.currentTaskKey, updates = {}) {
  const next = {
    ...getDefaultPromptLibraryForRole(roleKey, taskKey),
    ...updates
  };
  saveRoleDefinitionLocally(roleKey, {
    prompt: next.anchorRolePrompt
  });
  saveTaskDefinitionLocally(taskKey, {
    prompt: next.userPrompt
  });
  return next;
}

function getRoleDefinitions() {
  const overrides = state.globalSettings.roleDefinitions || {};
  const custom = state.globalSettings.customRoleDefinitions || {};
  const builtins = Object.fromEntries(Object.keys(ROLE_PRESETS).map((key) => [key, {
    key,
    label: ROLE_LABELS[key] || key,
    prompt: overrides[key]?.prompt || ROLE_PRESETS[key],
    builtin: true
  }]));
  const customs = Object.fromEntries(Object.entries(custom).map(([key, value]) => [key, {
    key,
    label: value?.label || key,
    prompt: value?.prompt || "",
    builtin: false
  }]));
  return { ...builtins, ...customs };
}

function getTaskDefinitions() {
  const overrides = state.globalSettings.taskDefinitions || {};
  const custom = state.globalSettings.customTaskDefinitions || {};
  const builtins = Object.fromEntries(Object.keys(TASK_SOURCE_DOCS).map((key) => [key, {
    key,
    label: TASK_LABELS[key] || key,
    prompt: overrides[key]?.prompt || TASK_SOURCE_DOCS[key],
    builtin: true
  }]));
  const customs = Object.fromEntries(Object.entries(custom).map(([key, value]) => [key, {
    key,
    label: value?.label || key,
    prompt: value?.prompt || "",
    builtin: false
  }]));
  return { ...builtins, ...customs };
}

function getRoleDefinition(key = state.currentRoleKey) {
  return getRoleDefinitions()[key] || getRoleDefinitions().expert;
}

function getTaskDefinition(key = state.currentTaskKey) {
  return getTaskDefinitions()[key] || getTaskDefinitions().evaluation;
}

function renderReleaseCards(releases) {
  return releases.map((release) => {
    const scope = (release.permissions || []).map((permission) => DASHBOARD_PERMISSION_LABELS[permission] || permission);
    return `
      <div class="release-item">
        <div class="release-head">
          <div>
            <div class="release-version">v${escapeHtml(release.version)}</div>
            <div class="release-title">${escapeHtml(release.title || "版本更新")}</div>
          </div>
          <div class="release-date">${escapeHtml(release.date || "")}</div>
        </div>
        <div class="notif-desc">${escapeHtml(release.summary || "")}</div>
        <div class="release-scope">${scope.map((label) => `<span>${escapeHtml(label)}</span>`).join("")}</div>
        <ul>${(release.items || []).map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
      </div>
    `;
  }).join("");
}

function renderAdminReleaseHistory() {
  if (els.adminReleaseCurrent) els.adminReleaseCurrent.textContent = `v${APP_VERSION}`;
  if (!els.adminReleaseHistory) return;
  els.adminReleaseHistory.innerHTML = APP_RELEASES.length
    ? renderReleaseCards(APP_RELEASES)
    : `<div class="muted">暂无更新记录。</div>`;
}

function showReleaseModal(releases, { markAsReadOnAck = true } = {}) {
  const list = Array.isArray(releases) ? releases.filter(Boolean) : [];
  if (!list.length || !els.releaseModal || !els.releaseModalList) return;
  state.pendingReleaseVersions = list.map((release) => release.version);
  els.releaseModalList.innerHTML = renderReleaseCards(list);
  els.releaseModalList.scrollTop = 0;
  if (els.releaseModalTitle) {
    els.releaseModalTitle.textContent = list.length === 1 ? `v${list[0].version} 更新` : "版本更新";
  }
  if (els.releaseModalAck) {
    els.releaseModalAck.dataset.markRead = markAsReadOnAck ? "1" : "0";
  }
  els.releaseModal.classList.add("active");
}

function closeReleaseModal(markRead = false) {
  if (markRead) {
    markReleasesRead(state.pendingReleaseVersions || []);
    markNotificationsRead((state.pendingReleaseVersions || []).map((version) => `release-${version}`));
    updateNotifyBadge();
  }
  state.pendingReleaseVersions = [];
  els.releaseModal?.classList.remove("active");
}

function openReleaseFromNotify(version) {
  const release = APP_RELEASES.find((item) => item.version === decodeURIComponent(version || ""));
  if (release) showReleaseModal([release], { markAsReadOnAck: true });
}

function buildNotifyItems() {
  const items = [];
  getRelevantReleases(true).slice(0, 1).forEach((release) => {
    items.push({
      id: `release-${release.version}`,
      type: "system",
      title: `版本更新：v${release.version}`,
      desc: release.summary || "系统发布了新的页面更新",
      time: release.date || "",
      tone: "var(--color-accent)",
      actionLabel: "查看更新",
      action: `openReleaseFromNotify('${encodeURIComponent(release.version)}')`
    });
  });
  (Array.isArray(state.batchRunResults) ? state.batchRunResults : []).forEach((item) => {
    items.push({
      id: `batch-${item.id}`,
      type: item.status === "error" ? "risk" : "analysis",
      title: item.status === "error" ? `分析失败：${item.label || item.fileName || "未命名逐字稿"}` : `分析完成：${item.label || item.fileName || "未命名逐字稿"}`,
      desc: item.status === "error" ? (item.errorMessage || "本次生成失败") : (item.summary || "已生成分析报告"),
      time: item.createdAt || "",
      tone: item.status === "error" ? "var(--color-red)" : "var(--color-accent)",
      actionLabel: item.status === "error" ? "查看报错" : "查看报告",
      action: `openBatchRunResult('${encodeURIComponent(item.id)}');showSec('live',null);showToast('${item.status === "error" ? "已跳到失败结果" : "已跳到分析结果"}')`
    });
  });
  (Array.isArray(state.complianceEntries) ? state.complianceEntries : []).slice(0, 12).forEach((item) => {
    const tone = item.level === "red" ? "var(--color-red)" : item.level === "gray" ? "var(--color-accent)" : "var(--color-green)";
    items.push({
      id: `compliance-${item.id}`,
      type: item.level === "green" ? "library" : "risk",
      title: `${normalizeComplianceLevelLabel(item.level)}话术沉淀：${item.phrase || "未命名话术"}`,
      desc: item.reason || item.context || "已进入合规库",
      time: item.updatedAt || item.createdAt || "",
      tone,
      actionLabel: "查看条目",
      action: `showSec('compliance-library',null);openComplianceEntry('${encodeURIComponent(item.id)}');showToast('已跳到合规库')`
    });
  });
  (Array.isArray(state.anchorProfiles) ? state.anchorProfiles : []).slice(0, 12).forEach((item) => {
    const profile = hydrateAnchorProfile(item);
    items.push({
      id: `profile-${item.id}`,
      type: "library",
      title: `主播资料更新：${profile.anchorName || "未命名主播"}`,
      desc: profile.coreSummary || profile.contentSchool || "画像与快照已沉淀",
      time: profile.latestAnalyzedAt || item.updatedAt || item.createdAt || "",
      tone: "var(--color-blue)",
      actionLabel: "查看资料",
      action: `showSec('anchor-library',null);openAnchorProfile('${encodeURIComponent(item.id)}');showToast('已跳到主播资料库')`
    });
  });
  (Array.isArray(state.transcriptEntries) ? state.transcriptEntries : []).slice(0, 12).forEach((item) => {
    items.push({
      id: `transcript-${item.id}`,
      type: "library",
      title: `逐字稿入库：${item.anchorName || item.fileName || "未命名逐字稿"}`,
      desc: `章节数 ${Array.isArray(item.chapters) ? item.chapters.length : 0} · ${item.liveTheme || "未填写主题"}`,
      time: item.analyzedAt || item.updatedAt || item.createdAt || "",
      tone: "var(--color-purple)",
      actionLabel: "查看逐字稿",
      action: `showSec('transcript-library',null);openTranscriptEntry('${encodeURIComponent(item.id || "")}');showToast('已跳到逐字稿库')`
    });
  });
  if (Array.isArray(state.hotArr) && state.hotArr.length) {
    items.push({
      id: "system-hot",
      type: "system",
      title: `热点库当前共 ${state.hotArr.length} 条`,
      desc: `最近热点：${state.hotArr.slice(0, 3).join(" / ")}`,
      time: getLatestAdminTimestamp() || new Date().toISOString(),
      tone: "var(--color-accent)",
      actionLabel: "查看热点",
      action: `showSec('hotspot',null);showToast('已跳到热点追踪')`
    });
  }
  return items
    .filter((item) => item.time)
    .sort((a, b) => String(b.time).localeCompare(String(a.time)));
}

function updateNotifyBadge() {
  const items = buildNotifyItems();
  const readIds = getReadNotificationIds();
  const unread = items.filter((item) => !readIds.has(item.id)).length;
  if (els.notifyNavBadge) {
    els.notifyNavBadge.textContent = String(unread);
    els.notifyNavBadge.style.display = unread ? "inline-flex" : "none";
  }
  if (els.notifyAllBadge) els.notifyAllBadge.textContent = String(unread);
}

function setNotifyFilter(filter, button) {
  state.currentNotifyFilter = filter;
  if (button) {
    button.closest("#notifyFilterTabs")?.querySelectorAll(".bt-chip").forEach((chip) => chip.classList.remove("active"));
    button.classList.add("active");
  }
  renderNotifyCenter();
}

function renderNotifyCenter() {
  const items = buildNotifyItems();
  updateNotifyBadge();
  const filter = state.currentNotifyFilter || "all";
  const filtered = items.filter((item) => filter === "all" ? true : item.type === filter);
  const readIds = getReadNotificationIds();
  const unreadIds = filtered.filter((item) => !readIds.has(item.id)).map((item) => item.id);
  if (els.notifyMeta) {
    const unread = items.filter((item) => !readIds.has(item.id)).length;
    els.notifyMeta.textContent = `共 ${items.length} 条动态 · 未读 ${unread} 条 · 当前筛选 ${filter === "all" ? "全部" : filter}`;
  }
  if (!els.notifyList) return;
  els.notifyList.innerHTML = filtered.length ? filtered.map((item) => `
    <div class="notif-item${readIds.has(item.id) ? "" : " notif-unread"}">
      <div class="notif-dot" style="background:${item.tone};"></div>
      <div class="flex-1">
        <div class="notif-title">${escapeHtml(item.title)}</div>
        <div class="notif-desc">${escapeHtml(item.desc)}</div>
        <div class="notif-time">${escapeHtml(formatDateTime(item.time))}</div>
      </div>
      ${item.action ? `<button class="btn-sm btn-outline-sm" onclick="${item.action}">${escapeHtml(item.actionLabel || "查看")}</button>` : ""}
    </div>
  `).join("") : `<div class="muted">当前筛选下没有通知。</div>`;
  if (unreadIds.length) {
    window.setTimeout(() => {
      markNotificationsRead(unreadIds);
      updateNotifyBadge();
      const currentItems = buildNotifyItems();
      const currentReadIds = getReadNotificationIds();
      if (els.notifyMeta) {
        const unread = currentItems.filter((item) => !currentReadIds.has(item.id)).length;
        els.notifyMeta.textContent = `共 ${currentItems.length} 条动态 · 未读 ${unread} 条 · 当前筛选 ${filter === "all" ? "全部" : filter}`;
      }
    }, 350);
  }
}

function refreshDerivedViews() {
  updateNotifyBadge();
  if (document.getElementById("sec-distill-library")?.classList.contains("active")) {
    renderDistillLibrary();
  }
  if (document.getElementById("sec-export")?.classList.contains("active")) {
    renderExportCenter();
  }
  if (document.getElementById("sec-notify")?.classList.contains("active")) {
    renderNotifyCenter();
  }
}

function saveRoleDefinitionLocally(key, updates = {}) {
  const definitions = getRoleDefinitions();
  const current = definitions[key];
  if (!current) return;
  if (current.builtin) {
    state.globalSettings.roleDefinitions = {
      ...(state.globalSettings.roleDefinitions || {}),
      [key]: {
        label: current.label,
        prompt: updates.prompt ?? current.prompt
      }
    };
    return;
  }
  state.globalSettings.customRoleDefinitions = {
    ...(state.globalSettings.customRoleDefinitions || {}),
    [key]: {
      label: updates.label ?? current.label,
      prompt: updates.prompt ?? current.prompt
    }
  };
}

function saveTaskDefinitionLocally(key, updates = {}) {
  const definitions = getTaskDefinitions();
  const current = definitions[key];
  if (!current) return;
  if (current.builtin) {
    state.globalSettings.taskDefinitions = {
      ...(state.globalSettings.taskDefinitions || {}),
      [key]: {
        label: current.label,
        prompt: updates.prompt ?? current.prompt
      }
    };
    return;
  }
  state.globalSettings.customTaskDefinitions = {
    ...(state.globalSettings.customTaskDefinitions || {}),
    [key]: {
      label: updates.label ?? current.label,
      prompt: updates.prompt ?? current.prompt
    }
  };
}

function removeRoleDefinitionLocally(key) {
  const custom = { ...(state.globalSettings.customRoleDefinitions || {}) };
  delete custom[key];
  state.globalSettings.customRoleDefinitions = custom;
}

function removeTaskDefinitionLocally(key) {
  const custom = { ...(state.globalSettings.customTaskDefinitions || {}) };
  delete custom[key];
  state.globalSettings.customTaskDefinitions = custom;
}
