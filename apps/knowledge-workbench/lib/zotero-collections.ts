import type {CaseData,Entry,LocalFileRef,SourceData} from "./domain.ts";
import {ZOTERO_NAME,ZOTERO_ROOT} from "./device-paths.ts";
import {ZHENGZHOU_EVENT} from "./event-library.ts";

export const ZOTERO_EVENT_COLLECTION="事件集文献";
export const ZOTERO_SHARED_COLLECTION="跨事件通用资料文献";

export type StudyAreaRule={
 key:string;
 label:string;
 matchers:string[];
 builtinId?:string;
};

export const CORE_STUDY_AREA_RULES:StudyAreaRule[]=[
 {
  key:"zhengzhou720",
  label:"郑州“7·20”特大暴雨洪涝",
  matchers:["郑州","7·20","7.20","郑州720","zhengzhou"],
  builtinId:ZHENGZHOU_EVENT,
 },
 {
  key:"haihe257",
  label:"海河“25·7”区域性大洪水（含密云“7·28”）",
  matchers:["25·7","25.7","海河25·7","密云","7·28","7.28","潮白河","miyun"],
 },
 {
  key:"haihe237",
  label:"海河“23·7”流域性特大洪水（拒马河过程）",
  matchers:["23·7","23.7","海河23","拒马河","juma","琢州","涿州","zhuozhou"],
 },
 {
  key:"raoyang2022",
  label:"绕阳河下游—辽河汇流区2022年曙四联段溃口洪水",
  matchers:["绕阳河","曙四联","辽河汇流","raoyang","shusilian","盘锦"],
 },
 {
  key:"huludao2024",
  label:"葫芦岛市2024年“8·20”洪涝",
  matchers:["葫芦岛","8·20","8.20","huludao","建昌","绥中"],
 },
];

export type ZoteroAttachmentInput={
 key:string;
 filename:string;
 contentType?:string;
 size?:number;
};

export type ZoteroSyncItem={
 zoteroKey:string;
 title:string;
 itemType?:string;
 authors?:string;
 year?:string;
 url?:string;
 doi?:string;
 abstract?:string;
 tags?:string[];
 collectionPaths:string[][];
 attachments?:ZoteroAttachmentInput[];
};

export type SyncSourceData=SourceData&{
 registration?:{
  zoteroKey?:string;
  pdfAttachmentKeys?:string[];
  zoteroCollections?:string[];
  syncedAt?:string;
  pdfVersion?:string;
  pdfSha256?:string;
 };
};

export type ZoteroClassification={
 eventScope:"event"|"shared";
 eventIds:string[];
 caseIds:string[];
 collections:string[];
};

const norm=(s:string)=>s.normalize("NFKC").toLowerCase().replace(/[\s·•._—\-“”"'（）()]/g,"");
const normSpaced=(s:string)=>s.normalize("NFKC").toLowerCase().replace(/['“”"（）()]/g," ").replace(/\s+/g," ");
const matchesRuleToken=(rawLower:string,compact:string,token:string)=>{
 if(/[·.]/.test(token)){
  const parts=token.split(/[·.]/).map(x=>x.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"));
  return new RegExp(`(?:^|[^\\d])${parts.join("[·.\\-]")}(?:[^\\d]|$)`,'i').test(rawLower);
 }
 return compact.includes(norm(token));
};
const normDoi=(s:string)=>s.trim().replace(/^https?:\/\/(?:dx\.)?doi\.org\//i,"").replace(/^doi:\s*/i,"").toLowerCase();

export function resolveStudyAreaEventId(collectionName:string,cases:Entry[]=[]):{eventId:string;caseId?:string}|null{
 const target=norm(collectionName);
 if(!target)return null;

 const liveCases=cases.filter(c=>c.type==="case"&&!c.deletedAt&&!c.data.demo);
 for(const c of liveCases){
  const d=c.data as CaseData;
  if(norm(d.title)===target||d.catalogueKey&&norm(d.catalogueKey)===target){
   return {eventId:d.catalogueKey||c.id,caseId:d.catalogueKey?undefined:c.id};
  }
 }

 for(const rule of CORE_STUDY_AREA_RULES){
  if(rule.matchers.some(m=>target.includes(norm(m)))){
   if(rule.builtinId)return {eventId:rule.builtinId};
   const matchedCase=liveCases.find(c=>{
    const t=norm((c.data as CaseData).title);
    return rule.matchers.slice(0,2).some(m=>t.includes(norm(m)))||t.includes(norm(rule.label.slice(0,6)));
   });
   if(matchedCase)return {eventId:matchedCase.id,caseId:matchedCase.id};
  }
 }

 const fuzzy=liveCases.find(c=>{
  const t=norm((c.data as CaseData).title);
  return t.length>=4&&(t.includes(target)||target.includes(t));
 });
 if(fuzzy){
  const d=fuzzy.data as CaseData;
  return {eventId:d.catalogueKey||fuzzy.id,caseId:d.catalogueKey?undefined:fuzzy.id};
 }
 return null;
}

export function inferEventIdsFromText(text:string,cases:Entry[]=[]):{eventIds:string[];caseIds:string[]}{
 const normalized=norm(text);
 const rawLower=normSpaced(text);
 if(!normalized)return {eventIds:[],caseIds:[]};
 const liveCases=cases.filter(c=>c.type==="case"&&!c.deletedAt&&!c.data.demo);
 const eventIds=new Set<string>();
 const caseIds=new Set<string>();
 for(const rule of CORE_STUDY_AREA_RULES){
  if(rule.matchers.some(m=>matchesRuleToken(rawLower,normalized,m))){
   if(rule.builtinId){
    eventIds.add(rule.builtinId);
   }else{
    const matchedCase=liveCases.find(c=>{
     const t=norm((c.data as CaseData).title);
     return rule.matchers.slice(0,2).some(m=>t.includes(norm(m)))||t.includes(norm(rule.label.slice(0,6)));
    });
    if(matchedCase){
     eventIds.add(matchedCase.id);
     caseIds.add(matchedCase.id);
    }
   }
  }
 }
 return {eventIds:[...eventIds],caseIds:[...caseIds]};
}

export function classifyZoteroPaths(collectionPaths:string[][],cases:Entry[]=[],metaText=""):ZoteroClassification|null{
 const paths=(collectionPaths||[]).filter(p=>Array.isArray(p)&&p.length>0);
 const eventPaths=paths.filter(p=>p.some(seg=>norm(seg)===norm(ZOTERO_EVENT_COLLECTION)));
 const sharedPaths=paths.filter(p=>p.some(seg=>norm(seg)===norm(ZOTERO_SHARED_COLLECTION)));
 const flat=paths.map(p=>p.join(" / "));

 if(eventPaths.length){
  const eventIds=new Set<string>();
  const caseIds=new Set<string>();
  for(const p of eventPaths){
   const idx=p.findIndex(seg=>norm(seg)===norm(ZOTERO_EVENT_COLLECTION));
   const descendants=p.slice(idx+1);
   for(const seg of descendants){
    if(seg==="其他洪涝事件")continue;
    const hit=resolveStudyAreaEventId(seg,cases);
    if(hit){
     eventIds.add(hit.eventId);
     if(hit.caseId)caseIds.add(hit.caseId);
    }
   }
  }
  // When 「事件集文献」 has no study-area subfolders, infer study areas from title/abstract/tags
  if(!eventIds.size&&metaText.trim()){
   const inferred=inferEventIdsFromText(metaText,cases);
   for(const id of inferred.eventIds)eventIds.add(id);
   for(const id of inferred.caseIds)caseIds.add(id);
  }
  return {
   eventScope:"event",
   eventIds:[...eventIds],
   caseIds:[...caseIds],
   collections:[...new Set(flat)],
  };
 }

 if(sharedPaths.length){
  return {
   eventScope:"shared",
   eventIds:[],
   caseIds:[],
   collections:[...new Set(flat)],
  };
 }

 return null;
}

function sourceTypeOf(itemType?:string):string{
 if(!itemType)return "研究论文";
 if(/journalArticle|conferencePaper|preprint/i.test(itemType))return "研究论文";
 if(/thesis/i.test(itemType))return "学位论文";
 if(/report/i.test(itemType))return "官方报告";
 if(/newspaperArticle|webpage|blogPost/i.test(itemType))return "新闻通报";
 return "研究论文";
}

function attachmentRefs(attachments:ZoteroAttachmentInput[]=[]):{refs:LocalFileRef[];keys:string[]}{
 const refs:LocalFileRef[]=[],keys:string[]=[];
 for(const a of attachments){
  const k=String(a.key||"").trim().toUpperCase();
  if(!/^[A-Z0-9]{8}$/.test(k))continue;
  const filename=String(a.filename||`${k}.pdf`).trim();
  if(!/\.(pdf|md|txt)$/i.test(filename))continue;
  const rel=`${k}/${filename}`;
  if(!refs.some(r=>r.path===rel)){
   refs.push({rootId:ZOTERO_ROOT,rootName:ZOTERO_NAME,path:rel,name:filename,size:Number(a.size||0),lastModified:0});
  }
  if(!keys.includes(k))keys.push(k);
 }
 return {refs,keys};
}

export type SyncPlan={
 toCreate:{id:string;data:SyncSourceData;zoteroKey:string;scope:"event"|"shared"}[];
 toUpdate:{id:string;version:number;data:SyncSourceData;zoteroKey:string;scope:"event"|"shared"}[];
 skipped:{zoteroKey:string;title:string;reason:string}[];
};

export function planZoteroSourceSync(
 items:ZoteroSyncItem[],
 existingSources:Entry[],
 cases:Entry[],
 now=new Date().toISOString(),
):SyncPlan{
 const active=existingSources.filter(e=>e.type==="source"&&!e.deletedAt&&!e.data.demo);
 const byZKey=new Map<string,Entry>();
 const byDoi=new Map<string,Entry>();
 const byTitle=new Map<string,Entry>();
 for(const e of active){
  const d=e.data as SyncSourceData;
  const zk=d.registration?.zoteroKey?.trim().toUpperCase();
  if(zk&&!byZKey.has(zk))byZKey.set(zk,e);
  const doi=d.doi?normDoi(d.doi):"";
  if(doi&&!byDoi.has(doi))byDoi.set(doi,e);
  const nt=d.title?norm(d.title):"";
  if(nt&&!byTitle.has(nt))byTitle.set(nt,e);
 }

 const toCreate:SyncPlan["toCreate"]=[];
 const toUpdate:SyncPlan["toUpdate"]=[];
 const skipped:SyncPlan["skipped"]=[];
 const seenKeys=new Set<string>();
 const queuedUpdates=new Map<string,SyncPlan["toUpdate"][number]>();
 const createdDoiMap=new Map<string,SyncPlan["toCreate"][number]>();
 const ordered=[...items].sort((a,b)=>(b.attachments?.length||0)-(a.attachments?.length||0));

 for(const item of ordered){
  const zk=String(item.zoteroKey||"").trim().toUpperCase();
  const title=String(item.title||"").trim();
  if(!/^[A-Z0-9]{8}$/.test(zk)||!title){
   skipped.push({zoteroKey:zk||"-",title:title||"-",reason:"缺少有效 Zotero 条目键或标题"});
   continue;
  }
  if(seenKeys.has(zk)){
   skipped.push({zoteroKey:zk,title,reason:"同批重复条目"});
   continue;
  }
  seenKeys.add(zk);

  const metaText=[title,item.abstract||"",item.doi||"",...(item.tags||[])].join(" ");
  const cls=classifyZoteroPaths(item.collectionPaths,cases,metaText);
  if(!cls){
   skipped.push({zoteroKey:zk,title,reason:`不在「${ZOTERO_EVENT_COLLECTION}」或「${ZOTERO_SHARED_COLLECTION}」分类内`});
   continue;
  }

  const doi=item.doi?normDoi(item.doi):"";
  const {refs,keys}=attachmentRefs(item.attachments);
  const hit=byZKey.get(zk)||(doi?byDoi.get(doi):undefined)||byTitle.get(norm(title));

  if(hit){
   const queued=queuedUpdates.get(hit.id);
   if(queued){
    // Merge any additional attachments/collections into the already-queued update without emitting a duplicate revision
    const qData=queued.data;
    const qReg=qData.registration||{};
    for(const r of refs){
     if(!(qData.localFiles||[]).some(x=>x.rootId===r.rootId&&x.path===r.path))qData.localFiles=[...(qData.localFiles||[]),r];
    }
    qReg.pdfAttachmentKeys=[...new Set([...(qReg.pdfAttachmentKeys||[]),...keys])];
    qReg.zoteroCollections=[...new Set([...(qReg.zoteroCollections||[]),...cls.collections])];
    if(qData.eventScope==="event"){
     qData.eventIds=[...new Set([...(qData.eventIds||[]),...cls.eventIds])];
     qData.caseIds=[...new Set([...(qData.caseIds||[]),...cls.caseIds])];
    }
    skipped.push({zoteroKey:zk,title,reason:"同批同 DOI/标题已合并更新"});
    continue;
   }
   const prev=structuredClone(hit.data) as SyncSourceData;
   const prevReg=prev.registration||{};
   const mergedFiles=[...(prev.localFiles||[])];
   for(const r of refs){
    if(!mergedFiles.some(x=>x.rootId===r.rootId&&x.path===r.path))mergedFiles.push(r);
   }
   const mergedKeys=[...new Set([...(prevReg.pdfAttachmentKeys||[]),...keys])];
   const mergedCols=[...new Set([...(prevReg.zoteroCollections||[]),...cls.collections])];

   const nextScope=cls.eventScope;
   const nextEventIds=nextScope==="shared"?[]:[...new Set([...(prev.eventIds||[]),...cls.eventIds])];
   const nextCaseIds=nextScope==="shared"?[]:[...new Set([...(prev.caseIds||[]),...cls.caseIds])];
   const nextZKey=(keys.length||!prevReg.zoteroKey)?zk:prevReg.zoteroKey;

   const changed=
    prevReg.zoteroKey!==nextZKey||
    mergedFiles.length!==(prev.localFiles||[]).length||
    mergedKeys.length!==(prevReg.pdfAttachmentKeys||[]).length||
    prev.eventScope!==nextScope||
    nextEventIds.length!==(prev.eventIds||[]).length||
    (!prev.doi&&doi)||
    (!prev.url&&item.url);

   if(!changed){
    skipped.push({zoteroKey:zk,title,reason:"已存在且信息一致"});
    continue;
   }

   prev.localFiles=mergedFiles;
   prev.eventScope=nextScope;
   prev.eventIds=nextEventIds;
   prev.caseIds=nextCaseIds;
   if(!prev.doi&&doi)prev.doi=doi;
   if(!prev.url&&item.url)prev.url=item.url;
   if(!prev.authors&&item.authors)prev.authors=item.authors;
   if(!prev.year&&item.year)prev.year=item.year;
   prev.registration={
    ...prevReg,
    zoteroKey:nextZKey,
    pdfAttachmentKeys:mergedKeys,
    zoteroCollections:mergedCols,
    syncedAt:now,
   };
   const entry={id:hit.id,version:hit.version,data:prev,zoteroKey:nextZKey,scope:nextScope};
   queuedUpdates.set(hit.id,entry);
   toUpdate.push(entry);
  }else{
   if(doi&&createdDoiMap.has(doi)){
    skipped.push({zoteroKey:zk,title,reason:"同批同 DOI 已规划新建"});
    continue;
   }
   const data:SyncSourceData={
    title,
    sourceType:sourceTypeOf(item.itemType),
    authors:String(item.authors||"").trim(),
    year:String(item.year||"").trim(),
    url:String(item.url||(doi?`https://doi.org/${doi}`:"")).trim(),
    doi,
    notes:`由 Zotero 分类「${cls.collections.join("；")}」同步登记。`,
    files:[],
    category:"knowledge",
    eventScope:cls.eventScope,
    eventIds:cls.eventIds,
    caseIds:cls.caseIds,
    localFiles:refs,
    demo:false,
    registration:{
     zoteroKey:zk,
     pdfAttachmentKeys:keys,
     zoteroCollections:cls.collections,
     syncedAt:now,
    },
   };
   const entry={id:`zotero-${zk.toLowerCase()}`,data,zoteroKey:zk,scope:cls.eventScope};
   if(doi)createdDoiMap.set(doi,entry);
   toCreate.push(entry);
  }
 }

 return {toCreate,toUpdate,skipped};
}
