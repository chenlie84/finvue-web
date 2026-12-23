const Insights = (() => {
  const panel=document.getElementById("insightView");
  let controller, chart;
  const titles={history:"历史查询",growth:"主播能力雷达",topics:"智能选题",reports:"运营报告"};
  function close(){
    controller?.abort();
    chart?.dispose();
    chart=null;
    panel.replaceChildren();
    panel.hidden=true;
  }
  window.addEventListener("resize",()=>chart?.resize());
  function node(parent,tag,text,cls=""){
    const el=document.createElement(tag);
    el.textContent=text;
    el.className=cls;
    parent.append(el);
    return el;
  }
  function button(parent,label,fn){
    const el=node(parent,"button",label,"ops-btn");
    el.type="button";
    el.onclick=fn;
    return el;
  }
  async function open(view,ctx){
    close();
    controller=new AbortController();
    const {signal}=controller;
    const {report,selected,can,topics,request,ask,vendor,download}=ctx;
    panel.hidden=false;
    const header=node(panel,"div","","ops-head");
    node(header,"h3",titles[view]);
    button(header,"关闭",close);
    const controls=node(panel,"div","","ops-actions");
    const box=node(panel,"div","");
    const pick=node(controls,"select","","ops-picker");
    pick.setAttribute("aria-label","分析对象");
    if(view!=="growth") pick.add(new Option("全部主播","-1"));
    report?.anchors.forEach((a,i)=>pick.add(new Option(a.name,i)));
    if(selected>=0) pick.value=selected;
    if(view==="reports") pick.remove();
    let sequence=0;
    async function draw(option,id){
      await vendor("echarts");
      if(signal.aborted || id!==sequence) return;
      chart=window.echarts.init(node(box,"div","","ops-plot"));
      chart.setOption({textStyle:{color:"#888"},tooltip:{renderMode:"richText"},...option});
    }
    let question;
    if(view==="history"){
      question=node(controls,"input","","ops-picker");
      question.value="近30天涨粉率";
      question.setAttribute("aria-label","时间范围和指标");
      question.onkeydown=e=>{if(e.key==="Enter") render();};
      button(controls,"查询",render);
      for(const sample of ["上月观看人数","上周涨粉率排名","本月人均停留"]){
        button(controls,sample,()=>{question.value=sample;if(sample.includes("排名"))pick.value="-1";render();});
      }
    }
    async function render(){
      const id=++sequence;
      chart?.dispose();
      chart=null;
      box.textContent="正在读取…";
      const anchor=report?.anchors[+pick.value];
      try{
        if(view==="history"){
          const params=new URLSearchParams({question:question.value,account:anchor?.name||""});
          const res=await apiFetch("/api/operation/history-query?"+params,{signal});
          const data=await res.json();
          if(id!==sequence || signal.aborted)return;
          if(!res.ok) throw Error(data.error||"查询失败");
          box.textContent="";
          node(box,"p",`${data.account||"全部主播"} · ${data.start} 至 ${data.end} · ${data.metric}（${data.unit}） · ${data.ranking?"前 30 名":"仅列有记录日期"}`);
          if(!data.points.length)return node(box,"p","该时段暂无记录");
          const detail=node(box,"details","");
          node(detail,"summary","查看数据与场次");
          const lines=data.points.map(p=>p.label+" · "+(p.value??"—")+data.unit+" · "+p.sessions+" 场");
          lines.forEach(line=>node(detail,"div",line,"ops-row"));
          button(box,"导出明细",()=>download(lines.join("\n"),data.metric+".txt"));
          if(can("ai-chat"))button(box,"交给助手分析",()=>ask("分析"+data.metric+"，说明样本局限。"+(anchor?.name||"团队")+"\n"+lines.join("\n")));
          await draw({grid:{left:50,right:24,bottom:60},xAxis:{type:"category",data:data.points.map(p=>p.label),axisLabel:{rotate:30}},yAxis:{type:"value"},series:[{type:data.ranking?"bar":"line",data:data.points.map(p=>p.value),color:"#458c84"}]},id);
        }else if(view==="growth"){
          box.textContent="";
          if(!anchor)return node(box,"p","近四周暂无主播记录");
          const weeks=OpsMetrics.growth(anchor,report.anchors);
          const {scores,total}=weeks[3];
          node(box,"p","近 7 日综合分 "+(total??"—")+" · 每项按同期主播百分位计分，五项等权。单周观看至少 100 人次，至少 3 位有效主播。");
          scores.forEach(s=>node(box,"div",s.label+" · "+(s.value==null?"—":s.value.toFixed(2)+(s.label==="人均停留"?" 分钟":"%"))+" · "+(s.score??"—")+" 分 · "+s.count+" 位样本","ops-row"));
          node(box,"p","四周综合分（从早到晚） "+weeks.map(w=>w.total??"—").join(" → "));
          if(total==null)return node(box,"p","样本不足，暂不绘制雷达或推荐训练。");
          const weak=[...scores].sort((a,b)=>a.score-b.score)[0];
          node(box,"p","本周训练 · "+weak.practice);
          if(can("sop"))button(box,"打开培训 SOP",()=>{close();showSec("sop",null);});
          if(can("ai-chat"))button(box,"生成训练计划",()=>ask(anchor.name+"本周运营百分位分数如下，请针对短板制定一周练习并给出验收标准。"+scores.map(s=>s.label+s.score).join("、")));
          await draw({radar:{radius:"58%",indicator:scores.map(s=>({name:s.label,max:100})),axisName:{color:"#888"}},series:[{type:"radar",data:weeks.filter(w=>w.total!=null).map(w=>({name:w.week.to,value:w.scores.map(s=>s.score)}))}]},id);
        }else if(view==="reports"){
          const data=await request("/api/operation/digests",signal);
          box.textContent="";
          node(box,"p","北京时间 09:00 后生成昨日及上个完整周报告。两期均至少 100 观看且涨粉率下降至少 0.5 个百分点时提醒。");
          for(const k of ["daily","weekly"]){
            const d=data[k];
            node(box,"h4",k==="daily"?"昨日复盘":"上周复盘");
            if(!d){node(box,"p","暂无报告，等待数据导入或下一次生成。");continue;}
            node(box,"p",d.start+" — "+d.end+" · "+d.alerts+" 条提醒 · "+({sent:"飞书已发送",pending:"飞书待确认",unconfirmed:"飞书未确认"}[data[k+"Delivery"]]||"站内查看"));
            d.items.forEach(a=>node(box,"div",a.name+" · "+a.sessions+" 场 · "+a.watch+" 观看 · 涨粉率 "+(a.rate??"—")+"% · 变化 "+(a.change??"—")+" 个百分点","ops-row"+(a.alert?" ops-down":"")));
          }
        }else if(view==="topics" && can("hotspot")){
          const data=await request("/api/venture/overview",signal);
          if(id!==sequence)return;
          box.textContent="";
          const links=data.chains.flatMap(c=>c.links.map(l=>[c.target,l.name,l.role].join(" · ")));
          node(box,"p","按热点标题匹配产业链关键词。资料版本 "+data.updated+"，开播前请核实原始来源。");
          if(!topics.length)node(box,"p","暂无热点，请稍后刷新。");
          const rows=topics.map(t=>{
            const words=t.title.match(/机器人|半导体|芯片|算力|光模块|智能驾驶|电池|服务器|消费电子|大模型|AI|新能源|光伏|存储|汽车|无人机|航天|医药/gi)||[];
            return {t,links:links.filter(l=>words.some(w=>l.includes(w))).slice(0,3)};
          }).sort((a,b)=>b.links.length-a.links.length);
          for(const row of rows){
            const item=node(box,"article","");
            node(item,"h4",row.t.title);
            node(item,"p",row.t.platform+" · "+(row.links.join(" / ")||"未匹配产业链，需补充资料"));
            if(can("live"))button(item,"带入直播",()=>{qHot(row.t.title);showSec("live",null);});
            if(can("ai-chat"))button(item,"策划大纲",()=>ask("请结合随附的"+(anchor?.name||"团队")+"近四周表现，建议合适的互动节奏。就以下热点写直播大纲，列出产业链待核实问题。"+row.t.title+" "+row.links.join("、")+" 数据："+JSON.stringify((anchor||report).weeks)));
          }
        }
      }catch(e){if(!signal.aborted && id===sequence)node(box,"p",e.message);}
    }
    pick.onchange=render;
    render();
  }
  function risks(){
    const panel=document.getElementById("opsRisk");
    panel.replaceChildren();
    if(getSelectedReportType()!=="anchorEvaluation")return;
    const text=mergeTextInputs(state.fileData.ts,els.tsText.value);
    const flags=OpsMetrics.flags(text);
    if(!flags.length)return;
    const details=node(panel,"details","","ops-box");
    node(details,"summary","需人工复核的表述 · "+flags.length+" 处（关键词初筛）");
    flags.forEach(line=>node(details,"p",line.slice(0,300)));
  }
  document.getElementById("tsText").addEventListener("input",risks);
  return {open,close,risks};
})();
