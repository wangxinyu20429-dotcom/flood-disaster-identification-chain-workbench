import {context,fail,ok,parseRow,validate} from "../../../lib/server";
import {
 CORE_STUDY_AREA_RULES,
 ZOTERO_EVENT_COLLECTION,
 ZOTERO_SHARED_COLLECTION,
 planZoteroSourceSync,
 type ZoteroAttachmentInput,
 type ZoteroSyncItem,
} from "../../../lib/zotero-collections";

export const dynamic="force-dynamic";

function zoteroWebConfig(){
 const userId=(process.env.ZOTERO_USER_ID||"").trim();
 const apiKey=(process.env.ZOTERO_API_KEY||"").trim();
 return {userId,apiKey,configured:Boolean(userId&&/^\d+$/.test(userId)&&apiKey)};
}

async function fetchAllZoteroWeb<T=any>(url:string,apiKey:string):Promise<T[]>{
 const out:T[]=[];
 let start=0;
 while(true){
  const sep=url.includes("?")?"&":"?";
  const resp=await fetch(`${url}${sep}limit=100&start=${start}`,{
   headers:{"Zotero-API-Version":"3","Zotero-API-Key":apiKey,"Accept":"application/json"},
   signal:AbortSignal.timeout(30000),
  });
  if(!resp.ok)throw new Error(`Zotero Web API 请求失败（HTTP ${resp.status}）`);
  const batch=await resp.json() as T[];
  if(!Array.isArray(batch)||!batch.length)break;
  out.push(...batch);
  if(batch.length<100)break;
  start+=batch.length;
 }
 return out;
}

async function loadFromZoteroWebApi():Promise<ZoteroSyncItem[]>{
 const cfg=zoteroWebConfig();
 if(!cfg.configured)throw new Error("400|服务端尚未配置 ZOTERO_USER_ID 与 ZOTERO_API_KEY，请先使用本地同步脚本或导入 Zotero 分类清单 JSON");
 const base=`https://api.zotero.org/users/${cfg.userId}`;
 const cols=await fetchAllZoteroWeb(`${base}/collections`,cfg.apiKey);
 const colMap=new Map<string,any>(cols.map((c:any)=>[c.key,c]));
 const pathOf=(key:string):string[]=>{
  const out:string[]=[];
  const seen=new Set<string>();
  let cur:any=colMap.get(key);
  while(cur&&!seen.has(cur.key)){
   seen.add(cur.key);
   out.unshift(String(cur.data?.name||""));
   cur=cur.data?.parentCollection?colMap.get(cur.data.parentCollection):null;
  }
  return out;
 };

 const targetColKeys=cols
  .filter((c:any)=>{
   const p=pathOf(c.key);
   return p.includes(ZOTERO_EVENT_COLLECTION)||p.includes(ZOTERO_SHARED_COLLECTION);
  })
  .map((c:any)=>c.key);

 const itemMap=new Map<string,any>();
 for(const ck of targetColKeys){
  const items=await fetchAllZoteroWeb(`${base}/collections/${ck}/items/top`,cfg.apiKey);
  for(const it of items){
   if(it?.data?.itemType==="attachment"||it?.data?.itemType==="note")continue;
   itemMap.set(it.key,it);
  }
 }

 const out:ZoteroSyncItem[]=[];
 for(const it of itemMap.values()){
  const d=it.data||{};
  const children=await fetchAllZoteroWeb(`${base}/items/${it.key}/children`,cfg.apiKey);
  const attachments:ZoteroAttachmentInput[]=children
   .filter((c:any)=>c?.data?.itemType==="attachment"&&c?.data?.filename)
   .map((c:any)=>({key:c.key,filename:c.data.filename,contentType:c.data.contentType}));
  const authors=(Array.isArray(d.creators)?d.creators:[])
   .map((c:any)=>c.name||[c.lastName,c.firstName].filter(Boolean).join(" "))
   .filter(Boolean)
   .join(", ");
  out.push({
   zoteroKey:it.key,
   title:String(d.title||""),
   itemType:String(d.itemType||"journalArticle"),
   authors,
   year:String(d.date||"").match(/\d{4}/)?.[0]||"",
   url:String(d.url||""),
   doi:String(d.DOI||""),
   abstract:String(d.abstractNote||""),
   tags:(Array.isArray(d.tags)?d.tags:[]).map((t:any)=>String(t?.tag||"")).filter(Boolean),
   collectionPaths:(Array.isArray(d.collections)?d.collections:[]).map(pathOf).filter((p:string[])=>p.length>0),
   attachments,
  });
 }
 return out;
}

export async function GET(request:Request){
 try{
  await context(request);
  const cfg=zoteroWebConfig();
  return ok({
   configured:cfg.configured,
   userIdSet:Boolean(cfg.userId),
   eventCollection:ZOTERO_EVENT_COLLECTION,
   sharedCollection:ZOTERO_SHARED_COLLECTION,
   coreAreas:CORE_STUDY_AREA_RULES.map(({key,label,matchers})=>({key,label,matchers})),
  });
 }catch(e){return fail(e);}
}

export async function POST(request:Request){
 try{
  const {owner,db}=await context(request,true);
  const raw=await request.text();
  if(raw.length>4000000)throw new Error("413|同步清单过大，请分批导入");
  const body=JSON.parse(raw) as any;
  const dryRun=Boolean(body?.dryRun);

  let items:ZoteroSyncItem[];
  if(body?.action==="sync-webapi"){
   items=await loadFromZoteroWebApi();
  }else if(body?.action==="sync-payload"){
   if(!Array.isArray(body.items))throw new Error("400|缺少 Zotero 文献条目列表 items");
   items=body.items as ZoteroSyncItem[];
  }else{
   throw new Error("400|不支持的 Zotero 同步操作");
  }

  const rows=await db.prepare("SELECT * FROM records WHERE owner=? AND type IN ('source','case') AND deleted_at IS NULL").bind(owner).all();
  const parsed=rows.results.map(parseRow);
  const sources=parsed.filter(r=>r.type==="source");
  const cases=parsed.filter(r=>r.type==="case");

  const now=new Date().toISOString();
  const plan=planZoteroSourceSync(items,sources,cases,now);

  if(!dryRun){
   const stmts:any[]=[];
   for(const item of plan.toCreate){
    validate("source",item.data);
    const json=JSON.stringify(item.data);
    stmts.push(
     db.prepare("INSERT OR IGNORE INTO records(owner,id,type,data,version,created_at,updated_at) VALUES(?,?,?,?,1,?,?)")
      .bind(owner,item.id,"source",json,now,now),
     db.prepare("INSERT OR IGNORE INTO revisions VALUES(?,?,1,?,?,?)")
      .bind(owner,item.id,json,"Zotero 分类同步创建",now),
    );
   }
   for(const item of plan.toUpdate){
    validate("source",item.data);
    const json=JSON.stringify(item.data);
    const nextV=item.version+1;
    stmts.push(
     db.prepare("UPDATE records SET data=?,version=?,updated_at=? WHERE owner=? AND id=? AND version=?")
      .bind(json,nextV,now,owner,item.id,item.version),
     db.prepare("INSERT INTO revisions VALUES(?,?,?,?,?,?)")
      .bind(owner,item.id,nextV,json,"Zotero 分类同步更新",now),
    );
   }
   // Execute in batches of 40 statements for D1/SQLite safety
   for(let i=0;i<stmts.length;i+=40){
    await db.batch(stmts.slice(i,i+40));
   }
  }

  return ok({
   dryRun,
   eventCollection:ZOTERO_EVENT_COLLECTION,
   sharedCollection:ZOTERO_SHARED_COLLECTION,
   created:plan.toCreate.length,
   updated:plan.toUpdate.length,
   skipped:plan.skipped.length,
   eventItems:plan.toCreate.filter(x=>x.scope==="event").length+plan.toUpdate.filter(x=>x.scope==="event").length,
   sharedItems:plan.toCreate.filter(x=>x.scope==="shared").length+plan.toUpdate.filter(x=>x.scope==="shared").length,
   details:{
    toCreate:plan.toCreate.slice(0,50).map(x=>({id:x.id,zoteroKey:x.zoteroKey,title:x.data.title,scope:x.scope,eventIds:x.data.eventIds})),
    toUpdate:plan.toUpdate.slice(0,50).map(x=>({id:x.id,zoteroKey:x.zoteroKey,title:x.data.title,scope:x.scope,eventIds:x.data.eventIds})),
    skipped:plan.skipped.slice(0,50),
   },
  });
 }catch(e){return fail(e);}
}
