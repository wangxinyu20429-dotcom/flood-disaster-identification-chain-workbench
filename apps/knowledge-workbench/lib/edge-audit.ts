import {canonical,factorContext} from "./chain-context.ts";
import {contextual,usageFor} from "./knowledge-workflow.ts";
import {retrieveForReview,type indexCallable} from "./bilingual.ts";
import {gateFinding} from "./event-quality.ts";
import {locate,spatialContext,validProfile,type Spatial} from "./spatial.ts";
import type {ReviewInput,Verdict} from "./extraction/edge-review.ts";
import type {ChainRun,ChainSource,Finding} from "./event-chain.ts";
import type {ReviewedNetwork} from "./process-network.ts";
import type {CaseData} from "./domain.ts";

type Row=ReviewedNetwork["relations"][number];
type Ref=Row["refs"][number];
type Rules=ReturnType<typeof indexCallable>;
export const POLICY="evidence-review/1.2";
const norm=(s:string)=>s.normalize("NFKC").toLowerCase().replace(/\s/g,"");
const denied=/并未|未曾|没有|并非|否认|不曾|未能证实|未(?:使|导致|造成|引发|出现|发生|进水|失电|中断)|无证据|\b(?:never|not|no evidence|didn.t|unrelated)\b/i;
const hypothetical=/可能|假如|假设|情景|若|模拟|预测|预计|风险|推测|尚未|未证实|\b(?:may|if|could|would|modelled|simulat\w*|scenario|risk|might)\b/i;
const response=/疏散|抢修|调度|转移|转院|救援|发布|下令|决定|组织|采取|启动|evacuat|dispatch|rescue|ordered/i;
const grouped=/^(?:洪水|暴雨|积水|内涝|洪涝|道路|停运|停水|供电中断|人员被困|城市内涝|极端暴雨|基站退服|道路断行|中断|断电|失联|洪峰|降雨|水位上涨|停电|flood|rainfall|outage|damage|disruption|closure)$/i;
export const onGraph=(r:Row)=>!r.decision||["因果支持","应急响应"].includes(r.decision);
function verifyConditions(rules:Rules,f:Finding,src:ChainSource){
 const matched=retrieveForReview(rules,f,src);
 const guidance:NonNullable<ReviewInput["guidance"]>=[];
 const notes:string[]=[],hints:string[]=[];
 let hold=false;
 for(const rule of matched){
  const d=rule.data;
  if(contextual(d)){
   const role=usageFor(d);
   const terms=d.conditions.map(c=>[c.kind,c.group,c.logic,c.zh||c.text].filter(Boolean).join(" ")).join("，");
   const item={role,claim:d.claim,conditions:terms,scope:d.scope};
   const label=rule.id+" v"+rule.version+" · "+role+" · "+d.title;
   if(JSON.stringify([...guidance,item]).length>3000){
    notes.push(label+" · 超出复核长度，未用于推断");
    if(d.knowledgeClass==="exception"||d.knowledgeClass==="condition_check")hold=true;
   }else{guidance.push(item);notes.push(label+" · 仅辅助核查")}
   continue;
  }
  const advisory=!!d.review;
  const label=rule.id+" v"+rule.version+(advisory?" · "+d.review+" · "+d.title:"");
  // Send only the reviewed mechanism and constraints, never the source PDF, reviewer or file path.
  if(advisory){
   const terms=d.conditions.map(c=>[c.kind,c.group,c.logic,c.zh||c.text].filter(Boolean).join(" ")).join("，");
   const hint=(d.review||"AI 代审")+" · "+usageFor(d)+" · "+d.claim+"  条件 "+terms+"  边界 "+d.scope;
   if(hint.length<=1200&&hints.join("\n").length+hint.length<=1800)hints.push(hint);
   else {hold=true;notes.push(label+" · 条件过长，需单独核对")}
  }
  const groups=new Map<string,boolean[]>();
  const evidence:string[]=[];
  if(/否定|不成立/.test(d.polarity||"")||d.knowledgeClass==="exception"){hold=true;evidence.push("规则方向或例外需核对")}
  for(const c of [...d.conditions||[],...(!advisory&&d.scope?.trim()?[{kind:"适用范围",text:d.scope,zh:"",logic:"且",group:""}]:[])]){
   const phrase=[c.text,c.zh].find(t=>t&&norm(t).length>=2&&norm(f.quote).includes(norm(t)));
   const exception=c.kind==="例外条件";
   const negated=phrase&&denied.test(f.quote);
   const hit=!!phrase&&!negated;
   const status=negated?"有否定":hit?"原句命中":"未提及";
   evidence.push(c.kind+"「"+c.text.slice(0,90)+"」"+status);
   if(c.logic==="待核"||exception&&!!phrase)hold=true;
   // Applicability prose can be paraphrased. The second pass must check it in this event.
   // Keep the strict local gate for explicit prerequisites and exceptions.
   if(!exception&&(!advisory||c.kind==="必要条件")){
    const key=c.logic==="或"&&c.group?c.kind+c.group:"item"+groups.size;
    groups.set(key,[...groups.get(key)||[],hit]);
   }
  }
  if([...groups.values()].some(g=>!g.some(Boolean)))hold=true;
  notes.push(label+" · "+(evidence.join("，")||"仅机制匹配"));
 }
 return {notes,hold,hints,guidance};
}
function anchor(doc:ChainSource,f:Finding){
 const pages=doc.pages.filter(p=>p.label===f.page&&norm(p.text).includes(norm(f.quote)));
 if(pages.length!==1||!f.quote.trim()||!doc.hash||!doc.sourceId)return;
 const page=pages[0],text=page.text.normalize("NFKC").replace(/\s+/g," ");
 const idx=text.indexOf(f.quote.normalize("NFKC").replace(/\s+/g," "));
 const t=idx>=0?text:text.replace(/\s/g,"");
 const q=idx>=0?f.quote.normalize("NFKC").replace(/\s+/g," "):f.quote.normalize("NFKC").replace(/\s/g,"");
 const at=t.indexOf(q);
 if(at<0||t.indexOf(q,at+1)>=0)return;
 const prefix=t.slice(Math.max(0,at-120),at).split(/[。！？；;!?]/).pop()||"";
 return {context:t.slice(Math.max(0,at-150),at+q.length+150),prefix};
}
function family(s:string){
 if(/医院|病区|患者|hospital|clinic/i.test(s))return "医疗保障";
 if(/供电|停电|通信|断电|基站|power|outage|telecom/i.test(s))return "电力与通信";
 if(/道路|车辆|公交|隧道|地铁|铁路|机场|road|rail|tunnel|traffic/i.test(s))return "交通运行";
 if(/水库|河道|溃|堤|山洪|滑坡|dam|levee|river|landslide/i.test(s))return "河流与工程";
 if(response.test(s))return "应急处置";
 return "降雨与灾情";
}
function clock(t:string){
 const m=t.match(/(\d{1,2})[:：时](\d{2})/);
 return m?+m[1]*60+ +m[2]:null;
}
function day(t:string){return t.match(/(?:\d{4}[-/年])?\d{1,2}[-/月]\d{1,2}日?|\d{1,2}日/)?.[0]||""}
function scopeOf(f:Finding,s:Spatial|undefined,id:string){
 const place=f.process?.context?.scope;
 const sites=s?locate(f.quote,s):[];
 if(sites.length===1)return sites[0].id;
 if(place&&f.quote.includes(place))return canonical(place,id);
 return "";
}
function state(raw:string,s:Spatial|undefined,event:string){
 let x=raw;
 if(s)for(const site of locate(raw,s)){
  for(const name of site.aliases||[]){
   if(name.length>=2&&x.includes(name)&&!x.includes(site.name)&&locate(name,s).length===1)x=x.replace(name,site.name);
  }
 }
 return canonical(x,event);
}
// Normalize unique place aliases for retrieval only. Original excerpts stay untouched.
function aliasKey(s:Spatial|undefined){
 const names=new Map<string,Set<string>>();
 for(const site of s?.sites||[])for(const n of [site.name,...site.aliases||[]]){
  const k=norm(n);
  if(k.length<2)continue;
  const values=names.get(k)||new Set<string>();
  values.add(norm(site.name));names.set(k,values);
 }
 const pairs=[...names].filter(([k,v])=>v.size===1&&!v.has(k)).sort((a,b)=>b[0].length-a[0].length);
 return (t:string)=>{
  let key=norm(t);
  for(const [a,v] of pairs)key=key.replaceAll(a,[...v][0]);
  return key;
 };
}
function candidates(docs:ChainSource[],key:(s:string)=>string,eventId:string){
 const chunks:{key:string;ref:Ref;negative:boolean}[]=[];
 docs.forEach((d,i)=>{
  if(d.eventId!==eventId||d.multi||!d.sourceId||!d.hash||d.kind==="notes"||/\.csv$/i.test(d.file))return;
  for(const p of d.pages)for(const m of p.text.matchAll(/[^。！？!?\n]{5,380}[。！？!?]?/g)){
   const t=m[0].trim();
   if(t.length>4)chunks.push({key:key(t),ref:[i,p.label,t,0],negative:denied.test(t)});
  }
 });
 return chunks;
}
function related(chunks:ReturnType<typeof candidates>,f:Finding,key:(s:string)=>string){
 const a=key(f.process?.inputs[0]||f.from),b=key(f.process?.outputs[0]||f.to);
 if(a.length<2||b.length<2)return [];
 const hits:Ref[]=[],against:Ref[]=[];
 for(const c of chunks){
  if(c.ref[0]===f.source&&c.ref[1]===f.page&&c.key.includes(key(f.quote)))continue;
  if(!c.key.includes(a)||!c.key.includes(b))continue;
  const bucket=c.negative?against:hits;
  if(bucket.length<3)bucket.push(c.ref);
 }
 return [...against,...hits].slice(0,3);
}
function checks(f:Finding,d:ChainSource,id:string,s:Spatial|undefined,prefix:string){
 const g=gateFinding(f,d,id);
 const ctx=factorContext(f.quote,f.cue,f.process?.inputs.length||1,f.process?.context?.scope,f.process?.context?.condition);
 const t=prefix+f.quote;
 if(denied.test(t))return ["明确否定","存在否定表述，核对否定范围"];
 if(hypothetical.test(t)||ctx.uncertain)return ["条件待核","含模拟、风险、假设或不确定表述"];
 if(g.kind==="check"&&!d.multi&&d.kind!=="notes"&&f.from&&f.to&&norm(f.quote).includes(norm(f.from))&&norm(f.quote).includes(norm(f.to))&&/随后|之后|相继|后来|先后|其后|then\b|afterwards/i.test(f.quote)&&!/其他地区|范围超出/.test(g.reason))return ["保留时序","原文仅支持相继发生，不能直接归因"];
 if(g.kind!=="link")return ["条件待核",g.reason||"缺少直接作用词或端点依据"];
 if(f.process&&f.process.inputs.length>1&&ctx.logic!=="明确共同作用")return ["条件待核","组合作用条件未明确"];
 if(s){
  const sites=locate(f.quote,s);
  if(sites.some(x=>sites.some(y=>x!==y&&[x.name,...x.aliases||[]].some(a=>[y.name,...y.aliases||[]].includes(a)&&f.quote.includes(a)))))return ["条件待核","同名地点不唯一"];
  if(sites.length>1&&!/经由|沿着|通过|流入|汇入|涌入|灌入|输送|供电线路|供水管|flows? into|through|supplies/i.test(f.quote))return ["条件待核","跨地点缺明确通道或依赖证据"];
 }
 const times=[...f.quote.matchAll(/\d{1,2}[:：时]\d{2}/g)].map(m=>clock(m[0])!);
 if(times.some((n,i)=>i&&n<times[i-1]))return ["条件待核","时刻逆序或跨日，需复核日期及作用方向"];
 return [];
}

type SecondPass=(rows:ReviewInput[],start:number,total:number)=>Promise<Verdict[]>;
export async function auditRun(run:ChainRun,docs:ChainSource[],rules:Rules,version:number,profile?:Spatial,second?:SecondPass){
 const s=profile&&validProfile(profile,run.eventId)?profile:undefined;
 const keyOf=aliasKey(s),index=candidates(docs,keyOf,run.eventId);
 const graph:ReviewedNetwork={runId:run.id,baseVersion:version,checkedAt:new Date().toISOString(),engine:run.engine+" · "+POLICY,policy:POLICY,spatialDigest:s?.digest,sources:{},relations:[],chapters:[]};
 const rows=graph.relations;
 const pending:{input:ReviewInput;row:Row;refs:Ref[];joint:boolean}[]=[];
 const sources=new Set<number>();
 const dedup=new Map<string,number>();
 for(const [i,f] of run.results.entries()){
  if(f.kind==="state")continue;
  const d=docs[f.source],proof=d&&anchor(d,f);
  const exact=proof&&d.eventId===run.eventId&&d.hash===run.inputs[f.source]?.hash&&d.sourceId===run.inputs[f.source]?.sourceId;
  const rawInputs=f.process?.inputs||[f.from];
  const rawOutputs=f.process?.outputs||[f.to];
  const pickZh=(raw:string[],zhList?:string[],singleZh?:string)=>zhList?.length===raw.length&&zhList.every(x=>x.trim())?zhList:raw.length===1&&singleZh?.trim()?[singleZh.trim()]:raw;
  const inputs=pickZh(rawInputs,f.process?.inputsZh,f.fromZh).map(x=>state(x,s,run.eventId));
  const outputs=pickZh(rawOutputs,f.process?.outputsZh,f.toZh).map(x=>state(x,s,run.eventId));
  const place=scopeOf(f,s,run.eventId);
  const site=s?.sites.find(x=>x.id===place);
  const broad=!place&&inputs.concat(outputs).some(x=>grouped.test(x));
  const scope=JSON.stringify([place,day(f.time),broad?f.source+"|"+f.page+"|"+f.offset:!place&&!day(f.time)?f.source+"|"+f.page:""]);
  const topic=site?.name||family(inputs.join(" ")+" "+outputs.join(" ")+" "+f.from+" "+f.to);
  const row:Row={inputs,outputs,topic,scope,time:f.time,role:"待核",decision:"条件待核",reason:"未通过二次核对",condition:f.process?.context?.condition||"",refs:exact?[[f.source,f.page,f.quote,i+1]]:[]};
  rows.push(row);
  if(!exact){row.reason="无法唯一回查同一事件的来源、版本、页码和原句";continue}
  if(inputs.some(a=>outputs.includes(a))||new Set([...inputs,...outputs]).size!==inputs.length+outputs.length){row.decision="移出主图";row.reason="同义合并后存在自环或端点重复";continue}
  const space=spatialContext(s,run.eventId,f.quote);
  row.geo=space?space.split("\n").slice(1,-1).join(" · ").slice(0,450):s?"无明确地点匹配":"未用点位";
  const knowledge=verifyConditions(rules,f,d);row.rules=knowledge.notes;
  if(f.kind==="link"&&knowledge.notes.length&&f.process?.context?.logic==="必要条件"&&!f.process.context.condition)knowledge.hold=true;
  const [action,why]=checks(f,d,run.eventId,s,proof.prefix);
  if(action||knowledge.hold){row.decision=action||"条件待核";row.reason=[why,knowledge.hold?"知识条件缺证或命中例外":""].filter(Boolean).join(" · ");continue}
  const refs=related(index,f,keyOf);
  const counter=refs.find(r=>denied.test(r[2]));
  if(counter){row.decision="证据冲突";row.reason="相同端点存在否定线索，需核对时空与否定范围";row.refs.push(counter);continue}
  const key=JSON.stringify([scope,inputs.slice().sort(),outputs.slice().sort(),row.time,row.condition,f.cue,d.hash,f.page,norm(f.quote)]);
  if(dedup.has(key)){row.decision="移出主图";row.reason="同源重复，见 #"+dedup.get(key);continue}
  dedup.set(key,rows.length);
  if(!second){row.reason="缺少独立复核，保留候选";continue}
  pending.push({row,refs,joint:rawInputs.length>1,input:{id:rows.length,before:rawInputs,after:rawOutputs,evidence:f.quote,context:proof.context,other:refs.map(x=>x[2]),gis:space.slice(0,700),...(knowledge.guidance.length?{guidance:knowledge.guidance}:{}),ruleStatus:knowledge.hints.length?knowledge.hints.join("\n"):knowledge.notes.length?"本地规则未发现阻断，不代表条件已证实":"没有匹配知识"}});
 }
 for(let start=0;start<pending.length&&second;){
  const batch=pending.slice(start,start+6);
  while(batch.length>1&&JSON.stringify(batch.map(v=>v.input)).length>44000)batch.pop();
  let votes:Verdict[]=[];
  try{votes=await second(batch.map(v=>v.input),start,pending.length)}
  catch{run.warnings.push("独立复核未完成 · "+batch.map(v=>"#"+v.input.id).join("、"))}
  start+=batch.length;
  for(const {row,input,refs,joint} of batch){
   const hits=votes.filter(x=>x.id===input.id);
   const v=hits[0];
   if(hits.length!==1||!v.anchor||!input.evidence.includes(v.anchor)||![...input.before,...input.after].every(n=>norm(v.anchor).includes(norm(n)))){
    row.reason="第二轮回答缺失或未逐字覆盖全部端点";continue;
   }
   row.reason=v.reason;row.decision=v.decision;
   const zhIn=v.beforeZh?.length===input.before.length?v.beforeZh.map(x=>state(x,s,run.eventId)):undefined;
   const zhOut=v.afterZh?.length===input.after.length?v.afterZh.map(x=>state(x,s,run.eventId)):undefined;
   if(zhIn&&zhOut&&!zhIn.some(a=>zhOut.includes(a))){row.inputs=zhIn;row.outputs=zhOut;}
   else{
    if(zhIn&&!zhIn.some(a=>row.outputs.includes(a)))row.inputs=zhIn;
    if(zhOut&&!row.inputs.some(a=>zhOut.includes(a)))row.outputs=zhOut;
   }
   if(input.guidance?.length){
    const status=v.guidanceCheck;
    row.rules?.push("辅助核查 · "+(status||"未返回"));
    if(onGraph(row)&&status!=="事件原文独立支持"){
     row.decision="条件待核";row.reason="辅助核查未确认本场证据独立成立 · "+v.reason;
    }
   }
   if(v.opposition!=null&&refs[v.opposition]){row.refs.push(refs[v.opposition]);row.decision="证据冲突"}
   if(!onGraph(row))continue;
   const act=response.test(input.after.join(" "));
   if(act!==(v.decision==="应急响应")){row.decision="条件待核";row.reason+=" · 处置响应与自然作用分类不一致";continue}
   row.role=act?"防护响应":joint?"共同作用":"直接影响";
  }
 }
 consolidate(rows);
 const topics=new Map<string,NonNullable<ReviewedNetwork["chapters"]>[number]>();
 rows.forEach((r,i)=>{
  for(const [k] of r.refs)sources.add(k);
  if(!onGraph(r)&&r.decision!=="保留时序"||!r.refs.length)return;
  const c=topics.get(r.topic)||{title:r.topic,context:"按同场原文核对，未标时刻的过程不推定先后。",steps:[] as NonNullable<ReviewedNetwork["chapters"]>[number]["steps"]};
  const site=JSON.parse(r.scope!)[0];
  c.steps.push([r.time,r.inputs.join("、")+(onGraph(r)?" → ":" ／ ")+r.outputs.join("、"),s?.sites.some(x=>x.id===site)?site:"",i+1,0,r.reason]);
  topics.set(r.topic,c);
 });
 for(const c of topics.values()){
  c.steps.sort((a,b)=>day(a[0]).localeCompare(day(b[0]),"zh",{numeric:true})||(clock(a[0])??1500)-(clock(b[0])??1500));
  graph.chapters!.push(c);
 }
 for(const k of sources){
  const {sourceId,file,hash}=docs[k];graph.sources[k]={sourceId,file,hash};
 }
 return graph;
}

// Merge repeat evidence, not pairwise shortcuts. Split repeated states if their
// reported clocks imply backward propagation or more than one occurrence.
export function consolidate(rows:Row[]){
 const seen=new Map<string,number>();
 const endpoints=new Map<string,{from:Set<number>;to:Set<number>}>();
 rows.forEach((r,i)=>{
  if(!onGraph(r))return;
  const key=JSON.stringify([r.scope,r.time,r.role,r.inputs.slice().sort(),r.outputs.slice().sort(),r.condition]);
  const prior=seen.get(key);
  if(prior!==undefined){
   const kept=rows[prior];
   for(const ref of r.refs)if(!kept.refs.some(v=>v[0]===ref[0]&&v[1]===ref[1]&&v[2]===ref[2]))kept.refs.push(ref);
   r.decision="移出主图";r.reason="同范围同作用的证据并入 #"+(prior+1);return;
  }
  seen.set(key,i);
  for(const side of ["from","to"] as const)for(const n of side==="from"?r.inputs:r.outputs){
   const k=JSON.stringify([r.scope,n]);
   const group=endpoints.get(k)||{from:new Set<number>(),to:new Set<number>()};
   group[side].add(i);endpoints.set(k,group);
  }
 });
 for(const group of endpoints.values()){
  const times=(ids:Set<number>)=>[...ids].map(i=>clock(rows[i].time)).filter(n=>n!==null);
  const starts=times(group.from),ends=times(group.to);
  if(Math.max(...ends)>Math.min(...starts)||new Set(ends).size>1){
   for(const i of new Set([...group.from,...group.to])){
    rows[i].scope=JSON.stringify(["","",i]);rows[i].reason+=" · 时序不兼容，独立展示";
   }
  }
 }
}
export function reviewDraft(data:CaseData,run:ChainRun,version:number,eventId:string){
 const g=run.reviewedNetwork;
 if(!g||g.runId!==run.id||g.baseVersion!==version||run.eventId!==eventId||data?.catalogueKey&&data.catalogueKey!==eventId)throw Error("事件或档案版本已变化，请重新识链");
 if(!g.relations.some(onGraph))throw Error("本次没有可入图的关系，原图保持不变");
 const next:CaseData={...data,reviewedNetwork:g,...(run.episode?.steps.length&&data.spatialStudy?{spatialStudy:{...data.spatialStudy,episode:run.episode}}:{})};
 if(JSON.stringify(next).length>400000)throw Error("档案超过容量，保留完整本机结果，请分专题选择材料");
 return next;
}
