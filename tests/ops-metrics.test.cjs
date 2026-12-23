const test = require("node:test");
const assert = require("node:assert/strict");
const { report, highlights } = require("../app/static/modules/ops-metrics.js");
const day = "2026-01-03";
const row = (day, watch, follow, account="A") =>
  ({day,account,watch,follow,impressions:2*watch,commenters:10,sessions:1});

test("weighted rates, year boundary and incomplete day", () => {
  const data = report([
    row("2025-12-19",100,70),row("2025-12-20",100,10),
    row("2025-12-27",100,5),row("2026-01-02",300,3),row(day,100,88)
  ],day);
  assert.equal(data.today.rate,88);
  assert.equal(data.current.rate,2);
  assert.equal(data.current.entry,50);
  assert.equal(data.current.interaction,5);
  assert.equal(data.prior.rate,10);
  assert.equal(data.change,-8);
  assert.equal(data.current.sessions,2);
});

test("no records and zero denominators are not zero performance", () => {
  assert.equal(report([],day).change,null);
  const data = report([row(day,0,0), row("2026-01-01",100,0)],day);
  assert.equal(data.today.rate,null);
  assert.equal(data.today.entry,null);
  assert.equal(data.current.rate,0);
  assert.equal(data.change,null);
});

test("rank only comparable anchors first", () => {
  const data=report([row(day,10,5),row("2025-12-25",100,4,"B"),row("2026-01-01",100,2,"B")],day);
  assert.equal(data.anchors[0].name,"B");
  assert.equal(data.anchors[0].change,-2);
  assert.equal(data.anchors[1].change,null);
});

test("match only explicit minutes and skip missing samples", () => {
  const rows = ["1,000","800","—",500,550].map((n,i)=>({时间:"09:0"+i,在线人数:n}));
  const points = highlights(rows,"[09:01:17] A\n09:03:00 B");
  assert.deepEqual(points.map(p=>p.diff),[-200,50]);
  assert.equal(points[0].quote,"[09:01:17] A");
  assert.equal(points[1].quote,"");
  assert.equal(highlights(rows,"文字无时间")[0].quote,"");
});

test("radar requires three eligible peers and five valid indicators",()=>{
  const {growth,flags}=require("../app/static/modules/ops-metrics.js");
  const rows=["A","B","C"].map((n,i)=>({...row("2026-01-01",200,i,n),minutes:400,joins:1}));
  const peers=report(rows,day).anchors;
  assert.equal(growth(peers[0],peers.slice(0,2))[3].total,null);
  assert.ok(growth(peers[0],peers)[3].total>0);
  assert.deepEqual(flags("请关注。承诺稳赚！"),["承诺稳赚"]);
});

test("dashboard keeps two calendar weeks and today separate, with gaps", () => {
  const data=report([row("2025-12-20",10,1),row("2026-01-01",10,1),row("2026-01-01",90,1,"B"),row(day,0,0)],day);
  assert.equal(data.daily.length,15);
  assert.equal(data.daily[0].date,"2025-12-20");
  assert.equal(data.daily[7].date,"2025-12-27");
  assert.equal(data.daily[12].watch,100);
  assert.equal(data.daily[12].rate,2);
  assert.equal(data.daily[13].sessions,null);
  assert.equal(data.daily[14].watch,0);
  assert.equal(data.daily[14].rate,null);
  assert.equal(data.daily[14].date,day);
});
