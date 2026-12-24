import {context,fail,ok,parseRow} from "../../../../lib/server";
import {bilingualIndex} from "../../../../lib/bilingual";
import {CONTRACT_VERSION} from "../../../../lib/extraction/engine";
import {isCallableKnowledge,isReviewKnowledge,contextual,usageFor} from "../../../../lib/knowledge-workflow";
export const dynamic="force-dynamic";
export async function GET(request:Request){try{const {owner,db}=await context(request),q=new URL(request.url).searchParams,assumptions=q.get("includeAssumptions")==="1";const rows=await db.prepare("SELECT * FROM records WHERE owner=? AND type='knowledge' AND deleted_at IS NULL").bind(owner).all();const active=rows.results.map(parseRow).filter((r:any)=>isReviewKnowledge(r.data)).map((r:any)=>({id:r.id,version:r.version,...r.data,usage:usageFor(r.data),bilingual:bilingualIndex(r.data)}));
 const rules=active.filter((r:any)=>isCallableKnowledge(r)),guidance=active.filter((r:any)=>contextual(r));
 return ok({contract:CONTRACT_VERSION,reviewCounts:{ai:active.filter((k:any)=>k.review==='AI 代审').length,researcher:active.filter((k:any)=>k.review==='本人复核').length,expert:active.filter((k:any)=>k.review==='真实专家审阅').length},exportedAt:new Date().toISOString(),intendedUse:"作为后续识链模型的检索知识输入，不是具体事件事实",includeAssumptions:assumptions,assumptionMode:"guidance-only",rules,guidance,activeCount:active.length,excluded:rows.results.length-active.length});}catch(e){return fail(e);}}
