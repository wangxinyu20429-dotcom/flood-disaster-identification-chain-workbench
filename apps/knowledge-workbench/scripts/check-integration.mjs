import assert from "node:assert/strict";
import {buildNetworks,integrateRecords,reviewedRecords} from "../lib/process-network.ts";
import {factorContext,canonical} from "../lib/chain-context.ts";
const row=(index,a,b,loc="东站",time="17:00",cue="导致",condition="")=>{
 const quote=loc+condition+a+cue+b;
 return {index,left:[a],right:[b],kind:"原文关系组",link:{from:a,to:b,type:cue,sourceId:"doc"+index,quote,reportedTime:time},
  process:{inputs:[a],outputs:[b],logic:"parallel",context:factorContext(quote,cue,1,loc,condition)}};
};
const integrate=a=>integrateRecords(a,"zhengzhou720");
const a=row(1,"机房进水","供电中断"),b=row(2,"机房进水","power outage"),c=row(3,"电力供应中断","基站退服");
const rows=[a,b,c],copy=structuredClone(rows);
const combined=integrate(rows);
assert.equal(combined.length,2);
assert.equal(combined[0].support[0].sourceId,"doc2");
assert.deepEqual(rows,copy);
const [network]=buildNetworks(combined);
assert.equal(network.nodes.length,3);
assert.equal(network.arcs.length,2);
for(const x of [row(4,"供电中断","信号丢失","西站"),row(5,"供电中断","信号丢失","东站","18:00"),row(6,"供电中断","信号丢失","东站","17:00","未造成")]){
 assert.equal(buildNetworks(integrate([a,x])).length,2);
}
assert.equal(buildNetworks(integrate([row(1,"机房进水","供电中断",""),row(2,"供电中断","退服","")])).length,2);
assert.equal(integrate([a,row(8,"机房进水","供电中断","东站","17:00","导致","在满负荷情况下")]).length,2);
assert.equal(integrate([row(9,"供电中断","power outage")]).length,0);
assert.equal(canonical("京广北隧道","other"),"京广北隧道");
assert.equal(canonical("京广北隧道","zhengzhou720"),"京广快速路北隧道");
assert.equal(factorContext("在高水位条件下，甲和乙共同导致丙","导致",2,"另一地").scope,"");
assert.equal(factorContext("只有甲才导致乙","导致",1).logic,"必要条件");
assert.equal(factorContext("甲与乙导致丙","导致",2).logic,"组合待核");
const rs=reviewedRecords({sources:{0:{sourceId:"a"},1:{sourceId:"b"}},relations:[{topic:"测试",role:"共同作用",inputs:["甲","乙"],outputs:["丙","丁"],refs:[[0,"P1","甲乙",1],[1,"P2","补证",2]]}]});
assert.equal(rs[0].support.length,1);
const [g]=buildNetworks(rs);
assert.equal(g.nodes.length,5);
assert.ok(g.directMany&&g.fork&&g.merge);
console.log("scope, time, attribution, evidence, alias and join checks passed");
