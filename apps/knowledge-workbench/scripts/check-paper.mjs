import {screenRun} from "../lib/extraction/screen.ts";
import {critique} from "../lib/extraction/critic.ts";
import assert from "node:assert/strict";
import {extractWithDeepSeek} from "../lib/extraction/deepseek.ts";
import {canAdopt,validateRun,toKnowledgeDraft} from "../lib/extraction/engine.ts";
import {linkEvidence} from "../lib/extraction/incremental.ts";
import {PAPER_VERSION} from "../lib/extraction/paper.ts";
const doc={documentId:"abc",kind:"literature",title:"Test",pages:[{id:"p1",label:"PDF第1页",text:"洪水导致电网中断。临时围堰受损导致仓库进水。道路损毁不一定导致社区隔离。"}]};
const input={title:"test",materials:[doc]};
const c={route:"机制",ids:[1],cause:"洪水",effect:"电网中断",claim:"洪水可导致电网中断",key:"flood>damage>power",english:"Floods can disrupt power.",basis:"原文直述",boundary:"暴露于洪水的供电设备",reason:"原句明确给出了传导路径",conditions:[],relation:"触发"};
let calls=0;
const test=items=>extractWithDeepSeek(input,{apiKey:"stub",fetchImpl:async(_,o)=>{
 const system=JSON.parse(o.body).messages[0].content;
 calls++;
 return Response.json({choices:[{message:{content:JSON.stringify(system.includes("hits")?{hits:[]}:{items})}}]})
}});
const r=await test([c,c,{...c,ids:[2],route:"个案",claim:"仓库进水",effect:"进水"},{...c,ids:[3],claim:"道路损毁不一定导致社区隔离",cause:"道路损毁",effect:"社区隔离"},{...c,ids:[545]}]);
assert.equal(calls,2);assert.equal(r.candidates.length,3);assert.equal(r.candidates.filter(canAdopt).length,1);
assert.ok(r.warnings[0].includes(PAPER_VERSION));await validateRun(r);
const draft=toKnowledgeDraft(r,r.candidates[0],"S");assert.equal(draft.englishClaim,c.english);assert.equal(draft.knowledgeStage,"candidate");
linkEvidence(r,[{id:"other",data:draft}]);assert.ok(!canAdopt(r.candidates[0]));
const b=await test([{...c,conditions:[{id:51,zh:"伪造条件"}]}]);assert.equal(b.candidates.filter(canAdopt).length,0);
assert.equal((await test([])).candidates.length,0);
const mock=keep=>({model:"test",apiKey:"test",baseUrl:"https://example.invalid",fetchFn:async(_,o)=>{
 const data=JSON.parse(JSON.parse(o.body).messages[1].content);
 assert.ok(data.evidence.length);assert.ok(!JSON.stringify(data).includes(c.key));
 return Response.json({choices:[{message:{content:JSON.stringify({keep})}}]});
}});
const fresh=await test([c]),snapshot=JSON.stringify(fresh);
const checked=await critique(fresh,mock([{...c,refs:[1]},{...c,refs:[900]}]),true);
assert.equal(checked.candidates.length,1);assert.equal(checked.candidates[0].evidence.quote,"洪水导致电网中断。");
assert.notEqual(checked.id,fresh.id);assert.equal(JSON.stringify(fresh),snapshot);await validateRun(checked);
assert.equal((await critique(fresh,mock([]))).candidates.length,0);
const multi={title:"two",materials:[doc,{...doc,documentId:"other",sourceRecordId:"src2"}]};
const second=structuredClone(fresh.candidates[0]);second.id="second";second.documentId=second.evidence.documentId="other";
const combined=await critique({...fresh,input:multi,inputHash:await (await import("../lib/extraction/engine.ts")).inputDigest(multi),candidates:[fresh.candidates[0],second]},
 {...mock([]),fetchFn:async(_,o)=>Response.json({choices:[{message:{content:JSON.stringify(JSON.parse(o.body).messages[0].content.includes("groups")?{groups:[[0,1]]}:{keep:[{...c,refs:[1]}]})}}]})});
assert.equal(combined.candidates.length,1);assert.equal(combined.candidates[0].support[0].documentId,"other");
assert.equal(toKnowledgeDraft(combined,combined.candidates[0],"s1").evidence[1].sourceId,"src2");
combined.candidates[0].support[0].quote="伪造";await assert.rejects(()=>validateRun(combined));
const monitor=structuredClone(fresh);monitor.candidates[0].effect="观测信号缺失";assert.equal(screenRun(monitor).candidates.filter(canAdopt).length,0);
console.log("PASS paper routing, independent review, immutable history, full-text rescue, evidence dedup, language fields, negation and fail-closed checks");
