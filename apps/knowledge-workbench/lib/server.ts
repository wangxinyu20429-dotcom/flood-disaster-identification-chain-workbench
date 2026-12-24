import {env} from "cloudflare:workers";
import {getChatGPTUser} from "../app/chatgpt-auth";
import {isSiteOwner} from "./site-owner";
import {type Entry,type Kind} from "./domain";
import {sourceCategories,validLocalPath} from "./source-categories";
import {reviewProblems,dispositionProblems} from './knowledge-workflow';
export async function context(request:Request,write=false){const user=await getChatGPTUser();if(!user)throw new Error("401|公开页可直接阅读；管理操作需要所有者登录");if(!isSiteOwner(user))throw new Error("403|当前账户没有管理权限，请使用公开只读页面");if(write){const o=request.headers.get("origin");if(o&&o!==new URL(request.url).origin)throw new Error("403|请求来源不匹配");}if(!env.DB)throw new Error("503|数据服务尚未就绪");return {owner:user.userId,db:env.DB,bucket:env.BUCKET};}
export const fail=(e:unknown)=>{const raw=String(e instanceof Error?e.message:e),m=raw.match(/^(\d{3})\|([\s\S]*)$/);return Response.json({error:(m?m[2]:raw).trim()||"操作未完成，请重试"},{status:m?Number(m[1]):500,headers:{"Cache-Control":"no-store"}});};
export const ok=(data:unknown)=>Response.json(data,{headers:{"Cache-Control":"no-store"}});
export function parseRow(r:any):Entry{return {id:r.id,type:r.type,data:JSON.parse(r.data),version:r.version,createdAt:r.created_at,updatedAt:r.updated_at,deletedAt:r.deleted_at};}
export function validate(type:Kind,d:any){
 if(!["source","knowledge","case","trial"].includes(type)||!d||typeof d!=="object"||typeof d.title!=="string"||!d.title.trim()||d.title.length>500)throw new Error("400|请填写有效标题（500字以内）");
 if(JSON.stringify(d).length>(type==="case"&&d.reviewedNetwork?400000:200000))throw new Error("400|单条记录过大，请将长文保存为附件");
 if(type==="source"){
  if(d.eventScope&&!['event','shared'].includes(d.eventScope))throw new Error("400|资料归属方式无效");
  if(d.eventIds!==undefined&&(!Array.isArray(d.eventIds)||d.eventIds.length>50||d.eventIds.some((x:any)=>typeof x!=="string"||!x)||new Set(d.eventIds).size!==d.eventIds.length))throw new Error("400|洪涝事件关联无效");
  if(d.eventScope==="shared"&&(d.eventIds?.length||d.caseIds?.length))throw new Error("400|通用资料不能同时指定事件，请选择一种归属方式");
  if(d.demo&&d.eventIds?.includes('zhengzhou720'))throw new Error("400|演示资料不能关联正式洪涝事件");
  if(d.category&&!sourceCategories.some(x=>x.id===d.category)&&d.category!=="uncategorized")throw new Error("400|资料分类无效");
  if(d.caseIds&&(!Array.isArray(d.caseIds)||d.caseIds.length>50||d.caseIds.some((x:any)=>typeof x!=="string")))throw new Error("400|案例关联无效");
  if(!Array.isArray(d.files)||d.files.length>60)throw new Error("400|云端附件列表无效");
  if(d.localFiles&&(!Array.isArray(d.localFiles)||d.localFiles.length>60||d.localFiles.some((x:any)=>!x||!validLocalPath(x.path)||typeof x.rootId!=="string"||typeof x.rootName!=="string"||typeof x.name!=="string"||!Number.isFinite(x.size)||x.size<0||!Number.isFinite(x.lastModified))))throw new Error("400|本地文件索引无效，必须使用授权根目录内的相对路径");
 }
 for(const k of ["url","geoUrl"]){if(d[k]){try{const u=new URL(d[k]);if(!["http:","https:"].includes(u.protocol))throw 0;}catch{throw new Error("400|链接必须以 https:// 或 http:// 开头");}}}
 if(type==="knowledge"){
  if(d.knowledgeStage!==undefined&&!['candidate','curated','ai_reviewed','screened'].includes(d.knowledgeStage))throw new Error('400|知识阶段无效');
  if(d.knowledgeStage==='candidate'&&(d.status!=='草稿'||d.review!=='文献提取'))throw new Error('400|候选尚未复核，请在候选审阅中完成复核入库');
  if(d.knowledgeStage==='curated'){const problems=reviewProblems(d);if(problems.length)throw new Error('400|'+problems.join('；'));}
  if(!Array.isArray(d.conditions)||!Array.isArray(d.evidence)||d.conditions.length>60||d.evidence.length>60)throw new Error("400|知识结构不完整，或条件、证据超过60条");
  if(['ai_reviewed','screened'].includes(d.knowledgeStage)){
   const errors=dispositionProblems(d);if(errors.length)throw new Error('400|'+errors.join('；'));
  }
  if(!["草稿","可调用","争议","暂停","归档"].includes(d.status)||(d.knowledgeStage!=="ai_reviewed"&&!["文献提取","本人复核","真实专家审阅"].includes(d.review)))throw new Error("400|知识状态无效");
  if(d.review==="真实专家审阅"&&(!d.reviewer?.trim()||!d.reviewDate?.trim()||!d.reviewNote?.trim()))throw new Error("400|真实专家审阅需要记录实际审阅人、日期和审阅依据");
  if(d.conditions.some((c:any)=>!c.id||!c.text?.trim()||!["必要条件","适用条件","例外条件"].includes(c.kind))||new Set(d.conditions.map((c:any)=>c.id)).size!==d.conditions.length)throw new Error("400|请填写每项条件，使用独立编号和有效类型");
  if(d.knowledgeStage!=='ai_reviewed'&&d.status==="可调用"&&reviewProblems(d).length)throw new Error('400|'+reviewProblems(d).join('；'));
 }
 if(type==="trial"){if(!d.caseId||!d.knowledgeId||!d.knowledgeSnapshot||!Array.isArray(d.checks))throw new Error("400|请选择案例和知识，并保留规则快照");if(d.checks.some((c:any)=>["支持","反驳","来源冲突"].includes(c.status)&&(!c.note?.trim()||!c.sourceId)))throw new Error("400|条件判断需要选择资料并说明依据；没有依据请选未知");if(["明确支持","综合支持"].includes(d.result)&&!d.factEvidence?.some((x:any)=>x.sourceId&&x.quote?.trim()))throw new Error("400|事实支持结论需要原始事件材料和原文，不可仅依赖通用知识");}
 if(type==="case"&&(!Array.isArray(d.objects)||!Array.isArray(d.events)||!Array.isArray(d.links)))throw new Error("400|案例结构不完整");
 if(type==="case"&&d.catalogueKey&&(d.catalogueKey!=="zhengzhou720"||d.demo))throw new Error("400|事件目录关联无效");
}
export function references(type:Kind,d:any):string[]{if(type==="knowledge")return (d.evidence||[]).map((x:any)=>x.sourceId).filter(Boolean);if(type==="case")return [...(d.events||[]),...(d.links||[])].map(x=>x.sourceId).filter(Boolean);if(type==="trial")return [d.caseId,d.knowledgeId,...(d.checks||[]).map((x:any)=>x.sourceId),...(d.factEvidence||[]).map((x:any)=>x.sourceId)].filter(Boolean);return [];}
