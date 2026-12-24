import assert from "node:assert/strict";
import {locate,spatialContext,spatialGuard,completeSteps,focusPages} from "../lib/spatial.ts";
import {validateSteps,spatialSequence} from "../lib/extraction/spatial-sequence.ts";
import {publicEntries} from "../lib/public-snapshot.ts";
const profile={digest:"a".repeat(64),eventId:"zhengzhou720",version:1,crs:"EPSG:4547",sites:[
 {name:"五龙口停车场",id:"S04",xy:[101.98765,20],precision:"示意",district:"甲",elev:1,rail:6,pond1km:0},
 {name:"地铁5号线受困区间",id:"S05",xy:[100,20],precision:"中点",district:"乙",elev:2,rail:3,pond1km:1}],
 pairs:[{a:"S04",b:"S05",meters:3000,sharedTrackComponent:false}]};
assert.deepEqual(locate("五龙口停车场，海滩寺站",profile).map(v=>v.id),["S04","S05"]);
assert.equal(spatialContext(profile,"another","五龙口"),"");
assert.equal(spatialContext(profile,profile.eventId,"其他地点"),"");
const context=spatialContext(profile,profile.eventId,"五龙口与沙口路");
assert.ok(context.includes("3000")&&context.includes("未检出连通")&&!context.includes("101.98765"));
const f={kind:"link",from:"五龙口",to:"海滩寺",cue:"相邻",quote:"五龙口与海滩寺相邻"};
assert.equal(spatialGuard(f,profile).kind,"check");
assert.equal(f.kind,"link");
const pages=[{label:"PDF第1页",text:"五龙口 目录"},{label:"PDF第2页",text:"五龙口15:00水淹过轨面后，司机按照规定制动停车，指令列车退行，约10米后列车失电迫停，导致列车所在位置标高比退行前所在位置标高低约20厘米，增加了车内水深，加重了车内被困乘客险情。"}];
assert.equal(focusPages(pages,"五龙口")[0].label,pages[1].label);
const a={label:"水淹过轨面",quote:"五龙口15:00水淹过轨面后",page:pages[1].label,time:"12:00",site:"S05"};
const items=[a,{...a,label:"失电迫停",quote:"列车失电迫停"},{...a,label:"虚构状态"},a];
const steps=validateSteps(pages,items,context);
assert.equal(steps.length,2);
assert.equal(steps[0].time,"");
assert.equal(completeSteps(steps,pages).length,7);
assert.equal(completeSteps(steps,[{...pages[1],text:pages[1].text.replace("司机","假设司机")}]).length,2);
let calls=0;
const result=await spatialSequence({title:"test",context,focus:"五龙口",pages},{apiKey:"test",fetchImpl:async (_,args)=>{
 calls++;const msg=JSON.parse(args.body).messages;
 assert.equal(JSON.parse(msg[1].content).context,context);
 return Response.json({choices:[{message:{content:JSON.stringify({steps:items})}}]});
}});
assert.equal(result.steps.length,2);assert.equal(calls,1);
const src={type:"case",data:{title:"xx",spatialStudy:{profile},reviewedNetwork:{}}};
assert.deepEqual(publicEntries([src])[0].data,{title:"xx"});
assert.ok(src.data.spatialStudy);
console.log("PASS: scoped spatial evidence, time and quote checks, endpoint, privacy");
