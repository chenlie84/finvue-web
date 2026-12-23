// The overview uses the existing day aggregates. Never join across days without a sample.
const Desk = (() => {
  const $ = id => document.getElementById(id);
  const metrics = [["watch","观看人次"],["entry","进房率"],["follow","新增关注"],["rate","涨粉率"]];
  const isRate = key => key==="entry" || key==="rate";
  const format = (key,n) => n==null ? "—" : isRate(key) ? n.toFixed(2)+"%" : n.toLocaleString("zh-CN");
  const shortDate = d => d.date.slice(5).replace("-","/");
  let daily=[], active="watch";

  function clear(){
    daily=[];
    $("deskHeadline").hidden=true;
    $("deskHeadline").textContent="";
    for(const id of ["teamGraph","deskMetrics","teamRoster","briefEvidence"]){
      const node=$(id);
      if(id==="briefEvidence"){node.hidden=true;node.open=false;node.querySelector("p").textContent="";}
      else node.replaceChildren();
    }
    $("teamRoster").hidden=true;
    $("trendModes").hidden=true;
  }

  function line(values,lo,hi,kind){
    const segments=[];
    const dots=[];
    const gap=420/(values.length-1);
    let path=[];
    for(let i=0;i<=values.length;i++){
      const v=values[i];
      if(v==null){
        if(path.length>1){
          const first=path[0][0],d="M"+path.join(" L");
          if(kind==="recent") segments.push(`<path fill="url(#deskFade)" d="${d} V130 H${first} Z"/>`);
          segments.push(`<path d="${d}" fill="none" stroke="currentColor" stroke-width="${kind==="prior"?1.8:2.6}" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`);
        }
        path=[];
        continue;
      }
      const x=i*gap, y=130-125*(v-lo)/(hi-lo);
      path.push([x,y]);
      if(kind!=="mini" || (values[i-1]==null && values[i+1]==null)){
        dots.push(`<path d="M${x} ${y}h0" stroke="currentColor" stroke-width="${kind==="mini"?3:7}" stroke-linecap="round" stroke-dasharray="none" vector-effect="non-scaling-stroke"/>`);
      }
    }
    return `<g class="desk-${kind}">${segments.join("")}${dots.join("")}</g>`;
  }

  function cards(){
    const today=daily.at(-1), yesterday=daily.at(-2);
    $("deskMetrics").innerHTML=metrics.map(([key,label])=>{
      const series=daily.slice(-7).map(d=>d[key]);
      const valid=series.filter(v=>v!=null);
      const min=Math.min(...valid), max=Math.max(...valid);
      const spark=valid.length>1 ? `<svg viewBox="-10 -10 440 155" preserveAspectRatio="none" role="img" aria-label="近七日${label}趋势">${line(series,min===max?min-1:min,min===max?max+1:max,"mini")}</svg>` : "";
      return `<div class="desk-stat"><span>${label}</span><strong>${format(key,today[key])}</strong>
        <div>昨日 ${format(key,yesterday[key])}</div>${spark}</div>`;
    }).join("");
  }

  function trend(){
    const recent=daily.slice(7,14), prior=daily.slice(0,7);
    const a=recent.map(r=>r[active]), b=prior.map(r=>r[active]);
    const all=[...a,...b].filter(v=>v!=null);
    const host=$("teamGraph");
    $("trendModes").hidden=false;
    for(const btn of $("trendModes").children) btn.setAttribute("aria-pressed",String(btn.dataset.metric===active));
    if(!all.length){
      host.textContent="前 14 个完整自然日暂无有效数据";
      return;
    }
    const max=Math.max(...all), step=isRate(active) ? 0.25 : 1;
    const ceiling=Math.ceil(max/(4*step))*4*step || 4*step;
    const range=days=>shortDate(days[0])+" – "+shortDate(days.at(-1));
    const label=i=>shortDate(recent[i])+"  "+format(active,a[i])+"　·　"+shortDate(prior[i])+"  "+format(active,b[i]);
    host.innerHTML=`<div class="desk-legend"><span>近 7 日　${range(recent)}</span><span>前 7 日　${range(prior)}</span></div>
      <div class="desk-chart"><svg viewBox="0 0 420 130" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="deskFade" x1="0" x2="0" y1="0" y2="1"><stop stop-color="currentColor" stop-opacity=".22"/><stop offset="1" stop-color="currentColor" stop-opacity=".01"/></linearGradient></defs>
        ${line(b,0,ceiling,"prior")}${line(a,0,ceiling,"recent")}</svg>
        ${[0,1,2,3,4].map(i=>`<div class="desk-gridline" style="bottom:${i*125/5.2}%"><span>${format(active,ceiling*i/4)}</span></div>`).join("")}
        <div class="desk-locators">${recent.map((d,i)=>`<button type="button" aria-label="${label(i)}" data-day="${i}"><span>${shortDate(d)}</span></button>`).join("")}</div>
      </div><div class="desk-values" aria-live="polite"></div>`;
    const focus=i=>{
      host.querySelector(".desk-values").textContent=label(i);
      for(const button of host.querySelectorAll("button"))button.classList.toggle("picked",+button.dataset.day===i);
    };
    for(const button of host.querySelectorAll("button")){
      button.onfocus=button.onpointerenter=button.onclick=()=>focus(+button.dataset.day);
    }
    focus(a.findLastIndex(v=>v!=null)>=0?a.findLastIndex(v=>v!=null):b.findLastIndex(v=>v!=null));
  }

  $("trendModes").onclick=e=>{
    if(!daily.length || !e.target.dataset.metric)return;
    active=e.target.dataset.metric;
    trend();
  };

  function roster(report,choose){
    const host=$("teamRoster");
    const rows=report.anchors.map((a,i)=>({a,i})).filter(({a})=>a.current.sessions)
      .sort((x,y)=>y.a.current.watch-x.a.current.watch);
    host.hidden=!rows.length;
    if(host.hidden)return;
    host.innerHTML=`<div class="ops-head"><h3>主播表现</h3><span>近 7 个完整自然日 · 对比前 7 日</span></div>
       <div class="desk-member desk-label"><span>主播</span><span>场次</span><span>观看人次</span><span>新增关注</span><span>涨粉率</span><span>变化（百分点）</span></div>`;
    for(const {a,i} of rows.slice(0,5)){
      const node=document.createElement("button");
      node.className="desk-member";
      node.type="button";
      const change=a.change==null?null:Number(a.change.toFixed(2));
      const who=document.createElement("span");
      const avatar=document.createElement("b");
      avatar.textContent=Array.from(a.name)[0];
      avatar.setAttribute("aria-hidden","true");
      who.append(avatar,a.name);
      node.append(who);
      for(const key of ["sessions","watch","follow","rate"]){
        const cell=document.createElement("span");
        cell.textContent=format(key,a.current[key]);
        node.append(cell);
      }
      const diff=document.createElement("span");
      diff.className=change>0?"ops-up":change<0?"ops-down":"";
      diff.textContent=change==null?"—":(change>0?"↑ ":change<0?"↓ ":"")+Math.abs(change).toFixed(2);
      node.append(diff);
      node.onclick=()=>choose(i);
      host.append(node);
    }
    if(rows.length>5)host.querySelector(".ops-head span").textContent+=" · 按观看人次取前 5";
  }

  function render(report,choose){
    daily=report.daily;
    cards();
    trend();
    roster(report,choose);
    const headline=$("deskHeadline");
    headline.hidden=report.change==null;
    if(!headline.hidden){
      const change=Number(report.change.toFixed(2));
      headline.textContent="近 7 日涨粉率"+(change===0 ? "持平" : (change>0 ? "上升" : "下降")+Math.abs(change).toFixed(2)+" 个百分点");
    }
    const calculation=w=>w.from+" 至 "+w.to+"，"+format("follow",w.follow)+" 新增关注 ÷ "+format("watch",w.watch)+" 观看人次，涨粉率 "+format("rate",w.rate)+"。";
    $("briefEvidence").hidden=false;
    $("briefEvidence").querySelector("p").textContent=[report.current,report.prior].map(w=>w.sessions?calculation(w):w.from+" 至 "+w.to+" 无记录。").join(" ");
  }
  return {clear,render};
})();
