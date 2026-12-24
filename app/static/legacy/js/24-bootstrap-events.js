/* FinVue legacy module: 24-bootstrap-events (index.html 拆分产物, 顺序敏感, 勿单独调整顺序) */
function showPortrait() {
  const d = document.getElementById("portraitDetail");
  d.style.display = d.style.display === "none" ? "block" : "none";
}

function runBacktest() {
  window.FinVueBacktest?.run?.();
}

function drawSpark(id, customData, color2) {
  const canvas = document.getElementById(id);
  if (!canvas) return;
  requestAnimationFrame(() => {
    const W = canvas.offsetWidth, H = canvas.offsetHeight;
    if (!W || !H) return;
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext("2d");
    const data = customData || [4,6,5,8,7,9,11,10,13,12,15,14,16,13,18,15,17,14,16,18,13,15,12,14,11,13,16,17,15,18];
    const min = Math.min(...data), max = Math.max(...data);
    const pad = 6;
    const pts = data.map((v, i) => ({ x: pad + (i / (data.length - 1)) * (W - pad * 2), y: H - pad - ((v - min) / (max - min || 1)) * (H - pad * 2) }));
    const col = color2 ? "#2DBD85" : "#C8922A";
    const colA = color2 ? "rgba(45,189,133," : "rgba(200,146,42,";
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, colA + "0.2)");
    g.addColorStop(1, colA + "0)");
    ctx.beginPath(); ctx.moveTo(pts[0].x, H); pts.forEach((p) => ctx.lineTo(p.x, p.y)); ctx.lineTo(pts[pts.length - 1].x, H); ctx.closePath(); ctx.fillStyle = g; ctx.fill();
    ctx.beginPath(); pts.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)); ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.lineJoin = "round"; ctx.stroke();
    const last = pts[pts.length - 1]; ctx.beginPath(); ctx.arc(last.x, last.y, 4, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill();
  });
}

document.getElementById("inp-p").addEventListener("keydown", (e) => {
  if (e.key === "Enter") doLogin();
});
els.username?.addEventListener("input", () => {
  els.username.dataset.userEdited = "1";
});

els.rolePrompt?.addEventListener("input", refreshPromptSourcePanels);
els.systemPrompt?.addEventListener("input", refreshPromptSourcePanels);
els.liveSystemPromptMirror?.addEventListener("input", () => {
  els.systemPrompt.value = els.liveSystemPromptMirror.value;
});
els.metricsAnchorStart?.addEventListener("change", () => {
  state.metricsAnchorRange.start = String(els.metricsAnchorStart.value || "").trim();
});
els.metricsAnchorEnd?.addEventListener("change", () => {
  state.metricsAnchorRange.end = String(els.metricsAnchorEnd.value || "").trim();
});
els.metricsAnchorSelect?.addEventListener("change", (event) => {
  loadMetricsAnchorHistory(event.target.value);
});
els.optimizePromptLibraryBtn?.addEventListener("click", optimizePromptLibraryWithAi);
els.rolePresetSelect?.addEventListener("change", (event) => {
  selectRolePresetByKey(event.target.value);
});
els.taskPresetSelect?.addEventListener("change", (event) => {
  setTaskByKey(event.target.value);
});
els.createRolePresetBtn?.addEventListener("click", createRolePreset);
els.deleteRolePresetBtn?.addEventListener("click", deleteCurrentRolePreset);
els.saveRolePresetBtn?.addEventListener("click", saveCurrentRolePreset);
els.createTaskPresetBtn?.addEventListener("click", createTaskPreset);
els.deleteTaskPresetBtn?.addEventListener("click", deleteCurrentTaskPreset);
els.saveTaskPresetBtn?.addEventListener("click", saveCurrentTaskPreset);
els.complianceExtractPromptSelect?.addEventListener("change", (event) => {
  setLibraryExtractPrompt("compliance", event.target.value);
});
els.caseExtractPromptSelect?.addEventListener("change", (event) => {
  setLibraryExtractPrompt("case", event.target.value);
});

els.hotInp?.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    addHot();
  }
});

els.saveSettingsBtn?.addEventListener("click", saveSettings);
els.refreshUsersBtn?.addEventListener("click", () => window.loadAdminUsers?.());
els.openRegistrationToggle?.addEventListener("change", (event) => window.updateAccessSettings?.(Boolean(event.target.checked)));
els.createUserBtn?.addEventListener("click", () => window.createAdminUser?.());
els.saveRemoteDbBtn?.addEventListener("click", saveRemoteDbSettings);
els.testRemoteDbBtn?.addEventListener("click", testRemoteDbConnection);
els.permissionModalClose?.addEventListener("click", () => window.closePermissionModal?.());
els.permissionModal?.addEventListener("click", (event) => {
  if (event.target === els.permissionModal) window.closePermissionModal?.();
});
els.permissionSelectAllBtn?.addEventListener("click", () => setPermissionModalChecks(true));
els.permissionClearBtn?.addEventListener("click", () => setPermissionModalChecks(false));
els.permissionSaveBtn?.addEventListener("click", () => window.savePermissionModal?.());
els.releaseModalClose?.addEventListener("click", () => closeReleaseModal(false));
els.releaseModalAck?.addEventListener("click", () => closeReleaseModal(els.releaseModalAck?.dataset.markRead !== "0"));
els.releaseModal?.addEventListener("click", (event) => {
  if (event.target === els.releaseModal) closeReleaseModal(false);
});
els.adminUserSearch?.addEventListener("input", () => window.renderAdminUsers?.());
els.anchorLibrarySearch?.addEventListener("input", renderAnchorLibraryList);
els.customerLibrarySearch?.addEventListener("input", renderCustomerLibraryList);
els.transcriptLibrarySearch?.addEventListener("input", () => {
  // 关键词变了，正文高亮会重画，跳转游标要跟着归零
  resetTranscriptHitCursor();
  renderTranscriptLibraryList();
});
els.distillLibrarySearch?.addEventListener("input", renderDistillLibrary);
els.complianceLibrarySearch?.addEventListener("input", renderComplianceLibraryList);
els.complianceLibraryLevelFilter?.addEventListener("change", renderComplianceLibraryList);
els.caseLibrarySearch?.addEventListener("input", renderCaseLibraryList);
els.anchorRolePrompt?.addEventListener("input", () => window.updateAdminDashboardSummary?.());
els.userPrompt?.addEventListener("input", () => window.updateAdminDashboardSummary?.());
els.systemPrompt?.addEventListener("input", () => window.updateAdminDashboardSummary?.());
els.externalHotTopics?.addEventListener("input", () => window.updateAdminDashboardSummary?.());
els.reportFormat?.addEventListener("input", () => window.updateAdminDashboardSummary?.());
els.rolePrompt?.addEventListener("input", () => window.updateAdminDashboardSummary?.());
els.taskPrompt?.addEventListener("input", () => window.updateAdminDashboardSummary?.());
els.aiRewriteComplianceBtn?.addEventListener("click", generateComplianceReplacementWithAi);
els.adminUsersTable?.addEventListener("click", async (event) => {
  const deleteButton = event.target.closest("[data-delete-user]");
  if (deleteButton) {
    await deleteAdminUser(deleteButton.dataset.deleteUser || "");
    return;
  }
  const permissionButton = event.target.closest("[data-perm-user]");
  if (permissionButton) {
    await editAdminUserPermissions(permissionButton.dataset.permUser);
    return;
  }
  const button = event.target.closest("[data-role-user]");
  if (!button) return;
  await updateAdminUserRole(button.dataset.roleUser, button.dataset.roleNext);
});
document.querySelectorAll('input[name="liveReportType"]').forEach((input) => input.addEventListener("change", () => {
  syncLiveInputCopy();
  if (typeof updateTaskConfigSummary === "function") updateTaskConfigSummary();
}));

// ⚠️ 原来挂在 window「load」事件上：load 必须等**所有**子资源下载完，
// 其中包括 4 个境外 CDN 库（冷启动实测约 2.8s）→ 工作台白等 3 秒才开始启动。
// 改挂 DOMContentLoaded：DOM 一解析完就启动，CDN 库慢或被墙都不再拖累工作台。
window.addEventListener("DOMContentLoaded", async () => {
  initTheme();
  addAiChatButton();
  document.querySelectorAll(".toggle").forEach((t) => t.addEventListener("click", () => {
    t.classList.toggle("on");
    showToast(t.classList.contains("on") ? "已开启" : "已关闭");
  }));
  await bootstrap();
  keepDefaultLoginUsernameAgainstAutofill();
  // 备用：确保下拉框和按钮被填充
  setTimeout(() => {
    renderRolePresetButtons();
    if (state.promptPresets.length === 0) {
      fetchPromptPresets();
    } else {
      renderTaskPresetButtons();
    }
    if (typeof updateTaskConfigSummary === "function") {
      updateTaskConfigSummary();
    }
  }, 500);
});

window.addEventListener("resize", () => {
  drawSpark("homeChart");
});