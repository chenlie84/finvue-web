/* FinVue legacy module: 17-transcript-library (index.html 拆分产物, 顺序敏感, 勿单独调整顺序) */
function renderTranscriptLibraryStats(entries) {
  const list = Array.isArray(entries) ? entries : [];
  els.transcriptLibraryCount.textContent = String(list.length);
  // 按去后缀的名字数主播：价值探路_20260622 / _20260629 算同一个主播
  const anchorCount = new Set(list.map((item) => getAnchorDisplayBase(item.anchorName)).filter(Boolean)).size;
  els.transcriptAnchorCount.textContent = String(anchorCount);
  const chapterCount = list.reduce((sum, item) => sum + (Array.isArray(item.chapters) ? item.chapters.length : 0), 0);
  els.transcriptChapterCount.textContent = String(chapterCount);
  els.transcriptLatestDate.textContent = list[0]?.analyzedAt ? formatDateTime(list[0].analyzedAt) : "—";
}

function renderTranscriptLibraryDetail(anchorTarget) {
  const anchorName = typeof anchorTarget === "string"
    ? anchorTarget
    : (getAnchorDisplayBase(anchorTarget?.anchorName) || "");
  if (!anchorName) {
    state.currentTranscriptEntryId = "";
    state.currentTranscriptAnchorName = "";
    els.transcriptLibraryDetailMeta.textContent = "未选择";
    els.transcriptLibraryDetail.innerHTML = `<div class="muted">暂无逐字稿，请先上传逐字稿并完成一次分析。</div>`;
    return;
  }
  state.currentTranscriptAnchorName = anchorName;
  // 同一个主播的不同场次（价值探路_20260622 / _20260629）在这里并成一份档案
  const anchorEntries = getTranscriptSessionsOf(anchorName)
    .slice()
    .sort((a, b) => new Date(b?.analyzedAt || 0) - new Date(a?.analyzedAt || 0));
  const rawNameSet = new Set(anchorEntries.map((item) => String(item.anchorName || "")).filter(Boolean));
  const detailEntry = state.currentTranscriptEntryId
    ? (anchorEntries.find((item) => item.id === state.currentTranscriptEntryId) || null)
    : null;
  const chapters = Array.isArray(detailEntry?.chapters) ? detailEntry.chapters : [];
  els.transcriptLibraryDetailMeta.textContent = `${anchorName} · ${detailEntry ? formatDateTime(detailEntry.analyzedAt) : "已收起"}`;
  const transcriptListHtml = anchorEntries.map((item) => {
    const isActive = item.id === state.currentTranscriptEntryId;
    const sessionDate = splitAnchorDisplayName(item.anchorName).sessionDate;
    const charCount = String(item.transcriptText || "").length;
    return `
      <button class="${libraryRowClass(isActive)}" onclick="openTranscriptRecord('${encodeURIComponent(item.id)}')">
        <div class="flex-1">
          <div style="font-size:14px;font-weight:700;color:var(--color-text-0);line-height:1.4;">${escapeHtml(item.liveTheme || splitAnchorDisplayName(item.anchorName).raw || "逐字稿记录")}</div>
          <div style="font-size:12px;color:var(--color-text-1);margin-top:6px;line-height:1.6;">${escapeHtml(item.sourceFileName || "手动粘贴逐字稿")}</div>
          <div class="wrap-gap-sm-mt">
            ${sessionDate ? `<span class="eval-tag">${escapeHtml(sessionDate)}</span>` : ""}
            <span class="eval-tag">${escapeHtml(`${(charCount / 10000).toFixed(1)} 万字`)}</span>
            <span class="eval-tag">${escapeHtml(`${Array.isArray(item.chapters) ? item.chapters.length : 0} 章节`)}</span>
          </div>
        </div>
        <div style="text-align:right;">
          <div class="text-xs muted">${escapeHtml(formatDateTime(item.analyzedAt))}</div>
        </div>
      </button>
    `;
  }).join("");
  els.transcriptLibraryDetail.innerHTML = `
    <div class="col-gap-base">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
        <div>
          <div style="font-size:18px;font-weight:600;">${escapeHtml(anchorName)}</div>
          <div class="muted text-sm mt-xs">共 ${anchorEntries.length} 份逐字稿记录${rawNameSet.size > 1 ? `，来自 ${rawNameSet.size} 个场次名（已合并显示）` : ""}，点击同一条可展开 / 收起。</div>
        </div>
      </div>
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">名称归并</div><span class="panel-act">${rawNameSet.size > 1 ? `会对 ${rawNameSet.size} 个场次名逐个改名` : "改名后会同步合并主播资料与逐字稿"}</span></div>
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
          <input class="inp" id="transcriptRenameInput" value="${escapeHtml(anchorName)}" placeholder="输入统一后的主播名称" style="flex:1;min-width:220px;" />
          <button class="btn btn-gold" id="transcriptRenameBtn" onclick="submitLibraryIdentityRename('transcript')">改名并合并</button>
        </div>
        ${rawNameSet.size > 1 ? `<div class="muted text-xs" style="margin-top:8px;line-height:1.6;">当前场次名：${[...rawNameSet].map((name) => escapeHtml(name)).join("、")}</div>` : ""}
      </div>
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">逐字稿记录</div><span class="panel-act">${anchorEntries.length} 份</span></div>
        <div style="display:flex;flex-direction:column;gap:10px;max-height:240px;overflow:auto;padding-right:4px;">${transcriptListHtml}</div>
      </div>
      <div class="panel m-0">
        <div class="panel-hd">
          <div class="panel-title">逐字稿内容</div>
          <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
            ${detailEntry ? '<span class="panel-act" onclick="deleteTranscriptEntry()">删除当前逐字稿</span>' : ""}
            ${anchorEntries.length > 1 ? '<span class="panel-act" onclick="deleteTranscriptAnchorGroup()">删除这一组</span>' : ""}
            <span class="panel-act">${detailEntry ? `${formatDateTime(detailEntry.analyzedAt)} · 已展开` : "已收起"}</span>
          </div>
        </div>
        ${detailEntry ? (() => {
          const keyword = String(els.transcriptLibrarySearch?.value || "").trim();
          const body = buildTranscriptBodyHtml(detailEntry.transcriptText, keyword);
          return `
        <div class="ts-search-bar">
          ${keyword
            ? `<span class="ts-hit-count">正文命中 <b>${body.hits}</b> 处「${escapeHtml(keyword)}」</span>
               <span class="ts-hit-nav">
                 <button class="btn btn-outline btn-sm" onclick="jumpTranscriptHit(-1)">上一个</button>
                 <button class="btn btn-outline btn-sm" onclick="jumpTranscriptHit(1)">下一个</button>
               </span>`
            : `<span class="muted text-xs">在上方搜索框输入关键词，正文会自动高亮并支持逐个跳转。</span>`}
        </div>
        <div class="g2 ts-content-grid">
          <div class="panel" style="margin:0;">
            <div class="panel-hd"><div class="panel-title">逐字稿原文</div><span class="panel-act">${escapeHtml(String(detailEntry.transcriptText || "").length)} 字</span></div>
            <div class="ts-plain" id="transcriptPlainText">${body.html}</div>
          </div>
          <div class="panel" style="margin:0;">
            <div class="panel-hd"><div class="panel-title">章节结构</div><span class="panel-act">${chapters.length} 个章节 · 点击跳到原文</span></div>
            <div class="ts-chapter-list">
              ${chapters.length ? chapters.map((chapter, chapterIndex) => {
                const timeCode = extractChapterTimeCode(chapter.text || chapter.preview || "");
                return `
                <button type="button" class="ts-chapter"${timeCode ? ` onclick="scrollTranscriptToTime('${escapeHtml(timeCode)}', ${chapterIndex})"` : " disabled"}>
                  <div class="ts-chapter-hd">
                    <span class="ts-chapter-order">${escapeHtml(String(chapter.order || ""))}</span>
                    <span class="ts-chapter-title">${escapeHtml(chapter.title || `章节 ${chapter.order}`)}</span>
                    <span class="badge gray">${escapeHtml(timeCode || "—")}</span>
                  </div>
                  <div class="ts-chapter-preview">${escapeHtml((chapter.preview || chapter.text || "").slice(0, 68))}</div>
                </button>`;
              }).join("") : `<div class="muted">暂无章节结构。</div>`}
            </div>
          </div>
        </div>`;
        })() : `<div class="muted">点击上方任意一条逐字稿记录，查看原文和章节结构。</div>`}
      </div>
    </div>
  `;
}

function renderTranscriptLibraryList() {
  const keyword = String(els.transcriptLibrarySearch?.value || "").trim().toLowerCase();
  const entries = (Array.isArray(state.transcriptEntries) ? state.transcriptEntries : []).filter((item) => {
    if (!keyword) return true;
    const haystack = [
      item.anchorName,
      item.liveTheme,
      item.sourceFileName,
      item.transcriptText
    ].join(" ").toLowerCase();
    return haystack.includes(keyword);
  });
  renderTranscriptLibraryStats(state.transcriptEntries);
  // 按「去后缀后的主播名」聚合：价值探路_20260622 / _20260629 会并到同一个主播下。
  const anchorGroups = Array.from(entries.reduce((map, item) => {
    const anchorName = getAnchorDisplayBase(item.anchorName) || "未命名主播";
    const group = map.get(anchorName);
    if (!group) {
      map.set(anchorName, {
        anchorName,
        latest: item,
        count: 1,
        chapterCount: Array.isArray(item.chapters) ? item.chapters.length : 0,
        charCount: String(item.transcriptText || "").length,
        rawNames: new Set([String(item.anchorName || "")])
      });
      return map;
    }
    group.count += 1;
    group.chapterCount += Array.isArray(item.chapters) ? item.chapters.length : 0;
    group.charCount += String(item.transcriptText || "").length;
    group.rawNames.add(String(item.anchorName || ""));
    if (new Date(item?.analyzedAt || 0) > new Date(group.latest?.analyzedAt || 0)) {
      group.latest = item;
    }
    return map;
  }, new Map()).values()).sort((a, b) => new Date(b.latest?.analyzedAt || 0) - new Date(a.latest?.analyzedAt || 0));
  if (!entries.length) {
    els.transcriptLibraryList.innerHTML = `<div class="muted">暂无匹配逐字稿。先去直播分析页上传逐字稿并跑一次分析。</div>`;
    if (!keyword) renderTranscriptLibraryDetail(getAnchorDisplayBase(state.transcriptEntries[0]?.anchorName) || "");
    return;
  }
  const activeAnchorName = state.currentTranscriptAnchorName || anchorGroups[0]?.anchorName || "";
  els.transcriptLibraryList.innerHTML = anchorGroups.map((group) => {
    const item = group.latest;
    const isActive = group.anchorName === activeAnchorName;
    // 副标题：liveTheme 基本都是空的，直接降级成真实元数据，别再摆一排「未填写主题」
    const theme = String(item.liveTheme || "").trim();
    const summary = theme || `${group.count} 场直播 · 共 ${group.chapterCount} 个章节`;
    const fileLabel = String(item.sourceFileName || "").replace(/\.(txt|srt|md|docx?)$/i, "") || "手动粘贴逐字稿";
    return `
    <button class="${libraryRowClass(isActive)}" onclick="openTranscriptEntry('${encodeURIComponent(item.id)}')">
      <div class="a-avatar">${escapeHtml((group.anchorName || "稿").slice(0, 1))}</div>
      <div class="library-card-main">
        <div class="library-card-head">
          <div class="library-card-title">${escapeHtml(group.anchorName)}</div>
          <div class="library-card-side">
            <div class="text-xs muted">${escapeHtml(formatDateTime(item.analyzedAt))}</div>
          </div>
        </div>
        <div class="library-card-summary">${escapeHtml(summary)}</div>
        <div class="library-card-sub">${escapeHtml(fileLabel)} · ${escapeHtml(`${(group.charCount / 10000).toFixed(1)} 万字`)}</div>
        <div class="wrap-gap-sm-mt">
          ${theme ? `<span class="eval-tag">${escapeHtml(theme)}</span>` : ""}
          <span class="eval-tag">${escapeHtml(`${group.count} 份`)}</span>
          ${group.rawNames.size > 1 ? `<span class="eval-tag">${escapeHtml(`${group.rawNames.size} 个场次名`)}</span>` : ""}
        </div>
      </div>
    </button>
  `;
  }).join("");
  renderTranscriptLibraryDetail(activeAnchorName);
}
