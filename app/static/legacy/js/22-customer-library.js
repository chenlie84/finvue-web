/* FinVue legacy module: 22-customer-library (index.html 拆分产物, 顺序敏感, 勿单独调整顺序) */
function normalizeCustomerEntry(entry) {
  return {
    ...entry,
    customerName: String(entry?.customerName || "").trim(),
    latestAnalyzedAt: String(entry?.latestAnalyzedAt || ""),
    latestAnchorName: String(entry?.latestAnchorName || ""),
    latestLiveTheme: String(entry?.latestLiveTheme || ""),
    latestWatchDuration: String(entry?.latestWatchDuration || ""),
    latestRank: Number(entry?.latestRank || 0),
    bestRank: Number(entry?.bestRank || 0),
    avgWatchSeconds: Number(entry?.avgWatchSeconds || 0),
    tags: Array.isArray(entry?.tags) ? entry.tags.filter(Boolean) : [],
    labels: Array.isArray(entry?.labels) ? entry.labels.filter(Boolean) : [],
    sessions: Array.isArray(entry?.sessions) ? entry.sessions.slice().sort((a, b) => new Date(b?.analyzedAt || 0) - new Date(a?.analyzedAt || 0)) : []
  };
}

function isUnknownAnchorName(value) {
  const text = String(value || "").trim();
  return !text || /^未(命名|识别)主播$/.test(text);
}

function getCanonicalAnchorName(name) {
  const raw = String(name || "").trim();
  if (!raw) return "";
  const matchedProfile = (Array.isArray(state.anchorProfiles) ? state.anchorProfiles : [])
    .find((profile) => String(profile?.anchorName || "").trim().toLowerCase() === raw.toLowerCase());
  return String(matchedProfile?.anchorName || raw).trim();
}

function getCustomerEntryFallbackAnchorName(entry) {
  const sessions = Array.isArray(entry?.sessions) ? entry.sessions : [];
  const counts = new Map();
  sessions.forEach((session) => {
    const name = getCanonicalAnchorName(session?.anchorName || "");
    if (isUnknownAnchorName(name)) return;
    counts.set(name, (counts.get(name) || 0) + 1);
  });
  const latestName = getCanonicalAnchorName(entry?.latestAnchorName || "");
  if (!isUnknownAnchorName(latestName)) counts.set(latestName, (counts.get(latestName) || 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || "";
}

function normalizeCustomerAnchorName(name, entry = null) {
  const canonicalName = getCanonicalAnchorName(name);
  if (!isUnknownAnchorName(canonicalName)) return canonicalName;
  return getCustomerEntryFallbackAnchorName(entry) || canonicalName || "未识别主播";
}

function buildAnchorLiveCustomerAnalyses(anchorName) {
  const safeName = normalizeCustomerAnchorName(anchorName || "");
  if (!safeName) return [];
  const customerEntries = Array.isArray(state.customerEntries) ? state.customerEntries.map(normalizeCustomerEntry) : [];
  const grouped = new Map();
  customerEntries.forEach((customer) => {
    const sessions = Array.isArray(customer.sessions) ? customer.sessions : [];
    sessions
      .filter((session) => normalizeCustomerAnchorName(session?.anchorName || "", customer) === safeName)
      .forEach((session) => {
        const roomId = String(session?.roomId || "").trim();
        const liveKey = roomId || `${safeName}::${String(session?.analyzedAt || "").slice(0, 16)}::${String(session?.liveTheme || "")}`;
        const current = grouped.get(liveKey) || {
          id: liveKey,
          roomId,
          anchorName: safeName,
          analyzedAt: String(session?.analyzedAt || ""),
          liveTheme: String(session?.liveTheme || ""),
          metrics: session?.liveMetrics && typeof session.liveMetrics === "object" ? session.liveMetrics : {},
          customers: new Map(),
          watchRanks: [],
          likeRanks: [],
          firstRanks: []
        };
        const customerKey = String(customer.id || customer.customerName || "").trim() || `${safeName}-${liveKey}-${grouped.size}`;
        if (!current.customers.has(customerKey)) current.customers.set(customerKey, customer);
        if (String(session?.metricType || "") === "观看榜") current.watchRanks.push(session);
        if (String(session?.metricType || "") === "点赞榜") current.likeRanks.push(session);
        if (String(session?.metricType || "") === "首关榜") current.firstRanks.push(session);
        if (String(session?.analyzedAt || "") > String(current.analyzedAt || "")) {
          current.analyzedAt = String(session?.analyzedAt || "");
          current.liveTheme = String(session?.liveTheme || current.liveTheme || "");
          current.metrics = session?.liveMetrics && typeof session.liveMetrics === "object" ? session.liveMetrics : current.metrics;
        }
        grouped.set(liveKey, current);
      });
  });
  return [...grouped.values()].map((item) => {
    const customers = [...item.customers.values()];
    const topWatch = item.watchRanks
      .slice()
      .sort((a, b) => Number(a?.watchRank || 999999) - Number(b?.watchRank || 999999))
      .slice(0, 5)
      .map((session) => String(
        customers.find((customer) => Array.isArray(customer.sessions) && customer.sessions.some((entry) => entry.sessionId === session.sessionId))?.customerName || "未命名客户"
      ));
    const avgWatchSeconds = item.watchRanks.length
      ? Math.round(item.watchRanks.reduce((sum, session) => sum + Number(session?.watchDurationSeconds || 0), 0) / item.watchRanks.length)
      : 0;
    const followerCount = customers.filter((customer) => (customer.sessions || []).some((session) => session.roomId === item.roomId && session.isFollower)).length;
    const paidCount = customers.filter((customer) => (customer.sessions || []).some((session) => session.roomId === item.roomId && (Number(session.payLevel || 0) > 0 || Number(parseNumberValue(session.contributionValue)) > 0))).length;
    return {
      id: item.id,
      roomId: item.roomId,
      anchorName: item.anchorName,
      analyzedAt: item.analyzedAt,
      liveTheme: item.liveTheme,
      metrics: item.metrics || {},
      uniqueCustomerCount: customers.length,
      watchRankCount: item.watchRanks.length,
      likeRankCount: item.likeRanks.length,
      firstRankCount: item.firstRanks.length,
      avgWatchSeconds,
      followerCount,
      paidCount,
      topWatchCustomers: topWatch.filter(Boolean),
      summary: `${customers.length} 位客户入库，观看榜 ${item.watchRanks.length} 人、点赞榜 ${item.likeRanks.length} 人、首关榜 ${item.firstRanks.length} 人`
    };
  }).sort((a, b) => new Date(b.analyzedAt || 0) - new Date(a.analyzedAt || 0));
}

function inferCustomerPersona(customerInput) {
  const customer = normalizeCustomerEntry(customerInput);
  const sessions = Array.isArray(customer.sessions) ? customer.sessions : [];
  const bestRank = Number(customer.bestRank || 0);
  const avgWatchSeconds = Number(customer.avgWatchSeconds || 0);
  const accompanyValues = sessions.map((item) => parseNumberValue(item?.accompanyCount)).filter((value) => value > 0);
  const commentValues = sessions.map((item) => parseNumberValue(item?.commentCount)).filter((value) => value > 0);
  const likeValues = sessions.map((item) => parseNumberValue(item?.likeCount)).filter((value) => value > 0);
  const contributionValues = sessions.map((item) => parseNumberValue(item?.contributionValue)).filter((value) => value > 0);
  const tagText = [...(customer.tags || []), ...(customer.labels || [])].join(" ");
  const segments = [];
  const reasons = [];

  if (sessions.length >= 3 || accompanyValues.some((value) => value >= 3) || /粉丝/.test(tagText)) {
    segments.push("高陪伴客户");
    reasons.push("多次出现在观看榜单或已显式带有粉丝标签");
  }
  if (bestRank > 0 && bestRank <= 10) {
    segments.push("核心留存客户");
    reasons.push(`历史最好排名进入前 ${bestRank}`);
  }
  if (commentValues.some((value) => value >= 5) || likeValues.some((value) => value >= 20)) {
    segments.push("高互动客户");
    reasons.push("评论或点赞行为明显更活跃");
  }
  if (contributionValues.some((value) => value > 0) || sessions.some((item) => String(item?.firstGift || "").trim())) {
    segments.push("付费潜力客户");
    reasons.push("出现贡献值或首次送礼字段");
  }
  if (avgWatchSeconds >= 1800 || sessions.some((item) => Number(item?.watchDurationSeconds || 0) >= 1800)) {
    segments.push("长时观看客户");
    reasons.push("单场或平均观看时长较长");
  }
  if (!segments.length) {
    segments.push("待观察客户");
    reasons.push("当前只拿到榜单曝光，互动和付费信号不足");
  }

  let summary = "";
  if (segments.includes("核心留存客户") && segments.includes("高互动客户")) {
    summary = "稳定陪伴且互动意愿高，值得重点运营";
  } else if (segments.includes("高陪伴客户") && segments.includes("付费潜力客户")) {
    summary = "长期停留并具备付费迹象，可重点转化";
  } else if (segments.includes("长时观看客户")) {
    summary = "愿意持续停留，适合承接深度内容";
  } else if (segments.includes("待观察客户")) {
    summary = "目前只有基础留痕，建议继续跟踪后再判断";
  } else {
    summary = `${segments[0]}，建议结合后续场次继续观察`;
  }

  return {
    segments: [...new Set(segments)],
    reasons: [...new Set(reasons)],
    summary
  };
}

function buildAnchorCustomerSummary(anchorName) {
  const safeName = normalizeCustomerAnchorName(anchorName || "");
  const entries = (Array.isArray(state.customerEntries) ? state.customerEntries : [])
    .map(normalizeCustomerEntry)
    .filter((item) => Array.isArray(item.sessions) && item.sessions.some((session) => normalizeCustomerAnchorName(session?.anchorName || "", item) === safeName));
  if (!entries.length) {
    return {
      totalCustomers: 0,
      totalSessions: 0,
      segmentCounts: {},
      topCustomers: []
    };
  }
  const segmentCounts = {};
  const topCustomers = entries
    .slice()
    .sort((a, b) => {
      const aRank = Number(a.bestRank || 999999);
      const bRank = Number(b.bestRank || 999999);
      if (aRank !== bRank) return aRank - bRank;
      return new Date(b.latestAnalyzedAt || 0) - new Date(a.latestAnalyzedAt || 0);
    })
    .slice(0, 8)
    .map((item) => {
      const persona = inferCustomerPersona(item);
      persona.segments.forEach((segment) => {
        segmentCounts[segment] = Number(segmentCounts[segment] || 0) + 1;
      });
      return {
        ...item,
        persona
      };
    });
  entries.forEach((item) => {
    const persona = inferCustomerPersona(item);
    persona.segments.forEach((segment) => {
      segmentCounts[segment] = Number(segmentCounts[segment] || 0) + 1;
    });
  });
  return {
    totalCustomers: entries.length,
    totalSessions: entries.reduce((sum, item) => sum + (Array.isArray(item.sessions) ? item.sessions.filter((session) => normalizeCustomerAnchorName(session?.anchorName || "", item) === safeName).length : 0), 0),
    segmentCounts,
    topCustomers
  };
}

function buildCustomerAnchorGroups(keyword = "") {
  const normalizedKeyword = String(keyword || "").trim().toLowerCase();
  if (Array.isArray(state.customerAnchorGroups) && state.customerAnchorGroups.length) {
    return state.customerAnchorGroups
      .filter((group) => {
        if (!normalizedKeyword) return true;
        const haystack = [
          group.anchorName,
          ...(Array.isArray(group.customers) ? group.customers.map((item) => item.customerName).slice(0, 20) : [])
        ].join(" ").toLowerCase();
        return haystack.includes(normalizedKeyword);
      })
      .map((group) => ({
        ...group,
        customers: Array.isArray(group.customers) ? group.customers : [],
        uniqueCustomerCount: Number(group.uniqueCustomerCount || 0),
        totalSessions: Number(group.totalSessions || 0),
        bestRank: Number(group.bestRank || 0)
      }));
  }
  const sourceEntries = Array.isArray(state.customerEntries) ? state.customerEntries : [];
  const groups = new Map();
  sourceEntries.map(normalizeCustomerEntry).forEach((entry) => {
    const sessions = Array.isArray(entry.sessions) ? entry.sessions : [];
    const anchorMap = new Map();
    sessions.forEach((session) => {
      const anchorName = normalizeCustomerAnchorName(session?.anchorName || entry.latestAnchorName || "未识别主播", entry);
      const list = anchorMap.get(anchorName) || [];
      list.push({ ...session, anchorName });
      anchorMap.set(anchorName, list);
    });
    if (!anchorMap.size) {
      const anchorName = normalizeCustomerAnchorName(entry.latestAnchorName || "未识别主播", entry);
      anchorMap.set(anchorName, []);
    }
    anchorMap.forEach((anchorSessions, anchorName) => {
      const latestSession = anchorSessions
        .slice()
        .sort((a, b) => new Date(b?.analyzedAt || 0) - new Date(a?.analyzedAt || 0))[0] || null;
      const projected = {
        ...entry,
        anchorName,
        latestAnchorName: anchorName,
        sessions: anchorSessions,
        latestAnalyzedAt: latestSession?.analyzedAt || entry.latestAnalyzedAt,
        latestLiveTheme: latestSession?.liveTheme || entry.latestLiveTheme,
        latestWatchDuration: latestSession?.watchDurationRaw || entry.latestWatchDuration,
        latestRank: latestSession?.watchRank || entry.latestRank,
        bestRank: anchorSessions.reduce((best, item) => {
          const rank = Number(item?.watchRank || 0);
          if (!rank) return best;
          if (!best) return rank;
          return Math.min(best, rank);
        }, 0) || entry.bestRank || 0,
        avgWatchSeconds: anchorSessions.length
          ? Math.round(anchorSessions.reduce((sum, item) => sum + Number(item?.watchDurationSeconds || 0), 0) / anchorSessions.length)
          : entry.avgWatchSeconds || 0
      };
      const haystack = [
        anchorName,
        projected.customerName,
        projected.latestLiveTheme,
        ...(Array.isArray(projected.tags) ? projected.tags : []),
        ...(Array.isArray(projected.labels) ? projected.labels : [])
      ].join(" ").toLowerCase();
      if (normalizedKeyword && !haystack.includes(normalizedKeyword)) return;
      const group = groups.get(anchorName) || {
        anchorName,
        customers: [],
        totalSessions: 0,
        latestAnalyzedAt: "",
        bestRank: 0
      };
      group.customers.push(projected);
      group.totalSessions += anchorSessions.length;
      const latestAt = latestSession?.analyzedAt || entry.latestAnalyzedAt || "";
      if (!group.latestAnalyzedAt || new Date(latestAt || 0) > new Date(group.latestAnalyzedAt || 0)) {
        group.latestAnalyzedAt = latestAt;
      }
      const rank = Number(projected.bestRank || 0);
      if (rank && (!group.bestRank || rank < group.bestRank)) group.bestRank = rank;
      groups.set(anchorName, group);
    });
  });
  return [...groups.values()].map((group) => ({
    ...group,
    uniqueCustomerCount: group.customers.length,
    customers: group.customers.slice().sort((a, b) => {
      const aRank = Number(a.bestRank || 999999);
      const bRank = Number(b.bestRank || 999999);
      if (aRank !== bRank) return aRank - bRank;
      return new Date(b.latestAnalyzedAt || 0) - new Date(a.latestAnalyzedAt || 0);
    })
  })).sort((a, b) => {
    const aDate = new Date(a.latestAnalyzedAt || 0);
    const bDate = new Date(b.latestAnalyzedAt || 0);
    if (aDate.getTime() !== bDate.getTime()) return bDate - aDate;
    return a.anchorName.localeCompare(b.anchorName, "zh-Hans-CN");
  });
}

function renderCustomerLibraryStats(entries) {
  if (state.customerLibraryStats) {
    const stats = state.customerLibraryStats;
    if (els.customerLibraryCount) els.customerLibraryCount.textContent = String(stats.customerCount || 0);
    if (els.customerSessionCount) els.customerSessionCount.textContent = String(stats.sessionCount || 0);
    if (els.customerTopRankedCount) els.customerTopRankedCount.textContent = String(stats.anchorCount || 0);
    if (els.customerLatestDate) els.customerLatestDate.textContent = stats.latestAnalyzedAt ? formatDateTime(stats.latestAnalyzedAt) : "—";
    return;
  }
  const items = Array.isArray(entries) ? entries.map(normalizeCustomerEntry) : [];
  const sessionCount = items.reduce((sum, item) => sum + (Array.isArray(item.sessions) ? item.sessions.length : 0), 0);
  const topRanked = items.filter((item) => Number(item.bestRank || 0) > 0 && Number(item.bestRank || 0) <= 10).length;
  const latest = items
    .slice()
    .sort((a, b) => new Date(b.latestAnalyzedAt || 0) - new Date(a.latestAnalyzedAt || 0))[0];
  if (els.customerLibraryCount) els.customerLibraryCount.textContent = String(items.length);
  if (els.customerSessionCount) els.customerSessionCount.textContent = String(sessionCount);
  if (els.customerTopRankedCount) els.customerTopRankedCount.textContent = String(topRanked);
  if (els.customerLatestDate) els.customerLatestDate.textContent = latest ? formatDateTime(latest.latestAnalyzedAt) : "—";
}

function renderCustomerAnchorDetail(anchorGroup) {
  if (!els.customerLibraryDetail || !els.customerLibraryDetailMeta) return;
  if (!anchorGroup) {
    els.customerLibraryDetailMeta.textContent = "未选择";
    els.customerLibraryDetail.innerHTML = `<div class="muted">先在左侧选择一个主播，再查看该主播名下客户详情。</div>`;
    return;
  }
  const summary = state.customerLibraryStats
    ? {
        totalCustomers: Number(anchorGroup.uniqueCustomerCount || 0),
        totalSessions: Number(anchorGroup.totalSessions || 0),
        segmentCounts: anchorGroup.segmentCounts || {},
        topCustomers: Array.isArray(anchorGroup.customers) ? anchorGroup.customers : []
      }
    : buildAnchorCustomerSummary(anchorGroup.anchorName);
  const topSegments = Object.entries(summary.segmentCounts || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);
  const topCustomers = (Array.isArray(anchorGroup.customers) ? anchorGroup.customers : []).slice(0, 6);
  const liveAnalyses = Array.isArray(anchorGroup.liveAnalyses)
    ? anchorGroup.liveAnalyses.slice(0, 12)
    : buildAnchorLiveCustomerAnalyses(anchorGroup.anchorName).slice(0, 12);
  els.customerLibraryDetailMeta.textContent = `${anchorGroup.anchorName} · ${formatDateTime(anchorGroup.latestAnalyzedAt)}`;
  els.customerLibraryDetail.innerHTML = `
    <div class="col-gap-base">
      <div class="g3 m-0">
        <div class="panel m-0"><div class="panel-hd"><div class="panel-title">不重复客户数</div><span class="panel-act">${anchorGroup.uniqueCustomerCount}</span></div><div class="muted">当前主播名下已沉淀客户</div></div>
        <div class="panel m-0"><div class="panel-hd"><div class="panel-title">直播入库次数</div><span class="panel-act">${anchorGroup.totalSessions}</span></div><div class="muted">库内保留的历史观看会话</div></div>
        <div class="panel m-0"><div class="panel-hd"><div class="panel-title">最好客户排名</div><span class="panel-act">${anchorGroup.bestRank ? `Top ${anchorGroup.bestRank}` : "未提供"}</span></div><div class="muted">该主播历史客户榜最好名次</div></div>
      </div>
      <div class="panel" style="margin:0;border-color:rgba(200,146,42,.32);">
        <div class="panel-hd"><div class="panel-title">粉丝运营分析</div><span class="panel-act">独立页面</span></div>
        <div class="muted" style="font-size:12px;line-height:1.8;margin-bottom:12px;">右侧只保留该主播粉丝总概览。粉丝明细列表和趋势看板都放到独立页面，避免右侧详情过长。</div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          <a class="btn btn-gold" target="_blank" href="/customer-list.html?anchor=${encodeURIComponent(anchorGroup.anchorName)}" style="display:inline-flex;">打开个人粉丝列表</a>
          <a class="btn btn-outline" target="_blank" href="/customer-trends.html?anchor=${encodeURIComponent(anchorGroup.anchorName)}" style="display:inline-flex;">打开粉丝运营趋势看板</a>
        </div>
      </div>
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">客户结构概览</div><span class="panel-act">${escapeHtml(anchorGroup.anchorName)}</span></div>
        <div class="wrap-gap-sm">${topSegments.length ? topSegments.map(([label, count]) => `<span class="eval-tag">${escapeHtml(label)} · ${count}</span>`).join("") : '<span class="muted">暂无分层标签</span>'}</div>
      </div>
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">优先关注客户</div><span class="panel-act">${topCustomers.length} 位</span></div>
        <div class="col-gap-sm">
          ${topCustomers.map((item) => `
            <a class="analyst-row library-row" target="_blank" href="/customer-profile.html?customer=${encodeURIComponent(item.id || item.customerName)}&anchor=${encodeURIComponent(anchorGroup.anchorName)}">
              <div class="a-avatar">${escapeHtml((item.customerName || "客").slice(0,1))}</div>
              <div class="library-card-main">
                <div class="library-card-head">
                  <div class="library-card-title">${escapeHtml(item.customerName || "未命名客户")}</div>
                  <div class="library-card-side">
                    <div class="mono gold" style="font-size:13px;font-weight:700;">${item.bestRank ? `Top ${escapeHtml(String(item.bestRank))}` : "未提供"}</div>
                    <div class="text-xs muted">${escapeHtml(formatDateTime(item.latestAnalyzedAt))}</div>
                  </div>
                </div>
                  <div class="library-card-summary">${escapeHtml(item.personaSummary || inferCustomerPersona(item).summary)}</div>
              </div>
            </a>
          `).join("")}
        </div>
      </div>
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">每场直播客户分析</div><span class="panel-act">${liveAnalyses.length} 场</span></div>
        <div style="display:flex;flex-direction:column;gap:10px;max-height:520px;overflow:auto;padding-right:4px;">
          ${liveAnalyses.length ? liveAnalyses.map((live) => `
            <div style="padding:12px 14px;border:1px solid var(--color-border);border-radius:var(--radius-sm);background:var(--color-bg-2);">
              <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap;">
                <div>
                  <div style="font-size:14px;font-weight:700;color:var(--color-text-0);">${escapeHtml(live.liveTheme || live.metrics?.liveTitle || "未填写主题")}</div>
                  <div style="font-size:12px;color:var(--color-text-2);margin-top:6px;">${escapeHtml(formatDateTime(live.analyzedAt))}${live.roomId ? ` · Room ${escapeHtml(live.roomId)}` : ""}</div>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;">
                  <span class="eval-tag">客户 ${escapeHtml(String(live.uniqueCustomerCount))}</span>
                  <span class="eval-tag">观看榜 ${escapeHtml(String(live.watchRankCount))}</span>
                  <span class="eval-tag">点赞榜 ${escapeHtml(String(live.likeRankCount))}</span>
                  <span class="eval-tag">首关榜 ${escapeHtml(String(live.firstRankCount))}</span>
                </div>
              </div>
              <div style="font-size:12px;color:var(--color-text-1);line-height:1.8;margin-top:10px;">${escapeHtml(live.summary)}</div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px;">
                <span class="eval-tag">平均观看 ${escapeHtml(formatWatchDuration(live.avgWatchSeconds))}</span>
                ${live.followerCount ? `<span class="eval-tag">粉丝客户 ${escapeHtml(String(live.followerCount))}</span>` : ""}
                ${live.paidCount ? `<span class="eval-tag">付费潜力 ${escapeHtml(String(live.paidCount))}</span>` : ""}
                ${live.metrics?.acu ? `<span class="eval-tag">在线峰值 ${escapeHtml(String(live.metrics.acu))}</span>` : ""}
                ${live.metrics?.duration ? `<span class="eval-tag">时长 ${escapeHtml(String(live.metrics.duration))}</span>` : ""}
              </div>
              ${live.topWatchCustomers.length ? `<div style="font-size:12px;color:var(--color-text-2);margin-top:10px;">核心客户：${escapeHtml(live.topWatchCustomers.join("、"))}</div>` : ""}
            </div>
          `).join("") : `<div class="muted">当前主播还没有按场次聚合出来的客户分析。</div>`}
        </div>
      </div>
    </div>
  `;
}

function renderCustomerLibraryDetail(entry) {
  const customer = entry ? normalizeCustomerEntry(entry) : null;
  if (!els.customerLibraryDetail || !els.customerLibraryDetailMeta) return;
  if (!customer) {
    els.customerLibraryDetailMeta.textContent = "未选择";
    els.customerLibraryDetail.innerHTML = `<div class="muted">暂无客户资料。先在直播分析里上传一份带“观看时长榜单”的融合报告并完成分析。</div>`;
    return;
  }
  els.customerLibraryDetailMeta.textContent = `${customer.customerName} · ${formatDateTime(customer.latestAnalyzedAt)}`;
  const sessions = Array.isArray(customer.sessions) ? customer.sessions : [];
  const persona = inferCustomerPersona(customer);
  els.customerLibraryDetail.innerHTML = `
    <div class="col-gap-base">
      <div class="g3 m-0">
        <div class="panel m-0"><div class="panel-hd"><div class="panel-title">最佳排名</div><span class="panel-act">${customer.bestRank ? `Top ${customer.bestRank}` : "未提供"}</span></div><div class="muted">${customer.bestRank ? `该客户历史最好进入第 ${customer.bestRank} 名` : "原始文件未提供有效排名"}</div></div>
        <div class="panel m-0"><div class="panel-hd"><div class="panel-title">平均观看时长</div><span class="panel-act">${formatWatchDuration(customer.avgWatchSeconds)}</span></div><div class="muted">若原始文件无时长值，暂时只保留排名与场次沉淀</div></div>
        <div class="panel m-0"><div class="panel-hd"><div class="panel-title">历史场次</div><span class="panel-act">${sessions.length} 次</span></div><div class="muted">${escapeHtml(customer.latestAnchorName || "未识别主播")} / ${escapeHtml(customer.latestLiveTheme || "未填写主题")}</div></div>
      </div>
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">客户画像</div><span class="panel-act">${escapeHtml(persona.summary)}</span></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;">${persona.segments.map((segment) => `<span class="eval-tag">${escapeHtml(segment)}</span>`).join("")}</div>
        <div style="font-size:12px;color:var(--color-text-1);line-height:1.8;">${persona.reasons.map((reason) => `- ${escapeHtml(reason)}`).join("<br>")}</div>
      </div>
      <div class="panel" style="margin:0;border-color:rgba(200,146,42,.32);">
        <div class="panel-hd"><div class="panel-title">粉丝个人数据页</div><span class="panel-act">独立页面</span></div>
        <div class="muted" style="font-size:12px;line-height:1.8;margin-bottom:12px;">打开该客户的完整历史观看记录、主播关联、排名变化和标签沉淀。</div>
        <a class="btn btn-gold" target="_blank" href="/customer-profile.html?customer=${encodeURIComponent(customer.id || customer.customerName)}&anchor=${encodeURIComponent(state.currentCustomerAnchorName || customer.latestAnchorName || "")}" style="display:inline-flex;">打开粉丝个人数据页</a>
      </div>
      <div>
        <div style="font-size:13px;color:var(--color-text-2);margin-bottom:8px;">客户标签</div>
        <div class="wrap-gap-sm">${(customer.tags.length ? customer.tags : customer.labels).slice(0, 12).map((tag) => `<span class="eval-tag">${escapeHtml(tag)}</span>`).join("") || '<span class="muted">暂无标签</span>'}</div>
      </div>
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">历史观看记录</div><span class="panel-act">${sessions.length} 条</span></div>
        <div style="display:flex;flex-direction:column;gap:10px;max-height:520px;overflow:auto;padding-right:4px;">
          ${sessions.map((session) => `
            <div style="padding:12px 14px;border:1px solid var(--color-border);border-radius:var(--radius-sm);background:var(--color-bg-2);">
              <div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap;">
                <div>
                  <div style="font-size:14px;font-weight:700;color:var(--color-text-0);">${escapeHtml(session.anchorName || "未识别主播")} · ${escapeHtml(session.liveTheme || REPORT_TYPE_META[session.reportType]?.title || "直播分析")}</div>
                  <div style="font-size:12px;color:var(--color-text-2);margin-top:6px;">${escapeHtml(formatDateTime(session.analyzedAt))} · 排名 ${escapeHtml(String(session.watchRank || "—"))} · 观看 ${escapeHtml(session.watchDurationRaw || formatWatchDuration(session.watchDurationSeconds))}</div>
                </div>
                <div style="font-size:11px;color:var(--color-text-2);text-align:right;">${escapeHtml(session.sourceFile || "手动录入")}</div>
              </div>
              <div style="font-size:12px;color:var(--color-text-1);line-height:1.7;margin-top:10px;">${escapeHtml(session.analysisSummary || "暂无本场分析摘要")}</div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px;">
                ${session.firstGift ? `<span class="eval-tag">首次送礼：${escapeHtml(session.firstGift)}</span>` : ""}
                ${session.commentCount ? `<span class="eval-tag">评论：${escapeHtml(session.commentCount)}</span>` : ""}
                ${session.likeCount ? `<span class="eval-tag">点赞：${escapeHtml(session.likeCount)}</span>` : ""}
                ${session.accompanyCount ? `<span class="eval-tag">近15天陪伴：${escapeHtml(session.accompanyCount)}</span>` : ""}
              </div>
            </div>
          `).join("") || `<div class="muted">暂无历史记录。</div>`}
        </div>
      </div>
    </div>
  `;
}

function renderCustomerLibraryList() {
  const keyword = String(els.customerLibrarySearch?.value || "").trim().toLowerCase();
  const groups = buildCustomerAnchorGroups(keyword);
  renderCustomerLibraryStats(state.customerEntries);
  if (!groups.length) {
    if (els.customerLibraryBrowseTitle) els.customerLibraryBrowseTitle.textContent = "主播列表";
    if (els.customerLibraryBackBtn) els.customerLibraryBackBtn.style.display = "none";
    if (els.customerLibraryListSection) els.customerLibraryListSection.style.display = "none";
    if (els.customerLibraryAnchorList) els.customerLibraryAnchorList.style.display = "flex";
    if (els.customerLibraryAnchorList) {
      els.customerLibraryAnchorList.innerHTML = `<div class="muted">暂无匹配主播。先上传带观看时长榜单的融合报告并完成分析。</div>`;
    }
    if (els.customerLibraryList) els.customerLibraryList.innerHTML = `<div class="muted">暂无匹配客户。</div>`;
    if (els.customerLibraryListMeta) els.customerLibraryListMeta.textContent = "未选择主播";
    renderCustomerAnchorDetail(null);
    return;
  }
  const activeAnchorName = state.currentCustomerAnchorName && groups.some((item) => item.anchorName === state.currentCustomerAnchorName)
    ? state.currentCustomerAnchorName
    : "";
  if (!activeAnchorName) {
    state.currentCustomerAnchorName = "";
    state.currentCustomerEntryId = "";
  }
  const activeGroup = activeAnchorName
    ? (groups.find((item) => item.anchorName === activeAnchorName) || null)
    : null;
  if (els.customerLibraryAnchorList) {
    els.customerLibraryAnchorList.innerHTML = groups.map((group) => {
      const isActive = group.anchorName === activeAnchorName;
      return `
        <button class="${libraryRowClass(isActive)}" onclick="openCustomerAnchor('${encodeURIComponent(group.anchorName)}')">
          <div class="a-avatar">${escapeHtml((group.anchorName || "主").slice(0,1))}</div>
          <div class="library-card-main">
            <div class="library-card-head">
              <div class="library-card-title">${escapeHtml(group.anchorName)}</div>
              <div class="library-card-side">
                <div class="mono gold" style="font-size:13px;font-weight:700;">${group.uniqueCustomerCount} 客户</div>
                <div class="text-xs muted">${escapeHtml(formatDateTime(group.latestAnalyzedAt))}</div>
              </div>
            </div>
            <div class="library-card-summary">已沉淀 ${group.totalSessions} 次直播客户记录</div>
            <div class="wrap-gap-sm-mt">
              <span class="eval-tag">${escapeHtml(`去重客户 ${group.uniqueCustomerCount}`)}</span>
              <span class="eval-tag">${escapeHtml(`直播 ${group.totalSessions} 次`)}</span>
              ${group.bestRank ? `<span class="eval-tag">${escapeHtml(`最好 Top ${group.bestRank}`)}</span>` : ""}
            </div>
          </div>
        </button>
      `;
    }).join("");
  }
  if (!activeGroup) {
    if (els.customerLibraryBrowseTitle) els.customerLibraryBrowseTitle.textContent = "主播列表";
    if (els.customerLibraryBackBtn) els.customerLibraryBackBtn.style.display = "none";
    if (els.customerLibraryListSection) els.customerLibraryListSection.style.display = "none";
    if (els.customerLibraryAnchorList) els.customerLibraryAnchorList.style.display = "flex";
    if (els.customerLibraryListMeta) els.customerLibraryListMeta.textContent = "先选择主播";
    if (els.customerLibraryList) els.customerLibraryList.innerHTML = "";
    renderCustomerAnchorDetail(null);
    return;
  }
  if (els.customerLibraryBrowseTitle) els.customerLibraryBrowseTitle.textContent = "主播列表";
  if (els.customerLibraryBackBtn) els.customerLibraryBackBtn.style.display = "none";
  if (els.customerLibraryListSection) els.customerLibraryListSection.style.display = "none";
  if (els.customerLibraryAnchorList) els.customerLibraryAnchorList.style.display = "flex";
  if (els.customerLibraryListMeta) {
    els.customerLibraryListMeta.textContent = `${activeGroup.anchorName} · ${activeGroup.uniqueCustomerCount} 位客户`;
  }
  if (els.customerLibraryList) els.customerLibraryList.innerHTML = "";
  renderCustomerAnchorDetail(activeGroup);
}

function openCustomerAnchor(anchorName) {
  state.currentCustomerAnchorName = decodeURIComponent(String(anchorName || ""));
  state.currentCustomerEntryId = "";
  renderCustomerLibraryList();
}

function resetCustomerAnchor() {
  state.currentCustomerAnchorName = "";
  state.currentCustomerEntryId = "";
  renderCustomerLibraryList();
}

function openCustomerEntry(entryId) {
  const safeId = decodeURIComponent(String(entryId || ""));
  const groups = buildCustomerAnchorGroups(String(els.customerLibrarySearch?.value || "").trim().toLowerCase());
  const activeGroup = groups.find((item) => item.anchorName === state.currentCustomerAnchorName) || groups[0] || null;
  const entry = activeGroup?.customers?.find((item) => item.id === safeId) || null;
  if (entry) {
    window.open(`/customer-profile.html?customer=${encodeURIComponent(entry.id || entry.customerName)}&anchor=${encodeURIComponent(activeGroup?.anchorName || "")}`, "_blank");
  }
}

async function loadCustomerLibrary() {
  try {
    const response = await apiFetch("/api/customer-library?mode=anchors");
    const payload = await response.json();
    state.customerEntries = Array.isArray(payload.customers) ? payload.customers : [];
    state.customerAnchorGroups = Array.isArray(payload.anchorGroups) ? payload.anchorGroups : [];
    state.customerLibraryStats = payload.stats && typeof payload.stats === "object" ? payload.stats : null;
    renderCustomerLibraryList();
  } catch (error) {
    if (els.customerLibraryList) {
      els.customerLibraryList.innerHTML = `<div class="muted">${escapeHtml(error.message || "客户库加载失败")}</div>`;
    }
    renderCustomerLibraryDetail(null);
  }
}

function buildCustomerEntriesFromSupplement(markdown) {
  const rawText = String(
    state.fileData.metricsSupplementRaw
    || els.metricsRawText?.value
    || state.fileData.metricsSupplement
    || ""
  ).trim();
  if (!rawText) return [];
  const rows = parseViewingDurationRows(rawText);
  if (!rows.length) return [];
  const profilePayload = extractAnchorProfilePayload(markdown);
  const analyzedAt = profilePayload.analyzedAt || new Date().toISOString();
  const sourceFile = String(state.fileMeta.metricsSupplement || "").trim();
  const analysisSummary = extractSnapshotConclusion(markdown);
  const sessionBase = `${profilePayload.anchorName || "未命名主播"}::${profilePayload.liveTheme || ""}::${analyzedAt}`;
  return rows.map((row, index) => ({
    id: `customer-${normalizeMarkdownFieldLine(row.customerName || `客户${index + 1}`).replace(/[^\u4e00-\u9fa5a-zA-Z0-9_-]/g, "-") || `customer-${Date.now()}-${index}`}`,
    sessionId: `${sessionBase}::${row.customerName}::${row.rank || index + 1}`,
    customerName: row.customerName,
    analyzedAt,
    anchorName: profilePayload.anchorName || "",
    liveTheme: profilePayload.liveTheme || "",
    reportType: profilePayload.reportType || getSelectedReportType(),
    analysisSummary,
    complianceLevel: profilePayload.complianceLevel || "",
    sourceFile: sourceFile || String(state.fileMeta.metrics || "").trim(),
    watchRank: row.rank || index + 1,
    watchDurationRaw: row.watchDurationRaw || "",
    watchDurationSeconds: Number(row.watchDurationSeconds || 0),
    contributionValue: row.contributionValue || "",
    firstGift: row.firstGift || "",
    commentCount: row.commentCount || "",
    likeCount: row.likeCount || "",
    accompanyCount: row.accompanyCount || "",
    labels: row.tags || [],
    tags: row.tags || []
  }));
}

async function saveCurrentCustomerLibrary(markdown) {
  const reportType = getSelectedReportType();
  if (reportType === "newbieInterview") return;
  const entries = buildCustomerEntriesFromSupplement(markdown);
  if (!entries.length) return;
  try {
    const response = await apiFetch("/api/customer-library", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entries })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "客户库入库失败");
    state.customerEntries = Array.isArray(payload.customers) ? payload.customers : state.customerEntries;
    renderCustomerLibraryList();
    showToast(`客户库已入库：${entries.length} 位客户`);
  } catch (error) {
    console.warn("customer-library-save-failed", error);
  }
}

function openAnchorProfile(profileId) {
  const safeId = decodeURIComponent(String(profileId || ""));
  state.currentAnchorProfileId = safeId;
  state.currentAnchorSnapshotKey = "";
  const profile = state.anchorProfiles.find((item) => item.id === safeId) || null;
  renderAnchorLibraryList();
  renderAnchorLibraryDetail(profile);
}

async function deleteAnchorProfile(anchorId, anchorName) {
  const id = decodeURIComponent(anchorId || "");
  const name = decodeURIComponent(anchorName || "");
  if (!id && !name) {
    showToast("缺少主播信息");
    return;
  }
  if (!confirm(`确定删除主播「${name}」及其所有关联数据？\n\n将同时删除：\n- 主播资料库记录\n- 该主播的所有逐字稿\n- 该主播的所有分析报告（蒸馏库）\n- 该主播来源的合规库条目\n- 该主播来源的案例库条目\n\n此操作不可恢复！`)) {
    return;
  }
  try {
    const response = await apiFetch("/api/anchor-profiles", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, anchorName: name })
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "删除失败");
    // 从本地状态移除
    state.anchorProfiles = state.anchorProfiles.filter(p => p.id !== id && p.anchorName !== name);
    // 清空当前选中
    state.currentAnchorProfileId = "";
    state.currentAnchorSnapshotKey = "";
    renderAnchorLibraryList();
    renderAnchorLibraryDetail(null);
    refreshDerivedViews();
    showToast(`已删除主播「${name}」及其所有关联数据`);
  } catch (error) {
    showToast("删除失败: " + error.message);
  }
}

async function loadAnchorProfiles() {
  // 恢复上次停留的详情页 Tab（存在 localStorage，默认画像概览）
  restoreAnchorLibraryTab();
  try {
    const response = await apiFetch("/api/anchor-profiles");
    const payload = await response.json();
    state.anchorProfiles = Array.isArray(payload.profiles) ? payload.profiles : [];
    renderAnchorLibraryList();
    refreshDerivedViews();
    updateAdminDashboardSummary();
  } catch (error) {
    els.anchorLibraryList.innerHTML = `<div class="muted">${escapeHtml(error.message || "主播资料库加载失败")}</div>`;
    renderAnchorLibraryDetail(null);
  }
}
