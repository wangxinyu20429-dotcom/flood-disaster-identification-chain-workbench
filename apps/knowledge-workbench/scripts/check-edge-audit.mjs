import assert from "node:assert/strict";
import {auditRun,onGraph,reviewDraft} from "../lib/edge-audit.ts";
import {pointProfile} from "../lib/event-geo.ts";
import {spatialContext,validProfile,pairOf} from "../lib/spatial.ts";
import {buildNetworks,reviewedRecords} from "../lib/process-network.ts";
import {peerReview} from "../lib/extraction/edge-review.ts";
import {indexCallable,retrieveLinks} from "../lib/bilingual.ts";
const eventId="case-demo",file="现场通报.pdf",page="PDF第2页";
function point(name,x,aliases=[]){
 return {type:"Feature",properties:{name,aliases},geometry:{type:"Point",coordinates:[x,32.98765]}};
}
const geo=JSON.stringify({type:"FeatureCollection",eventId,features:[point("甲镇",118.12345,["甲乡"]),point("乙镇",118.22345)]});
const profile=await pointProfile(eventId,geo);
assert.ok(validProfile(profile,eventId)&&!validProfile(profile,"other"));
assert.ok(pairOf(profile,"P1","P2").meters>9000);
assert.match(spatialContext(profile,eventId,"甲乡"),/实际命中 1 个位置。未发现同名歧义/);
assert.match(spatialContext(profile,eventId,"甲乡"),/同一地点别名 甲乡/);
assert.ok(!spatialContext(profile,eventId,"甲乡、乙镇").includes("118.12345"));
await assert.rejects(()=>pointProfile("other",geo));
await assert.rejects(()=>pointProfile(eventId,geo.replace("118.12345","999")));
const link=(from,to,source=0,cue="导致")=>({kind:"link",from,to,source,page,cue,quote:from+cue+to+"。",time:"",id:String(source)});
const a=link("甲镇暴雨","甲镇道路积水"),b=link("甲乡道路积水","公交停运",1);
const docsFor=fs=>fs.map((f,i)=>({file,sourceId:"doc"+i,hash:"digest"+i,title:"通报",eventId,multi:false,kind:"report",pages:[{label:page,text:f.quote}]}));
const run=(fs,docs)=>({eventId,id:"run",inputs:docs,results:fs,engine:"deepseek/test",warnings:[]});
const mock=async rows=>rows.map(x=>({id:x.id,decision:"因果支持",reason:"明确作用",anchor:x.evidence}));
const audit=(fs,docs=docsFor(fs),rules=[],pass=mock)=>auditRun(run(fs,docs),docs,rules,7,profile,pass);
const good=await audit([a,b]);
assert.equal(good.relations.filter(onGraph).length,2,JSON.stringify(good.relations));
assert.equal(buildNetworks(reviewedRecords(good))[0].nodes.length,3);
const current={objects:[{id:"keep"}],links:[],events:[],reviewedNetwork:{runId:"old"}};
const next=reviewDraft(current,{reviewedNetwork:good,id:"run",eventId},7,eventId);
assert.equal(current.reviewedNetwork.runId,"old");assert.equal(next.objects.length,1);
assert.throws(()=>reviewDraft(current,{reviewedNetwork:good,id:"run",eventId},8,eventId));
const dup=await audit([a,a],docsFor([a]));
assert.equal(dup.relations.filter(onGraph).length,1);
const repeat=await audit([a,{...a,source:1}]);
assert.equal(repeat.relations[0].refs.length,2);
const direct=async(...args)=>(await audit(...args)).relations.filter(onGraph).length;
assert.equal(await direct([a],docsFor([b])),0);
assert.equal(await direct([a],docsFor([a,{quote:"甲镇暴雨并未导致甲镇道路积水。"}])),0);
assert.equal(await direct([a],docsFor([{quote:"模拟情景下"+a.quote}])),0);
assert.equal(await direct([link("甲镇暴雨","乙镇积水")]),0);
assert.equal(await direct([link("甲镇暴雨","地铁停运",0,"随后")]),0);
assert.equal(await direct([a],undefined,[],async()=>{throw Error("no response")} ),0);
assert.equal(await direct([a],undefined,[],async()=>[]),0);
assert.equal(await direct([{...a,kind:"check"}]),0);
const side=text=>({labels:[text],ids:[]});
const rule={id:"rule",version:2,up:side(a.from),down:side(a.to),data:{conditions:[{kind:"必要条件",text:"排水失效"}]}};
assert.equal(await direct([a],undefined,[rule]),0);
rule.data.conditions=[{kind:"例外条件",text:"甲镇暴雨"}];
assert.equal(await direct([a],undefined,[rule]),0);
// Scoped AI guidance reaches the second pass without a literal match on a whole scope paragraph.
const aiLink=link("甲镇停电","工厂停产");
const advisory={...rule,up:side(aiLink.from),down:side(aiLink.to),data:{
 knowledgeStage:"ai_reviewed",review:"AI 代审",title:"停电影响生产",claim:"可能导致停产",scope:"核查备用系统",
 conditions:[{kind:"适用条件",text:"test quote",zh:"生产依赖供电"}]}};
let sawHint=false;
const guided=await audit([aiLink],undefined,[advisory],async rows=>{
 sawHint=rows[0].ruleStatus.includes("AI 代审")&&rows[0].ruleStatus.includes("生产依赖供电")&&
 rows[0].ruleStatus.includes("核查备用系统")&&!rows[0].ruleStatus.includes("test quote");
 return mock(rows);
});
assert(sawHint);assert.match(guided.relations[0].rules[0],/AI 代审/);
const power=link("甲镇变电站故障","甲镇学校失电");
const proxy={...rule,data:{knowledgeClass:"model_assumption",title:"学校供电依赖",cause:"学校供电",effect:"学校失电",claim:"以最近变电站代表学校电源",scope:"仅作近似",conditions:[{kind:"适用条件",text:"供电关系待核"}]}};
const news={...rule,id:"media",data:{...proxy.data,knowledgeClass:"quality_limit",title:"新闻报道偏差",cause:"新闻样本",effect:"样本偏差",claim:"未报道不等于未发生"}};
const reports=docsFor([power]).map(d=>({...d,sourceType:"新闻"}));
for(const guidanceCheck of [undefined,"仅有假设","命中例外","条件不明","事件原文独立支持"]){
 const graph=await audit([power],reports,[proxy,news],async batch=>{
  assert.deepEqual(batch[0].guidance.map(g=>g.role).sort(),["可信度提示","模型假设"].sort());
  return (await mock(batch)).map(v=>({...v,guidanceCheck}));
 });
 assert.equal(onGraph(graph.relations[0]),guidanceCheck==="事件原文独立支持");
}
assert.equal(await direct([link("甲镇学校","变电站",0,"距离最近的")],undefined,[proxy]),0);
assert.equal(await direct([aiLink],undefined,[advisory],async()=>[]),0);
advisory.data.conditions[0].kind="必要条件";
assert.equal(await direct([aiLink],undefined,[advisory]),0);
const rows=[{id:1,evidence:a.quote,other:[]}];
const vote={id:1,decision:"因果支持",reason:"依据",anchor:a.quote};
const call=reviews=>peerReview("测试",rows,{apiKey:"test",fetchImpl:async()=>Response.json({choices:[{message:{content:JSON.stringify({reviews})}}]})});
assert.equal((await call([vote])).reviews.length,1);
assert.equal((await call([vote,vote])).reviews.length,0);
assert.equal((await call([{...vote,anchor:"凭空补充"}])).reviews.length,0);
console.log("PASS - generic GeoJSON, joins, provenance, independent review, knowledge, contradiction, version guard");
