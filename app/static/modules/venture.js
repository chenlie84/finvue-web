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
  const TABS = ['map', 'funds', 'compare', 'chain'];
  const CMP_MAX = 4;

  const state = {
    data: null, tab: 'map', cat: 'all', q: '',
    onlyWatch: false, fundId: null, chainId: null, openRow: -1,
    compare: []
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
    <section class="head">
      <div class="wrap head-grid">
        <div>
          <h1 class="big"><span>早期资金</span><span>流向哪里</span></h1>
          <p class="sub"><span>一线机构的出手名单，就是一份公开的行业预判报告。</span><span>看它们押什么，再顺着产业链找进去。</span></p>
          <div class="acts">
            <button class="pill solid lg" data-tab="funds">看机构名单</button>
            <button class="pill lg" data-tab="chain">找上游环节</button>
          </div>
        </div>
        <div class="head-c">
          <svg class="mark" viewBox="0 0 100 100" aria-hidden="true">
            <g class="st"><path d="M8 92 H25 V82 H42 V72 H59 V62 H76 V52 H93"/></g>
            <g class="fg"><path d="M7 23L9.8 8.9L8 9.6V13H6V8.3l5.05-2.15q.35-.15.738-.175t.737.1t.663.35T13.7 7l1 1.6q.65 1.05 1.763 1.725T19 11v2q-1.75 0-3.125-.725t-2.35-1.85L12.9 13.5l2.1 2V23h-2v-6.5l-2.1-1.6L9.1 23zm5.088-18.088Q11.5 4.325 11.5 3.5t.588-1.412T13.5 1.5t1.413.588T15.5 3.5t-.587 1.413T13.5 5.5t-1.412-.587" transform="translate(14.6 45.7) scale(1.58) rotate(-5 9.1 23)"/></g>
          </svg>
        </div>
        <div class="head-r">
          <span class="lb">Reading order</span>
          <p>机构先看方向</p>
          <p>你再看它的上游</p>
          <p>剩下的交给时间</p>
        </div>
      </div>
    </section>

    <div class="wrap">
      <div class="kpi">
        <div><b>${trends.length}</b><span>追踪赛道</span></div>
        <div><b>${(d.funds || []).length}</b><span>覆盖机构</span></div>
        <div><b>${top ? top.heat : 0}</b><span>最高热度</span></div>
        <div><b>${(d.chains || []).length}</b><span>产业链条</span></div>
      </div>

      <div class="sh"><i>01</i><h2>资金流向</h2><em>Funding momentum</em></div>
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
    <section class="head slim">
      <div class="wrap head-grid">
        <div>
          <h1 class="big"><span>谁在</span><span>下注</span></h1>
          <p class="sub">越靠前的机构（种子、天使）越接近「幼年体」。看它的出手名单，比看它的行业报告准。</p>
        </div>
        <div class="head-c">
          <svg class="mtx" viewBox="0 0 120 96" aria-hidden="true">
            ${[0, 1, 2, 3].map((r) => [0, 1, 2, 3].map((c) =>
              `<rect x="${c * 30}" y="${r * 26}" width="13" height="13" opacity="${(r + c) % 4 === 3 ? '.18' : '1'}"/>`).join('')).join('')}
          </svg>
        </div>
        <div class="head-r">
          <span class="lb">Selection</span>
          <p>${(state.data.funds || []).length} 家机构</p>
          <p>${CATS.length - 1} 类方向</p>
          <p>${watch.length} 家已关注</p>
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
    <div class="pi"><span class="pn${p.hi ? ' hi' : ''}">${esc(p.n)}</span><span class="rd">${esc(p.round || '')}</span></div>`).join('');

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
        </div>
        <p class="lede">${esc(f.style)}</p>

        <div class="sec">
          <h3>主投方向<span>Directions</span></h3>
          <div class="tags">${(f.dirs || []).map((x) => `<span>${esc(x)}</span>`).join('')}</div>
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
      <section class="head slim">
        <div class="wrap head-grid">
          <div>
            <h1 class="big"><span>谁投了</span><span>什么</span></h1>
            <p class="sub">一家资本一张清单：它投了哪些项目、在什么轮次进、哪些是和别家一起押的。竖着看，不用横着对表格。</p>
          </div>
          <div class="head-c">
            <svg class="mtx" viewBox="0 0 120 96" aria-hidden="true">
              ${[0, 1, 2, 3].map((r) => [0, 1, 2, 3].map((c) =>
                `<rect x="${c * 30}" y="${r * 26}" width="13" height="13" opacity="${(r + c) % 4 === 3 ? '.18' : '1'}"/>`).join('')).join('')}
            </svg>
          </div>
          <div class="head-r">
            <span class="lb">Who funded what</span>
            <p>每家一张投资清单</p>
            <p>点项目名看轮次</p>
            <p>共同投资单独标注</p>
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
      <article class="cap">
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
    <section class="head slim">
      <div class="wrap head-grid">
        <div>
          <h1 class="big"><span>从大厂</span><span>找到上游</span></h1>
          <p class="sub">再牛的公司都离不开供应商。先进上游积累三年，再跳进整机厂，比直接挤校招稳。</p>
        </div>
        <div class="head-c">
          <svg class="stp" viewBox="0 0 140 96" aria-hidden="true">
            <rect x="0" y="76" width="30" height="20"/><rect x="44" y="48" width="30" height="48"/>
            <rect x="88" y="18" width="30" height="78"/>
          </svg>
        </div>
        <div class="head-r">
          <span class="lb">Upstream</span>
          <p>${chains.length} 条链条</p>
          <p>${chains.reduce((a, c) => a + (c.links || []).length, 0)} 个环节</p>
          <p>按环节给岗位与专业</p>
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
  function render() {
    if (!state.data) return;
    if (state.tab === 'map') renderMap();
    else if (state.tab === 'funds') renderFunds();
    else if (state.tab === 'compare') renderCompare();
    else renderChain();
    syncChrome();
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

    const star = e.target.closest('[data-star]');
    if (star) {
      const id = star.dataset.star;
      toggleWatch(id);
      // 局部刷新：只重画列表与详情，保留 hero 与滚动
      paintFundList(); paintFundDetail(); syncChrome();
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
