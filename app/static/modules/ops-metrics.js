// Calendar dates come from the server. UTC arithmetic avoids browser timezone shifts.
const OpsMetrics = (() => {
  const fields = ["sessions", "watch", "follow", "impressions", "commenters", "joins", "minutes"];
  const dateAt = (day, offset) => new Date(Date.parse(day) + offset * 86400000).toISOString().slice(0, 10);
  const ratio = (a,b) => a != null && b > 0 ? a / b * 100 : null;
  const delta = (a,b) => a == null || b == null ? null : a-b;
  function total(rows) {
    const out = {};
    for (const key of fields) {
      out[key] = !rows.length || rows.some(row => row[key] == null || !Number.isFinite(+row[key]))
        ? null : rows.reduce((sum,row) => sum + Number(row[key]), 0);
    }
    out.rate = ratio(out.follow, out.watch);
    out.entry = ratio(out.watch, out.impressions);
    out.interaction = ratio(out.commenters, out.watch);
    out.loyalty = ratio(out.joins,out.watch);
    out.retention = out.watch > 0 && out.minutes != null ? out.minutes / out.watch : null;
    return out;
  }
  function series(rows, day) {
    const weeks = [21,14,7,0].map(end => {
      const from = dateAt(day, -end-7);
      const to = dateAt(day, -end-1);
      return {from,to,...total(rows.filter(row => row.day >= from && row.day <= to))};
    });
    const current = weeks[3], prior = weeks[2];
    return {today:total(rows.filter(r => r.day === day)), weeks, current, prior,
      change:delta(current.rate,prior.rate)};
  }
  function report(rows, day) {
    const byName = new Map();
    for (const row of rows) {
      const name = row.account || "未命名";
      if (!byName.has(name)) byName.set(name,[]);
      byName.get(name).push(row);
    }
    const anchors = Array.from(byName, ([name,list]) => ({name,...series(list,day)}));
    anchors.sort((a,b) => (a.change ?? Infinity) - (b.change ?? Infinity) || b.current.watch - a.current.watch);
    const daily = Array.from({length:15}, (_,i)=>{
      const date=dateAt(day,i-14);
      return {date,...total(rows.filter(row=>row.day===date))};
    });
    return {...series(rows,day),anchors,day,daily};
  }
  // Only associate quotes within the same explicit clock minute in a single report.
  function highlights(rows, transcript) {
    const minute = text => String(text).match(/(?:^|[^\d:])([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?(?![\d:])/)?.slice(1).map(n=>n.padStart(2,"0")).join(":");
    const quotes = new Map();
    for (const line of transcript.split("\n")) {
      const key = minute(line);
      if (key && !quotes.has(key)) quotes.set(key,line.trim().slice(0,150));
    }
    const result = [];
    const value = r => String(r["在线人数"] ?? "").trim().replaceAll(",","");
    const keys = rows.map(row=>minute(row["时间"]));
    const ordered = keys.every((key,i)=>key && (!i || key >= keys[i-1]));
    for (let i=1;i<rows.length;i++) {
      const prev = value(rows[i-1]), now = value(rows[i]);
      if (!/^\d+$/.test(prev) || !/^\d+$/.test(now) || +now === +prev) continue;
      result.push({time:rows[i]["时间"] || "未标时间",online:+now,diff:now-prev,
        quote:ordered ? quotes.get(keys[i]) || "" : ""});
    }
    return result.sort((a,b)=>Math.abs(b.diff)-Math.abs(a.diff)).slice(0,5);
  }
  const dimensions = [
    ["entry","进房率","下场只调整封面或标题，和同档期对比进房率。"],
    ["rate","涨粉率","预告下场内容，明确关注理由，复核同档涨粉率。"],
    ["interaction","评论率","开场加入一个二选一问题，比较同档评论率。"],
    ["retention","人均停留","开场先给提纲，每段末尾预告下一段，比较人均停留。"],
    ["loyalty","加团率","说明粉丝团活动安排，比较同档加团率。"]
  ];
  function growth(anchor, peers) {
    return anchor.weeks.map((week,i)=>{
      const scores=dimensions.map(([field,label,practice])=>{
        const values=peers.map(p=>p.weeks[i]).filter(w=>w.watch>=100 && w[field]!=null).map(w=>w[field]);
        const v=week[field];
        const score=week.watch>=100 && v!=null && values.length>=3
          ? Math.round(100*(values.filter(x=>x<v).length+values.filter(x=>x===v).length/2)/values.length) : null;
        return {label,practice,score,value:v,count:values.length};
      });
      const total=scores.every(s=>s.score!=null) ? Math.round(scores.reduce((n,s)=>n+s.score,0)/scores.length) : null;
      return {week,scores,total};
    });
  }
  function flags(text) {
    return String(text).split(/[\n。！？]/).map(s=>s.trim()).filter(s=>s && /保本|稳赚|保证收益|百分百赚钱|必涨|翻倍承诺|包赚|零风险/.test(s)).slice(0,8);
  }
  return {report, highlights, delta, growth, flags};
})();
if (typeof module !== "undefined") module.exports = OpsMetrics;
