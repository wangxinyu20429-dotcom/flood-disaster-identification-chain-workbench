import {screenRun} from "../../../lib/extraction/screen";import {critique,FINAL_VERSION} from "../../../lib/extraction/critic";
import {deepSeekModel,deepSeekBaseUrl} from "../../../lib/extraction/deepseek";
import {PAPER_VERSION} from "../../../lib/extraction/paper";
import {cachedRun,catalog,dedupeAgainstCatalog,linkEvidence} from "../../../lib/extraction/incremental";
import {inputDigest} from "../../../lib/extraction/engine";
import {needsZh,gloss} from "../../../lib/bilingual";
import {context,fail,ok,validate} from "../../../lib/server";
import {extractKnowledge,validateInput,validateRun,verifyAnchor,canAdopt,toKnowledgeDraft,sha256,ENGINE_VERSION,CONTRACT_VERSION,type ExtractionInput,type ExtractionRun} from "../../../lib/extraction/engine";
import {deepSeekEngineName,extractWithDeepSeek,hasDeepSeekConfig,isDeepSeekEngine} from "../../../lib/extraction/deepseek";
export const dynamic="force-dynamic";
export async function GET(request:Request){try{const {owner,db}=await context(request),id=new URL(request.url).searchParams.get("id");if(id){const r:any=await db.prepare("SELECT data FROM knowledge_extraction_runs WHERE owner=? AND id=?").bind(owner,id).first();if(!r)throw new Error("404|提炼记录不存在");return ok(JSON.parse(r.data));}const rows=await db.prepare("SELECT id,created_at AS createdAt,json_extract(data,'$.input.title') AS title,json_extract(data,'$.engine') AS engine,json_extract(data,'$.statistics.candidates') AS candidates,json_extract(data,'$.warnings[0]') AS stage FROM knowledge_extraction_runs WHERE owner=? ORDER BY created_at DESC LIMIT 150").bind(owner).all();return ok({runs:rows.results,engine:ENGINE_VERSION,contract:CONTRACT_VERSION,llm:{version:FINAL_VERSION,configured:hasDeepSeekConfig(),engine:deepSeekEngineName(),label:"DeepSeek 大模型精炼"}});}catch(e){return fail(e);}}
export async function POST(request:Request){try{const {owner,db}=await context(request,true);const raw=await request.text();if(raw.length>1800000)throw new Error("413|本次提炼过大，请分章节保存");const body=JSON.parse(raw);
 if(body.action==="restore"){
  try{await validateRun(body.run);}catch(e){throw new Error("400|"+(e as Error).message);}const r=body.run as ExtractionRun;
  const existing=await db.prepare("SELECT id FROM knowledge_extraction_runs WHERE owner=? AND id=?").bind(owner,r.id).first();if(existing)return ok({skipped:true});
  await db.prepare("INSERT INTO knowledge_extraction_runs VALUES(?,?,?,?)").bind(owner,r.id,JSON.stringify(r),r.createdAt).run();return ok({restored:true});
 }
 if(body.action==="run"||body.action==="preview"){
  const useDeepSeek=isDeepSeekEngine(body.engine);
  if(body.engine&&body.engine!==ENGINE_VERSION&&!useDeepSeek)throw new Error("400|当前仅启用本地规则基线，未配置大模型服务");
  try{validateInput(body.input);}catch(e){throw new Error("400|"+(e as Error).message);}
  for(const d of (body.input as ExtractionInput).materials)if(d.sourceRecordId&&!await db.prepare("SELECT id FROM records WHERE owner=? AND id=? AND type='source' AND deleted_at IS NULL").bind(owner,d.sourceRecordId).first())throw new Error("400|关联来源不存在或已归档");
  const papers=useDeepSeek&&body.input.materials.some((d:any)=>d.kind==="literature");
  if(papers&&body.requireVersion&&body.requireVersion!==FINAL_VERSION)throw Error("409|服务端提炼版本未更新");
  if(papers&&body.action==="run"&&!body.forceNew){
   const old=await cachedRun(db,owner,await inputDigest(body.input),deepSeekEngineName());
   if(old)return ok(old);
  }
  const previous=papers&&body.reviewRunId?await db.prepare("SELECT data FROM knowledge_extraction_runs WHERE owner=? AND id=?").bind(owner,body.reviewRunId).first() as any:null;
  const stored:ExtractionRun|undefined=previous?JSON.parse(previous.data):undefined;
  if(body.reviewRunId&&(!stored||stored.inputHash!==await inputDigest(body.input)||stored.engine!==deepSeekEngineName()||!stored.warnings[0]?.startsWith(PAPER_VERSION)))throw Error("409|原文、提炼版本或上游运行不匹配");
  let run=stored||(useDeepSeek?await extractWithDeepSeek(body.input as ExtractionInput):await extractKnowledge(body.input as ExtractionInput));
  if(papers){
   const provider={apiKey:process.env.DEEPSEEK_API_KEY||"",model:deepSeekModel(),baseUrl:deepSeekBaseUrl(),fetchFn:fetch};
   const existing=await catalog(db,owner);
   run=await critique(run,provider,!!stored);
   screenRun(run);linkEvidence(run,existing);await dedupeAgainstCatalog(run,existing,provider);await validateRun(run);
  }
  if(body.action==="run")await db.prepare("INSERT INTO knowledge_extraction_runs VALUES(?,?,?,?)").bind(owner,run.id,JSON.stringify(run),run.createdAt).run();return ok(run);
 }
 if(body.action!=="adopt"||typeof body.runId!=="string"||!Array.isArray(body.candidateIds)||!body.candidateIds.length||body.candidateIds.length>20)throw new Error("400|请选择已保存运行中的1—20条候选");
 const row:any=await db.prepare("SELECT data FROM knowledge_extraction_runs WHERE owner=? AND id=?").bind(owner,body.runId).first();if(!row)throw new Error("404|提炼记录不存在");const run:ExtractionRun=JSON.parse(row.data),ids=[...new Set<string>(body.candidateIds)],created:string[]=[],skipped:string[]=[],now=new Date().toISOString();
 try{await validateRun(run)}catch{throw Error("400|提炼记录或逐项证据校验失败")}
 const statements:D1PreparedStatement[]=[];const sourceMap=new Map<string,string>();
 for(const id of ids){const c=run.candidates.find(c=>c.id===id);if(!c||!await verifyAnchor(c.evidence,run.input))throw new Error("400|候选不在本次运行中或证据校验失败");if(!canAdopt(c))throw new Error("400|个案、关联及否定候选不能直接写入通用知识库");const doc=run.input.materials.find(d=>d.documentId===c.documentId)!;let sourceId=sourceMap.get(doc.documentId)||doc.sourceRecordId;
  if(sourceId){if(!sourceMap.has(doc.documentId)&&!await db.prepare("SELECT id FROM records WHERE owner=? AND id=? AND type='source' AND deleted_at IS NULL").bind(owner,sourceId).first())throw new Error("400|来源已归档，请先恢复");}
  else{sourceId=`kx-source-${(await sha256(JSON.stringify(doc))).slice(0,24)}`;if(!sourceMap.has(doc.documentId)){
   const exists:any=await db.prepare("SELECT id,deleted_at FROM records WHERE owner=? AND id=?").bind(owner,sourceId).first();if(exists?.deleted_at)throw new Error("400|本次材料的来源条目已归档，请先恢复");
   if(!exists){const data={title:doc.title,sourceType:doc.kind==="literature"?"研究论文":doc.kind==="expert_record"?"专家访谈":doc.kind==="news"?"新闻通报":"官方报告",authors:doc.authors||"",year:doc.year||"",url:doc.url||"",doi:doc.doi||"",notes:`由知识提炼运行建立来源索引。Zotero：${doc.zoteroKey||"未记"}。原文保存在私人提炼运行，不自动公开。`,files:[],localFiles:[],category:doc.kind==="literature"?"knowledge":"event",eventScope:doc.kind==="literature"?"shared":"event",eventIds:doc.eventId?[doc.eventId]:[],caseIds:[],demo:false};validate("source",data);statements.push(db.prepare("INSERT OR IGNORE INTO records(owner,id,type,data,version,created_at,updated_at) VALUES(?,?,?, ?,1,?,?)").bind(owner,sourceId,"source",JSON.stringify(data),now,now),db.prepare("INSERT OR IGNORE INTO revisions VALUES(?,?,1,?,?,?)").bind(owner,sourceId,JSON.stringify(data),"知识提炼来源登记",now));}
  }}sourceMap.set(doc.documentId,sourceId!);
  const knowledgeId=`kx-${run.id}-${c.id}`,exists=await db.prepare("SELECT id FROM records WHERE owner=? AND id=?").bind(owner,knowledgeId).first();if(exists){skipped.push(knowledgeId);continue;}
  const draft=toKnowledgeDraft(run,c,sourceId!);
  if(c.paperReview){
   const live={...run,candidates:[{...c,paperReview:{...c.paperReview,related:[]}}]};
   linkEvidence(live,await catalog(db,owner));
   if(!canAdopt(live.candidates[0])){skipped.push(knowledgeId);continue}
   for(const ref of new Set(draft.evidence.map(x=>x.sourceId))){
    if(ref!==sourceId&&!await db.prepare("SELECT id FROM records WHERE owner=? AND id=? AND type='source' AND deleted_at IS NULL").bind(owner,ref).first())throw Error("400|补证材料缺失或归档，请先复核");
   }
  }
  // Optional client translations are editable drafts. The stored source, evidence,
  // conditions, identities, classes and review status always come from the saved run.
  const tr=body.translations?.[c.id];
  const numbers=(v:string)=>v.normalize("NFKC").match(/\d+(?:\.\d+)?/g)?.join("|")||"";
  const okZh=(v:unknown,src:string):v is string=>typeof v==="string"&&needsZh(src)&&v.length<=2500&&/[一-龥]/.test(v)&&numbers(v)===numbers(src);
  if(tr&&okZh(tr.claim,c.claim)){
   if(needsZh(draft.claim)){draft.claim=tr.claim;draft.extraction.translation="浏览器机译草稿，待核对"}
   if(!gloss(c.cause)&&okZh(tr.cause,c.cause))draft.cause=tr.cause;
   if(!gloss(c.effect)&&okZh(tr.effect,c.effect))draft.effect=tr.effect;
   if(draft.title.includes("待翻译")||draft.title.includes("待译核"))draft.title=draft.claim.slice(0,72);
   draft.conditions.forEach((item,i)=>{if(!item.zh&&okZh(tr.conditions?.[i],item.text))item.zh=tr.conditions[i]});
  }
  validate("knowledge",draft);statements.push(db.prepare("INSERT OR IGNORE INTO records(owner,id,type,data,version,created_at,updated_at) VALUES(?,?,?, ?,1,?,?)").bind(owner,knowledgeId,"knowledge",JSON.stringify(draft),now,now),db.prepare("INSERT OR IGNORE INTO revisions VALUES(?,?,1,?,?,?)").bind(owner,knowledgeId,JSON.stringify(draft),c.paperReview?"论文复核后送审":"提炼为待审草稿",now));created.push(knowledgeId);
 }
 if(statements.length)await db.batch(statements);return ok({created,skipped,status:"草稿",review:"文献提取"});
}catch(e){return fail(e);}}
