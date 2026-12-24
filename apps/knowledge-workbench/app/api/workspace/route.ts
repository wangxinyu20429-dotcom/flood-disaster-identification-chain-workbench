import {context,fail,ok,parseRow,validate,references} from "../../../lib/server";
import {demoEntries} from "../../../lib/demo";
import {aiApprovalStatus,isCallableKnowledge,isCuratedKnowledge} from "../../../lib/knowledge-workflow";
export const dynamic="force-dynamic";
export async function GET(request:Request){try{const {owner,db}=await context(request);const history=new URL(request.url).searchParams.get("history");if(history){const r=await db.prepare("SELECT version,data,action,created_at FROM revisions WHERE owner=? AND record_id=? ORDER BY version DESC").bind(owner,history).all();return ok(r.results.map((x:any)=>({...x,data:JSON.parse(x.data)})));}const [r,f]=await Promise.all([db.prepare("SELECT * FROM records WHERE owner=? ORDER BY updated_at DESC").bind(owner).all(),db.prepare("SELECT id,name,mime,size,created_at AS createdAt FROM attachments WHERE owner=?").bind(owner).all()]);return ok({aiReviewVersion:3,records:r.results.map(parseRow),files:f.results});}catch(e){return fail(e);}}
export async function POST(request:Request){try{
 const {owner,db}=await context(request,true);const raw=await request.text();if(raw.length>9000000)throw new Error("413|导入记录过大，请拆分备份");const b=JSON.parse(raw),now=new Date().toISOString();
 if(b.action==="demo"){const prior=await db.prepare("SELECT id FROM records WHERE owner=? AND deleted_at IS NULL AND json_extract(data,'$.demo')=1 LIMIT 1").bind(owner).first();if(prior)return ok({existing:true});await db.batch(demoEntries().flatMap(x=>[db.prepare("INSERT INTO records(owner,id,type,data,version,created_at,updated_at) VALUES(?,?,?,?,1,?,?)").bind(owner,x.id,x.type,JSON.stringify(x.data),now,now),db.prepare("INSERT INTO revisions VALUES(?,?,1,?,?,?)").bind(owner,x.id,JSON.stringify(x.data),"创建",now)]));return ok({success:true});}
 if(b.action==="restoreHistory"){
  if(!Array.isArray(b.revisions)||b.revisions.length>60)throw new Error("400|历史分批格式无效");
  const current:any=await db.prepare("SELECT version FROM records WHERE owner=? AND id=?").bind(owner,b.recordId).first();if(!current)throw new Error("400|请先恢复记录");
  const stmts=b.revisions.map((r:any)=>{if(r.record_id!==b.recordId||!Number.isInteger(r.version)||r.version<1||r.version>current.version||JSON.stringify(r.data).length>250000)throw new Error("400|历史版本不匹配");return db.prepare("INSERT OR IGNORE INTO revisions VALUES(?,?,?,?,?,?)").bind(owner,r.record_id,r.version,typeof r.data==="string"?r.data:JSON.stringify(r.data),r.action,r.created_at);});if(stmts.length)await db.batch(stmts);return ok({success:true});
 }
 if(b.action==="restore"){
  if(b.format!=="flood-chain-kb/v1"||!Array.isArray(b.records)||!Array.isArray(b.revisions)||b.records.length>10000||b.revisions.length>30000)throw new Error("400|不是有效备份，或记录数量超出首版导入上限");
  const old=await db.prepare("SELECT id FROM records WHERE owner=?").bind(owner).all(),ids=new Set(old.results.map(x=>x.id)),incoming=new Set(b.records.map((x:any)=>x.id));const files=await db.prepare("SELECT id FROM attachments WHERE owner=?").bind(owner).all(),fileIds=new Set(files.results.map(x=>x.id));const fresh=b.records.filter((x:any)=>!ids.has(x.id));
  for(const r of fresh){validate(r.type,r.data);if(typeof r.id!=="string"||!Number.isInteger(r.version)||r.version<1)throw new Error("400|备份记录标识或版本无效");for(const id of references(r.type,r.data))if(!ids.has(id)&&!incoming.has(id))throw new Error("400|备份缺少关联资料或案例");if(r.type==="source"&&(r.data.files||[]).some((id:string)=>!fileIds.has(id)))throw new Error("400|请先恢复备份附件");}
  const freshIds=new Set(fresh.map((x:any)=>x.id)),rev=b.revisions.filter((x:any)=>freshIds.has(x.record_id));for(const r of fresh)if(!rev.some((v:any)=>v.record_id===r.id&&v.version===r.version))throw new Error("400|备份缺少当前版本历史");
  if(fresh.length+rev.length>80)throw new Error("400|首版单次恢复最多80条记录与版本，请联系扩展批量导入");
  const stmts=[...fresh.map((r:any)=>db.prepare("INSERT INTO records VALUES(?,?,?,?,?,?,?,?)").bind(owner,r.id,r.type,JSON.stringify(r.data),r.version,r.createdAt,r.updatedAt,r.deletedAt||null)),...rev.map((r:any)=>db.prepare("INSERT INTO revisions VALUES(?,?,?,?,?,?)").bind(owner,r.record_id,r.version,typeof r.data==="string"?r.data:JSON.stringify(r.data),r.action,r.created_at))];if(stmts.length)await db.batch(stmts);return ok({imported:fresh.length,skipped:b.records.length-fresh.length});
 }
 // This owner-only action derives the entire rule from the saved version.
 // It cannot edit evidence, change the attribution or promote a draft.
 const toggle=b.action==="aiCallStatus";
 if(toggle){
  if(!b.id||!["暂停","可调用"].includes(b.status))throw new Error("400|请选择调用状态");
  const saved:any=await db.prepare("SELECT data,version FROM records WHERE owner=? AND id=? AND type='knowledge' AND deleted_at IS NULL").bind(owner,b.id).first();
  if(!saved||saved.version!==b.version)throw new Error("409|知识版本已变化，请刷新");
  const prior=JSON.parse(saved.data);
  if(prior.knowledgeStage!=="ai_reviewed"||prior.status===b.status)throw new Error("400|请选择需要更改调用状态的代审知识");
  b.type="knowledge";b.data={...prior,status:b.status};
 }else if(b.type==="knowledge"&&b.id&&b.aiReviewConfirmed===true&&b.data?.knowledgeStage==="ai_reviewed"){
  b.data.status=aiApprovalStatus(b.data);
 }
 const {type,data}=b;if(type==="knowledge"&&!b.id&&data){if(data.knowledgeStage==="curated")throw new Error("400|请先建立候选，再通过候选审阅明确复核入库");data.knowledgeStage="candidate";}validate(type,data);if(type==="trial"&&!isCallableKnowledge(data.knowledgeSnapshot))throw new Error("400|请先在候选审阅中复核知识，并设为可调用后再试用");
 for(const id of references(type,data)){const ref:any=await db.prepare("SELECT id,type,data,version,deleted_at FROM records WHERE owner=? AND id=?").bind(owner,id).first();if(!ref||ref.deleted_at)throw new Error("400|关联记录不存在或已归档，请先恢复它");if(Boolean(JSON.parse(ref.data).demo)!==Boolean(data.demo))throw new Error("400|正式资料与演示资料不能交叉关联");}
 if(type==="source"){
  for(const id of data.files||[]){if(!await db.prepare("SELECT id FROM attachments WHERE owner=? AND id=?").bind(owner,id).first())throw new Error("400|附件不存在");}
  for(const id of [...new Set([...(data.caseIds||[]),...(data.eventIds||[]).filter((x:string)=>x!=="zhengzhou720")])]){const c:any=await db.prepare("SELECT data FROM records WHERE owner=? AND id=? AND type='case' AND deleted_at IS NULL").bind(owner,id).first();if(!c||Boolean(JSON.parse(c.data).demo)!==Boolean(data.demo))throw new Error("400|关联事件不存在、已归档或不在当前资料区");}
 }
 if(type==="case"&&data.catalogueKey){const duplicate:any=await db.prepare("SELECT id FROM records WHERE owner=? AND type='case' AND deleted_at IS NULL AND json_extract(data,'$.catalogueKey')=?").bind(owner,data.catalogueKey).first();if(duplicate&&duplicate.id!==b.id)throw new Error("409|这个洪涝事件已有识链档案，请刷新并打开已有档案");}
 const id=b.id||crypto.randomUUID();
 if(b.id){const c:any=await db.prepare("SELECT * FROM records WHERE owner=? AND id=?").bind(owner,id).first();if(!c||c.type!==type)throw new Error("404|记录不存在");if(c.version!==b.version)throw new Error("409|记录已在其他窗口修改，请刷新后再编辑");if(!toggle&&type==="knowledge"&&["ai_reviewed","screened"].includes(data.knowledgeStage)){
   const previous=JSON.parse(c.data);
   const recheck=b.action==="aiReaudit"&&data.knowledgeStage==="ai_reviewed"&&previous.knowledgeStage==="curated"&&previous.status==="暂停"&&isCuratedKnowledge(previous);
   if(recheck){
    if(JSON.stringify(previous.extraction)!==JSON.stringify(data.extraction)||!previous.evidence.every((e:any)=>data.evidence.some((m:any)=>m.sourceId===e.sourceId&&m.page===e.page&&m.quote===e.quote&&m.id===e.id)))throw new Error("400|重新代审须保留原提炼与每一处摘录");
    data.priorReview={version:c.version,review:previous.review,reviewer:previous.reviewer,date:previous.reviewDate,note:previous.reviewNote};
   }
   if(c.deleted_at||(!recheck&&previous.knowledgeStage!=="candidate")||b.aiReviewConfirmed!==true||!!previous.demo!==!!data.demo)throw new Error("400|代审只适用于当前待审候选");
   if(data.aiDisposition.originalRunId!==previous.extraction?.runId||data.aiDisposition.originalCandidateId!==previous.extraction?.candidateId)throw new Error("400|请保留原始提炼编号");
  }
  if(type==="knowledge"&&data.knowledgeStage==="curated"&&!isCuratedKnowledge(JSON.parse(c.data))&&b.reviewConfirmed!==true)throw new Error("400|请在候选审阅中明确确认实际复核后再入库");if(type==="trial")throw new Error("400|重新试用会生成新记录");const v=c.version+1;await db.batch([db.prepare("UPDATE records SET data=?,version=?,updated_at=? WHERE owner=? AND id=? AND version=?").bind(JSON.stringify(data),v,now,owner,id,b.version),db.prepare("INSERT INTO revisions VALUES(?,?,?,?,?,?)").bind(owner,id,v,JSON.stringify(data),toggle?"AI 代审 · "+data.status:"编辑",now)]);
 }else{if(type==="trial"){const r:any=await db.prepare("SELECT version,data FROM records WHERE owner=? AND id=? AND type='knowledge'").bind(owner,data.knowledgeId).first();if(!r||r.version!==data.ruleVersion||JSON.stringify(JSON.parse(r.data))!==JSON.stringify(data.knowledgeSnapshot))throw new Error("409|知识版本已变化，请重新选择后试用");}await db.batch([db.prepare("INSERT INTO records(owner,id,type,data,version,created_at,updated_at) VALUES(?,?,?,?,1,?,?)").bind(owner,id,type,JSON.stringify(data),now,now),db.prepare("INSERT INTO revisions VALUES(?,?,1,?,?,?)").bind(owner,id,JSON.stringify(data),"创建",now)]);}
 return ok({id});
}catch(e){return fail(e);}}
export async function PATCH(request:Request){try{const {owner,db}=await context(request,true),b=await request.json() as any;const r:any=await db.prepare("SELECT * FROM records WHERE owner=? AND id=?").bind(owner,b.id).first();if(!r)throw new Error("404|记录不存在");if(r.version!==b.version)throw new Error("409|版本已变化，请刷新后重试");const now=new Date().toISOString();await db.batch([db.prepare("UPDATE records SET deleted_at=?,version=version+1,updated_at=? WHERE owner=? AND id=? AND version=?").bind(b.restore?null:now,now,owner,b.id,b.version),db.prepare("INSERT INTO revisions VALUES(?,?,?,?,?,?)").bind(owner,b.id,r.version+1,r.data,b.restore?"恢复":"归档",now)]);return ok({success:true});}catch(e){return fail(e);}}

