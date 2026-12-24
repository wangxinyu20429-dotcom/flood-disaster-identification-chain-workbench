import assert from "node:assert/strict";
import {identifyEventChunkWithDeepSeek,followCollective} from "../lib/extraction/event-chain-deepseek.ts";
import {buildNetworks,networkRecords,reviewedRecords} from "../lib/process-network.ts";
import {caseDraft} from "../lib/event-chain.ts";
import {EVENT_POLICY} from "../lib/event-quality.ts";
const e={id:"demo",title:"合成事件",country:"",date:"",local:false,summary:""};
const quotes=[
 "山洪和泥石流共同导致桥梁损毁、道路中断。",
 "暴雨引发山洪和滑坡。",
 "路基堵塞、河床淤高造成壅水。",
 "道路中断未导致医院停诊。",
 "山洪导致堤防受损。",
 "河水上涨导致东桥封闭，交通拥堵造成救援延迟。",
 "洪水与冲刷分别导致甲桥受损、乙桥受损。",
 "降雨导致道路中断。",
 "洪水造成道路断行。",
 "High flows and debris jointly caused bridge damage and road closures.",
 "降雨引发滑坡。",
 "甲河洪水导致桥梁受损。"
];
const item=(i,inputs,outputs,cue)=>({kind:"link",inputs,outputs,cue,logic:"joint",quote:quotes[i],pageId:String(i)});
const findings=[
 item(0,["山洪","泥石流"],["桥梁损毁","道路中断"],"导致"),
 item(1,["暴雨"],["山洪","滑坡"],"引发"),
 item(2,["路基堵塞","河床淤高"],["壅水"],"造成"),
 item(3,["道路中断"],["医院停诊"],"导致"),
 item(4,["山洪"],["堤防受损","公路受损"],"导致"),
 item(5,["河水上涨"],["东桥封闭","救援延迟"],"导致"),
 item(6,["洪水","冲刷"],["甲桥受损","乙桥受损"],"导致"),
 item(7,["道路中断"],["降雨"],"导致"),
 item(8,["洪水"],["道路断行"],"造成"),
 item(9,["High flows","debris"],["bridge damage","road closures"],"caused"),
 item(10,["降雨","降雨"],["滑坡"],"引发"),
 item(11,["甲河洪水"],["桥梁受损"],"导致")
];
const doc={sourceId:"src",eventId:e.id,hash:"synthetic",title:"测试",kind:"report",file:"demo.txt",warnings:[],multi:false,pages:quotes.map((q,i)=>({id:String(i),label:"页"+i,text:(i===8?"没有证据表明":"")+q}))};
const fake=async(_,init)=>{
 const request=JSON.parse(init.body),pages=JSON.parse(request.messages[1].content).pages;
 assert.match(request.messages[0].content,/inputs/);
 return Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify({findings:findings.filter(f=>pages.some(p=>p.pageId===f.pageId))})}}]});
};
const batch=await identifyEventChunkWithDeepSeek(e,"",[doc],{apiKey:"test",fetchImpl:fake});
const run={id:"run",eventId:e.id,engine:"deepseek/test",date:"now",policy:EVENT_POLICY,inputs:[doc],results:batch.findings};
assert.deepEqual(run.results.filter(f=>f.kind==="link").map(f=>f.page),["页0","页1","页2","页9","页11"]);
assert.equal(run.results[2].process.logic,"unknown");
const fan=batch.findings[1];
const continuation=tail=>followCollective({...fan,quote:fan.quote.slice(0,-1)},fan.quote.slice(0,-1)+tail);
assert.deepEqual(continuation("等灾害并发，造成房屋受损和道路中断。").process.outputs,["房屋受损","道路中断"]);
assert.equal(continuation("。次日造成房屋受损和道路中断。"),undefined);
assert.equal(continuation("等灾害并发，可能造成房屋受损和道路中断。"),undefined);
assert.equal(continuation("等灾害并发，造成供水和道路中断。"),undefined);
const records=networkRecords(undefined,run),groups=buildNetworks(records);
assert.equal(groups.filter(g=>g.directMany).length,2);
const g=groups.find(g=>g.records.some(r=>r.index===1));
assert(g.merge&&g.fork);
assert.equal(g.arcs.length,6);
assert.equal(g.nodes.filter(n=>n.category===4).length,1);
const d=caseDraft(e,undefined,run,run.results.map(f=>f.id));
assert.equal(d.links.length,5);
assert.equal(d.objects.length,0);
assert.equal(buildNetworks(networkRecords(d)).length,groups.length);
assert.throws(()=>caseDraft(e,d,run,run.results.map(f=>f.id)),/未增加/);
const old={links:[{from:"a",to:"b",type:"原记录",quote:"甲"},{from:"a",to:"c",type:"原记录",quote:"乙"},{from:"b",to:"a",type:"原记录",quote:"丙"}],objects:[],events:[]};
const before=structuredClone(old),graph=buildNetworks(networkRecords(old));
assert.equal(graph[0].arcs.length,3);
assert.deepEqual(old,before);
assert.equal(buildNetworks([]).length,0);
console.log("PASS: grouped claims, grounded spans, context, English, cycles, no synthetic pairs, reversible preview and archival");

// A shared event context may group episodes without becoming causal evidence.
const fixture=reviewedRecords({sources:{1:{file:"test"}},relations:
 Array.from({length:16},(_,i)=>({topic:"过程",inputs:["节点"+i],outputs:["节点"+(i+1)],refs:[[1,"页","原句",0]],
 role:i===5?"时序":i===10?"同场记录":"触发"}))});
const [continuous]=buildNetworks(fixture);
assert.equal(continuous.records.length,16);
assert.equal(new Set(continuous.nodes.map(n=>n.x)).size,17);
assert.equal(buildNetworks(fixture.filter(r=>r.kind==="复核关系")).length,3);
assert.equal(continuous.arcs.filter(a=>a.kind==="时序").length,1);
assert.equal(continuous.arcs.filter(a=>a.kind==="同场记录").length,1);
