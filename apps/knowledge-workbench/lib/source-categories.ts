import type {SourceData} from "./domain";
export const sourceCategories=[
 {id:"event",name:"报告、新闻与雨水情",hint:"调查报告、同期新闻与监测材料",use:"查找本次洪涝中发生的事情、时间与状态变化。"},
 {id:"knowledge",name:"相关论文与访谈原文",hint:"论文全文、专家访谈及其原始记录",use:"这里保存原文。提炼出的机制、条件和例外另存到“条件与专家知识”。"},
 {id:"geography",name:"地理与设施背景",hint:"积水位置、影像、道路与设施",use:"在识链之前补充位置和连接线索；空间邻近不等于因果。"},
 {id:"identification",name:"整理表与研究记录",hint:"事件清单、四表文件、证据卡和说明",use:"查看研究文件；录入后的对象、事件及关系集中在“识链成果”。"},
] as const;
export const categoryName=(id:string)=>sourceCategories.find(x=>x.id===id)?.name||"待分类";
export function sourceCategory(d:SourceData){return sourceCategories.some(x=>x.id===d.category)?d.category!:"uncategorized";}
export function validLocalPath(path:string){return typeof path==="string"&&path.length>0&&path.length<1500&&!/^[\\/]|^[A-Za-z]:/.test(path)&&!path.split(/[\\/]/).some(x=>!x||x==="."||x==="..");}
export function formatBytes(n:number){return n>=1024**3?`${(n/1024**3).toFixed(2)} GB`:n>=1024**2?`${(n/1024**2).toFixed(1)} MB`:n>=1024?`${(n/1024).toFixed(1)} KB`:`${n} B`;}
