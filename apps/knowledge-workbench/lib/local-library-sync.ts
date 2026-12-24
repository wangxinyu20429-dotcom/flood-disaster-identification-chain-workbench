import crypto from "node:crypto";
import type {Entry,LocalFileRef,SourceData} from "./domain.ts";
import {CASE_NAME,CASE_ROOT,DEVICE_NAME,DEVICE_ROOT,LIBRARY_DIR} from "./device-paths.ts";
import {validLocalPath} from "./source-categories.ts";
import {resolveStudyAreaEventId} from "./zotero-collections.ts";
import catalogue from "./zhengzhou-catalogue.json" with {type:"json"};

export type ScannedLibraryFile={
 folderName:string;
 path:string;
 name:string;
 size:number;
 lastModified:number;
};

export type LocalLibrarySyncPlan={
 toCreate:{id:string;data:SourceData;eventIds:string[]}[];
 toUpdate:{id:string;version:number;data:SourceData;eventIds:string[]}[];
 skipped:{path:string;reason:string}[];
};

const norm=(s:string)=>s.normalize("NFKC").toLowerCase().replace(/[\s·•._—\-“”"'（）()]/g,"");

const IGNORED_EXT_RE=/\.(?:xml|ovr|tfw|cpg|prj|shx|dbf|sbn|sbx|aux|tmp|bak|ds_store)$/i;
const IGNORED_NAME_RE=/^(?:获取失败\.txt|thumbs\.db|\.ds_store)$/i;
const GENERIC_BASE_RE=/^(?:readme|说明|数据说明|数值差异及证据说明|manifest|index|source_stac|查询参数|请求url|原始接口响应|layers|summary)$/i;
const SENTINEL_SCENE_RE=/(?:^|\/)((?:S1[AB]|S2[AB])_[^/]+)\/[^/]+$/i;

export function isIgnoredLibraryFile(relPath:string,fileName:string){
 const rel=relPath.replaceAll("\\","/");
 if(/(?:^|\/)[^/]+\.gdb(?:\/|$)/i.test(rel))return true;
 if(IGNORED_NAME_RE.test(fileName)||IGNORED_EXT_RE.test(fileName))return true;
 return false;
}

function deriveLibraryTitle(folderName:string,relInEvent:string,fileName:string){
 const sceneMatch=relInEvent.match(SENTINEL_SCENE_RE);
 if(sceneMatch)return sceneMatch[1];
 const base=fileName.replace(/\.[^.]+$/,"").trim();
 const parts=relInEvent.split("/").filter(Boolean);
 if(GENERIC_BASE_RE.test(base)){
  const parent=parts.length>=2?parts[parts.length-2]:folderName;
  return `${parent} · ${base}`;
 }
 return base;
}

function inferSourceMeta(folderName:string,relInEvent:string,fileName:string):{sourceType:string;category:string}{
 const lower=fileName.toLowerCase();
 const sub=relInEvent.split("/")[0]||"";
 if(SENTINEL_SCENE_RE.test(relInEvent))return {sourceType:"地理与设施数据",category:"geography"};
 if(sub.startsWith("00_"))return {sourceType:/\.(csv|xlsx?|json)$/i.test(lower)?"数据表/数据文件":"数据使用说明",category:"identification"};
 if(sub.startsWith("01_"))return {sourceType:/新华社|央视|南方周末|记者|新闻|报道/.test(fileName)?"新闻通报":"官方报告",category:"event"};
 if(sub.startsWith("02_"))return {sourceType:/\.(pdf|html|md)$/i.test(lower)&&!/说明|清单/.test(fileName)?"官方报告":"数据表/数据文件",category:"event"};
 if(sub.startsWith("03_"))return {sourceType:/\.(pdf|html|md)$/i.test(lower)&&/通报|报告|测绘/.test(fileName)?"官方报告":"地理与设施数据",category:"geography"};
 if(sub.startsWith("04_"))return {sourceType:/\.(pdf|html|md)$/i.test(lower)&&!/说明|查询/.test(fileName)?(/报纸|记者|现场/.test(fileName)?"新闻通报":"官方报告"):"地理与设施数据",category:"geography"};
 if(sub.startsWith("05_"))return {sourceType:/\.(csv|xlsx?|json)$/i.test(lower)?"数据表/数据文件":"官方报告",category:"event"};
 if(sub.startsWith("06_"))return {sourceType:/\.(csv|xlsx?|json)$/i.test(lower)?"数据表/数据文件":"研究论文",category:"knowledge"};
 if(sub.startsWith("07_"))return {sourceType:/\.(html|md|pdf)$/i.test(lower)&&/发布会|报告/.test(fileName)?"官方报告":"数据使用说明",category:"identification"};
 if(sub.startsWith("08_"))return {sourceType:/\.(geojson|shp|tif|tiff|gpkg|json|pdf|png)$/i.test(lower)?"地理与设施数据":"数据使用说明",category:"geography"};
 if(sub.startsWith("09_"))return {sourceType:/\.(csv|xlsx?|json)$/i.test(lower)?"数据表/数据文件":"事件记录",category:"event"};
 if(/\.(csv|xlsx?|nc)$/i.test(lower))return {sourceType:"数据表/数据文件",category:"geography"};
 if(/调查|复盘|抗洪|抢险|总结|报告|应急|规划/.test(fileName))return {sourceType:"官方报告",category:"event"};
 if(/通报|新闻|公告/.test(fileName))return {sourceType:"新闻通报",category:"event"};
 if(/\.(geojson|shp|tif|tiff|gpkg)$/i.test(lower))return {sourceType:"地理与设施数据",category:"geography"};
 if(/说明|README/i.test(fileName))return {sourceType:"数据使用说明",category:"identification"};
 return {sourceType:"研究论文",category:"knowledge"};
}

export function planLocalLibrarySync(
 scannedFiles:ScannedLibraryFile[],
 existingSources:Entry[],
 cases:Entry[],
 now=new Date().toISOString(),
):LocalLibrarySyncPlan{
 const cataloguePaths=new Set((catalogue.files||[]).map((f:any)=>String(f.path||"").replaceAll("\\","/").toLowerCase()));
 const active=existingSources.filter(e=>e.type==="source"&&!e.deletedAt&&!e.data.demo);

 const byPath=new Map<string,Entry>();
 const byEventAndTitle=new Map<string,Entry>();
 for(const e of active){
  const d=e.data as SourceData;
  for(const f of d.localFiles||[]){
   byPath.set(`${f.rootId}:${f.path.replaceAll("\\","/").toLowerCase()}`,e);
  }
  if(d.title){
   const evs=[...(d.eventIds||[]),...(d.caseIds||[])];
   if(!evs.length){
    byEventAndTitle.set(`::${norm(d.title)}`,e);
   }else{
    for(const eid of evs)byEventAndTitle.set(`${eid}::${norm(d.title)}`,e);
   }
  }
 }

 const toCreate:LocalLibrarySyncPlan["toCreate"]=[];
 const toUpdate:LocalLibrarySyncPlan["toUpdate"]=[];
 const skipped:LocalLibrarySyncPlan["skipped"]=[];
 const seenPaths=new Set<string>();
 const queuedUpdates=new Map<string,LocalLibrarySyncPlan["toUpdate"][number]>();

 for(const f of scannedFiles){
  const rel=String(f.path||"").replaceAll("\\","/").replace(/^\/+/,"");
  const folderName=String(f.folderName||"").trim();
  const name=String(f.name||rel.split("/").pop()||"").trim();
  if(!folderName||!name||!validLocalPath(rel)){
   skipped.push({path:rel||name||"-",reason:"路径无效"});
   continue;
  }
  if(isIgnoredLibraryFile(rel,name)){
   skipped.push({path:rel,reason:"附属元数据或GIS工程内部文件已跳过"});
   continue;
  }
  if(seenPaths.has(rel.toLowerCase())){
   skipped.push({path:rel,reason:"同批重复文件"});
   continue;
  }
  seenPaths.add(rel.toLowerCase());

  const resolved=resolveStudyAreaEventId(folderName,cases);
  if(!resolved){
   skipped.push({path:rel,reason:`未匹配到「${folderName}」对应的洪涝事件档案，请先在工作台建立对应事件`});
   continue;
  }

  // Keep existing static catalogue entries in 郑州720 from duplicating into DB sources
  const zzSub=rel.replace(new RegExp(`^${LIBRARY_DIR}/${CASE_NAME}/`),"").replace(new RegExp(`^${CASE_NAME}/`),"").toLowerCase();
  if(resolved.eventId==="zhengzhou720"&&cataloguePaths.has(zzSub)){
   skipped.push({path:rel,reason:"已在郑州720静态目录清单中登记"});
   continue;
  }

  const ref:LocalFileRef=resolved.eventId==="zhengzhou720"&&rel.startsWith(`${LIBRARY_DIR}/${CASE_NAME}/`)
   ?{rootId:CASE_ROOT,rootName:CASE_NAME,path:rel.slice(LIBRARY_DIR.length+1+CASE_NAME.length+1),name,size:Number(f.size||0),lastModified:Number(f.lastModified||0)}
   :{rootId:DEVICE_ROOT,rootName:DEVICE_NAME,path:rel.startsWith(`${LIBRARY_DIR}/`)?rel:`${LIBRARY_DIR}/${rel}`,name,size:Number(f.size||0),lastModified:Number(f.lastModified||0)};

  const relInEvent=rel.replace(new RegExp(`^(?:${LIBRARY_DIR}/)?${folderName.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")}/`),"");
  const title=deriveLibraryTitle(folderName,relInEvent,name);
  const hit=byPath.get(`${ref.rootId}:${ref.path.toLowerCase()}`)
   ||byEventAndTitle.get(`${resolved.eventId}::${norm(title)}`)
   ||byEventAndTitle.get(`::${norm(title)}`);

  if(hit){
   const queued=queuedUpdates.get(hit.id);
   if(queued){
    const qd=queued.data;
    if(!(qd.localFiles||[]).some(x=>x.rootId===ref.rootId&&x.path===ref.path)){
     qd.localFiles=[...(qd.localFiles||[]),ref];
    }
    skipped.push({path:rel,reason:"已合并至同批待更新条目"});
    continue;
   }
   const prev=structuredClone(hit.data) as SourceData;
   const files=[...(prev.localFiles||[])];
   const idx=files.findIndex(x=>x.rootId===ref.rootId&&x.path===ref.path);
   let fileChanged=false;
   if(idx<0){files.push(ref);fileChanged=true;}
   else if(files[idx].size!==ref.size&&ref.size>0){files[idx]=ref;fileChanged=true;}
   const nextEventIds=[...new Set([...(prev.eventIds||[]),resolved.eventId])];
   const nextCaseIds=resolved.caseId?[...new Set([...(prev.caseIds||[]),resolved.caseId])]:[...(prev.caseIds||[])];
   const idsChanged=nextEventIds.length!==(prev.eventIds||[]).length||nextCaseIds.length!==(prev.caseIds||[]).length;
   if(!fileChanged&&!idsChanged){
    skipped.push({path:rel,reason:"已存在且索引一致"});
    continue;
   }
   prev.localFiles=files;
   prev.eventScope="event";
   prev.eventIds=nextEventIds;
   prev.caseIds=nextCaseIds;
   const entry={id:hit.id,version:hit.version,data:prev,eventIds:nextEventIds};
   queuedUpdates.set(hit.id,entry);
   toUpdate.push(entry);
  }else{
   const slug=crypto.createHash("sha256").update(`${resolved.eventId}:${title}`).digest("base64url").slice(0,24);
   const {sourceType,category}=inferSourceMeta(folderName,relInEvent,name);
   const data:SourceData={
    title,
    sourceType,
    authors:"",
    year:"",
    url:"",
    doi:"",
    notes:`由本地「${LIBRARY_DIR}/${folderName}」文件夹扫描同步（${now.slice(0,10)}）。`,
    files:[],
    category,
    eventScope:"event",
    eventIds:[resolved.eventId],
    caseIds:resolved.caseId?[resolved.caseId]:[],
    localFiles:[ref],
    demo:false,
   };
   const created={id:`local-${slug}`,data,eventIds:[resolved.eventId]};
   toCreate.push(created);
   const fakeEntry={id:created.id,type:"source",version:1,createdAt:now,updatedAt:now,deletedAt:null,data} as Entry;
   byEventAndTitle.set(`${resolved.eventId}::${norm(title)}`,fakeEntry);
   // Track in queuedUpdates so subsequent paired files (.html/.md, scene bands) in the same batch merge cleanly!
   queuedUpdates.set(created.id,{id:created.id,version:1,data:created.data,eventIds:created.eventIds});
  }
 }

 return {toCreate,toUpdate,skipped};
}
