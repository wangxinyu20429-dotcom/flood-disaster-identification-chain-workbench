import {context,fail,ok,parseRow,validate,references} from "../../../lib/server";
import {isReviewKnowledge} from "../../../lib/knowledge-workflow";

export const dynamic="force-dynamic";
export const SHARE_FORMAT="flood-chain-share/v1";
const SCOPES=["event","knowledge","chains","gis"] as const;
type ShareScope=(typeof SCOPES)[number];

const norm=(v:unknown)=>String(v||"").normalize("NFKC").toLowerCase().replace(/[\s·•._—\-“”"'（）()，。；：、,!?;:]+/g,"");
const normDoi=(v:unknown)=>String(v||"").trim().toLowerCase().replace(/^https?:\/\/(?:dx\.)?doi\.org\//i,"");
const TYPE_ORDER:Record<string,number>={source:0,case:1,knowledge:2,trial:3};

function sourceLinkedToEvents(data:any,eventIds:Set<string>){
 const ids=[...(data?.eventIds||[]),...(data?.caseIds||[])];
 return ids.some((id:string)=>eventIds.has(id));
}

function remapDataRefs(type:string,data:any,idMap:Map<string,string>){
 const mapId=(id:string)=>idMap.get(id)||id;
 const out=structuredClone(data);
 if(type==="source"){
  if(Array.isArray(out.eventIds))out.eventIds=[...new Set(out.eventIds.map(mapId))];
  if(Array.isArray(out.caseIds))out.caseIds=[...new Set(out.caseIds.map(mapId))];
 }else if(type==="knowledge"){
  if(Array.isArray(out.evidence))out.evidence=out.evidence.map((e:any)=>({...e,sourceId:e.sourceId?mapId(e.sourceId):e.sourceId}));
  if(Array.isArray(out.eventRefs))out.eventRefs=[...new Set(out.eventRefs.map(mapId))];
 }else if(type==="case"){
  if(Array.isArray(out.events))out.events=out.events.map((e:any)=>({...e,sourceId:e.sourceId?mapId(e.sourceId):e.sourceId}));
  if(Array.isArray(out.links))out.links=out.links.map((l:any)=>({...l,sourceId:l.sourceId?mapId(l.sourceId):l.sourceId}));
 }else if(type==="trial"){
  if(out.caseId)out.caseId=mapId(out.caseId);
  if(out.knowledgeId)out.knowledgeId=mapId(out.knowledgeId);
  if(Array.isArray(out.checks))out.checks=out.checks.map((c:any)=>({...c,sourceId:c.sourceId?mapId(c.sourceId):c.sourceId}));
  if(Array.isArray(out.factEvidence))out.factEvidence=out.factEvidence.map((e:any)=>({...e,sourceId:e.sourceId?mapId(e.sourceId):e.sourceId}));
 }
 return out;
}

function findDuplicate(rec:any,existing:any[]){
 const byId=existing.find(x=>x.id===rec.id);
 if(byId)return {target:byId,reason:"同编号"};
 const d=rec.data||{};
 const sameType=existing.filter(x=>x.type===rec.type&&!x.deletedAt&&Boolean(x.data?.demo)===Boolean(d.demo));
 if(rec.type==="source"){
  const doi=normDoi(d.doi);
  if(doi){const hit=sameType.find(x=>normDoi(x.data?.doi)===doi);if(hit)return {target:hit,reason:"DOI 重复"};}
  const zkey=String(d.zoteroKey||"").trim().toUpperCase();
  if(zkey){const hit=sameType.find(x=>String(x.data?.zoteroKey||"").trim().toUpperCase()===zkey);if(hit)return {target:hit,reason:"Zotero 键重复"};}
  const t=norm(d.title);
  if(t.length>=4){const hit=sameType.find(x=>norm(x.data?.title)===t);if(hit)return {target:hit,reason:"标题重合"};}
 }else if(rec.type==="case"){
  if(d.catalogueKey){const hit=sameType.find(x=>x.data?.catalogueKey===d.catalogueKey);if(hit)return {target:hit,reason:"事件目录键重复"};}
  const t=norm(d.title);
  if(t.length>=3){const hit=sameType.find(x=>norm(x.data?.title)===t);if(hit)return {target:hit,reason:"事件名称重复"};}
 }else if(rec.type==="knowledge"){
  const quote=norm(d.extraction?.anchor?.quote||d.evidence?.[0]?.quote);
  const claim=norm(d.claim);
  const title=norm(d.title);
  const hit=sameType.find(x=>{
   const xd=x.data||{};
   const xq=norm(xd.extraction?.anchor?.quote||xd.evidence?.[0]?.quote);
   const xc=norm(xd.claim);
   const xt=norm(xd.title);
   return (quote&&xq&&quote===xq&&claim&&xc&&claim===xc)||(title.length>=6&&title===xt&&claim&&claim===xc);
  });
  if(hit)return {target:hit,reason:"知识表述重合"};
 }
 return null;
}

export async function GET(request:Request){
 try{
  const {owner,db}=await context(request);
  const url=new URL(request.url);
  const scope=(url.searchParams.get("scope")||"knowledge") as ShareScope;
  if(!SCOPES.includes(scope))throw new Error("400|不支持的共享导出分类");
  const requestedIds=new Set((url.searchParams.get("eventIds")||"").split(",").map(x=>x.trim()).filter(Boolean));
  const [recRes,revRes,corpRes]=await Promise.all([
   db.prepare("SELECT * FROM records WHERE owner=? AND deleted_at IS NULL").bind(owner).all(),
   db.prepare("SELECT record_id,version,data,action,created_at FROM revisions WHERE owner=?").bind(owner).all(),
   db.prepare("SELECT data FROM corpus_reading_documents WHERE owner=?").bind(owner).all(),
  ]);
  const all:any[]=recRes.results.map(parseRow).filter((r:any)=>!r.data?.demo);
  const byId=new Map<string,any>(all.map((r:any)=>[r.id,r]));
  const picked=new Map<string,any>();
  const add=(r:any)=>{if(r&&!picked.has(r.id))picked.set(r.id,r);};

  if(scope==="event"||scope==="chains"||scope==="gis"){
   const cases=all.filter((r:any)=>r.type==="case"&&(!requestedIds.size||requestedIds.has(r.id)));
   if(requestedIds.size&&!cases.length)throw new Error("404|未找到所选洪涝事件");
   const caseIds=new Set<string>(cases.map((c:any)=>c.id));
   const eventMatchIds=new Set<string>(caseIds);
   for(const c of cases)if(c.data?.catalogueKey)eventMatchIds.add(c.data.catalogueKey);
   for(const c of cases){
    if(scope==="gis"){
     const d=c.data||{};
     if(!(d.geoContext||d.geoUrl||d.geoDate||d.spatial||d.spatialPack))continue;
    }
    add(c);
   }
   if(scope==="gis"){
    for(const s of all)if(s.type==="source"&&(s.data?.category==="geography"||sourceLinkedToEvents(s.data,eventMatchIds)&&s.data?.sourceType==="地理与设施数据"))add(s);
   }else{
    for(const s of all)if(s.type==="source"&&sourceLinkedToEvents(s.data,eventMatchIds))add(s);
    for(const t of all)if(t.type==="trial"&&caseIds.has(t.data?.caseId))add(t);
    for(const k of all)if(k.type==="knowledge"&&Array.isArray(k.data?.eventRefs)&&k.data.eventRefs.some((id:string)=>caseIds.has(id)))add(k);
    // Pull every directly referenced source/knowledge so relational links stay complete
    for(const r of [...picked.values()]){
     for(const refId of references(r.type,r.data)){
      const target=byId.get(refId);
      if(target)add(target);
     }
    }
    // Second pass for newly added knowledge/trial -> source references
    for(const r of [...picked.values()]){
     for(const refId of references(r.type,r.data)){
      const target=byId.get(refId);
      if(target)add(target);
     }
    }
   }
  }else if(scope==="knowledge"){
   for(const k of all)if(k.type==="knowledge"&&isReviewKnowledge(k.data))add(k);
   for(const r of [...picked.values()]){
    for(const refId of references(r.type,r.data)){
     const target=byId.get(refId);
     if(target?.type==="source")add(target);
    }
   }
  }

  const records=[...picked.values()].sort((a:any,b:any)=>(TYPE_ORDER[a.type]??9)-(TYPE_ORDER[b.type]??9)||a.id.localeCompare(b.id));
  const exportedIds=new Set(records.map((r:any)=>r.id));
  const sourceIds=new Set(records.filter((r:any)=>r.type==="source").map((r:any)=>r.id));
  const revisions=revRes.results.filter((v:any)=>exportedIds.has(v.record_id));
  const corpusReading=scope==="event"?corpRes.results.map((x:any)=>JSON.parse(x.data)).filter((doc:any)=>doc.sourceRecordId&&sourceIds.has(doc.sourceRecordId)):[];

  const counts:Record<string,number>={};
  for(const r of records)counts[r.type]=(counts[r.type]||0)+1;

  return ok({
   format:SHARE_FORMAT,
   scope,
   exportedAt:new Date().toISOString(),
   summary:{total:records.length,byType:counts,revisions:revisions.length,corpusReading:corpusReading.length},
   records,
   revisions,
   corpusReading,
  });
 }catch(e){return fail(e);}
}

export async function POST(request:Request){
 try{
  const {owner,db}=await context(request,true);
  const raw=await request.text();
  if(raw.length>20_000_000)throw new Error("413|共享包过大（超过20MB），请按事件分批导出导入");
  const body=JSON.parse(raw) as any;
  const action=body?.action||"preview";
  if(action!=="preview"&&action!=="import")throw new Error("400|不支持的共享导入操作");
  const bundle=body?.bundle;
  if(!bundle||bundle.format!==SHARE_FORMAT||!SCOPES.includes(bundle.scope)||!Array.isArray(bundle.records)||bundle.records.length>5000){
   throw new Error("400|共享包格式无效（需为 flood-chain-share/v1）");
  }

  const [existingRes,attRes]=await Promise.all([
   db.prepare("SELECT * FROM records WHERE owner=?").bind(owner).all(),
   db.prepare("SELECT id FROM attachments WHERE owner=?").bind(owner).all(),
  ]);
  const existing:any[]=existingRes.results.map(parseRow);
  const existingIds=new Set<string>(existing.map((r:any)=>r.id));
  const existingAttIds=new Set<string>(attRes.results.map((x:any)=>x.id));
  const ordered=[...bundle.records].sort((a:any,b:any)=>(TYPE_ORDER[a.type]??9)-(TYPE_ORDER[b.type]??9));

  const idMap=new Map<string,string>();
  const toCreate:any[]=[];
  const toMergeGis:any[]=[];
  const skipped:{id:string;type:string;title:string;reason:string;existingId:string}[]=[];
  const warnings:string[]=[];
  let strippedAttachments=0;

  // First pass: detect duplicates and build ID remap table
  for(const rec of ordered){
   if(!rec||typeof rec.id!=="string"||!["source","case","knowledge","trial"].includes(rec.type)||!rec.data||typeof rec.data!=="object"){
    warnings.push(`跳过结构异常记录：${String(rec?.id||"未知")}`);
    continue;
   }
   const dup=findDuplicate(rec,existing);
   if(dup){
    idMap.set(rec.id,dup.target.id);
    if(bundle.scope==="gis"&&rec.type==="case"&&!dup.target.deletedAt){
     const cur=structuredClone(dup.target.data||{});
     let changed=false;
     for(const field of ["geoContext","geoUrl","geoDate","spatial","spatialPack"]){
      if(!cur[field]&&rec.data[field]){cur[field]=rec.data[field];changed=true;}
     }
     if(changed){
      toMergeGis.push({target:dup.target,nextData:cur});
      continue;
     }
    }
    skipped.push({id:rec.id,type:rec.type,title:String(rec.data?.title||""),reason:dup.reason,existingId:dup.target.id});
    continue;
   }
   toCreate.push(rec);
  }

  const incomingIds=new Set<string>(toCreate.map((r:any)=>r.id));
  const validatedCreates:{rec:any;data:any}[]=[];
  for(const rec of toCreate){
   const data=remapDataRefs(rec.type,rec.data,idMap);
   if(rec.type==="source"&&Array.isArray(data.files)){
    const kept=data.files.filter((fid:string)=>existingAttIds.has(fid));
    strippedAttachments+=data.files.length-kept.length;
    data.files=kept;
   }
   try{validate(rec.type,data);}catch(err){
    warnings.push(`校验未通过已跳过（${rec.data?.title||rec.id}）：${(err as Error).message}`);
    continue;
   }
   const missingRefs=references(rec.type,data).filter((refId:string)=>!existingIds.has(refId)&&!incomingIds.has(refId));
   if(missingRefs.length){
    warnings.push(`「${data.title||rec.id}」缺少 ${missingRefs.length} 项关联记录（请先导入对应来源/事件），已跳过。`);
    continue;
   }
   validatedCreates.push({rec,data});
  }
  if(strippedAttachments>0){
   warnings.push(`有 ${strippedAttachments} 个云端附件引用未随分类包传输（完整附件请用“完整备份”），已保留原文件索引与来源信息。`);
  }

  const now=new Date().toISOString();
  if(action==="import"){
   const stmts:any[]=[];
   const revInput=Array.isArray(bundle.revisions)?bundle.revisions:[];
   for(const {rec,data} of validatedCreates){
    const version=Number.isInteger(rec.version)&&rec.version>=1?rec.version:1;
    stmts.push(
     db.prepare("INSERT OR IGNORE INTO records(owner,id,type,data,version,created_at,updated_at,deleted_at) VALUES(?,?,?,?,?,?,?,NULL)")
      .bind(owner,rec.id,rec.type,JSON.stringify(data),version,rec.createdAt||now,now),
    );
    const matchingRevs=revInput.filter((v:any)=>v.record_id===rec.id&&Number.isInteger(v.version)&&v.version>=1&&v.version<=version);
    const hasCurrent=matchingRevs.some((v:any)=>v.version===version);
    for(const v of matchingRevs){
     stmts.push(db.prepare("INSERT OR IGNORE INTO revisions VALUES(?,?,?,?,?,?)").bind(owner,rec.id,v.version,typeof v.data==="string"?v.data:JSON.stringify(v.data),v.action||"共享导入历史",v.created_at||now));
    }
    if(!hasCurrent){
     stmts.push(db.prepare("INSERT OR IGNORE INTO revisions VALUES(?,?,?,?,?,?)").bind(owner,rec.id,version,JSON.stringify(data),"分类共享导入",now));
    }
   }
   for(const m of toMergeGis){
    const nextV=m.target.version+1;
    const json=JSON.stringify(m.nextData);
    stmts.push(
     db.prepare("UPDATE records SET data=?,version=?,updated_at=? WHERE owner=? AND id=? AND version=?")
      .bind(json,nextV,now,owner,m.target.id,m.target.version),
     db.prepare("INSERT INTO revisions VALUES(?,?,?,?,?,?)").bind(owner,m.target.id,nextV,json,"GIS 共享补充合并",now),
    );
   }
   for(let i=0;i<stmts.length;i+=40){
    await db.batch(stmts.slice(i,i+40));
   }
   // Import corpus reading records linked to newly created sources
   let corpusImported=0;
   if(Array.isArray(bundle.corpusReading)&&bundle.corpusReading.length){
    const cStmts:any[]=[];
    for(const doc of bundle.corpusReading){
     if(!doc?.documentId||!doc?.sourceHash)continue;
     const remappedSource=doc.sourceRecordId?idMap.get(doc.sourceRecordId)||doc.sourceRecordId:null;
     const payload={...doc,...(remappedSource?{sourceRecordId:remappedSource}:{})};
     cStmts.push(db.prepare("INSERT OR IGNORE INTO corpus_reading_documents VALUES(?,?,?,?,?)").bind(owner,doc.documentId,doc.sourceHash,JSON.stringify(payload),doc.updatedAt||now));
     corpusImported++;
    }
    for(let i=0;i<cStmts.length;i+=40)await db.batch(cStmts.slice(i,i+40));
   }
   return ok({
    action:"import",
    scope:bundle.scope,
    imported:validatedCreates.length,
    mergedGis:toMergeGis.length,
    skipped:skipped.length,
    corpusImported,
    warnings,
    skippedDetails:skipped.slice(0,50),
   });
  }

  return ok({
   action:"preview",
   scope:bundle.scope,
   toImport:validatedCreates.length,
   toMergeGis:toMergeGis.length,
   toSkip:skipped.length,
   warnings,
   previewItems:validatedCreates.slice(0,30).map(({rec,data})=>({id:rec.id,type:rec.type,title:String(data.title||"")})),
   skippedDetails:skipped.slice(0,30),
  });
 }catch(e){return fail(e);}
}
