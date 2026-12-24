import test from "node:test";
import assert from "node:assert/strict";
import {extractKnowledge,validateRun,canAdopt,toKnowledgeDraft} from "./engine.ts";
import {extractWithDeepSeek} from "./deepseek.ts";
import {identify} from "../event-chain.ts";
import {indexCallable,retrieveLinks,bilingualIndex,matchesKnowledge,gloss} from "../bilingual.ts";
import {checkEvidence} from "../knowledge-workflow.ts";
const input=(...pages)=>({title:"synthetic",materials:[{documentId:"doc",title:"Test",kind:"literature",pages:pages.map((text,i)=>({id:String(i+1),label:"p"+(i+1),text}))}]});
const run=async(...texts)=>{const result=await extractKnowledge(input(...texts));await validateRun(result);return result};
const premise="If backup power fails, power outages may cause pumping station failure.";
test("英文原件、中文释义和条件字符定位独立",async()=>{
 const r=await run(premise),c=r.candidates[0],d=toKnowledgeDraft(r,c,"s");
 assert.equal(d.cause,"供电中断");assert.equal(d.englishCause,"power outages");
 assert.match(d.claim,/备用电源失效.*供电中断可能导致泵站故障/);
 assert.equal(d.englishClaim,c.claim);assert.equal(d.conditions[0].zh,"备用电源失效");
 assert.equal(d.evidence[0].quote,premise);
 assert.equal(premise.slice(d.conditions[0].evidence.start,d.conditions[0].evidence.end),d.conditions[0].text);
 d.conditions[0].evidence.start++;
 assert(checkEvidence(d).some(x=>x.includes("位置不一致")));
});
test("多条件阈值和混合逻辑",async()=>{
 const c=(await run("If water depth exceeds 0.5 m and backup power fails, flooding causes road closures.")).candidates[0];
 assert.equal(c.conditions.length,2);assert.match(c.zh.claim,/水深超过0.5 m且备用电源失效/);
 assert.equal(gloss("water depth exceeds 0.5 m"),"水深超过0.5 m");
 const x=(await run("If water levels rise and backup power fails or pumps fail, flooding causes road closures.")).candidates[0];
 assert(!canAdopt(x));
});
test("相邻页条件和章节边界",async()=>{
 const r=await run("Power outages cause pumping station failure.","This occurs only when backup power fails.");
 const c=r.candidates[0];assert.equal(c.attribution,"规则推断");assert.equal(c.conditions[0].kind,"必要条件");
 assert.equal(c.conditions[0].evidence.page,"p2");assert.equal(toKnowledgeDraft(r,c,"s").evidence.length,2);
 const b=await run("Power outages cause pumping station failure.","Discussion\nThis occurs only when backup power fails.");
 assert.equal(b.candidates.find(x=>x.cause==="Power outages").conditions.length,0);
});
test("同文异页反证保留位置，不并入独立文献",async()=>{
 const r=await run("Flooding causes road closures.","The study covers two scenarios.","Flooding does not cause road closures.");
 const c=r.candidates.find(x=>x.polarity==="肯定");
 assert.equal(c.counterEvidence.page,"p3");
 const d=toKnowledgeDraft(r,c,"s");
 assert(d.evidence.some(e=>e.stance==="待判断"&&e.page==="p3"));assert.equal(d.extraction.counterEvidence.page,"p3");
});
test("跨语言检索只返回同方向、可调用和已复核知识",async()=>{
 const r=await run("若备用电源失效，供电中断可能导致泵站故障。");
 const d={...toKnowledgeDraft(r,r.candidates[0],"s"),status:"可调用",scope:"仅测试",knowledgeStage:"curated",reviewer:"仅测试",review:"本人复核",reviewNote:"仅测试",reviewDate:"2026-01-01"};
 d.evidence[0].stance="支持";
 const entries=[d,{...d,knowledgeStage:"candidate"},{...d,status:"暂停"},{...d,knowledgeClass:"model_assumption"},{...d,attribution:"AI 推断"}].map((data,i)=>({type:"knowledge",id:String(i),version:2,data}));
 const index=indexCallable(entries);assert.equal(index.length,1);
 assert(matchesKnowledge(d,"power outages"));assert(!matchesKnowledge(d,"power outage is unlikely"));
 assert(bilingualIndex(d).terms.some(t=>t.id==="pump_failure"));
 const fromText=text=>identify({id:"abc",title:"test"},"",[{eventId:"abc",hash:"s",file:"a.txt",kind:"report",pages:[{label:"1",text}]}]).results.flatMap(x=>retrieveLinks(index,x));
 assert.equal(fromText("A power outage caused pumping station failure.")[0].id,"0");
 assert.equal(fromText("Pumping station failure was caused by a power outage.").length,1);
 for(const text of ["A power outage caused pumping station shutdown.","Pump failure caused power outages.","Power outages did not cause pump failure.","Power outages could cause pump failure.","Power outages caused road flooding."])assert.equal(fromText(text).length,0,text);
});
test("模型必须返回中文和可定位原文，缺失前提保留为证据不足",async()=>{
 const obj={documentId:"doc",pageId:"1",quote:premise,title:"供电中断与泵站失效",claim:"备用电源失效时，供电中断可能导致泵站失效。",cause:"供电中断",effect:"泵站失效",knowledgeClass:"conditional_rule",polarity:"肯定",conditions:[{kind:"适用条件",logic:"且",quote:premise,text:"backup power fails",zh:"备用电源失效",pageId:"1"}]};
 // The single-pass candidates protocol applies to event reports; papers use hits and items.
 const report=input(premise);report.materials[0].kind="event_report";
 const mock=async extra=>extractWithDeepSeek(report,{apiKey:"offline-test",fetchImpl:async()=>Response.json({choices:[{message:{content:JSON.stringify({candidates:[{...obj,...extra}]})}}]})});
 const c=(await mock({})).candidates[0];assert.equal(c.attribution,"AI 推断");assert.equal(c.conditions[0].zh,"备用电源失效");
 assert.equal((await mock({pageId:"9"})).candidates.length,0);assert.equal((await mock({claim:"English only."})).candidates.length,0);
 const x=(await mock({conditions:[{...obj.conditions[0],text:"invented"}]})).candidates[0];assert(!canAdopt(x));
 const paper=async extra=>extractWithDeepSeek(input(premise),{apiKey:"offline-test",fetchImpl:async(_,opts)=>{
  const row={...obj,ids:[1],conditions:[{id:1,zh:"备用电源失效",logic:"且"}],reason:"有原句",boundary:"备用电源失效时",basis:"原文直述",route:"机制",...extra};
  const payload=JSON.parse(opts.body).messages[0].content.includes("hits")?{hits:[]}:{items:[row]};
  return Response.json({choices:[{message:{content:JSON.stringify(payload)}}]});
 }});
 const p=(await paper({})).candidates[0];assert.equal(p.conditions[0].zh,"备用电源失效");assert.equal(p.evidence.quote,premise);
 assert.equal((await paper({ids:[9]})).candidates.length,0);assert.equal((await paper({claim:"English only."})).candidates.length,0);
 assert(!canAdopt((await paper({conditions:[{id:9,zh:"备用电源失效"}]})).candidates[0]));
});
