import type {Entry,SourceData} from "../domain";
import {sourceEventIds,floodEvents} from "../event-library.ts";
import {sourceFiles} from "../evidence.ts";
import {ZOTERO_ROOT} from "../device-paths.ts";
import type {MaterialRow} from "../material-library";

export const groups=[
 ["paper","研究论文"],["report","报告与新闻"],["interview","专家访谈"],
 ["geo","地理与设施"],["data","数据与说明"],["notes","研究记录"],["other","其他来源"]
] as const;
export type Group=typeof groups[number][0]|"all";
type Registration={zoteroKey?:string;pdfAttachmentKeys?:string[];pdfVersion?:string;pdfSha256?:string};

export function groupOf(d:SourceData):Group{
 const type=d.sourceType||"";
 if(/研究论文|期刊论文|学位论文/.test(type))return "paper";
 if(/访谈|专家/.test(type))return "interview";
 if(/报告|通报|新闻/.test(type))return "report";
 if(/地理|设施|GIS/i.test(type)||d.category==="geography")return "geo";
 if(/研究整理|研究记录|笔记/.test(type))return "notes";
 if(/数据|说明|补充材料/.test(type))return "data";
 return "other";
}

// The picker and the actual import must agree on which local files are usable.
export function sourceAttachments(e:Entry,row?:MaterialRow){
 const s=e.data as SourceData&{registration?:Registration},reg=s.registration;
 const refs=(row?sourceFiles(row):s.localFiles||[]).filter(f=>/\.(pdf|md|txt)$/i.test(f.name)&&!/(supplement(ary)?|补充材料|supporting information)/i.test(f.name));
 const keys=[...new Set<string>([...(Array.isArray(reg?.pdfAttachmentKeys)?reg.pdfAttachmentKeys:[]),...refs.filter(f=>f.rootId===ZOTERO_ROOT).map(f=>f.path.split('/')[0])].filter(k=>/^[A-Z0-9]{8}$/.test(k)))];
 return {refs,keys,reg};
}

const normalize=(value:string)=>value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");
export function indexSources(sources:Entry[],rows:MaterialRow[],cases:Entry[],demo=false){
 const events=floodEvents(cases,demo);
 const byId=new Map(events.map(e=>[e.id,e]));
 const bySource=new Map(rows.flatMap(row=>row.sources.map(s=>[s.id,row] as const)));
 const items=sources.filter(e=>!e.deletedAt&&e.type==="source").map(entry=>{
  const d=entry.data as SourceData,row=bySource.get(entry.id);
  const {refs,keys,reg}=sourceAttachments(entry,row);
  const file=keys.length?"zotero":refs.some(r=>/\.pdf$/i.test(r.name))?"pdf":refs.length?"text":"none";
  const year=d.year?.match(/\d{4}/)?.[0]||"";
  const ids=row?.eventIds??sourceEventIds(d,cases);
  const shared=row?.shared??d.eventScope==="shared";
  const scopes=[...(ids.length?["event"]:[]),...(shared?["shared"]:[]),...(!shared&&!ids.length?["unassigned"]:[])];
  const names=ids.map(id=>byId.get(id)?.title||"已归档事件");
  if(shared)names.push("跨事件通用资料");
  if(!names.length)names.push("待归属资料");
  const search=[d.title,d.doi,d.authors,d.year,d.sourceType,reg?.zoteroKey,...keys,...names,
   ...ids.map(id=>byId.get(id)?.country),...refs.map(f=>f.name)].filter(Boolean).map(value=>normalize(value!)).join(" ");
  return {entry,d,group:groupOf(d),ids,scopes,names,file,year,search,version:reg?.pdfVersion,duplicate:(row?.sources.length||0)>1};
 });
 return {items,events};
}

export type Choice=ReturnType<typeof indexSources>["items"][number];
export type Filters={query:string;scope:string;eventId:string;year:string;file:string};
export const emptyFilters:Filters={query:"",scope:"all",eventId:"",year:"",file:""};
export function filterChoices(items:Choice[],f:Filters){
 const terms=f.query.trim().split(/\s+/).map(normalize).filter(Boolean);
 return items.filter(i=>
  (f.scope==="all"||i.scopes.includes(f.scope))&&
  (f.scope!=="event"||!f.eventId||i.ids.includes(f.eventId))&&
  (!f.year||f.year===(i.year||"unknown"))&&
  (!f.file||(f.file==="linked"?i.file!=="none":i.file===f.file))&&
  terms.every(term=>i.search.includes(term))
 ).sort((a,b)=>Number(a.file==="none")-Number(b.file==="none")||b.year.localeCompare(a.year)||a.d.title.localeCompare(b.d.title,"zh-CN"));
}
