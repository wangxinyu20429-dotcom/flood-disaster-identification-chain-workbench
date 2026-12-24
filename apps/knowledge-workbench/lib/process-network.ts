import {canonical,factorContext,isGenericRainSynonym} from "./chain-context.ts";
import type {CaseData} from "./domain";
import type {ChainRun,Process} from "./event-chain";

type Link=CaseData["links"][number]&{originalQuote?:string;sourceFile?:string;page?:string;reportedTime?:string;engine?:string;eventRun?:string;sourceSha256?:string};
export type Chapter={title:string;context:string;steps:[time:string,label:string,site:string,relation:number,source:number,note?:string][]};
export type ReviewedNetwork={
 spatialDigest?:string;
 chapters?:Chapter[];
 runId:string;engine:string;checkedAt:string;policy:string;baseVersion:number;
 sources:Record<string,{sourceId:string;file:string;hash:string}>;
 relations:{decision?:string;reason?:string;revision?:string;scope?:string;original?:string;geo?:string;rules?:string[];links?:[string,string][];topic:string;inputs:string[];outputs:string[];role:string;condition:string;time:string;refs:[number,string,string,number][]}[];
};
export type RecordEdge={links?:[string,string][];support?:Link[];note?:string;topic?:string;scopeKey?:string;index:number;left:string[];right:string[];process?:Process;kind:string;link:Link};
export type Vertex={id:string;name:string;category:number;x:number;y:number};
type Arc={from:string;to:string;kind:string;refs:RecordEdge[]};
export type Network={nodes:Vertex[];arcs:Arc[];records:RecordEdge[];width:number;height:number;fork:boolean;merge:boolean;title:string;directMany:boolean};
const norm=(s:string)=>s.normalize("NFKC").replace(/\s+/g," ").replace(/(?<=[一-龥]) (?=[一-龥])/g,"").trim();
const generic=/^(涝水|积水|雨水|洪水|水位|道路|隧道|挡墙|停电|被淹|人员伤亡|断行|中断|受损|水库|道路中断|停运|断电|flooding|flood|outage|road|damage)$/i;

export function networkRecords(data?:CaseData,run?:ChainRun){
 const labels=new Map(data?.objects.map(o=>[o.id,o.name]));
 const links:Link[]=run?run.results.filter(x=>x.kind==="link").map(x=>{
  const s=run.inputs[x.source];
  const proc=x.process?{...x.process,...(x.process.inputsZh?.length===x.process.inputs.length?{inputs:x.process.inputsZh}:{}),...(x.process.outputsZh?.length===x.process.outputs.length?{outputs:x.process.outputsZh}:{})}:undefined;
  const fFrom=proc?proc.inputs.join("、"):(x.fromZh||x.from);
  const fTo=proc?proc.outputs.join("、"):(x.toZh||x.to);
  const fCue=x.cueZh||x.cue;
  return {from:fFrom,to:fTo,process:proc,type:fCue,cue:fCue,quote:x.quote,sourceId:s?.sourceId,sourceFile:s?.file,page:x.page,sourceSha256:s?.hash,reportedTime:x.time,engine:run.engine,eventRun:run.id};
 }):data?.links||[];
 return links.map((link,i):RecordEdge=>{
  const label=(id:string)=>norm((run?"":labels.get(id))||id||"");
  const p=link.process;
  const valid=(v?:string[])=>Array.isArray(v)&&v.length&&v.length<=8&&v.every(s=>typeof s==="string"&&s.trim());
  const process=p&&valid(p.inputs)&&valid(p.outputs)&&p.inputs.join("、")===link.from&&p.outputs.join("、")===link.to?p:undefined;
  const left=process?process.inputs.map(norm):[label(link.from)],right=process?process.outputs.map(norm):[label(link.to)];
  const meta=link.type+" "+(link.originalQuote||link.quote||"");
  const kind=/时间先后|工程空间|物理入流接口|同一事故过程|空间对应/.test(link.type)?"过程关联":
   /威胁|风险|可能|模拟|假设|并未|没有导致|未造成|预防|并非|情景|并不|无法确认|\b(?:may|risk|possible|not)\b/i.test(meta)?"风险或待辨别":
   process?"原文关系组":link.eventRun?"历史候选":"档案关系";
  return {index:i+1,left,right,process,kind,link};
 }).filter(r=>r.left.every(Boolean)&&r.right.every(Boolean));
}
const inventoryOutput=/^(?:网页已保存|PDF已保存|图片已保存|仅来源入口|文件已保存|数据已保存|未获取)$/i;
export function reviewedRecords(review:ReviewedNetwork,event=""):RecordEdge[]{
 return review.relations.flatMap((r,index)=>{
  if(r.outputs.length>0&&r.outputs.every(o=>inventoryOutput.test(norm(o))))return [];
  const left=[...new Set(r.inputs.map(x=>canonical(x,event)))];
  const right=[...new Set(r.outputs.map(x=>canonical(x,event)))];
  if(!left.length||!right.length||left.some(a=>right.includes(a)))return [];
  const refs=r.refs.map(([key,page,quote,num]):Link=>{
   const source=review.sources[key];
   return {from:left.join("、"),to:right.join("、"),sourceId:source.sourceId,sourceFile:source.file,sourceSha256:source.hash,
    quote,page,type:r.role,reportedTime:r.time,eventRun:review.runId,engine:num?"模型线索 #"+num:"回查原文"};
  });
  const primary:Link=refs[0]||{from:left.join("、"),to:right.join("、"),sourceId:"",sourceFile:"",quote:r.original||"",page:"",type:r.role,reportedTime:r.time,eventRun:review.runId,engine:"回查原文"};
  return [{links:r.links,scopeKey:r.scope,index:index+1,link:primary,support:refs.slice(1),left,right,topic:r.topic,note:[r.condition,r.reason,r.geo,...r.rules||[]].filter(Boolean).join(" · "),
   kind:r.role==="防护响应"?"应急响应":["过程关联","时序","同场记录","空间条件","文献解释"].includes(r.role)?r.role:["风险","条件支持"].includes(r.role)?"风险或待辨别":"复核关系",
   process:{inputs:left,outputs:right,logic:r.role==="共同作用"?"joint":"unknown"}}];
 });
}
const rootHazardRe=/^(?:[\u4e00-\u9fff]{0,6}(?:等地|市|县|区)?)?(?:“?[\d.·\-]+”?\s*)?(?:破纪录|罕见|持续|极端|特大|严重|短时|强|大)?(?:暴雨|强?降雨|强?降水|台风|风暴潮)(?:天气|过程)?$|^(?:“?[\d.·\-]+”?\s*)?(?:record-breaking|extreme|heavy|intense|severe)?\s*(?:rainstorm|rainfall|precipitation|storm)$/i;
export function isRootHazardLabel(s:string){
 const clean=norm(s);
 return clean.length>=2&&clean.length<=24&&rootHazardRe.test(clean);
}
// Join only a shared state in a compatible episode. Never generate an A→C shortcut.
// Root meteorological hazards (e.g. 极端暴雨) merge within the same event so downstream branches share one trunk.
export function integrateRecords(rows:RecordEdge[],event:string){
 const result=new Map<string,RecordEdge>();
 for(const r of rows){
  const l=r.link,p=r.process,c=p?.context;
  const q=l.originalQuote||l.quote||"";
  const ctx=factorContext(q,l.cue||l.type,r.left.length,c?.scope,c?.condition);
  const place=canonical(ctx.scope,event);
  const reported=norm(l.reportedTime||"");
  const time=event==="zhengzhou720"?reported.replace(/^(?:(?:2021年)?7月)?(1[7-9]|2[0-3])日/,"2021-07-$1日"):reported;
  const convert=(v:string[])=>[...new Set(v.map(x=>canonical(x,event)))];
  const left=convert(r.left),right=convert(r.right);
  if(left.some(a=>right.includes(a))||right.every(o=>inventoryOutput.test(norm(o))))continue;
  const kind=ctx.uncertain?"风险或待辨别":r.kind;
  const scopeKey=JSON.stringify([place,time]);
  const key=JSON.stringify([[...left].sort(),[...right].sort(),scopeKey,kind,ctx.effect,ctx.logic,ctx.condition,p?.logic,
   !place||!q||kind==="风险或待辨别"?[l.sourceId,l.page,q]:null]);
  const prev=result.get(key);
  if(prev){
   if(![prev.link,...prev.support!].some(x=>x.sourceId===l.sourceId&&x.page===l.page&&x.quote===l.quote))prev.support!.push(l);
  }else{
   const note=[place,ctx.effect,ctx.logic==="未说明"?"条件未说明":ctx.logic,ctx.condition].filter(Boolean).join(" · ");
   result.set(key,{...r,kind,left,right,scopeKey,support:[],note});
  }
 }
 return [...result.values()];
}
// Connect disconnected sub-chains of the same flood event to the single event root hazard
// using an explicit dashed contextual edge (never disguised as verified direct causation).
export function unifyIntoMasterChain(rows:RecordEdge[],fallbackRoot="极端暴雨"):RecordEdge[]{
 if(rows.length<=1)return rows;
 const normalized:RecordEdge[]=[];
 const rootCounts=new Map<string,number>();
 for(const r of rows){
  if(r.right.every(o=>inventoryOutput.test(norm(o))))continue;
  for(const l of r.left)if(isRootHazardLabel(l))rootCounts.set(l,(rootCounts.get(l)||0)+1);
 }
 // Pick the most frequent root hazard label, preferring the canonical/fallback trunk label on ties.
 const rankedRoots=[...rootCounts.entries()].sort((a,b)=>Number(b[0]===fallbackRoot)-Number(a[0]===fallbackRoot)||b[1]-a[1]);
 const root=rankedRoots[0]?.[0]||fallbackRoot;
 // Collapse pure generic rainfall synonyms directly into the single master root node
 // instead of attaching them underneath as dashed child branches.
 const mapRoot=(label:string)=>isGenericRainSynonym(label)?root:label;
 const dedup=new Map<string,RecordEdge>();
 for(const r of rows){
  if(r.right.every(o=>inventoryOutput.test(norm(o))))continue;
  const left=[...new Set(r.left.map(mapRoot))];
  const right=[...new Set(r.right.map(mapRoot))];
  if(!left.length||!right.length||left.some(a=>right.includes(a)))continue;
  const k=JSON.stringify([[...left].sort(),[...right].sort(),r.kind]);
  const prev=dedup.get(k);
  if(prev){
   const merged=[...(prev.support||[])];
   for(const extra of [r.link,...(r.support||[])]){
    if(!extra)continue;
    if(!merged.some(x=>x&&x.sourceId===extra.sourceId&&x.page===extra.page&&x.quote===extra.quote)&&!(prev.link&&prev.link.sourceId===extra.sourceId&&prev.link.page===extra.page&&prev.link.quote===extra.quote))merged.push(extra);
   }
   prev.support=merged;
  }else{
   const item:RecordEdge={...r,left,right,support:[...(r.support||[])],process:r.process?{...r.process,inputs:left,outputs:right}:undefined};
   dedup.set(k,item);
   normalized.push(item);
  }
 }
 const out=[...normalized];
 const allRight=new Set<string>();
 const adj=new Map<string,Set<string>>();
 const addNode=(s:string)=>{if(!adj.has(s))adj.set(s,new Set());};
 for(const r of normalized){
  for(const l of r.left)addNode(l);
  for(const ri of r.right){addNode(ri);allRight.add(ri);}
  for(const l of r.left)for(const ri of r.right){adj.get(l)!.add(ri);adj.get(ri)!.add(l);}
 }
 if(!adj.has(root))addNode(root);
 // Compute components under current edges
 const seen=new Set<string>();
 const queue=[root];seen.add(root);
 while(queue.length){
  const cur=queue.shift()!;
  for(const nxt of adj.get(cur)||[])if(!seen.has(nxt)){seen.add(nxt);queue.push(nxt);}
 }
 let syntheticIdx=100000;
 for(const node of [...adj.keys()]){
  if(seen.has(node))continue;
  // BFS this disconnected component
  const comp:string[]=[node];seen.add(node);
  for(let i=0;i<comp.length;i++){
   for(const nxt of adj.get(comp[i])||[])if(!seen.has(nxt)){seen.add(nxt);comp.push(nxt);}
  }
  const compSet=new Set(comp);
  const compIncoming=new Set<string>();
  for(const r of normalized){
   if(r.left.some(x=>compSet.has(x)))for(const ri of r.right)if(compSet.has(ri))compIncoming.add(ri);
  }
  const heads=comp.filter(n=>!compIncoming.has(n));
  const anchors=(heads.length?heads:[comp[0]]).filter(h=>h!==root&&!isGenericRainSynonym(h));
  const chosen=anchors.sort((a,b)=>Number(isRootHazardLabel(b))-Number(isRootHazardLabel(a))||Number(!allRight.has(b))-Number(!allRight.has(a))).slice(0,2);
  for(const target of chosen){
   out.push({
    index:syntheticIdx++,
    left:[root],
    right:[target],
    kind:"同场总链归属",
    topic:"总链归属",
    note:"同场洪涝灾害总链归属（背景关联，非已证实的单点直接因果）",
    link:{from:root,to:target,type:"同场总链归属",quote:`同场事件内「${target}」与根本致灾驱动「${root}」并入总链视图展示；具体直接因果以子链内实线箭头及原句为准。`,sourceId:""},
   });
  }
 }
 return out;
}
const ambiguous=/^(?:供电中断|道路断行|基站退服|溢洪道堵塞|城市内涝|极端暴雨|暴雨|降雨|山洪|洪涝|滑坡|内涝|道路积水|设备停运|通信中断|桥梁受损|河流洪水|水位上涨|受灾|列车迫停|人员被困|停水|断电|停运|失联)$/;
function category(s:string){
 if(/受阻|不及时|不力|失误|失联|无法|故障|失电|被困|滞留|死亡|受威胁/.test(s))return 2;
 if(/调度|救援|停运指令|停课|转移|疏散|抢修|抢通|预警|主动|制动停车|保障|恢复|response|rescue/i.test(s))return 3;
 if(/监管|淤积|建设|设计|地形|施工|侵占|低洼|库容|terrain/i.test(s))return 1;
 if(/停电|受损|中断|死亡|被困|受淹|失电|停运|迫停|威胁|伤亡|倒塌|瘫痪|关闭|冲毁|影响|损失|damage|disrupt|fatalit/i.test(s))return 2;
 return /对流|风暴|雨量|辐合线|极强|降水|降雨|雨水|大雨|台风|暴雨|气流|内涝|洪水|山洪|涝水|漫坝|水位|滑坡|积水|洪峰|洪灾|rain|flood/i.test(s)?0:2;
}
export function buildNetworks(records:RecordEdge[]){
 const vertices=new Map<string,Vertex>(),connections=new Map<string,Set<string>>(),all=new Map<string,Arc>();
 const vertex=(key:string,name:string,categoryId:number)=>{
  if(!vertices.has(key)){vertices.set(key,{id:key,name,category:categoryId,x:0,y:0});connections.set(key,new Set())}
  return key;
 };
 const firstVertexByLabel=new Map<string,string>();
 const ordered=[...records.filter(r=>r.kind!=="同场总链归属"),...records.filter(r=>r.kind==="同场总链归属")];
 for(const r of ordered){
  const {link,process,kind}=r;
  const isolated=!r.topic&&(kind==="风险或待辨别"||kind==="过程关联");
  // Same-event, exact label joins for reviewed edges and shared meteorological root hazards.
  // Never merge an unlocated ambiguous downstream state across excerpts.
  const id=(s:string)=>{
   if(r.kind==="同场总链归属"){
    const hit=firstVertexByLabel.get(s);
    if(hit)return hit;
    return vertex(JSON.stringify([s,"shared-node"]),s,category(s));
   }
   let key:string;
   if(isRootHazardLabel(s)||r.topic)key=JSON.stringify([s,"shared-node"]);
   else{
    const noPlace=r.scopeKey?.startsWith('["",');
    const isolate=r.scopeKey?(isolated||noPlace&&(generic.test(s)||ambiguous.test(s))):!r.topic&&generic.test(s);
    key=JSON.stringify([s,isolated?kind:"",r.scopeKey,isolate?[link.sourceId,link.page,link.quote]:null]);
   }
   const v=vertex(key,s,category(s));
   if(!firstVertexByLabel.has(s))firstVertexByLabel.set(s,v);
   return v;
  };
  const edge=(from:string,to:string)=>{
   const k=JSON.stringify([from,to,kind]);
   if(!all.has(k))all.set(k,{from,to,kind,refs:[]});
   all.get(k)!.refs.push(r);
   connections.get(from)!.add(to);connections.get(to)!.add(from);
  };
  if(process&&r.left.length>1){
   // A relation node represents one hyperedge. It does not assert a link for every pair.
   const join=vertex("group:"+r.index,r.topic?link.type:process.logic==="joint"?"共同作用":"组合逻辑待判",4);
   for(const x of r.left)edge(id(x),join);
   for(const y of r.right)edge(join,id(y));
  }else for(const y of r.right)edge(id(r.left[0]),id(y));
 }
 const seen=new Set<string>(),groups:Network[]=[];
 const outgoing=new Map<string,Arc[]>();
 for(const arc of all.values()){
  if(!outgoing.has(arc.from))outgoing.set(arc.from,[]);
  outgoing.get(arc.from)!.push(arc);
 }
 for(const start of vertices.keys()){
  if(seen.has(start))continue;
  const ids=[start];seen.add(start);
  for(const k of ids)for(const id of connections.get(k)!)if(!seen.has(id)){ids.push(id);seen.add(id)}
  const nodes=ids.map(id=>vertices.get(id)!),arcs=ids.flatMap(id=>outgoing.get(id)||[]);
  const refs=[...new Set(arcs.flatMap(e=>e.refs))];
  const incoming=new Map(ids.map(k=>[k,new Set<string>()]));
  for(const a of arcs)incoming.get(a.to)!.add(a.from);
  const merge=ids.some(k=>incoming.get(k)!.size>1);
  const fork=ids.some(k=>new Set(outgoing.get(k)?.map(a=>a.to)).size>1);
  const directMany=refs.some(r=>r.left.length>1&&r.right.length>1);
  // Topological layers, with a bounded cycle fallback. Layout never creates links.
  const rank=new Map<string,number>(),left=new Set(ids);
  while(left.size){
   let next=[...left].filter(k=>![...incoming.get(k)!].some(p=>left.has(p)));
   if(!next.length)next=[left.values().next().value!];
   for(const k of next){
    rank.set(k,Math.max(0,...[...incoming.get(k)!].map(p=>(rank.get(p)??-1)+1)));
    left.delete(k);
   }
  }
  // Move late contributing factors next to their consequence, leaving true roots upstream.
  if(refs[0]?.topic)for(const k of [...rank.keys()].reverse()){
   const next=(outgoing.get(k)||[]).map(a=>rank.get(a.to)!);
   if(next.length&&incoming.get(k)!.size===0)rank.set(k,Math.max(rank.get(k)!,Math.min(...next)-1));
  }
  const layers:Vertex[][]=[];
  for(const n of nodes)(layers[rank.get(n.id)!]??=[]).push(n);
  const height=Math.max(250,Math.max(...layers.map(ns=>ns.length))*94+40);
  layers.forEach((ns,j)=>{
   const center=(v:Vertex)=>{const p=[...incoming.get(v.id)!];return p.reduce((s,k)=>s+vertices.get(k)!.y,0)/Math.max(p.length,1)};
   ns.sort((a,b)=>center(a)-center(b));
   ns.forEach((n,i)=>{n.x=118+264*j;n.y=(i+0.5)*(height-40)/ns.length});
  });
  if(refs[0]?.topic){
   // Order contributing factors by the downstream positions without changing edges.
   for(const ns of [...layers].reverse()){
    const target=(n:Vertex)=>{
     const children=outgoing.get(n.id)||[];
     return children.length?children.reduce((s,e)=>s+vertices.get(e.to)!.y,0)/children.length:n.y;
    };
    ns.sort((a,b)=>target(a)-target(b));
    ns.forEach((n,i)=>{n.y=(i+0.5)*(height-40)/ns.length});
   }
  }
  const title=nodes.filter(n=>n.category!==4).sort((a,b)=>connections.get(b.id)!.size-connections.get(a.id)!.size)[0]?.name||"关系组";
  groups.push({nodes,arcs,records:refs,width:layers.length*264-28,height,fork,merge,title,directMany});
 }
 return groups.sort((a,b)=>Number(!!b.records[0]?.topic)*(b.records.length-a.records.length)||Number(b.directMany)-Number(a.directMany)||Number(b.fork&&b.merge)-Number(a.fork&&a.merge)||Number(b.width>=750)-Number(a.width>=750)||b.arcs.length-a.arcs.length);
}
