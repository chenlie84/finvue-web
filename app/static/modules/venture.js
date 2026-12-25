/* 创投雷达 · 交互逻辑 (app/venture.html 拆分产物)
 *
 * 设计/标记保持与拆分前一致；本文件在此基础上做了体验优化：
 *   1. 深链路由：支持 /venture.html#map|funds|chain 直接落地，并监听 hashchange +
 *      点击页签使用 pushState，浏览器前进/后退可用。
 *   2. 中文搜索：归一化空白与标点，兼容「AI机器人」这类无空格写法。
 *   3. 无障碍：页签 aria-current、机构列表 aria-selected、星标 aria-pressed、
 *      表行可聚焦（tabindex+aria-expanded）、键盘 Enter/Space 触发。
 *   4. 局部重绘：切换机构/产业链只更新对应容器，不重建整页 hero，避免闪动、
 *      滚动位置与焦点丢失。
 *   5. 空状态：搜索无结果时给出明确提示与一键清空。
 */
(function () {
  'use strict';

  const API = '/api/venture/overview';
  const WKEY = 'finvue.venture.watch';
  const CKEY = 'finvue.venture.compare';
  const TABS = ['capital', 'funding', 'matrix', 'map', 'funds', 'compare', 'timeline', 'chain'];
  const CMP_MAX = 4;

  const state = {
    data: null, tab: 'capital', cat: 'all', q: '',
    onlyWatch: false, fundId: null, chainId: null, openRow: -1,
    compare: [], tlProject: null, tlq: '', tlCat: 'all', tlDir: null, capSector: null, mxFund: null, mxSector: null, fdSector: 'all', fdDays: 14, fdLoading: false
  };

  const $ = (s, r) => (r || document).querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));

  /* 搜索归一化：小写 + 去除空白/常见标点，让「AI 机器人」与「ai机器人」等价 */
  const norm = (s) => String(s == null ? '' : s)
    .toLowerCase()
    .replace(/[\s\u3000·,，。、/|()（）\[\]【】\-—_:：;；'"“”‘’]+/g, '');

  /* ── 关注（本地存储） ── */
  function loadWatch() {
    try { const v = JSON.parse(localStorage.getItem(WKEY) || '[]'); return Array.isArray(v) ? v : []; }
    catch (e) { return []; }
  }
  let watch = loadWatch();
  function saveWatch() { try { localStorage.setItem(WKEY, JSON.stringify(watch)); } catch (e) {} }
  function toggleWatch(id) {
    watch = watch.includes(id) ? watch.filter((x) => x !== id) : watch.concat(id);
    saveWatch();
  }

  /* ── 对比集（本地存储，最多 3 家） ── */
  function loadCompare() {
    try {
      const v = JSON.parse(localStorage.getItem(CKEY) || '[]');
      return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, CMP_MAX) : [];
    } catch (e) { return []; }
  }
  function saveCompare() { try { localStorage.setItem(CKEY, JSON.stringify(state.compare)); } catch (e) {} }
  /** 切换对比集；返回 'added' | 'removed' | 'full'。 */
  function toggleCompare(id) {
    if (!id) return 'noop';
    const i = state.compare.indexOf(id);
    let r;
    if (i >= 0) { state.compare.splice(i, 1); r = 'removed'; }
    else {
      if (state.compare.length >= CMP_MAX) return 'full';
      state.compare.push(id); r = 'added';
    }
    saveCompare();
    return r;
  }

  /* ── 顶部工具条 / 页签状态 ── */
  function syncChrome() {
    const wc = $('#watchCnt'); if (wc) wc.textContent = watch.length;
    const wb = $('#watchBtn');
    if (wb) { wb.classList.toggle('on', !!state.onlyWatch); wb.setAttribute('aria-pressed', String(!!state.onlyWatch)); }
    document.querySelectorAll('.nav button').forEach((b) => {
      const on = b.dataset.tab === state.tab;
      b.classList.toggle('on', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
  }

  /* ── 路由（hash） ── */
  function tabFromHash() {
    const h = (location.hash || '').replace('#', '');
    return TABS.includes(h) ? h : null;
  }
  function navigate(tab) {
    if (!TABS.includes(tab) || tab === state.tab) { state.tab = tab || state.tab; render(); return; }
    state.tab = tab;
    state.openRow = -1;
    try { history.pushState(null, '', '#' + tab); } catch (e) { try { location.hash = tab; } catch (_) {} }
    render();
    window.scrollTo(0, 0);
  }

  /* ══════════ 融资雷达（实时事件流） ══════════ */
  // 数据来自后台定时抓取的公开融资资讯（投资界），不是静态 JSON。
  var FD_SECTORS = ['all', '具身智能 / 机器人', '算力 & 半导体', 'AI 基础模型 & Agent',
                    'AI 硬件 / 消费电子', '医疗健康', '商业航天', '智能驾驶', '新能源 / 先进制造', '企业服务 / 消费', '其他'];
  var _fdCache = { events: [], sectors: [], at: 0 };

  function agoText(ts) {
    if (!ts) return '';
    var d = new Date(ts.replace(' ', 'T'));
    if (isNaN(d.getTime())) return '';
    var m = Math.floor((Date.now() - d.getTime()) / 60000);
    if (m < 1) return '刚刚';
    if (m < 60) return m + ' 分钟前';
    var h = Math.floor(m / 60);
    if (h < 24) return h + ' 小时前';
    return Math.floor(h / 24) + ' 天前';
  }

  function renderFunding() {
    var head = `
      <section class="head cmp">
        <div class="wrap">
          <div class="cmp-hd">
            <h1>融资雷达</h1>
            <p class="cmp-sub">公开融资资讯的实时追踪：谁刚拿了钱、哪一轮、多少、谁投的。数据由后台定时抓取。</p>
          </div>
          <div class="cmp-stats" id="fdStats">
            <div><b>—</b><span>事件</span></div>
            <div><b>—</b><span>赛道</span></div>
            <div><b>—</b><span>机构</span></div>
            <div><b id="fdUpdated">—</b><span>最近更新</span></div>
          </div>
        </div>
      </section>`;

    var body = `
      <div class="wrap">
        <div class="fd-toolbar">
          <div class="fd-chips" id="fdChips"></div>
          <div style="margin-left:auto;display:flex;gap:8px;align-items:center">
            <select class="sel" id="fdDays" style="font-size:11.5px;padding:5px 8px">
              <option value="1">近 24 小时</option>
              <option value="3">近 3 天</option>
              <option value="7">近 7 天</option>
              <option value="14" selected>近 14 天</option>
              <option value="30">近 30 天</option>
            </select>
            <button class="pill" id="fdRefresh">刷新</button>
          </div>
        </div>
        <div id="fdList" class="fd-list"><div style="padding:40px 0;color:var(--fg3);font-size:12px">加载中…</div></div>
      </div>`;

    $('#view').innerHTML = head + body;
    var sel = document.getElementById('fdDays');
    if (sel) { sel.value = String(state.fdDays || 14); }
    paintFundingChips();
    loadFunding();
  }

  function paintFundingChips() {
    var host = document.getElementById('fdChips');
    if (!host) return;
    var counts = {};
    (_fdCache.sectors || []).forEach(function (s) { counts[s.sector] = s.count; });
    var total = (_fdCache.events || []).length;
    host.innerHTML = FD_SECTORS.map(function (k) {
      var on = (state.fdSector || 'all') === k;
      var label = k === 'all' ? '全部' : k;
      var n = k === 'all' ? total : (counts[k] || 0);
      if (k !== 'all' && !n) return '';
      return '<button class="fd-chip' + (on ? ' on' : '') + '" data-fdsec="' + esc(k) + '">'
        + esc(label) + '<b>' + n + '</b></button>';
    }).join('');
  }

  function paintFunding() {
    var host = document.getElementById('fdList');
    if (!host) return;
    var evs = (_fdCache.events || []).filter(function (e) {
      return (state.fdSector || 'all') === 'all' || e.sector === state.fdSector;
    });

    // 统计条
    var stats = document.getElementById('fdStats');
    if (stats) {
      var invSet = {};
      (_fdCache.events || []).forEach(function (e) { (e.investors || []).forEach(function (i) { invSet[i] = 1; }); });
      var secSet = {};
      (_fdCache.events || []).forEach(function (e) { secSet[e.sector] = 1; });
      var b = stats.querySelectorAll('b');
      if (b[0]) b[0].textContent = (_fdCache.events || []).length;
      if (b[1]) b[1].textContent = Object.keys(secSet).length;
      if (b[2]) b[2].textContent = Object.keys(invSet).length;
      var up = document.getElementById('fdUpdated');
      if (up) up.textContent = _fdCache.at ? _fdCache.at : '—';
    }

    if (!evs.length) {
      host.innerHTML = '<div style="padding:44px 0;color:var(--fg3);font-size:12px;text-align:center">'
        + '暂无融资事件。数据需由后台调度器抓取（FUNDING_RADAR_ENABLED=true），或点右上角「刷新」手动抓一次。</div>';
      return;
    }

    host.innerHTML = evs.map(function (e) {
      var inv = (e.investors || []).length
        ? (e.investors || []).map(function (i) { return '<span class="who">' + esc(i) + '</span>'; }).join('')
        : '<span class="none">资讯未披露投资方</span>';
      return '<div class="fd-item" data-fm-reveal>'
        + '<div class="fd-when">' + esc(e.publishedAt || e.fetchedAt || '') 
        + '<span class="ago">' + esc(agoText(e.publishedAt || e.fetchedAt)) + '</span></div>'
        + '<div class="fd-main">'
        +   '<p class="fd-t"><a href="' + esc(e.url) + '" target="_blank" rel="noopener">' + esc(e.title) + '</a></p>'
        +   '<div class="fd-tags">'
        +     '<span class="fd-tag sector">' + esc(e.sector || '其他') + '</span>'
        +     (e.round ? '<span class="fd-tag round">' + esc(e.round) + '</span>' : '')
        +     (e.amount ? '<span class="fd-tag amt">' + esc(e.amount) + '</span>' : '')
        +   '</div>'
        +   '<div class="fd-inv">投资方：' + inv + '</div>'
        +   '<div class="fd-src">' + esc(e.source || '') + ' · 抓取于 ' + esc(e.fetchedAt || '') + '</div>'
        + '</div></div>';
    }).join('');

    if (window.FinMotion) {
      document.querySelectorAll('#fdList [data-fm-reveal]').forEach(function (el) { el.style.opacity = '0'; });
      window.FinMotion.revealAfter(document.getElementById('fdList'));
    }
  }

  async function loadFunding() {
    var host = document.getElementById('fdList');
    if (host && !_fdCache.events.length) host.innerHTML = '<div style="padding:40px 0;color:var(--fg3);font-size:12px">加载中…</div>';
    try {
      var days = state.fdDays || 14;
      var res = await fetch('/api/funding/events?days=' + days + '&limit=300', { credentials: 'include' });
      if (!res.ok) {
        var msg = 'HTTP ' + res.status;
        if (res.status === 401 || res.status === 403) msg = '没有「热点」模块权限，无法查看融资雷达';
        throw new Error(msg);
      }
      var data = await res.json();
      _fdCache.events = data.events || [];
      var d = new Date();
      _fdCache.at = d.getHours().toString().padStart(2, '0') + ':' + d.getMinutes().toString().padStart(2, '0');
      // 赛道聚合从事件自行统计，少一次请求
      var map = {};
      _fdCache.events.forEach(function (e) {
        var k = e.sector || '其他';
        map[k] = (map[k] || 0) + 1;
      });
      _fdCache.sectors = Object.keys(map).map(function (k) { return { sector: k, count: map[k] }; });
      paintFundingChips();
      paintFunding();
    } catch (err) {
      if (host) host.innerHTML = '<div style="padding:40px 0;color:var(--red);font-size:12px">加载失败：' + esc(err.message) + '</div>';
    }
  }

  async function refreshFunding() {
    var btn = document.getElementById('fdRefresh');
    if (btn) { btn.disabled = true; btn.textContent = '抓取中…'; }
    try {
      var res = await fetch('/api/funding/refresh', { method: 'POST', credentials: 'include' });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok) throw new Error(data.detail || data.error || ('HTTP ' + res.status));
      await loadFunding();
      if (window.FinMotion && window.FinMotion.burst) window.FinMotion.burst(btn || document.body, { count: 12 });
    } catch (err) {
      alert('抓取失败：' + err.message);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = '刷新'; }
    }
  }

  /* ══════════ 资金推演（按赛道：谁在投） ══════════ */
  // trends.name <-> 机构 dirs 的匹配规则（趋势名是中文赛道说法，dirs 更细）。
  // 用「包含任一关键词」把赛道映射到「主投方向命中」的机构，避免编造关联。
  const SECTOR_KW = {
    '具身智能': ['具身智能', '机器人'],
    '算力': ['半导体', 'AI 基础设施', '算力'],
    'AI 基础模型': ['AI 应用', 'AI 基础设施', '大模型'],
    'AI 硬件': ['AI 硬件', '消费科技', '智能硬件'],
    '医疗健康': ['医疗健康', '生命科学', '生物医药', '创新药', '高端器械', '医疗器械'],
    '商业航天': ['商业航天', '先进制造'],
    '智能驾驶': ['自动驾驶', '智能驾驶'],
    '企业服务': ['企业服务', 'B2B', '消费互联网', 'SaaS'],
  };
  function sectorKeywords(trendName) {
    const hit = Object.keys(SECTOR_KW).find((k) => trendName.includes(k));
    return hit ? SECTOR_KW[hit] : [trendName];
  }
  function fundsForSector(trend) {
    const kws = sectorKeywords(trend.name);
    return (state.data.funds || []).filter((f) => (f.dirs || []).some((d) => kws.some((k) => d.includes(k) || k.includes(d))));
  }
  /** 从 funding 文本里抽「亿元」数字，仅当是确定数值（如 735 亿元）才返回，定性描述返回 null。 */
  function fundingAmount(text) {
    const m = String(text || '').match(/([\d.]+)\s*亿元/);
    if (!m) return null;
    // 排除「单笔 1—10 亿元」这类区间/单笔描述：要求数字前不是「单笔/单轮/头」等
    if (/单笔|单轮|头部|数亿|数十/.test(text)) return null;
    return parseFloat(m[1]);
  }

  function renderCapital() {
    const trends = (state.data.trends || []).slice();
    if (!trends.length) { $('#view').innerHTML = emptyBox('暂无赛道数据', '数据文件里还没有配置趋势。'); return; }

    // 立即可比的排序依据：heat（数据里真实存在）。金额只作辅助说明，不臆造。
    const sorted = trends.slice().sort((a, b) => b.heat - a.heat);
    const maxHeat = Math.max(...sorted.map((t) => t.heat), 1);
    const topHeat = sorted[0] ? sorted[0].heat : 0;

    // 选中赛道（默认热度第一）
    if (!state.capSector || !sorted.some((t) => t.name === state.capSector)) state.capSector = sorted[0].name;
    const cur = sorted.find((t) => t.name === state.capSector);
    const curFunds = cur ? fundsForSector(cur) : [];

    // 数字 KPI：可量化口径
    const hardAmt = sorted.map((t) => fundingAmount(t.funding)).filter((x) => x != null);
    const maxAmt = hardAmt.length ? Math.max(...hardAmt) : null;
    const maxAmtName = maxAmt != null ? (sorted.find((t) => fundingAmount(t.funding) === maxAmt) || {}).name : null;

    const rows = sorted.map((t) => {
      const on = t.name === state.capSector;
      const pct = Math.round((t.heat / maxHeat) * 100);
      const isTop = t.heat === topHeat;
      const amt = fundingAmount(t.funding);
      return `<button class="srow${on ? ' on' : ''}" data-capsec="${esc(t.name)}" aria-pressed="${on}">
        <div class="sn">${esc(t.name)}${isTop ? '<span class="top-badge">热度第一</span>' : ''}
          <small>竞争 ${t.competition} · ${esc(t.deals)}</small></div>
        <div class="track"><span class="fill" style="width:${pct}%"></span>
          <span class="amt">${amt != null ? esc(t.funding) : esc(t.funding)}</span></div>
        <div class="hv"><b>${t.heat}</b><small>HEAT</small></div>
      </button>`;
    }).join('');

    const cards = curFunds.length ? curFunds.map((f) => {
      const picks = (f.picks || []).map((pk) =>
        `<span class="pk${pk.hi ? ' hi' : ''}" data-goproj="${esc(pk.n)}" title="看 ${esc(pk.n)} 时间线">${esc(pk.n)}</span>`).join('');
      const hi = (f.picks || []).filter((p) => p.hi).length;
      return `<div class="wcard fm-shine">
        <div class="wh"><span class="nm" data-gofund="${esc(f.id)}">${esc(f.name)}</span><span class="en">${esc(f.en)}</span></div>
        <div class="picks">${picks || '<span style="font-size:11px;color:var(--fg3)">暂无代表案例</span>'}</div>
        <div class="meta"><span>出手 <b>${(f.picks || []).length}</b></span><span>重点 <b>${hi}</b></span><span>${esc(f.stage)}</span></div>
      </div>`;
    }).join('') : `<div class="cap-note">这个赛道暂无可对应到「主投方向」的机构记录。</div>`;

    $('#view').innerHTML = `
      <section class="head cmp">
        <div class="wrap">
          <div class="cmp-hd">
            <h1>资金推演</h1>
            <p class="cmp-sub">按赛道看资金热度排行，点任意一条看是哪几家机构在押、各自押了谁。</p>
          </div>
          <div class="cmp-stats">
            <div><b>${topHeat}</b><span>最高热度 · ${esc(sorted[0] ? sorted[0].name : '—')}</span></div>
            <div><b>${(state.data.funds || []).length}</b><span>可映射机构 · 覆盖 ${sorted.filter((t) => fundsForSector(t).length).length} 个赛道</span></div>
            <div><b>${sorted.length}</b><span>追踪赛道</span></div>
          </div>
        </div>
      </section>

      <div class="wrap">
        <p class="cap-note">口径：热度为公开融资事件密度与金额的定性排序（0—100），可横向比较；「融资规模」多为定性描述，仅「具身智能」披露了明确的 735 亿元，故不把定性文字当作可比数字。</p>

        <div class="sh" style="margin-top:34px"><i>01</i><h2>赛道资金热度</h2><em>点击排序 / 查看</em></div>
        <div class="sbar" role="list">${rows}</div>

        <div class="sh" style="margin-top:44px"><i>02</i><h2>谁在投「${esc(cur ? cur.name : '—')}」</h2>
          <em>${curFunds.length} 家机构</em></div>
        <div class="who-invest">
          <div class="wi-hd">
            <span class="t">${esc(cur ? cur.name : '—')}</span>
            <span class="m">热度 ${cur ? cur.heat : '—'} · 融资 ${esc(cur ? cur.funding : '')} · ${esc(cur ? cur.deals : '')}</span>
            <button class="pill go" data-tlcat="${esc(dirToCat(sectorKeywords(cur ? cur.name : '')[0] || ''))}">看该方向时间线</button>
          </div>
          <p class="wi-sub">下面这些机构的主投方向命中该赛道；点机构名看它的完整投资清单，点项目名看进入时间线。</p>
          <div class="wi-grid">${cards}</div>
        </div>
      </div>`;
  }

  /* ══════════ 赛道矩阵（机构 × 赛道 热力） ══════════ */
  /** 某机构在某赛道的命中方向（真实 dirs 命中数，作为强度 0..n）。 */
  function fundSectorHits(f, trendName) {
    const kws = sectorKeywords(trendName);
    return (f.dirs || []).filter((d) => kws.some((k) => d.includes(k) || k.includes(d)));
  }

  function renderMatrix() {
    const funds = state.data.funds || [];
    const trends = (state.data.trends || []).slice().sort((a, b) => b.heat - a.heat);
    if (!funds.length || !trends.length) { $('#view').innerHTML = emptyBox('暂无矩阵数据', '数据文件缺少机构或赛道。'); return; }

    // 预先算强度
    const m = funds.map((f) => ({ f, cells: trends.map((tr) => ({ tr, hits: fundSectorHits(f, tr.name) })) }));
    // 行/列合计
    m.forEach((r) => { r.total = r.cells.reduce((a, c) => a + (c.hits.length > 0 ? 1 : 0), 0); });
    const colCount = trends.map((tr) => funds.filter((f) => fundSectorHits(f, tr.name).length).length);
    const maxIntensity = Math.max(1, ...m.flatMap((r) => r.cells.map((c) => c.hits.length)));

    // 选中默认：最强的一对
    let best = { fi: 0, si: 0, v: -1 };
    m.forEach((r, fi) => r.cells.forEach((c, si) => { if (c.hits.length > best.v) best = { fi, si, v: c.hits.length }; }));
    if (state.mxFund == null || !funds.some((f) => f.id === state.mxFund)) state.mxFund = funds[best.fi].id;
    if (!state.mxSector || !trends.some((t) => t.name === state.mxSector)) state.mxSector = trends[best.si].name;

    const head = `
      <section class="head cmp">
        <div class="wrap">
          <div class="cmp-hd">
            <h1>赛道矩阵</h1>
            <p class="cmp-sub">机构 × 赛道覆盖：格子越深＝该机构在这条赛道覆盖的方向越多，点格子看命中方向与被投项目。</p>
          </div>
          <div class="cmp-stats">
            <div><b>${funds.length}</b><span>机构</span></div>
            <div><b>${trends.length}</b><span>赛道</span></div>
            <div><b>${m.reduce((a, r) => a + r.total, 0)}</b><span>覆盖组合数</span></div>
          </div>
        </div>
      </section>`;

    const colHeads = trends.map((tr, si) => {
      const sel = state.mxSector === tr.name;
      return `<th class="colh${sel ? ' sel' : ''}" data-mxcol="${esc(tr.name)}" scope="col">
        <div class="ct">${esc(tr.name)}<span style="opacity:.5"> ·${colCount[si]}</span></div></th>`;
    }).join('');

    const bodyRows = m.map((r) => {
      const selRow = state.mxFund === r.f.id;
      const cells = r.cells.map((c) => {
        const sel = state.mxFund === r.f.id && state.mxSector === c.tr.name;
        const n = c.hits.length;
        const lvl = n === 0 ? 'i0' : (n >= 2 ? 'i2' : 'i1');
        return `<td class="cell ${lvl}${sel ? ' sel' : ''}" data-mxcell="${esc(r.f.id)}|${esc(c.tr.name)}"
            title="${esc(r.f.name)} × ${esc(c.tr.name)}：命中 ${n} 个方向">
            <span class="v">${n > 0 ? n : ''}</span>${n >= 2 ? '<span class="dotmark"></span>' : ''}</td>`;
      }).join('');
      return `<tr>
        <th class="rowh${selRow ? ' sel' : ''}" scope="row">
          <span class="rn" data-mxrow="${esc(r.f.id)}">${esc(r.f.name)}</span>
          <span class="re">${esc(r.f.en || '')}</span>
        </th>${cells}</tr>`;
    }).join('');

    // 明细：选中机构 × 赛道
    const selFund = funds.find((f) => f.id === state.mxFund) || funds[0];
    const selTrend = trends.find((t) => t.name === state.mxSector) || trends[0];
    const hitDirs = fundSectorHits(selFund, selTrend.name);
    const allDirs = selFund.dirs || [];
    const dirChips = allDirs.map((d) =>
      `<i class="${hitDirs.includes(d) ? 'hit' : ''}">${esc(d)}</i>`).join('');
    // 该赛道下这家机构的代表项目：项目所属「参与机构」里包含该机构，且机构方向命中该赛道
    const picks = (selFund.picks || []).filter((pk) => {
      const others = (state.data.funds || []).filter((x) => (x.picks || []).some((y) => y.n === pk.n));
      return others.some((x) => fundSectorHits(x, selTrend.name).length);
    }).map((pk) => `<button data-goproj="${esc(pk.n)}">${esc(pk.n)}</button>`).join('');

    $('#view').innerHTML = `${head}
      <div class="wrap">
        <div class="sh" style="margin-top:6px"><i>01</i><h2>覆盖矩阵</h2>
          <em>${funds.length} 家机构 × ${trends.length} 条赛道</em></div>
        <div class="mx-wrap"><table class="mx">
          <thead><tr><th class="corner">机构 \\ 赛道</th>${colHeads}</tr></thead>
          <tbody>${bodyRows}</tbody>
        </table></div>
        <div class="mx-legend">
          <span><span class="sw i0"></span>未覆盖</span>
          <span><span class="sw i1"></span>命中 1 个方向</span>
          <span><span class="sw i2"></span>命中 ≥2 个方向</span>
          <span><span class="dotmark" style="position:static;display:inline-block;background:var(--fg)"></span> 深覆盖标记</span>
          <span style="margin-left:auto">列标题后的数字＝覆盖该赛道的机构数</span>
        </div>

        <div class="sh" style="margin-top:40px"><i>02</i><h2>格子明细</h2><em>点任意格子切换</em></div>
        <div class="mx-detail">
          <div class="hd">
            <span class="t">${esc(selFund.name)}</span><span class="arrow">×</span>
            <span class="t">${esc(selTrend.name)}</span>
            <span class="n">命中 ${hitDirs.length} 个方向 · 该赛道共 ${colCount[trends.findIndex((t) => t.name === selTrend.name)]} 家机构覆盖</span>
            <button class="pill go" data-gofund="${esc(selFund.id)}">看机构清单</button>
          </div>
          ${hitDirs.length
            ? `<div class="dirs">${dirChips}</div>`
            : `<div class="dirs"><span style="font-size:11px;color:var(--fg3)">这家机构在该赛道没有命中的主投方向。</span></div>`}
          ${picks ? `<div class="sec2"><div class="lb">相关代表项目（该赛道下的其他被投）</div><div class="picks">${picks}</div></div>` : ''}
        </div>
      </div>`;
  }

  /* ══════════ 产业地图 ══════════ */
  function renderMap() {
    const d = state.data;
    const q = norm(state.q);
    let trends = (d.trends || []).slice();
    if (q) trends = trends.filter((t) => norm(t.name + t.comment + t.entry).includes(q));
    const top = (d.trends || []).slice().sort((a, b) => b.heat - a.heat)[0];

    const rows = trends.map((t, i) => {
      const open = state.openRow === i;
      return `
      <tr class="mrow${open ? ' open' : ''}" data-row="${i}" tabindex="0" role="button"
          aria-expanded="${open}" aria-controls="xp-${i}">
        <td class="nm">${esc(t.name)}</td>
        <td><span class="meter"><i style="width:${t.heat}%"></i></span><span class="mono dim">${t.heat}</span></td>
        <td class="mono dim">${esc(t.funding)}</td>
        <td class="mono dim">${esc(t.deals)}</td>
        <td class="mono dim">${t.competition}</td>
        <td class="cut">${esc(t.entry)}</td>
      </tr>
      <tr class="xp${open ? ' show' : ''}" data-x="${i}" id="xp-${i}">
        <td colspan="6"><div class="xp-in">
          <p>${esc(t.comment)}</p>
          <div class="e">入场切口<b>${esc(t.entry)}</b></div>
          <div class="acts" style="margin-top:14px">
            <button class="pill" data-gocap="${esc(t.name)}">谁在投这条赛道 →</button>
          </div>
        </div></td>
      </tr>`;
    }).join('');

    const logic = (d.logic || []).map((l) => `
    <div class="lg${l.hot ? ' hot' : ''}">
      <b>${String(l.step).padStart(2, '0')}${l.tag ? ' / ' + esc(l.tag) : ''}</b>
      <h4>${esc(l.title)}</h4>
      <p>${esc(l.body)}</p>
    </div>`).join('');

    const risks = (d.risks || []).map((r) => `
    <div><b>${esc(r.title)}</b><p>${esc(r.body)}</p></div>`).join('');

    $('#view').innerHTML = `
    <section class="head cmp">
      <div class="wrap">
        <div class="cmp-hd">
          <h1>产业地图</h1>
          <p class="cmp-sub">一线机构的出手名单＝公开的行业预判；看它们押什么，再顺着产业链找进去。</p>
        </div>
        <div class="cmp-stats">
          <div><b>${trends.length}</b><span>追踪赛道</span></div>
          <div><b>${(d.funds || []).length}</b><span>覆盖机构</span></div>
          <div><b>${top ? top.heat : 0}</b><span>最高热度${top ? " · " + esc(top.name) : ""}</span></div>
          <div><b>${(d.chains || []).length}</b><span>产业链条</span></div>
        </div>
      </div>
    </section>

    <div class="wrap">
      <div class="sh" style="margin-top:0"><i>01</i><h2>资金流向</h2><em>Funding momentum</em></div>
      <div class="venture-table" tabindex="0" role="region" aria-label="资金流向">
      <table class="tb map-tb">
        <thead><tr><th>赛道</th><th>热度</th><th>融资规模</th><th>事件密度</th><th>竞争</th><th>入场切口</th></tr></thead>
        <tbody>${rows || `<tr><td colspan="6" class="dim" style="height:64px">没有匹配的赛道${state.q ? `（关键词：${esc(state.q)}）` : ''}</td></tr>`}</tbody>
      </table>
      </div>

      <div class="sh"><i>02</i><h2>推断链</h2><em>Why this works</em></div>
      <div class="logic">${logic}</div>

      <div class="sh"><i>03</i><h2>这条链的三个漏洞</h2><em>Counterargument</em></div>
      <div class="rk">${risks}</div>
    </div>`;
  }

  /* ══════════ 机构图谱 ══════════ */
  const CATS = [
    { k: 'all', n: '全部' }, { k: 'ai', n: 'AI / 机器人' },
    { k: 'hard', n: '半导体' }, { k: 'med', n: '医疗' }, { k: 'cons', n: '消费 / 企服' }
  ];

  // 具体方向 -> 大类（用于「按方向钻取」；取自真实 dirs 值，另留关键词兜底）
  const DIR_CAT = {
    '具身智能': 'ai', 'AI 硬件': 'ai', '自动驾驶': 'ai', 'AI 基础设施': 'ai',
    '机器人': 'ai', 'AI 应用': 'ai', '天使期硬科技': 'hard',
    '半导体': 'hard', '商业航天': 'hard', '先进制造': 'hard', '新能源': 'hard',
    '医疗健康': 'med', '医疗器械': 'med', '生命科学': 'med', '生物医药': 'med',
    '创新药 / ADC': 'med', '高端器械': 'med',
    '消费科技': 'cons', 'B2B / 交易平台': 'cons', '大消费': 'cons',
    '企业服务': 'cons', '消费互联网': 'cons', '消费': 'cons',
  };
  const CAT_KEYWORDS = {
    ai: ['智能', '机器人', 'AI', '自动驾驶', '算法', '大模型'],
    hard: ['半导体', '芯片', '航天', '先进制造', '新能源', '封装'],
    med: ['医疗', '生物', '生命科学', '药', '器械', 'ADC'],
    cons: ['消费', '企业服务', 'SaaS', '交易平台', '互联网'],
  };
  function dirMatchesCat(dir, catKey) {
    if (catKey === 'all') return true;
    if (DIR_CAT[dir] === catKey) return true;
    const kws = CAT_KEYWORDS[catKey] || [];
    return kws.some((k) => dir.includes(k));
  }
  function fundMatchesCat(f, catKey) {
    if (catKey === 'all') return true;
    return (f.dirs || []).some((d) => dirMatchesCat(d, catKey));
  }
  /** 给定具体方向名，返回其所属大类 key（用于钻取时预选赛道）。 */
  function dirToCat(dir) {
    for (const c of CATS) {
      if (c.k !== 'all' && dirMatchesCat(dir, c.k)) return c.k;
    }
    return 'all';
  }
  function catLabel(key) {
    const c = CATS.find((x) => x.k === key);
    return c ? c.n : '全部方向';
  }

  function fundList() {
    let list = (state.data.funds || []).slice();
    if (state.cat !== 'all') list = list.filter((f) => (f.cats || []).includes(state.cat));
    if (state.onlyWatch) list = list.filter((f) => watch.includes(f.id));
    if (state.q) {
      const q = norm(state.q);
      list = list.filter((f) => norm(
        [f.name, f.en, f.style, (f.dirs || []).join(' '), (f.picks || []).map((p) => p.n).join(' ')].join(' ')
      ).includes(q));
    }
    return list;
  }

  function renderFunds() {
    const list = fundList();
    if (!list.length) {
      $('#view').innerHTML = emptyBox('没有匹配的机构', '换个关键词，或取消「关注」筛选。',
        '<button class="pill solid lg" data-action="reset">清空筛选</button>');
      return;
    }
    if (!list.some((f) => f.id === state.fundId)) state.fundId = list[0].id;

    const segs = CATS.map((c) => `<button class="pill${state.cat === c.k ? ' on' : ''}" data-cat="${c.k}" aria-pressed="${state.cat === c.k}">${c.n}</button>`).join('');

    $('#view').innerHTML = `
    <section class="head cmp">
      <div class="wrap">
        <div class="cmp-hd">
          <h1>机构图谱</h1>
          <p class="cmp-sub">越靠前的机构（种子、天使）越接近「幼年体」；看它的出手名单，比看行业报告准。</p>
        </div>
        <div class="cmp-stats">
          <div><b>${(state.data.funds || []).length}</b><span>覆盖机构</span></div>
          <div><b>${CATS.length - 1}</b><span>类方向</span></div>
          <div><b>${watch.length}</b><span>已关注</span></div>
          <div><b>${(state.data.funds || []).reduce((a, f) => a + (f.picks || []).length, 0)}</b><span>代表案例</span></div>
        </div>
      </div>
    </section>

    <div class="wrap">
      <div class="sh" style="margin-top:0">
        <i>01</i><h2>机构名录</h2>
        <em>${list.length} / ${(state.data.funds || []).length}</em>
      </div>
      <div style="display:flex;gap:7px;flex-wrap:wrap;margin:-4px 0 26px" id="fundSegs">${segs}</div>
      <div class="split">
        <aside class="list" id="fundList" role="listbox" aria-label="机构名录"></aside>
        <section class="detail" id="fundDetail"></section>
      </div>
    </div>`;
    paintFundList();
    paintFundDetail();
  }

  function paintFundList() {
    const list = fundList();
    const items = list.map((f) => `
    <button class="li${f.id === state.fundId ? ' on' : ''}" data-fid="${esc(f.id)}" role="option"
        aria-selected="${f.id === state.fundId}">
      <span class="li-n">${esc(f.name)}${watch.includes(f.id) ? '<i class="st" aria-label="已关注">★</i>' : ''}</span>
      <span class="li-m">${esc(f.stage)}</span>
    </button>`).join('');
    const host = $('#fundList'); if (host) host.innerHTML = items;
  }

  function paintFundDetail() {
    const list = fundList();
    const cur = list.find((f) => f.id === state.fundId) || list[0];
    const host = $('#fundDetail');
    if (host) host.innerHTML = fundDetail(cur);
  }

  function fundDetail(f) {
    if (!f) return '';
    const picks = f.picks || [];
    const hi = picks.filter((p) => p.hi).length;
    const on = watch.includes(f.id);
    const cmpOn = state.compare.includes(f.id);
    const cells = picks.map((p) => `
    <div class="pi"><button class="pnlink${p.hi ? ' hi' : ''}" data-goproj="${esc(p.n)}" title="看 ${esc(p.n)} 的进入时间线">${esc(p.n)}</button><span class="rd">${esc(p.round || '')}</span></div>`).join('');

    return `
    <div class="dcols">
      <div>
        <div class="dh">
          <h2>${esc(f.name)}<em>${esc(f.en)} · ${esc(f.stage)}</em></h2>
          <button class="star${on ? ' on' : ''}" data-star="${esc(f.id)}" aria-pressed="${on}"
              title="${on ? '取消关注' : '加入关注'}" aria-label="${on ? '取消关注' : '加入关注'}${esc(f.name)}">★</button>
        </div>
        <div class="acts" style="margin-top:14px">
          <button class="pill${cmpOn ? ' on' : ''}" data-cmp="${esc(f.id)}" aria-pressed="${cmpOn}">${cmpOn ? '✓ 已加入对比' : '＋ 加入对比'}</button>
          <button class="pill" data-tab="compare">查看对比${state.compare.length ? '（' + state.compare.length + '）' : ''}</button>
          <button class="pill" data-godir="${esc((f.dirs || [])[0] || '')}" ${(f.dirs || []).length ? '' : 'disabled style="opacity:.5"'}>看「${esc((f.dirs || [])[0] || '—')}」时间线</button>
        </div>
        <p class="lede">${esc(f.style)}</p>

        <div class="sec">
          <h3>主投方向<span>点方向 → 进入时间线</span></h3>
          <div class="tags">${(f.dirs || []).map((x) => `<button class="taglink" data-godir="${esc(x)}" title="看这个方向的项目时间线">${esc(x)}</button>`).join('')}</div>
        </div>

        <div class="sec">
          <h3>早期代表案例<span>${picks.length} 个 · ${hi} 个重点</span></h3>
          <div class="pk2">${cells}</div>
        </div>
      </div>

      <aside class="dside">
        <h3>顺着找 Where to look</h3>
        <p class="note">${esc(f.signal)}</p>
        <div class="mgrid">
          <div><b>${picks.length}</b><span>案例</span></div>
          <div><b>${hi}</b><span>重点</span></div>
          <div><b>${(f.dirs || []).length}</b><span>方向</span></div>
          <div><b style="font-size:14px;letter-spacing:-.01em;padding-top:4px">${esc(['', '最早', '早期', '中早期'][f.stage_rank] || '—')}</b><span>出手阶段</span></div>
        </div>
      </aside>
    </div>`;
  }

  /* ══════════ 轮次轴（融资阶段时间线） ══════════ */
  // 标准融资轮次序列；不是日历时间，而是「阶段轴」。数据源只披露轮次、不含逐笔日期，
  // 因此以轮次先后来表达「谁先进/谁后跟进」，避免编造不存在的日期。
  const ROUNDS = [
    { k: 'seed',  label: '种子',   short: '种子' },
    { k: 'angel', label: '天使',   short: '天使' },
    { k: 'prea',  label: 'Pre-A',  short: 'Pre-A' },
    { k: 'a',     label: 'A 轮',   short: 'A' },
    { k: 'b',     label: 'B 轮',   short: 'B' },
    { k: 'c',     label: 'C 轮',   short: 'C' },
    { k: 'preipo',label: 'Pre-IPO',short: 'IPO前' },
    { k: 'growth',label: '成长期', short: '成长期' },
  ];
  const _RIDX = Object.fromEntries(ROUNDS.map((r, i) => [r.k, i]));
  const _GROWTH = _RIDX.growth;

  /** 把任意轮次文本解析为 { idx, follow }；无法归入序列返回 null。 */
  function parseRound(text) {
    const s = String(text || '').trim();
    if (!s) return null;
    const follow = /追投|加注|跟投|持续|各阶段|早期/.test(s);
    if (/种子/.test(s)) return { idx: _RIDX.seed, follow };
    if (/天使/.test(s)) return { idx: _RIDX.angel, follow };
    if (/Pre-?IPO/i.test(s)) return { idx: _RIDX.preipo, follow };
    if (/成长期/.test(s)) return { idx: _RIDX.growth, follow };
    if (/Pre-?\s*A/i.test(s)) return { idx: _RIDX.prea, follow };
    if (/A\s*\+|A\s*轮/.test(s)) return { idx: _RIDX.a, follow };
    if (/B\s*\+|B\s*轮/.test(s)) return { idx: _RIDX.b, follow };
    if (/C\s*\+|C\s*轮/.test(s)) return { idx: _RIDX.c, follow };
    if (/早期|各阶段/.test(s)) return { idx: _RIDX.angel, follow: true };
    return null;
  }

  /** 汇总某项目在各机构处的进入轮次。 */
  function projectEvents(name, funds) {
    const ev = [];
    (funds || []).forEach((f) => {
      (f.picks || []).forEach((p) => {
        if (p.n !== name) return;
        const r = parseRound(p.round);
        ev.push({ fundId: f.id, fundName: f.name, fundEn: f.en, round: p.round || '', hi: !!p.hi, idx: r ? r.idx : null, follow: r ? r.follow : false });
      });
    });
    return ev;
  }

  /** 项目时间线的三段式读数：最早进入 / 最晚进入 / 跨轮加注。 */
  function timelineReadout(ev) {
    const dated = ev.filter((e) => e.idx != null).sort((a, b) => a.idx - b.idx);
    const out = { earliest: null, latest: null, deepest: null, followers: [] };
    if (!dated.length) return out;
    const minIdx = dated[0].idx;
    const maxIdx = dated[dated.length - 1].idx;
    out.earliest = dated.filter((e) => e.idx === minIdx);
    out.latest = dated.filter((e) => e.idx === maxIdx);
    // 同一机构出现多次、且轮次跨越 => 加注
    const byFund = {};
    dated.forEach((e) => { (byFund[e.fundId] = byFund[e.fundId] || []).push(e); });
    Object.keys(byFund).forEach((fid) => {
      const list = byFund[fid];
      if (list.length > 1 && new Set(list.map((x) => x.idx)).size > 1) out.followers.push(fid);
    });
    return out;
  }

  /* ══════════ 机构对比（以资本为主体，竖排投资清单） ══════════ */
  function allDirs() {
    const set = new Set();
    (state.data.funds || []).forEach((f) => (f.dirs || []).forEach((d) => set.add(d)));
    return [...set];
  }

  function renderCompare() {
    const funds = state.data.funds || [];
    state.compare = state.compare.filter((id) => funds.some((f) => f.id === id));

    const picker = funds.map((f) => {
      const on = state.compare.includes(f.id);
      return `<button class="pick${on ? ' on' : ''}" data-cmp="${esc(f.id)}" aria-pressed="${on}"
          title="${on ? '移出对比' : '加入对比'}">${on ? '<span class="mk">✓</span>' : ''}${esc(f.name)}</button>`;
    }).join('');

    const head = `
      <section class="head cmp">
        <div class="wrap">
          <div class="cmp-hd">
            <h1>机构对比</h1>
            <p class="cmp-sub">一家资本一张清单：投了哪些项目、什么轮次进、哪些与别家一起押。</p>
          </div>
          <div class="cmp-stats">
            <div><b>${state.compare.length}</b><span>已选资本</span></div>
            <div><b>${CMP_MAX}</b><span>最多并排</span></div>
          </div>
        </div>
      </section>`;

    const pickerBar = `
      <div class="sh" style="margin-top:0"><i>01</i><h2>选择资本</h2>
        <em>${state.compare.length} / ${CMP_MAX} 已选</em></div>
      <div class="cmp-pick">
        <span class="lbl">选择</span>${picker}
        ${state.compare.length ? '<button class="cmp-clear" data-action="cmp-clear">清空</button>' : ''}
      </div>`;

    if (state.compare.length === 0) {
      $('#view').innerHTML = `${head}${pickerBar}
        <div class="wrap">
          <div class="emptybox" style="padding:92px 0">
            <h3>先选资本</h3>
            <p>点上面任意资本加入（最多 ${CMP_MAX} 家）。每选一家，就会为它生成一张投资清单：投了哪些项目、在什么轮次、哪些是与所选资本共同投资的。</p>
          </div>
        </div>`;
      return;
    }

    const cols = state.compare.map((id) => funds.find((f) => f.id === id)).filter(Boolean);

    // 方向命中：被选中的资本里有几家投了这个方向
    const dirHit = {};
    allDirs().forEach((d) => { dirHit[d] = cols.filter((f) => (f.dirs || []).includes(d)).map((f) => f.id); });
    const sharedDirs = Object.keys(dirHit).filter((d) => dirHit[d].length > 1);

    // 项目 -> 参与的资本
    const projHit = {};
    cols.forEach((f) => (f.picks || []).forEach((p) => { (projHit[p.n] = projHit[p.n] || []).push(f.id); }));
    const sharedProj = Object.keys(projHit).filter((n) => projHit[n].length > 1);

    // ── 每家资本一张卡片 ──
    const cards = cols.map((f) => {
      const dirs = (f.dirs || []).map((d) =>
        `<i class="${dirHit[d].length > 1 ? 'sh' : ''}"${dirHit[d].length > 1 ? ' title="与所选资本重合"' : ''}>${esc(d)}</i>`).join('');
      const picks = (f.picks || []);
      const items = picks.map((p) => {
        const co = (projHit[p.n] || []).filter((id) => id !== f.id);
        const coNames = co.map((id) => (funds.find((x) => x.id === id) || {}).name || id);
        const shared = co.length
          ? `<span class="shared" title="与 ${esc(coNames.join(' / '))} 共同投资">共同 · ${esc(coNames.join(' / '))}</span>`
          : '';
        return `<li class="${p.hi ? 'hi' : ''}">
          <span class="dot" aria-hidden="true"></span>
          <span class="pn">${esc(p.n)}${shared}</span>
          <span class="rd">${esc(p.round || '')}</span>
        </li>`;
      }).join('');
      const hiN = picks.filter((p) => p.hi).length;
      const stageTxt = ['', '最早', '早期', '中早期'][f.stage_rank] || '—';
      return `
      <article class="cap fm-shine">
        <div class="cap-hd">
          <div class="top">
            <div>
              <div class="nm" data-gofund="${esc(f.id)}" role="link" tabindex="0">${esc(f.name)}</div>
              <div class="en">${esc(f.en)}</div>
            </div>
            <button class="rm" data-cmp="${esc(f.id)}" title="移出对比" aria-label="移出对比${esc(f.name)}">✕</button>
          </div>
          <div class="meta">
            <span>阶段 <b>${esc(f.stage)}</b>（${esc(stageTxt)}）</span>
            <span>出手 <b>${picks.length}</b> 个项目 · 重点 <b>${hiN}</b></span>
          </div>
        </div>
        <div class="cap-body">
          <div class="cap-lbl">主投方向 <span>${(f.dirs || []).length} 个</span></div>
          <div class="cap-dirs">${dirs || '<i style="opacity:.5">—</i>'}</div>

          <div class="cap-lbl">投了谁 <span>${picks.length} 个项目</span></div>
          <ul class="inv">${items || '<li><span class="dot"></span><span class="pn" style="color:var(--fg3)">暂无公开代表案例</span><span class="rd"></span></li>'}</ul>
        </div>
      </article>`;
    }).join('');

    // ── 共同投资汇总 ──
    const sharedGroups = [];
    sharedGroups.push(`<div class="grp">
      <div class="k2">重合方向 · ${sharedDirs.length}</div>
      ${sharedDirs.length ? sharedDirs.map((d) =>
        `<div class="shared-row"><span class="t">${esc(d)}</span><span class="who">${dirHit[d].map((id) =>
          `<i>${esc((funds.find((x) => x.id === id) || {}).name || id)}</i>`).join('')}</span></div>`).join('')
        : '<div class="shared-row"><span class="t" style="color:var(--fg3);font-weight:400">这几家没有重合的主投方向</span></div>'}
    </div>`);
    sharedGroups.push(`<div class="grp">
      <div class="k2">共同投资的项目 · ${sharedProj.length}</div>
      ${sharedProj.length ? sharedProj.map((n) =>
        `<div class="shared-row"><span class="t">${esc(n)}</span><span class="who">${projHit[n].map((id) =>
          `<i>${esc((funds.find((x) => x.id === id) || {}).name || id)}</i>`).join('')}</span></div>`).join('')
        : '<div class="shared-row"><span class="t" style="color:var(--fg3);font-weight:400">这几家没有押中同一个项目</span></div>'}
    </div>`);

    $('#view').innerHTML = `${head}${pickerBar}
      <div class="wrap">
        <div class="sh" style="margin-top:34px"><i>02</i><h2>各自的投资清单</h2>
          <em>${cols.length} 家 · ${sharedDirs.length} 处方向重合 · ${sharedProj.length} 个共同项目</em></div>
        <div class="cards${cols.length === 1 ? ' n1' : ''}">${cards}</div>
        <p class="cmp-hint"><span class="k">共同 · …</span> 表示该项目也与所选资本共同投资；<span class="k">深色方向</span> 表示所选资本都在押。</p>

        <div class="sh" style="margin-top:52px"><i>03</i><h2>共同投资了什么</h2><em>Overlap</em></div>
        <div class="shared-box">${sharedGroups.join('')}</div>
      </div>`;
  }

  /* ══════════ 进入时间线 ══════════ */
  /** 项目清单：{ n, c, fundIds }，fundIds 为该项目的参与机构（用于按「机构方向」筛选）。 */
  function projectList() {
    const info = new Map(); // name -> Set(fundId)
    (state.data.funds || []).forEach((f) => (f.picks || []).forEach((p) => {
      if (!info.has(p.n)) info.set(p.n, new Set());
      info.get(p.n).add(f.id);
    }));
    return [...info.entries()].map(([n, s]) => ({ n, c: s.size, fundIds: [...s] }));
  }
  /** 某大类下的机构数量。 */
  function fundCountInCat(catKey) {
    if (catKey === 'all') return (state.data.funds || []).length;
    return (state.data.funds || []).filter((f) => (f.cats || []).includes(catKey)).length;
  }
  /** 项目是否被某方向的机构投过。 */
  function projInCat(proj, catKey) {
    if (catKey === 'all') return true;
    return proj.fundIds.some((id) => {
      const f = (state.data.funds || []).find((x) => x.id === id);
      return f && (f.cats || []).includes(catKey);
    });
  }
  /** 项目是否被「主投方向包含 dir」的机构投过（比大类更细）。 */
  function projInDir(proj, dir) {
    if (!dir) return true;
    return proj.fundIds.some((id) => {
      const f = (state.data.funds || []).find((x) => x.id === id);
      return f && (f.dirs || []).some((d) => d === dir || norm(d) === norm(dir));
    });
  }
  function fundInDir(f, dir) { return !dir || (f.dirs || []).some((d) => d === dir || norm(d) === norm(dir)); }

  /** 把某项目的所有出手，按「机构」聚合成一条通道：entryIdx 为最早进入轮次。 */
  function lanesByFund(events) {
    const map = new Map();
    events.forEach((e) => {
      if (!map.has(e.fundId)) {
        map.set(e.fundId, { fundId: e.fundId, fundName: e.fundName, fundEn: e.fundEn, picks: [], entryIdx: null, maxIdx: null });
      }
      const lane = map.get(e.fundId);
      lane.picks.push(e);
      if (e.idx != null) {
        lane.entryIdx = lane.entryIdx == null ? e.idx : Math.min(lane.entryIdx, e.idx);
        lane.maxIdx = lane.maxIdx == null ? e.idx : Math.max(lane.maxIdx, e.idx);
      }
    });
    const lanes = [...map.values()];
    lanes.sort((a, b) => {
      const ai = a.entryIdx == null ? 99 : a.entryIdx, bi = b.entryIdx == null ? 99 : b.entryIdx;
      return ai - bi || a.fundName.localeCompare(b.fundName, 'zh');
    });
    return lanes;
  }

  function renderTimeline() {
    const funds = state.data.funds || [];
    if (!funds.length) { $('#view').innerHTML = emptyBox('暂无机构数据', '数据文件里还没有配置机构。'); return; }

    const catKey = state.tlCat || 'all';
    const dir = state.tlDir || null;
    const allProjs = projectList();
    // 先按大类、再按具体方向（tlDir，若由方向标签下钻而来）筛选项目
    let projs = allProjs.filter((x) => projInCat(x, catKey) && projInDir(x, dir));
    projs.sort((a, b) => b.c - a.c || a.n.localeCompare(b.n, 'zh'));
    state.tlProject = projs.some((x) => x.n === state.tlProject) ? state.tlProject : (projs[0] ? projs[0].n : null);
    const cur = state.tlProject;

    // 赛道筛选条（数字＝该方向的机构数）
    const catChips = CATS.map((c) => {
      const on = catKey === c.k;
      return `<button class="cat-chip${on ? ' on' : ''}" data-tlcat="${c.k}" aria-pressed="${on}">${c.n}<span>${fundCountInCat(c.k)}</span></button>`;
    }).join('');
    // 面包屑：方向 → 项目（→ 轮次）
    const crumb = `<div class="tl-crumb">
        <span class="cstep">${catKey === 'all' ? '全部方向' : esc(catLabel(catKey))}</span>
        ${dir ? '<span class="csep">›</span><span class="cstep cur" title="具体方向筛选">' + esc(dir) + '</span>' : ''}
        ${cur ? '<span class="csep">›</span><span class="cstep cur">' + esc(cur) + '</span>' : ''}
        <span class="csep">›</span><span class="cstep muted">进入轮次</span>
        ${dir ? '<button class="crumb-x" data-tlcat="' + catKey + '" title="去掉方向筛选">× 去掉「' + esc(dir) + '」</button>' : ''}
      </div>`;

    const qn = norm(state.tlq || '');
    const visible = qn ? projs.filter((x) => norm(x.n).includes(qn)) : projs;
    const picker = visible.map((x) => {
      const on = x.n === cur;
      return `<button class="pick${on ? ' on' : ''}" data-tlp="${esc(x.n)}" aria-pressed="${on}"
          title="${x.c} 家资本投过">${on ? '<span class="mk">✓</span>' : ''}${esc(x.n)}${x.c > 1 ? `<span class="mk" style="opacity:${on ? 1 : .5}">${x.c}</span>` : ''}</button>`;
    }).join('') || '<span style="font-size:11px;color:var(--fg3)">没有匹配的项目</span>';

    const head = `
      <section class="head cmp">
        <div class="wrap">
          <div class="cmp-hd">
            <h1>进入时间线</h1>
            <p class="cmp-sub">横向是融资轮次：实心＝首次进入，虚线＝后续跟投／加注。</p>
          </div>
          <div class="cmp-stats">
            <div><b>${projs.length}</b><span>可选项目</span></div>
            <div><b>${cur ? (projs.find((x) => x.n === cur) || {}).c || 0 : 0}</b><span>当前项目资本数</span></div>
          </div>
        </div>
      </section>`;

    const pickerBar = `
      ${crumb}
      <div class="sh" style="margin-top:0"><i>01</i><h2>选择方向与项目</h2>
        <em>${projs.length} 个项目${dir ? '（' + esc(dir) + '）' : (catKey === 'all' ? '' : '（' + esc(catLabel(catKey)) + '）')} · 「${esc(cur || '—')}」${(projs.find((x) => x.n === cur) || {}).c || 0} 家资本</em></div>
      <div class="cat-row"><span class="lbl">方向</span>${catChips}</div>
      <div class="tl-search-wrap"><input id="tlq" class="tl-search" type="search" placeholder="搜索项目…" value="${esc(state.tlq || '')}" autocomplete="off"></div>
      <div class="cmp-pick"><span class="lbl">项目</span>${picker}</div>`;

    const evAll = cur ? projectEvents(cur, funds) : [];
    let lanes = lanesByFund(evAll);
    if (catKey !== 'all' || dir) {
      lanes = lanes.filter((l) => {
        const f = funds.find((x) => x.id === l.fundId);
        return f && (catKey === 'all' || (f.cats || []).includes(catKey)) && fundInDir(f, dir);
      });
    }
    if (!lanes.length) {
      $('#view').innerHTML = `${head}${pickerBar}
        <div class="wrap"><div class="emptybox" style="padding:80px 0"><h3>${cur ? '该方向下没有机构投过「' + esc(cur) + '」' : '没有可显示的项目'}</h3>
        <p>${catKey === 'all' ? '换个关键词试试。' : '换一个方向，或不限方向看全部机构。'}</p>
        <div class="acts">${catKey === 'all' ? '' : '<button class="pill solid lg" data-tlcat="all">看全部方向</button>'}</div></div></div>`;
      return;
    }

    // 站点范围：从最早进入到最晚进入/加注的轮次
    const allIdx = [];
    lanes.forEach((l) => l.picks.forEach((p) => { if (p.idx != null) allIdx.push(p.idx); }));
    const minI = allIdx.length ? Math.min(...allIdx) : 0;
    const maxI = allIdx.length ? Math.max(...allIdx) : ROUNDS.length - 1;
    const stOff = minI;
    const stations = ROUNDS.slice(minI, maxI + 1);

    const stationEls = stations.map((r, i) => {
      const pos = stOff + i;
      const busy = lanes.some((l) => l.picks.some((p) => p.idx === pos));
      const cls = ['stn', busy ? 'busy' : 'dim'].join(' ');
      return `<div class="${cls}"><div class="sl">${String(i + 1).padStart(2, '0')}</div><div class="sn">${esc(r.label)}</div></div>`;
    }).join('');

    // 每个机构一条 lane（按机构去重）
    const laneEls = lanes.map((l) => {
      const cells = stations.map((r, i) => {
        const pos = stOff + i;
        const here = l.picks.filter((p) => p.idx === pos).sort((a, b) => (b.follow ? 0 : 1) - (a.follow ? 0 : 1));
        if (!here.length) return `<div class="cell empty"></div>`;
        const isEnter = pos === l.entryIdx;
        const label = here.map((h) => h.round).join(' / ');
        return `<div class="cell ${isEnter ? 'enter' : 'follow'}" title="${esc(l.fundName)} · ${esc(label)}">
            <div class="bar">${esc(label)}</div></div>`;
      }).join('');
      return `<div class="lane">
        <div class="who" data-gofund="${esc(l.fundId)}" role="link" tabindex="0" title="查看 ${esc(l.fundName)}">${esc(l.fundName)}<i>${esc(l.fundEn || '')}</i></div>
        <div class="cells">${cells}</div>
      </div>`;
    }).join('');

    // 读数：以「每个机构的最早进入轮次」为准
    const dated = lanes.filter((l) => l.entryIdx != null);
    const fmt = (arr) => arr.length ? arr.map((l) => `${esc(l.fundName)}（${esc(l.picks.find((p) => p.idx === l.entryIdx)?.round || ROUNDS[l.entryIdx].label)}）`).join('、') : '—';
    const rows = [];
    if (dated.length) {
      const minE = Math.min(...dated.map((l) => l.entryIdx));
      const maxE = Math.max(...dated.map((l) => l.entryIdx));
      const firsts = dated.filter((l) => l.entryIdx === minE);
      const lasts = dated.filter((l) => l.entryIdx === maxE);
      rows.push(`<div class="row"><span class="t">最早进入</span><span class="d">${fmt(firsts)}</span></div>`);
      if (!(firsts.length === dated.length && minE === maxE)) {
        rows.push(`<div class="row"><span class="t">最晚进入</span><span class="d">${fmt(lasts)}</span></div>`);
      }
      const followers = dated.filter((l) => l.maxIdx != null && l.maxIdx > l.entryIdx);
      if (followers.length) {
        rows.push(`<div class="row"><span class="t">跨轮加注</span><span class="d">${followers.map((l) => esc(l.fundName)).join('、')}</span></div>`);
      }
      const gap = maxE - minE;
      rows.push(`<div class="row"><span class="t">入场间隔</span><span class="d"><b>${gap <= 0 ? '同一轮' : '相隔 ' + gap + ' 个轮次'}</b>　${esc(ROUNDS[minE].label)} → ${esc(ROUNDS[maxE].label)}</span></div>`);
    } else {
      rows.push('<div class="row"><span class="t" style="color:var(--fg3);font-weight:400">该项目的轮次信息不足，无法排出先后</span></div>');
    }

    $('#view').innerHTML = `${head}${pickerBar}
      <div class="wrap">
        <div class="sh" style="margin-top:30px"><i>02</i><h2>${esc(cur)} 的进入时间线</h2>
          <em>${lanes.length} 家资本 · 横轴为融资轮次</em></div>
        <div class="tl-cards">
          <div class="tlc fm-shine">
            <div class="tlc-hd">
              <span class="pn">${esc(cur)}</span>
              <span class="bd">${lanes.length} 家资本进场</span>
              <span class="tie">越靠左＝越早，越靠右＝越晚</span>
            </div>
            <div class="tl-track">
              <div class="tl-rail"></div>
              <div class="tl-stations">${stationEls}</div>
            </div>
            <div class="tl-lanes">${laneEls}</div>
            <div class="tl-legend">
              <span class="k"><span class="sw solid"></span>首次进入（标注当时轮次）</span>
              <span class="k"><span class="sw dash"></span>后续跟投 / 加注</span>
              <span class="k">点击左侧机构名可查看该机构清单</span>
            </div>
          </div>
        </div>

        <div class="sh" style="margin-top:44px"><i>03</i><h2>谁先谁后</h2><em>Round-up</em></div>
        <div class="tl-sum"><h4>${esc(cur)} · 进场读数</h4>${rows.join('')}</div>

        <p class="tl-note">说明：数据源按「融资轮次」披露，不含逐笔日期，故以轮次先后表达进入顺序，而非日历时间；同一机构多次出手、轮次递增即视为跟投/加注。</p>
      </div>`;
  }

  /* ══════════ 产业链 ══════════ */
  const LV = { '低': 1, '中低': 2, '中': 3, '中高': 4, '高': 5, '极高': 6 };
  function bars(b) {
    const n = LV[b] || 3;
    let h = '';
    for (let i = 0; i < 6; i++) h += `<i class="${i < n ? 'f' : ''}"></i>`;
    return `<span class="bars">${h}</span>`;
  }
  function curChain() {
    const chains = state.data.chains || [];
    return chains.find((c) => c.id === state.chainId) || chains[0];
  }

  function renderChain() {
    const chains = state.data.chains || [];
    if (!chains.length) { $('#view').innerHTML = emptyBox('暂无产业链数据', '数据文件里还没有配置链条。'); return; }
    if (!state.chainId || !chains.some((c) => c.id === state.chainId)) state.chainId = chains[0].id;

    const picks = chains.map((c) => `
    <button class="${c.id === state.chainId ? 'on' : ''}" data-cid="${esc(c.id)}" aria-pressed="${c.id === state.chainId}">${esc(c.target)}</button>`).join('');

    $('#view').innerHTML = `
    <section class="head cmp">
      <div class="wrap">
        <div class="cmp-hd">
          <h1>产业链溯源</h1>
          <p class="cmp-sub">从整机厂往上游找：每个环节的作用、壁垒、对口岗位与专业。</p>
        </div>
        <div class="cmp-stats">
          <div><b>${chains.length}</b><span>链条</span></div>
          <div><b>${chains.reduce((a, c) => a + (c.links || []).length, 0)}</b><span>环节</span></div>
        </div>
      </div>
    </section>

    <div class="wrap">
      <div class="sh" style="margin-top:0"><i>01</i><h2>选择目标公司</h2><em>Pick a target</em></div>
      <div class="chipline" id="chainChips">${picks}</div>

      <div class="sec" style="margin-top:34px" id="chainHead"></div>

      <div class="sec venture-table" tabindex="0" role="region" aria-label="产业链环节">
        <table class="tb chain-tb">
          <thead><tr><th>上游环节</th><th>作用</th><th>壁垒</th><th>对口岗位</th><th>专业</th></tr></thead>
          <tbody id="chainRows"></tbody>
        </table>
      </div>

      <div class="q3">
        <div><h4><i>Q1</i>客户集中度</h4><p>前三大客户占营收七成以上，它是配套车间；同时供五家头部，才是真环节。</p></div>
        <div><h4><i>Q2</i>标准件或定制件</h4><p>结构件、线束随时可换；芯片、算法、精密传动换一次要停机半年。</p></div>
        <div><h4><i>Q3</i>有没有往整机走</h4><p>只做零件的会长成隐形冠军；做方案、做整机的才有机会成为下一个大厂。</p></div>
      </div>
    </div>`;
    paintChainHead();
    paintChainRows();
  }

  function paintChainHead() {
    const cur = curChain();
    const host = $('#chainHead'); if (!host) return;
    host.innerHTML = `<div class="dh" style="align-items:baseline">
        <h2 style="font-size:22px">${esc(cur.target)}<em>${esc(cur.sector)}</em></h2>
      </div><p class="lede">${esc(cur.note)}</p>`;
  }

  function paintChainRows() {
    const cur = curChain();
    let links = (cur.links || []).slice();
    if (state.q) { const q = norm(state.q); links = links.filter((l) => norm(l.name + l.role + (l.jobs || []).join(' ') + l.majors).includes(q)); }
    const rows = links.map((l) => `
    <tr>
      <td class="nm">${esc(l.name)}</td>
      <td class="cut">${esc(l.role)}</td>
      <td>${bars(l.barrier)}<span class="mono dim" style="font-size:10.5px">${esc(l.barrier)}</span></td>
      <td class="cut">${(l.jobs || []).map(esc).join(' · ')}</td>
      <td class="mono dim">${esc(l.majors)}</td>
    </tr>`).join('');
    const host = $('#chainRows');
    if (host) host.innerHTML = rows || `<tr><td colspan="5" class="dim" style="height:60px">没有匹配的环节${state.q ? `（关键词：${esc(state.q)}）` : ''}</td></tr>`;
  }

  /* ══════════ 机构墙 / 空状态 ══════════ */
  function renderWall() {
    const funds = (state.data && state.data.funds) || [];
    const host = $('#wall'); if (!host) return;
    host.innerHTML = funds.map((f) => `
    <button data-gofund="${esc(f.id)}"><span class="cn">${esc(f.name)}</span><span class="en">${esc(f.en)}</span></button>`).join('');
  }

  function emptyBox(title, desc, acts) {
    return `<div class="wrap"><div class="emptybox">
    <h3>${esc(title)}</h3><p>${esc(desc)}</p>
    ${acts ? `<div class="acts">${acts}</div>` : ''}
  </div></div>`;
  }

  /* 轻量提示：复用页脚 .meta 区域下方临时插入，避免全局 toast 依赖 */
  let flashTimer = null;
  function flash(msg) {
    let el = document.getElementById('cmpFlash');
    if (!el) {
      el = document.createElement('div');
      el.id = 'cmpFlash';
      el.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);' +
        'background:var(--solid);color:var(--solid-fg);font-size:12px;padding:9px 16px;' +
        'border-radius:999px;z-index:60;box-shadow:0 6px 24px rgba(0,0,0,.18);opacity:0;' +
        'transition:opacity .18s;pointer-events:none';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    requestAnimationFrame(() => { el.style.opacity = '1'; });
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => { el.style.opacity = '0'; }, 1600);
  }

  /* ══════════ 调度 ══════════ */
  /** 渲染后统一挂动效：数字滚动 + 卡片依次进场。 */
  function afterRender() {
    const M = window.FinMotion;
    if (!M) return;
    // 关键数字：KPI 与涨幅数值
    document.querySelectorAll('#view .kpi b, #view .cap-kpis b, #view .mgrid b, #view .hv b').forEach((el) => {
      const raw = (el.textContent || '').trim();
      const num = Number(raw.replace(/[^\d.-]/g, ''));
      if (raw && isFinite(num) && M.digits) M.digits(el, num, { duration: 700 });
    });
    // 卡片/行依次进场
    document.querySelectorAll('#view .cap, #view .tlc, #view .wcard, #view .sbar .srow, #view .logic .lg').forEach((el) => {
      el.setAttribute('data-fm-reveal', '');
    });
    M.revealAfter(document.getElementById('view'));
  }

  function render() {
    if (!state.data) return;
    if (state.tab === 'capital') renderCapital();
    else if (state.tab === 'funding') renderFunding();
    else if (state.tab === 'matrix') renderMatrix();
    else if (state.tab === 'map') renderMap();
    else if (state.tab === 'funds') renderFunds();
    else if (state.tab === 'compare') renderCompare();
    else if (state.tab === 'timeline') renderTimeline();
    else renderChain();
    syncChrome();
    afterRender();
  }

  /* ══════════ 事件委托 ══════════ */
  document.addEventListener('click', (e) => {
    const tb = e.target.closest('[data-tab]');
    if (tb) { navigate(tb.dataset.tab); return; }

    // 加入/移出对比（列表、详情按钮、对比页 picker、表头 ✕ 共用）
    const cmpb = e.target.closest('[data-cmp]');
    if (cmpb) {
      e.stopPropagation();
      const r = toggleCompare(cmpb.dataset.cmp);
      if (r === 'full') { flash('最多同时对比 ' + CMP_MAX + ' 家'); return; }
      if (state.tab === 'compare') { renderCompare(); return; }
      if (state.tab === 'funds') { paintFundDetail(); syncChrome(); return; }
      // 其它页：同步所有 picker 按钮态
      document.querySelectorAll('[data-cmp]').forEach((b) => {
        const on = state.compare.includes(b.dataset.cmp);
        b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
        if (b.classList.contains('pick')) b.innerHTML = (on ? '<span class="mk">✓</span>' : '') + esc((state.data.funds.find((f) => f.id === b.dataset.cmp) || {}).name || '');
      });
      return;
    }

    // 产业地图：从赛道行跳到「资金推演」，选中该赛道看谁在投
    const gocap = e.target.closest('[data-gocap]');
    if (gocap) {
      state.capSector = gocap.dataset.gocap;
      if (state.tab === 'capital') renderCapital(); else navigate('capital');
      return;
    }

    // 赛道矩阵：点格子 / 列头 / 行头
    const mxcell = e.target.closest('[data-mxcell]');
    if (mxcell) {
      const [fid, sec] = mxcell.dataset.mxcell.split('|');
      state.mxFund = fid; state.mxSector = sec; renderMatrix(); return;
    }
    const mxcol = e.target.closest('[data-mxcol]');
    if (mxcol) { state.mxSector = mxcol.dataset.mxcol; renderMatrix(); return; }
    const mxrow = e.target.closest('[data-mxrow]');
    if (mxrow) { state.mxFund = mxrow.dataset.mxrow; renderMatrix(); return; }

    // 融资雷达：切换赛道
    const fdChip = e.target.closest('[data-fdsec]');
    if (fdChip) { state.fdSector = fdChip.dataset.fdsec; paintFundingChips(); paintFunding(); return; }

    // 融资雷达：手动刷新（抓取一轮）
    const fdRef = e.target.closest('#fdRefresh');
    if (fdRef) { refreshFunding(); return; }

    // 资金推演：选择赛道
    const capsec = e.target.closest('[data-capsec]');
    if (capsec) { state.capSector = capsec.dataset.capsec; renderCapital(); return; }

    // 时间线：切换方向（赛道）
    const tlcat = e.target.closest('[data-tlcat]');
    if (tlcat) {
      state.tlCat = tlcat.dataset.tlcat;
      state.tlDir = null; // 点赛道 = 去掉具体方向，回到大类
      state.tlProject = null;
      // 已在时间线：就地重绘；否则从别的页（如资金推演）跳转过去
      if (state.tab === 'timeline') renderTimeline();
      else navigate('timeline');
      return;
    }

    // 任意处：按方向钻取到时间线（机构详情的方向标签 / 按钮、产业地图的热搜赛道行）
    const godir = e.target.closest('[data-godir]');
    if (godir) {
      const dir = godir.dataset.godir;
      state.tlDir = dir || null;        // 具体方向（exact）
      state.tlCat = dirToCat(dir);      // 同时预选大类，便于用户切换
      state.tlq = '';                   // 不用方向名污染项目搜索
      state.tlProject = null;           // 自动落到该方向首个项目
      navigate('timeline');
      return;
    }

    // 机构详情/别处：直接打开某项目的时间线
    const goproj = e.target.closest('[data-goproj]');
    if (goproj) {
      state.tlProject = goproj.dataset.goproj;
      state.tlCat = 'all';
      state.tlDir = null;
      state.tlq = '';
      navigate('timeline');
      return;
    }

    // 时间线：切换项目
    const tlp = e.target.closest('[data-tlp]');
    if (tlp) { state.tlProject = tlp.dataset.tlp; renderTimeline(); return; }

    const star = e.target.closest('[data-star]');
    if (star) {
      const id = star.dataset.star;
      const wasOn = watch.includes(id);
      toggleWatch(id);
      // 局部刷新：只重画列表与详情，保留 hero 与滚动
      paintFundList(); paintFundDetail(); syncChrome();
      // 刚加入关注 -> 撒花反馈（不打扰；减少动效设置下自动跳过）
      if (!wasOn && window.FinMotion && window.FinMotion.burst) {
        const starEl = document.querySelector('[data-star="' + id + '"]');
        window.FinMotion.burst(starEl || document.body, { count: 14 });
      }
      return;
    }

    const cat = e.target.closest('[data-cat]');
    if (cat) {
      state.cat = cat.dataset.cat;
      const list = fundList();
      if (list.length && !list.some((f) => f.id === state.fundId)) state.fundId = list[0].id;
      // 更新分段按钮状态
      document.querySelectorAll('[data-cat]').forEach((b) => {
        const on = b.dataset.cat === state.cat;
        b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
      });
      paintFundList(); paintFundDetail();
      return;
    }

    const gof = e.target.closest('[data-gofund]');
    if (gof) { state.fundId = gof.dataset.gofund; navigate('funds'); return; }

    const fid = e.target.closest('[data-fid]');
    if (fid) {
      state.fundId = fid.dataset.fid;
      paintFundList(); paintFundDetail();
      return;
    }

    const cid = e.target.closest('[data-cid]');
    if (cid) {
      state.chainId = cid.dataset.cid;
      document.querySelectorAll('[data-cid]').forEach((b) => {
        const on = b.dataset.cid === state.chainId;
        b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
      });
      paintChainHead(); paintChainRows();
      return;
    }

    const act = e.target.closest('[data-action]');
    if (act) {
      const a = act.dataset.action;
      if (a === 'reset') { resetFilters(); return; }
      if (a === 'cmp-clear') { state.compare = []; saveCompare(); renderCompare(); return; }
      if (a === 'reload') { location.reload(); return; }
      if (a === 'home') { location.href = '/index.html'; return; }
    }

    const row = e.target.closest('tr[data-row]');
    if (row) {
      const i = Number(row.dataset.row);
      state.openRow = state.openRow === i ? -1 : i;
      const xp = document.querySelector('tr[data-x="' + i + '"]');
      const isOpen = state.openRow === i;
      row.classList.toggle('open', isOpen);
      row.setAttribute('aria-expanded', String(isOpen));
      if (xp) xp.classList.toggle('show', isOpen);
    }
  });

  /* 表单变化：融资雷达天数 */
  document.addEventListener('change', function (e) {
    if (e.target && e.target.id === 'fdDays') {
      state.fdDays = Number(e.target.value) || 14;
      loadFunding();
    }
  });

  /* 键盘：可聚焦元素上用 Enter / Space 触发点击 */
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return;
    const el = e.target.closest('tr[data-row], [role="button"], [role="link"], a[data-tab]');
    if (!el) return;
    e.preventDefault();
    el.click();
  });

  /* ══════════ 搜索 / 关注 / 重置 ══════════ */
  const wb = $('#watchBtn');
  if (wb) wb.addEventListener('click', () => {
    state.onlyWatch = !state.onlyWatch;
    if (state.onlyWatch && state.tab !== 'funds') { navigate('funds'); return; }
    render();
  });

  // 时间线项目搜索（防抖）
  let tlt = null;
  document.addEventListener('input', (e) => {
    if (!e.target || e.target.id !== 'tlq') return;
    const val = e.target.value;
    clearTimeout(tlt);
    tlt = setTimeout(() => {
      state.tlq = val.trim();
      // 只重绘，保留输入焦点与光标
      const pos = e.target.selectionStart;
      renderTimeline();
      const box = document.getElementById('tlq');
      if (box) { box.focus(); try { box.setSelectionRange(pos, pos); } catch (_) {} }
    }, 160);
  });

  let qt = null;
  const qi = $('#q');
  if (qi) qi.addEventListener('input', (e) => {
    clearTimeout(qt);
    const v = e.target.value.trim().toLowerCase();
    qt = setTimeout(() => { state.q = v; state.openRow = -1; render(); }, 150);
  });

  function resetFilters() {
    state.q = ''; state.cat = 'all'; state.onlyWatch = false;
    const q = $('#q'); if (q) q.value = '';
    render();
  }
  // 兼容旧的内联引用
  window.__resetQ = resetFilters;

  /* ══════════ 启动 ══════════ */
  function hydrate(data) {
    if (!data || !data.ok) return false;
    state.data = data;
    const note = $('#note'); if (note && data.source_note) note.textContent = data.source_note;
    renderWall();
    render();
    return true;
  }

  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin) return;
    const m = e.data; if (!m) return;
    if (m.type === 'venture:data') hydrate(m.data);
    if (m.type === 'venture:theme') applyTheme(m.theme);
  });

  function applyTheme(t) {
    document.documentElement.setAttribute('data-theme', t === 'dark' ? 'dark' : 'light');
  }

  async function boot() {
    try {
      const res = await fetch(API, { credentials: 'include' });
      if (res.status === 401) {
        $('#view').innerHTML = emptyBox('登录态没有带过来',
          '这个页面嵌在工作台里，请求缺少会话凭证。重新加载一次通常就好。',
          '<button class="pill solid lg" data-action="reload">重新加载</button>' +
          '<button class="pill lg" data-action="home">回到工作台</button>');
        return;
      }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      if (!data.ok) throw new Error(data.message || '接口异常');
      hydrate(data);
    } catch (err) {
      $('#view').innerHTML = emptyBox('数据加载失败', err.message,
        '<button class="pill solid lg" data-action="reload">重试</button>');
    }
  }

  /* 嵌入态 */
  if (window.self !== window.top) document.documentElement.classList.add('embedded');

  /* 初始化页签：hash 优先，其次默认 map；监听 hashchange 支持前进/后退与直接落地 */
  const initTab = tabFromHash();
  if (initTab) state.tab = initTab;
  state.compare = loadCompare();
  window.addEventListener('hashchange', () => {
    const t = tabFromHash();
    if (t && t !== state.tab) { state.tab = t; state.openRow = -1; render(); }
  });
  window.addEventListener('popstate', () => {
    const t = tabFromHash();
    if (t && t !== state.tab) { state.tab = t; state.openRow = -1; render(); }
  });

  const qTheme = new URLSearchParams(location.search).get('theme');
  if (qTheme === 'light' || qTheme === 'dark') applyTheme(qTheme);
  else { try { applyTheme(localStorage.getItem('finvue-theme') || 'light'); } catch (e) {} }

  syncChrome();
  boot();
})();
