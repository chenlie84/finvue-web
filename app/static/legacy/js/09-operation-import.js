/* FinVue legacy module: 09-operation-import (index.html 拆分产物, 顺序敏感, 勿单独调整顺序) */
function downloadLiveTemplate() {
  const headers = [
    "账号名称", "直播id", "直播标题", "开播时间", "关播时间", "直播时长",
    "峰值人数", "平均人数", "收获音浪", "粉丝音浪", "非粉音浪", "首次送礼用户音浪",
    "送礼人数", "送礼粉丝人数", "送礼非粉人数", "首次送礼人数", "预计收入",
    "曝光人数", "观看人数", "观看粉丝人数", "观看非粉人数",
    "涨粉人数", "掉粉人数", "加团人数",
    "人均停留时长", "粉丝人均停留时长", "非粉人均停留时长",
    "评论人数", "评论粉丝人数", "评论非粉人数",
    "点赞次数", "点赞粉丝次数", "点赞非粉次数",
    "分享次数", "分享粉丝次数", "分享非粉次数",
    "群内粉丝", "群外粉丝", "观看率", "涨粉率", "评论率", "送礼率",
    "粉丝观看率", "粉丝评论率", "粉丝点赞率", "粉丝分享率", "粉丝送礼率", "群内粉丝率", "创建时间"
  ];
  const exampleData = [
    "主播A", "7641131919299578651", "晚间直播", "2026-05-18 18:00:00", "2026-05-18 21:00:00", "180",
    "5000", "3000", "10000", "8000", "2000", "500",
    "100", "80", "20", "10", "5000",
    "10000", "8000", "6000", "2000",
    "500", "50", "30",
    "300", "3600", "1800",
    "200", "150", "50",
    "1000", "800", "200",
    "10", "8", "2",
    "0", "0", "0.2756", "0.0067", "0.0248", "0.0136",
    "0.1132", "0.6951", "0.9709", "0.5000", "0.9111", "0.0000", "2026-05-18 21:00:00"
  ];
  downloadCSVTemplate("直播数据导入模板.csv", headers, exampleData);
}

function downloadVideoTemplate() {
  const headers = [
    "视频ID", "主播账号", "视频标题", "体裁", "发布时间",
    "播放量", "点赞数", "完播率", "5s完播率", "2s跳出率",
    "分享数", "评论数", "粉丝增量", "创建时间"
  ];
  const exampleData = [
    "1907229", "主播A", "财经热点分析", "1-3min视频", "2026-05-18 18:00:00",
    "100000", "5000", "0.15", "0.60", "0.25",
    "100", "200", "500", "2026-05-18 19:00:00"
  ];
  downloadCSVTemplate("短视频数据导入模板.csv", headers, exampleData);
}

function downloadCustomerProfileTemplate() {
  const headers = [
    "客户ID", "客户名称", "主播名称", "最近分析时间", "最近直播主题",
    "最近排名", "最佳排名", "平均观看时长", "标签", "标签2"
  ];
  const exampleData = [
    "customer-001", "张三", "主播A", "2026-05-18 20:30:00", "财经分析专场",
    "15", "8", "3600", "点赞榜,粉丝团", "点赞榜,粉丝团"
  ];
  downloadCSVTemplate("客户档案导入模板.csv", headers, exampleData);
}

function downloadCustomerSessionTemplate() {
  const headers = [
    "场次ID", "客户ID", "主播名称", "直播间ID", "直播主题",
    "报告类型", "指标类型", "指标值", "观看排名", "观看时长秒", "分析时间"
  ];
  const exampleData = [
    "db::7641131919299578651::点赞榜::001", "customer-001", "主播A", "7641131919299578651", "财经分析",
    "dbLiveAnalytics", "点赞榜", "1", "15", "3600", "2026-05-18 20:30:00"
  ];
  downloadCSVTemplate("客户会话导入模板.csv", headers, exampleData);
}

function downloadCSVTemplate(filename, headers, exampleData) {
  const csvContent = headers.join(",") + "\n" + exampleData.join(",");
  const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function loadOperationImportLogs() {
  const container = document.getElementById("op-import-logs");
  container.innerHTML = '<div class="muted pad-md">正在加载...</div>';
  fetch("/api/operation/import-logs", { credentials: "include" })
    .then((r) => r.json())
    .then((data) => {
      if (!data.ok) throw new Error(data.error || "加载失败");
      const logs = data.logs || [];
      if (!logs.length) {
        container.innerHTML = '<div class="muted pad-md">暂无导入记录</div>';
        return;
      }
      container.innerHTML = logs.map((log) => {
        const typeLabel = log.import_type === "live" ? "直播" : 
                          log.import_type === "video" ? "短视频" : 
                          log.import_type === "customer_profiles" ? "客户档案" : 
                          log.import_type === "customer_sessions" ? "客户会话" : log.import_type;
        const modeLabel = log.mode === "overwrite" ? "覆盖" : "增量";
        return `
          <div class="admin-log-item">
            <div class="admin-log-meta">
              <span class="badge ${log.status === "success" ? "green" : "red"}">${typeLabel}</span>
              <span class="badge" style="background:var(--color-accent-dim);color:var(--color-accent);">${modeLabel}</span>
              <span>${log.imported_at || ""}</span>
            </div>
            <div class="admin-log-title">${escapeHtml(log.file_name || "")}</div>
            <div class="admin-log-desc">导入 ${log.record_count || 0} 条记录 · <span style="color:${log.status === "success" ? "var(--color-green)" : "var(--color-red)"}">${log.status === "success" ? "成功" : log.error_message || "失败"}</span></div>
          </div>
        `;
      }).join("");
    })
    .catch((e) => {
      container.innerHTML = `<div class="muted" style="padding:12px;color:var(--color-red);">${escapeHtml(e.message)}</div>`;
    });
}

// 加载操作日志
let logsOffset = 0;
const logsLimit = 50;

function loadActionLogs(offset = 0) {
  logsOffset = offset;
  const container = document.getElementById("adminLogsList");
  const pagination = document.getElementById("logs-pagination");
  const typeFilter = document.getElementById("log-type-filter")?.value || "";
  const moduleFilter = document.getElementById("log-module-filter")?.value || "";

  container.innerHTML = '<div class="muted pad-md">正在加载...</div>';

  const params = new URLSearchParams();
  params.set("limit", logsLimit);
  params.set("offset", offset);
  if (typeFilter) params.set("action_type", typeFilter);
  if (moduleFilter) params.set("module", moduleFilter);

  fetch("/api/logs?" + params, { credentials: "include" })
    .then((r) => r.json())
    .then((data) => {
      if (!data.ok) throw new Error(data.error || "加载失败");
      const logs = data.logs || [];
      const count = data.count || 0;

      if (!logs.length) {
        container.innerHTML = '<div class="muted pad-md">暂无操作记录</div>';
        pagination.innerHTML = "";
        return;
      }

      // 操作类型标签样式
      const typeStyles = {
        login: "background:var(--color-green);color:#fff;",
        logout: "background:var(--color-text-2);color:#fff;",
        import: "background:var(--color-blue);color:#fff;",
        delete: "background:var(--color-red);color:#fff;",
        create: "background:var(--color-accent);color:#fff;",
        update: "background:var(--color-purple);color:#fff;",
        error: "background:var(--color-red);color:#fff;",
        view: "background:var(--color-border-strong);color:var(--color-text-1);",
      };

      const typeLabels = {
        login: "登录",
        logout: "登出",
        import: "导入",
        delete: "删除",
        create: "创建",
        update: "更新",
        error: "错误",
        view: "查看",
      };

      container.innerHTML = logs.map((log) => {
        const typeStyle = typeStyles[log.action_type] || "";
        const typeLabel = typeLabels[log.action_type] || log.action_type;
        const statusColor = log.status === "success" ? "var(--color-green)" : log.status === "failed" ? "var(--color-red)" : "var(--color-text-2)";
        return `
          <div class="admin-log-item">
            <div class="admin-log-meta">
              <span class="badge" style="${typeStyle}">${typeLabel}</span>
              <span class="text-xs muted">${log.module || ""}</span>
              <span>${log.created_at || ""}</span>
            </div>
            <div class="admin-log-title">${escapeHtml(log.title || "")}</div>
            <div class="admin-log-desc">
              ${log.description ? escapeHtml(log.description) : ""}
              ${log.username ? `<span class="accent">操作人：${escapeHtml(log.username)}</span>` : ""}
              ${log.request_ip ? `<span class="muted">IP：${escapeHtml(log.request_ip)}</span>` : ""}
              ${log.error_message ? `<span class="red">错误：${escapeHtml(log.error_message)}</span>` : ""}
            </div>
          </div>
        `;
      }).join("");

      // 分页
      if (count > logsLimit) {
        const totalPages = Math.ceil(count / logsLimit);
        const currentPage = Math.floor(offset / logsLimit) + 1;
        pagination.innerHTML = `
          <button class="btn btn-outline-sm" onclick="loadActionLogs(0)" ${offset === 0 ? "disabled" : ""}>首页</button>
          <button class="btn btn-outline-sm" onclick="loadActionLogs(${offset - logsLimit})" ${offset === 0 ? "disabled" : ""}>上一页</button>
          <span class="muted" style="padding:4px 12px;">第 ${currentPage} / ${totalPages} 页（共 ${count} 条）</span>
          <button class="btn btn-outline-sm" onclick="loadActionLogs(${offset + logsLimit})" ${offset + logsLimit >= count ? "disabled" : ""}>下一页</button>
          <button class="btn btn-outline-sm" onclick="loadActionLogs(${(totalPages - 1) * logsLimit})" ${offset + logsLimit >= count ? "disabled" : ""}>末页</button>
        `;
      } else {
        pagination.innerHTML = `<span class="muted">共 ${count} 条记录</span>`;
      }
    })
    .catch((e) => {
      container.innerHTML = `<div class="muted" style="padding:12px;color:var(--color-red);">${escapeHtml(e.message)}</div>`;
      pagination.innerHTML = "";
    });
}

function uploadOperationLiveCSV() {
  const input = document.getElementById("op-live-csv-input");
  const resultEl = document.getElementById("op-live-result");
  if (!input.files.length) {
    resultEl.innerHTML = '<span class="red">请先选择文件</span>';
    return;
  }
  const formData = new FormData();
  formData.append("file", input.files[0]);
  resultEl.innerHTML = '<span class="spinner"></span> 上传中...';
  fetch("/api/operation/import-live", { method: "POST", body: formData, credentials: "include" })
    .then(async (r) => {
      if (!r.ok) {
        const text = await r.text();
        throw new Error(`HTTP ${r.status}: ${text.slice(0,100)}`);
      }
      return r.json();
    })
    .then((data) => {
      if (data.ok) {
        resultEl.innerHTML = `<span class="green">✓ 导入成功: ${data.imported} 条记录, ${data.accounts || 0} 个账号</span>`;
        input.value = "";
        loadOperationImportLogs();
      } else {
        resultEl.innerHTML = `<span class="red">导入失败: ${escapeHtml(data.error)}</span>`;
      }
    })
    .catch((e) => {
      resultEl.innerHTML = `<span class="red">上传失败: ${escapeHtml(e.message)}</span>`;
    });
}

function uploadOperationVideoCSV() {
  const input = document.getElementById("op-video-csv-input");
  const resultEl = document.getElementById("op-video-result");
  if (!input.files.length) {
    resultEl.innerHTML = '<span class="red">请先选择文件</span>';
    return;
  }
  const formData = new FormData();
  formData.append("file", input.files[0]);
  resultEl.innerHTML = '<span class="spinner"></span> 上传中...';
  fetch("/api/operation/import-video", { method: "POST", body: formData, credentials: "include" })
    .then(async (r) => {
      if (!r.ok) {
        const text = await r.text();
        throw new Error(`HTTP ${r.status}: ${text.slice(0,100)}`);
      }
      return r.json();
    })
    .then((data) => {
      if (data.ok) {
        resultEl.innerHTML = `<span class="green">✓ 导入成功: ${data.imported} 条记录, ${data.accounts || 0} 个账号</span>`;
        input.value = "";
        loadOperationImportLogs();
      } else {
        resultEl.innerHTML = `<span class="red">导入失败: ${escapeHtml(data.error)}</span>`;
      }
    })
    .catch((e) => {
      resultEl.innerHTML = `<span class="red">上传失败: ${escapeHtml(e.message)}</span>`;
    });
}

function uploadCustomerProfileCSV() {
  const input = document.getElementById("customer-profile-csv-input");
  const resultEl = document.getElementById("customer-profile-result");
  if (!input.files.length) {
    resultEl.innerHTML = '<span class="red">请先选择文件</span>';
    return;
  }
  const file = input.files[0];
  const mode = document.querySelector('input[name="import-mode"]:checked')?.value || 'increment';
  const formData = new FormData();
  formData.append("file", file);
  formData.append("mode", mode);
  resultEl.innerHTML = `<span class="spinner"></span> 正在导入 ${file.name}（${Math.round(file.size/1024/1024)}MB，${mode === 'overwrite' ? '覆盖' : '增量'}模式），请耐心等待...`;

  // 设置较长超时（5分钟）
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 300000);

  fetch("/api/customer-library/import-profiles", { method: "POST", body: formData, credentials: "include", signal: controller.signal })
    .then((r) => {
      clearTimeout(timeoutId);
      return r.json();
    })
    .then((data) => {
      if (data.ok) {
        resultEl.innerHTML = `<span class="green">✓ ${data.message}</span>`;
        input.value = "";
        loadOperationImportLogs();
      } else {
        resultEl.innerHTML = `<span class="red">导入失败: ${escapeHtml(data.error)}</span>`;
      }
    })
    .catch((e) => {
      clearTimeout(timeoutId);
      if (e.name === 'AbortError') {
        resultEl.innerHTML = `<span class="red">导入超时（超过5分钟），请尝试分批导入或联系管理员</span>`;
      } else {
        resultEl.innerHTML = `<span class="red">上传失败: ${escapeHtml(e.message)}</span>`;
      }
    });
}

function uploadCustomerSessionCSV() {
  const input = document.getElementById("customer-session-csv-input");
  const resultEl = document.getElementById("customer-session-result");
  if (!input.files.length) {
    resultEl.innerHTML = '<span class="red">请先选择文件</span>';
    return;
  }
  const file = input.files[0];
  const mode = document.querySelector('input[name="import-mode"]:checked')?.value || 'increment';
  const formData = new FormData();
  formData.append("file", file);
  formData.append("mode", mode);
  resultEl.innerHTML = `<span class="spinner"></span> 正在导入 ${file.name}（${Math.round(file.size/1024/1024)}MB，${mode === 'overwrite' ? '覆盖' : '增量'}模式），请耐心等待...`;

  // 设置较长超时（5分钟）
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 300000);

  fetch("/api/customer-library/import-sessions", { method: "POST", body: formData, credentials: "include", signal: controller.signal })
    .then((r) => {
      clearTimeout(timeoutId);
      return r.json();
    })
    .then((data) => {
      if (data.ok) {
        resultEl.innerHTML = `<span class="green">✓ ${data.message}</span>`;
        input.value = "";
        loadOperationImportLogs();
      } else {
        resultEl.innerHTML = `<span class="red">导入失败: ${escapeHtml(data.error)}</span>`;
      }
    })
    .catch((e) => {
      clearTimeout(timeoutId);
      if (e.name === 'AbortError') {
        resultEl.innerHTML = `<span class="red">导入超时（超过5分钟），请尝试分批导入或联系管理员</span>`;
      } else {
        resultEl.innerHTML = `<span class="red">上传失败: ${escapeHtml(e.message)}</span>`;
      }
    });
}

// ══════════════ 在线导入函数 ══════════════

function onlineImportLiveData() {
  const resultEl = document.getElementById("online-import-result");
  resultEl.innerHTML = `<span class="amber">正在从远程数据库导入直播数据...</span>`;

  fetch("/api/operation/online-import-live", { method: "POST", credentials: "include" })
    .then((r) => r.json())
    .then((data) => {
      if (data.ok) {
        resultEl.innerHTML = `<span class="green">✓ ${data.message}</span>`;
        loadOperationImportLogs();
      } else {
        resultEl.innerHTML = `<span class="red">导入失败: ${escapeHtml(data.error)}</span>`;
      }
    })
    .catch((e) => {
      resultEl.innerHTML = `<span class="red">请求失败: ${escapeHtml(e.message)}</span>`;
    });
}

function onlineImportVideoData() {
  const resultEl = document.getElementById("online-import-result");
  resultEl.innerHTML = `<span class="amber">正在从远程数据库导入短视频数据...</span>`;

  fetch("/api/operation/online-import-video", { method: "POST", credentials: "include" })
    .then((r) => r.json())
    .then((data) => {
      if (data.ok) {
        resultEl.innerHTML = `<span class="green">✓ ${data.message}</span>`;
        loadOperationImportLogs();
      } else {
        resultEl.innerHTML = `<span class="red">导入失败: ${escapeHtml(data.error)}</span>`;
      }
    })
    .catch((e) => {
      resultEl.innerHTML = `<span class="red">请求失败: ${escapeHtml(e.message)}</span>`;
    });
}

function onlineImportAllData() {
  const resultEl = document.getElementById("online-import-result");
  resultEl.innerHTML = `<span class="amber">正在从远程数据库导入所有数据...</span>`;

  fetch("/api/operation/online-import-all", { method: "POST", credentials: "include" })
    .then((r) => r.json())
    .then((data) => {
      if (data.ok) {
        resultEl.innerHTML = `<span class="green">✓ ${data.message}</span>`;
        loadOperationImportLogs();
      } else {
        resultEl.innerHTML = `<span class="red">导入失败: ${escapeHtml(data.error)}</span>`;
      }
    })
    .catch((e) => {
      resultEl.innerHTML = `<span class="red">请求失败: ${escapeHtml(e.message)}</span>`;
    });
}

function onlineImportCustomerProfiles() {
  const resultEl = document.getElementById("online-import-result");
  resultEl.innerHTML = `<span class="amber">正在从远程数据库导入客户档案...</span>`;

  fetch("/api/operation/online-import-customer-profiles", { method: "POST", credentials: "include" })
    .then((r) => r.json())
    .then((data) => {
      if (data.ok) {
        resultEl.innerHTML = `<span class="green">✓ ${data.message}</span>`;
        loadOperationImportLogs();
      } else {
        resultEl.innerHTML = `<span class="red">导入失败: ${escapeHtml(data.error)}</span>`;
      }
    })
    .catch((e) => {
      resultEl.innerHTML = `<span class="red">请求失败: ${escapeHtml(e.message)}</span>`;
    });
}

function onlineImportCustomerSessions() {
  const resultEl = document.getElementById("online-import-result");
  resultEl.innerHTML = `<span class="amber">正在从远程数据库导入客户会话...</span>`;

  fetch("/api/operation/online-import-customer-sessions", { method: "POST", credentials: "include" })
    .then((r) => r.json())
    .then((data) => {
      if (data.ok) {
        resultEl.innerHTML = `<span class="green">✓ ${data.message}</span>`;
        loadOperationImportLogs();
      } else {
        resultEl.innerHTML = `<span class="red">导入失败: ${escapeHtml(data.error)}</span>`;
      }
    })
    .catch((e) => {
      resultEl.innerHTML = `<span class="red">请求失败: ${escapeHtml(e.message)}</span>`;
    });
}
