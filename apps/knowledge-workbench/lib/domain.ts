export type Kind="source"|"knowledge"|"case"|"trial";
export type Evidence={anchor?:import('./extraction/engine').Anchor;id:string;sourceId:string;quote:string;page:string;stance:string};
export type Condition={zh?:string;origin?:string;evidenceId?:string;evidence?:import('./extraction/engine').Anchor;logic?:'且'|'或'|'待核';group?:string;id:string;text:string;kind:"必要条件"|"适用条件"|"例外条件"};
export type LocalFileRef={rootId:string;rootName:string;path:string;name:string;size:number;lastModified:number};
export type SourceData={title:string;sourceType:string;authors:string;year:string;url:string;doi:string;notes:string;files:string[];category?:string;caseIds?:string[];eventIds?:string[];eventScope?:"event"|"shared";localFiles?:LocalFileRef[];demo?:boolean};
export type KnowledgeData={priorReview?:{version:number;review:string;reviewer:string;date:string;note:string};englishCause?:string;englishEffect?:string;englishClaim?:string;attribution?:string;polarity?:string;title:string;claim:string;cause:string;effect:string;relation:string;topics:string;scope:string;conditions:Condition[];evidence:Evidence[];progress:string;review:string;status:string;reviewer?:string;reviewDate?:string;reviewNote?:string;knowledgeClass?:string;knowledgeStage?:'candidate'|'curated'|'ai_reviewed'|'screened';aiDisposition?:{decision:string;note:string;date:string;by:string;targets:string[];originalRunId?:string;originalCandidateId?:string};extraction?:any;demo?:boolean};
export type CaseData={spatialStudy?:import("./spatial").Study;reviewedNetwork?:import('./process-network').ReviewedNetwork;title:string;country:string;date:string;summary:string;catalogueKey?:string;geoContext:string;geoUrl:string;geoDate:string;objects:{id:string;name:string;type:string;location:string}[];events:{id:string;object:string;time:string;state:string;sourceId:string;quote:string}[];links:{process?:import("./event-chain").Process;cue?:string;from:string;to:string;type:string;sourceId:string;quote:string}[];demo?:boolean};
export type TrialData={title:string;caseId:string;knowledgeId:string;ruleVersion:number;knowledgeSnapshot:KnowledgeData;geoContext:string;geoUrl:string;geoDate:string;checks:{id:string;status:string;note:string;sourceId:string}[];result:string;interpretation:string;factEvidence:Evidence[];demo?:boolean};
export type Entry={id:string;type:Kind;data:SourceData|KnowledgeData|CaseData|TrialData;version:number;createdAt:string;updatedAt:string;deletedAt:string|null};
export type FileMeta={id:string;name:string;mime:string;size:number;createdAt:string};
export function applicability(rule:KnowledgeData,checks:TrialData["checks"]){
 const groups=new Map<string,{kind:string;logic:string;states:string[]}>();
 for(const c of rule.conditions){
  const logic=c.logic||'且',id=c.group||c.id;
  const g=groups.get(id)||{kind:c.kind,logic,states:[] as string[]};
  if(logic==='待核'||g.logic!==logic||g.kind!==c.kind)return '信息不足：条件组合待核';
  g.states.push(checks.find(x=>x.id===c.id)?.status||'未知');
  groups.set(id,g);
 }
 if(!groups.size)return '信息不足：尚未设置适用条件';
 const results=[...groups.values()].map(({kind,logic,states})=>{
  const any=logic==='或';
  const yes=any?states.includes('支持'):states.every(s=>s==='支持');
  const no=any?states.every(s=>s==='反驳'):states.includes('反驳');
  return {kind,yes,no,conflict:states.includes('来源冲突')};
 });
 if(results.some(x=>x.conflict))return '来源冲突：需要人工判读';
 if(results.some(x=>x.kind==='例外条件'&&x.yes))return '例外条件成立：不能直接套用';
 if(results.some(x=>x.kind==='必要条件'&&x.no))return '必要条件不满足';
 if(results.some(x=>x.kind==='适用条件'&&x.no))return '适用条件不满足';
 if(results.every(x=>x.kind==='例外条件')||results.some(x=>!x.yes&&!x.no))return '信息不足：部分条件未知';
 return '条件相容：仍需事件证据确认后果';
}
export function safeUrl(value:string){try{const u=new URL(value);return ["https:","http:"].includes(u.protocol)?u.href:undefined;}catch{return undefined;}}
export const uid=()=>crypto.randomUUID();
export function emptyData(type:Kind):any{if(type==="source")return {title:"",sourceType:"研究论文",authors:"",year:"",url:"",doi:"",notes:"",files:[],category:"uncategorized",caseIds:[],localFiles:[]};if(type==="knowledge")return {title:"",claim:"",cause:"",effect:"",relation:"触发",topics:"",scope:"",conditions:[],evidence:[],progress:"待整理",review:"文献提取",status:"草稿",knowledgeStage:"candidate",reviewer:"",reviewDate:"",reviewNote:""};return {title:"",country:"",date:"",summary:"",geoContext:"",geoUrl:"",geoDate:"",objects:[],events:[],links:[]};}
