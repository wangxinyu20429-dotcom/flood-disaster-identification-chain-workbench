import type {CaseData,Entry,SourceData} from "./domain";

export const ZHENGZHOU_EVENT="zhengzhou720";
export type FloodEvent={id:string;title:string;country:string;date:string;summary:string;caseId?:string;local:boolean};
export function floodEvents(cases:Entry[],demo=false):FloodEvent[]{
 const builtin: FloodEvent={id:ZHENGZHOU_EVENT,title:"郑州“7·20”特大暴雨洪涝",country:"中国 · 河南郑州",date:"2021-07-17 至 2021-07-23",summary:"调查报告、同期通报、雨水情、遥感与设施资料，按同一次洪涝事件归档。",local:true};
 const rows=cases.filter(c=>!c.deletedAt&&Boolean(c.data.demo)===demo);
 const linked=rows.find(c=>(c.data as CaseData).catalogueKey===ZHENGZHOU_EVENT);
 if(linked)builtin.caseId=linked.id;
 return [...(demo?[]:[builtin]),...rows.filter(c=>!(c.data as CaseData).catalogueKey).map(c=>{const d=c.data as CaseData;return {id:c.id,title:d.title,country:d.country,date:d.date,summary:d.summary,caseId:c.id,local:false};})];
}
export function sourceEventIds(d:SourceData,cases:Entry[]=[]):string[]{
 if(d.eventScope==="shared")return [];
 const raw=d.eventIds!==undefined?d.eventIds:d.caseIds?.length?d.caseIds:d.localFiles?.some(f=>f.rootId===ZHENGZHOU_EVENT)?[ZHENGZHOU_EVENT]:[];
 return [...new Set(raw.map(id=>(cases.find(c=>c.id===id)?.data as CaseData|undefined)?.catalogueKey||id))];
}
export function inEvent(d:SourceData,id:string,cases:Entry[]=[]){
 if(id==="all")return true;
 if(id==="shared")return d.eventScope==="shared";
 const ids=sourceEventIds(d,cases);
 if(id==="unassigned")return d.eventScope!=="shared"&&!ids.length;
 return ids.includes(id);
}
export function eventLabels(d:SourceData,cases:Entry[],demo=false){
 if(d.eventScope==="shared")return "跨事件通用资料";
 const events=floodEvents(cases,demo);
 return sourceEventIds(d,cases).map(id=>events.find(e=>e.id===id)?.title||"已归档事件").join("；")||"待归属事件";
}
