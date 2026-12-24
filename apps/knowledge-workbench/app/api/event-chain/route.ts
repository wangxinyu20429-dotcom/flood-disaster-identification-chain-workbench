import {peerReview} from "../../../lib/extraction/edge-review";
import {spatialSequence} from "../../../lib/extraction/spatial-sequence";
import {context,fail,ok} from "../../../lib/server";
import {deepSeekEngineName,EVENT_DEEPSEEK_LABEL,hasDeepSeekConfig,identifyEventChunkWithDeepSeek,synthesizeCaseSummaryWithDeepSeek} from "../../../lib/extraction/event-chain-deepseek";
import type {ChainSource,Finding} from "../../../lib/event-chain";
import type {FloodEvent} from "../../../lib/event-library";

export const dynamic="force-dynamic";

export async function GET(request:Request){
 try{
  await context(request);
  return ok({
   llm:{
    configured:hasDeepSeekConfig(),
    engine:deepSeekEngineName(),
    label:EVENT_DEEPSEEK_LABEL,
   },
  });
 }catch(e){return fail(e);}
}

export async function POST(request:Request){
 try{
  await context(request,true);
  const raw=await request.text();
  if(raw.length>2500000)throw new Error("413|单批识链原文过大，请拆小分批发送");
  const body=JSON.parse(raw) as any;
  if(body.action==="review")return ok(await peerReview(body.event,body.rows));
  if(body.action==="sequence")return ok(await spatialSequence(body.input));
  if(body.action==="scan"){
   const event=body.event as FloodEvent;
   const docs=body.docs as ChainSource[];
   if(!event?.id||!Array.isArray(docs)||!docs.length)throw new Error("400|缺少事件信息或待识链材料");
   const result=await identifyEventChunkWithDeepSeek(event,String(body.geoContext||""),docs);
   return ok({...result,engine:deepSeekEngineName()});
  }
  if(body.action==="synthesize"){
   const event=body.event as FloodEvent;
   if(!event?.id)throw new Error("400|缺少事件信息");
   const summary=await synthesizeCaseSummaryWithDeepSeek(
    event,
    String(body.geoContext||""),
    Array.isArray(body.summaryPoints)?body.summaryPoints:[],
    Array.isArray(body.findings)?body.findings as Finding[]:[],
   );
   return ok({summary,engine:deepSeekEngineName()});
  }
  throw new Error("400|不支持的事件识链操作");
 }catch(e){return fail(e);}
}
