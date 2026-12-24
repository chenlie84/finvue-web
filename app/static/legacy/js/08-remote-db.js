/* FinVue legacy module: 08-remote-db (index.html 拆分产物, 顺序敏感, 勿单独调整顺序) */
function renderRemoteDbSettings(settings = {}) {
  if (els.remoteDbEnabled) els.remoteDbEnabled.checked = settings.enabled !== false;
  if (els.remoteDbHost) els.remoteDbHost.value = settings.host || "";
  if (els.remoteDbPort) els.remoteDbPort.value = settings.port || 3306;
  if (els.remoteDbDatabase) els.remoteDbDatabase.value = settings.database || "";
  if (els.remoteDbUser) els.remoteDbUser.value = settings.user || "";
  if (els.remoteDbPassword) els.remoteDbPassword.value = settings.hasPassword ? "********" : "";
  const configured = Boolean(settings.configured);
  if (els.remoteDbStatusBadge) {
    els.remoteDbStatusBadge.textContent = configured ? "已配置" : "未配置";
    els.remoteDbStatusBadge.className = `badge ${configured ? "green" : "gray"}`;
  }
  if (els.remoteDbSource) {
    const sourceText = settings.source === "admin" ? "后台配置" : settings.source === "env" ? "环境变量兼容配置" : "尚未配置";
    const updated = settings.updatedAt ? ` · ${formatDateTime(settings.updatedAt)}` : "";
    els.remoteDbSource.textContent = `${sourceText}${updated}`;
  }
}

function collectRemoteDbSettings() {
  return {
    enabled: Boolean(els.remoteDbEnabled?.checked),
    host: els.remoteDbHost?.value?.trim() || "",
    port: Number(els.remoteDbPort?.value || 3306),
    database: els.remoteDbDatabase?.value?.trim() || "",
    user: els.remoteDbUser?.value?.trim() || "",
    password: els.remoteDbPassword?.value || ""
  };
}

async function loadRemoteDbSettings() {
  if (!isAdmin() || !els.remoteDbHost) return;
  try {
    if (els.remoteDbStatus) els.remoteDbStatus.textContent = "正在读取远程库配置…";
    const response = await apiFetch("/api/admin/remote-db");
    const payload = await response.json();
    if (!response.ok || !payload.ok) throw new Error(payload.error || "读取远程库配置失败");
    renderRemoteDbSettings(payload.settings || {});
    if (els.remoteDbStatus) els.remoteDbStatus.textContent = "配置已加载。";
  } catch (error) {
    if (els.remoteDbStatus) els.remoteDbStatus.textContent = error.message;
  }
}

async function saveRemoteDbSettings() {
  if (!isAdmin()) return showToast("需要管理员权限");
  try {
    if (els.saveRemoteDbBtn) els.saveRemoteDbBtn.disabled = true;
    if (els.remoteDbStatus) els.remoteDbStatus.textContent = "正在保存远程库配置…";
    const response = await apiFetch("/api/admin/remote-db", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ settings: collectRemoteDbSettings() })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload.ok) throw new Error(payload.error || "保存远程库配置失败");
    renderRemoteDbSettings(payload.settings || {});
    if (els.remoteDbStatus) els.remoteDbStatus.textContent = "远程库配置已保存。";
    showToast("远程库配置已保存");
  } catch (error) {
    if (els.remoteDbStatus) els.remoteDbStatus.textContent = error.message;
    showToast(error.message);
  } finally {
    if (els.saveRemoteDbBtn) els.saveRemoteDbBtn.disabled = false;
  }
}

async function testRemoteDbConnection() {
  if (!isAdmin()) return showToast("需要管理员权限");
  try {
    if (els.testRemoteDbBtn) els.testRemoteDbBtn.disabled = true;
    if (els.remoteDbStatus) els.remoteDbStatus.textContent = "正在测试连接…";
    const response = await apiFetch("/api/admin/remote-db/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ settings: collectRemoteDbSettings() })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload.ok) throw new Error(payload.error || "连接测试失败");
    if (els.remoteDbStatus) els.remoteDbStatus.textContent = payload.message || "连接成功。";
    showToast("远程库连接成功");
  } catch (error) {
    if (els.remoteDbStatus) els.remoteDbStatus.textContent = error.message;
    showToast(error.message);
  } finally {
    if (els.testRemoteDbBtn) els.testRemoteDbBtn.disabled = false;
  }
}

// ══════════════ CSV模板下载函数 ══════════════
