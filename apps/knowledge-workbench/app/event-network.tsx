"use client";
import {useEffect,useMemo,useRef,useState} from "react";
import {Download,Maximize2,Minus,Plus,Search} from "lucide-react";
import {buildNetworks,networkRecords,integrateRecords,reviewedRecords,unifyIntoMasterChain,type Network,type RecordEdge} from "../lib/process-network";
import type {CaseData} from "../lib/domain";
import type {ChainRun} from "../lib/event-chain";
import "./event-network.css";
import {SpatialView} from "./spatial-view";
import {AuditList} from "./edge-audit";
import {onGraph} from "../lib/edge-audit";
import type {Episode,Spatial} from "../lib/spatial";

const colors=["#357da9","#329789","#cf693c","#8364ac","#14655f"];
const roles=["灾害过程","环境与管理","设施与影响","响应与调度","关系组"];
const undirected=(kind:string)=>/同场记录|空间条件|过程关联/.test(kind);
const contextual=(kind:string)=>/待辨别|关联|时序|同场|空间条件|文献解释|总链归属/.test(kind);
const lines=(s:string)=>{
 const chars=Array.from(s),n=/[一-龥]/.test(s)?12:22;
 const rows=[chars.slice(0,n).join("")];
 if(chars.length>n)rows.push(chars.slice(n,2*n).join("")+(chars.length>2*n?"…":""));
 return rows;
};
function Evidence({r,open}:{r:RecordEdge;open:(id:string)=>void}){
 const l=r.link;
 return <div className="netEvidence">
  <small>#{r.index} · {r.topic||r.kind} · {l.reportedTime||"时刻未列"}</small>
  <strong>{r.left.join(" ＋ ")} {undirected(r.kind)?" ┄ ":" → "} {r.right.join(" ＋ ")}</strong>
  <p>{l.process?.via==="continuation"?"同句规则补充 · ":""}{l.type}{!r.topic&&r.left.length>1&&(r.process?.logic==="joint"?" · 原文有共同作用措辞":" · 组合逻辑待核")}</p>
  {r.note&&<p className="netNote">{r.note}</p>}
  <blockquote>{l.originalQuote||l.quote||"尚缺原文"}</blockquote>
  <small>{[l.sourceFile,l.page,l.engine].filter(Boolean).join(" · ")}</small>
  {l.sourceId&&<button className="linkButton" onClick={()=>open(l.sourceId)}>查看依据</button>}
  {!!r.support?.length&&<details><summary>补充出处 · {r.support.length}（可能同源）</summary>{r.support.map((s,i)=><div key={i}><blockquote>{s.originalQuote||s.quote}</blockquote>
   <small>{[s.sourceFile,s.page,s.engine].filter(Boolean).join(" · ")}</small>
   {s.sourceId&&<button className="linkButton" onClick={()=>open(s.sourceId)}>查看补充依据</button>}
   {s.sourceSha256&&<small>{s.sourceSha256}</small>}</div>)}</details>}
  {r.links?.map(([t,url])=>/^https:\/\//i.test(url)&&<p key={url}><a href={url} target="_blank" rel="noopener noreferrer">{t} ↗</a></p>)}
  {l.sourceSha256&&<details><summary>文件校验值与运行编号</summary>{l.sourceSha256}<br/>{l.eventRun}</details>}
 </div>;
}
function Diagram({g,open,title,selectedIds}:{selectedIds?:number[];g:Network;open:(id:string)=>void;title:string}){
 const [focus,setFocus]=useState(""),[edge,setEdge]=useState(-1),[zoom,setZoom]=useState(0),[hops,setHops]=useState(false);
 const svg=useRef<SVGSVGElement>(null);
 const scale=()=>zoom||(svg.current?.clientWidth||g.width)/g.width;
 const map=new Map(g.nodes.map(n=>[n.id,n]));
 const external=!!selectedIds?.length&&!focus&&edge<0&&g.records.some(x=>selectedIds.includes(x.index));
 const active=focus||edge>=0||external;
 const selected=new Set<number>();

 const choose=(j:number)=>{selected.add(j);};
 if(external)g.arcs.forEach((a,j)=>{if(a.refs.some(r=>selectedIds!.includes(r.index)))choose(j)});
 if(edge>=0)choose(edge);
 if(focus){
  // Traverse upstream and downstream separately so sibling branches are not invented.
  for(const [a,b] of [["from","to"],["to","from"]] as const){
   const seen=new Set([focus]);
   for(const k of seen)g.arcs.forEach((e,j)=>{if(e[a]===k){choose(j);if(!contextual(e.kind)&&(hops||map.get(e[b])?.category===4))seen.add(e[b])}});
  }
 }
 useEffect(()=>{
  const canvas=svg.current?.parentElement;
  if(!canvas||!external)return;
  const arc=g.arcs.find(a=>a.refs.some(r=>selectedIds!.includes(r.index)));
  const target=arc&&map.get(arc.to);
  if(target){const ratio=scale();canvas.scrollLeft=target.x*ratio-canvas.clientWidth/2;canvas.scrollTop=target.y*ratio-canvas.clientHeight/2}
 },[selectedIds?.join(","),g.title,external]);
 const refs=[...new Set([...selected].flatMap(j=>g.arcs[j].refs))];
 const highlight=(j:number)=>!active||selected.has(j)||g.arcs[j].refs.some(r=>r.process&&refs.includes(r));
 function reset(){setFocus("");setEdge(-1);setZoom(0)}
 function download(){
  if(!svg.current)return;
  const copy=svg.current.cloneNode(true) as SVGSVGElement;
  copy.removeAttribute("style");copy.setAttribute("width",String(g.width));copy.setAttribute("height",String(g.height));
  const blob=new Blob([new XMLSerializer().serializeToString(copy)],{type:"image/svg+xml;charset=utf-8"});
  const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=(title+"_"+g.title.slice(0,22)).replace(/[\\/:*?"<>|]/g,"_")+".svg";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
 }
 const selectNode=(id:string)=>{setFocus(id===focus?"":id);setEdge(-1)};
 const selectEdge=(j:number)=>{setFocus("");setEdge(edge===j?-1:j)};
 const ids=new Set(g.arcs.flatMap((e,j)=>highlight(j)?[e.from,e.to]:[]));
 return <div className="netGrid">
 <div className="netStage">
 <div className="netActions"><div><b>{g.title}</b>　{g.nodes.length} 个图节点（含关系组） · {g.records.length} 条记录</div>
 <div className="buttonRow">
 <button aria-label="缩小网络" onClick={()=>setZoom(Math.max(.07,scale()-.12))}><Minus size={16}/></button>
 <button aria-label="放大网络" onClick={()=>setZoom(Math.min(3,scale()+.18))}><Plus size={16}/></button>
 <button onClick={()=>setZoom(1)}>原大</button>
 <button onClick={()=>{const p=svg.current?.parentElement;if(p)setZoom(Math.min(p.clientWidth/g.width,window.innerHeight*.6/g.height))}}>适应窗口</button>
 <button onClick={reset}><Maximize2 size={15}/>复位</button>
 <button onClick={download}><Download size={15}/>SVG</button></div></div>
 <div className="netCanvas">
 <svg ref={svg} xmlns="http://www.w3.org/2000/svg" viewBox={"0 0 "+g.width+" "+g.height} style={{width:zoom?g.width*zoom:"100%",minWidth:zoom?g.width*zoom:Math.max(Math.min(g.width,680),g.width*.72),maxWidth:zoom?g.width*zoom:g.width*1.15,display:"block",margin:"auto"}} fontFamily="Microsoft YaHei, system-ui, sans-serif">
 <title>{title} · {g.title} · 灾害链路图</title>
 <defs>{["#4b8692","#9a8583","#138577","#7855ae"].map((c,i)=><marker key={i} id={"floodArrow"+i} markerWidth="9" markerHeight="9" orient="auto" refX="8" refY="4" markerUnits="userSpaceOnUse"><path d="M0 0L8 4L0 8Z" fill={c}/></marker>)}</defs>
 <rect width="100%" height="100%" fill="#fcfefd"/>
 {g.arcs.map((a,j)=>{
  const u=map.get(a.from)!,v=map.get(a.to)!,rev=u.x>=v.x;
  const x=u.x+(rev?-15:15),xx=v.x-18;
  const path=rev?"M"+x+" "+u.y+" C"+(u.x-100)+" "+(u.y-40)+" "+(v.x-100)+" "+(v.y-40)+" "+xx+" "+v.y:
   "M"+x+" "+u.y+" C"+(x+(xx-x)*.46)+" "+u.y+" "+(xx-(xx-x)*.46)+" "+v.y+" "+xx+" "+v.y;
  const kind=contextual(a.kind)?1:a.kind==="应急响应"?3:a.kind==="原文关系组"?2:0;
  const label=u.name+(undirected(a.kind)?" ┄ ":" → ")+v.name+" · "+a.kind;
  return <g role="button" tabIndex={0} aria-label={label} key={j} opacity={highlight(j)?1:.13} onClick={()=>selectEdge(j)} onKeyDown={e=>{if(e.key==="Enter")selectEdge(j)}}>
   <title>{label}</title><path d={path} stroke="transparent" strokeWidth={18} fill="none"/>
   <path d={path} fill="none" stroke={["#4b8692","#9a8583","#138577","#7855ae"][kind]} strokeWidth={selected.has(j)?3.4:1.8} strokeDasharray={kind===1?"5 5":kind===0&&a.kind==="历史候选"?"3 4":undefined} markerEnd={undirected(a.kind)?undefined:"url(#floodArrow"+kind+")"}/>
  </g>;
 })}
 {g.nodes.map(n=><g key={n.id} role="button" tabIndex={0} aria-label={n.name} opacity={!active||ids.has(n.id)?1:.22} onClick={()=>selectNode(n.id)} onKeyDown={e=>{if(e.key==="Enter")selectNode(n.id)}}>
  <title>{n.name}</title>
  {focus===n.id&&<circle cx={n.x} cy={n.y} r={21} fill={colors[n.category]} opacity=".2"/>}
  {n.category===4?<rect x={n.x-10} y={n.y-10} width={20} height={20} rx={3} transform={"rotate(45 "+n.x+" "+n.y+")"} fill={colors[4]}/>:<circle cx={n.x} cy={n.y} r={13} fill={colors[n.category]} stroke="white" strokeWidth={2}/>}
  {lines(n.name).map((text,j)=><text key={j} x={n.x} y={n.y+33+18*j} fontSize={g.width>1500?17:14} fontWeight="600" fill="#183847" stroke="#fcfefd" strokeWidth={4} paintOrder="stroke" textAnchor="middle">{text}</text>)}
 </g>)}</svg></div>
 <div className="netLegend">{roles.map((r,j)=><span key={j}><i style={{background:colors[j],borderRadius:j===4?2:20}}/>{r}</span>)}<span>实线　作用关系</span><span>紫线　响应行动</span>{g.arcs.some(a=>contextual(a.kind))&&<span>虚线　时序、背景、待核或文献解释</span>}</div>
 </div>
 <aside className="netInspect"><h3>{focus?map.get(focus)?.name:edge>=0?"关系依据":"网络依据"}</h3>
 {focus?<div className="buttonRow"><button className="linkButton" onClick={()=>setHops(!hops)}>{hops?"仅看直接相邻":"展开上下游"}</button><button className="linkButton" onClick={reset}>取消选中</button></div>:<p className="compactMeta">点节点查看上下游，点箭头对照原句。颜色按用词粗分，结论仍需研究者确认。</p>}
 {(active?refs:g.records).map(r=><Evidence key={r.index} r={r} open={open}/>)}</aside>
 </div>
}

type Props={points?:Spatial;wide?:boolean;embedded?:React.ComponentProps<typeof SpatialView>["embedded"];data?:CaseData;run?:ChainRun;title:string;open:(id:string)=>void};
export default function EventNetwork(props:Props){
 const {data,run}=props;
 const review=run?run.reviewedNetwork:data?.reviewedNetwork;
 const study=data?.spatialStudy,s=props.points||study?.profile;
 const compatible=!review?.spatialDigest||review.spatialDigest===s?.digest;
 const [topic,selectTopic]=useState("");
 const [step,setStep]=useState(-1);
 const [site,selectSite]=useState("");
 const [pending,setPending]=useState(true),[direct,setDirect]=useState(false),[unified,setUnified]=useState(true);
 const raw=useMemo(()=>networkRecords(data,run),[data,run]);
 const rows=useMemo(()=>review?reviewedRecords(review,run?.eventId||data?.catalogueKey||""):[],[review,run?.eventId,data?.catalogueKey]);
 const curated=!!review;
 const chapter=review?.chapters?.find(c=>c.title===topic);
 const previous=run?run.episode:study?.episode;
 const episode:Episode|undefined=chapter&&review?{
  focus:chapter.title,context:chapter.context,sourceId:"",file:"",hash:"",runId:review.runId,engine:review.engine,date:review.checkedAt,digest:review.spatialDigest||s?.digest||"",
  steps:chapter.steps.flatMap(([time,label,site,index,n,note])=>{
   if(!index){const saved=previous?.steps.find(x=>x.label===label);return saved?[saved]:[]}
   const r=review.relations[index-1],ref=r?.refs[n];
   if(!ref)return [];
   const [key,page,quote]=ref;
   return [{...review.sources[key],time,label,site:review.spatialDigest&&review.spatialDigest!==s?.digest?"":site,page,quote,lane:r.role,note,origin:"原文复核",relations:[index]}];
  })
 }:!topic||topic==="地铁5号线"?previous:undefined;
 const topics=[...new Set(rows.map(r=>r.topic).filter(Boolean))];
 const isPending=(r:RecordEdge)=>/待辨别|文献解释/.test(r.kind);
 const shown=rows.filter(r=>!topic||topic===r.topic);
 const baseRecords=review?shown.filter(r=>onGraph(review.relations[r.index-1])).filter(r=>direct?!contextual(r.kind):pending||!isPending(r)):integrateRecords(raw,run?.eventId||data?.catalogueKey||"");
 const records=unified&&!topic&&!direct?unifyIntoMasterChain(baseRecords,review?.relations.some(r=>r.inputs.includes("郑州极端暴雨"))?"郑州极端暴雨":"极端暴雨"):baseRecords;
 function onStep(i:number){
  if(i<0){setStep(-1);selectSite('');return}
  const t=episode?.steps[i];if(!t)return;
  setStep(i);selectSite(t.site);
 }
 function change(t:string){
  selectTopic(t);setStep(-1);
  selectSite((t==="地铁5号线"?previous?.steps[0]?.site:review?.chapters?.find(c=>c.title===t)?.steps.find(a=>a[2])?.[2])||"");
 }
 function onSite(id:string){
  const same=episode?.steps.findIndex(t=>t.site===id)??-1;
  if(id&&same<0&&review?.chapters){
   if(previous?.steps.some(t=>t.site===id)){selectTopic("地铁5号线");setStep(previous.steps.findIndex(t=>t.site===id))}
   else {
    const c=review.chapters.find(v=>v.steps.some(t=>t[2]===id));
    selectTopic(c?.title||"");setStep(c?.steps.findIndex(t=>t[2]===id)??-1);
   }
  }else setStep(id?same:-1);
  selectSite(id);
 }
 const picker=curated&&<div className="netOptions netTopics" aria-label="按过程查看">
  <button aria-pressed={!topic} onClick={()=>change("")}>{props.wide?"全域地图":"完整网络"}</button>
  {topics.map(t=><button key={t} aria-pressed={topic===t} onClick={()=>change(t!)}>{t}</button>)}
 </div>;
 if(props.wide){
  const spatialTarget:Spatial=s||{eventId:run?.eventId||data?.catalogueKey||props.title,version:1,crs:"EPSG:4326",created:new Date().toISOString(),digest:"",sites:[],pairs:[],counts:{sites:0}};
  return <>{picker}{!compatible&&<p>当前地图与这次复核的空间版本不同，暂不关联过程位置。</p>}<SpatialView s={spatialTarget} episode={compatible?episode:undefined} site={compatible?site:""} step={step} onSite={onSite} onStep={onStep} open={props.open} wide embedded={props.embedded} mapFile={study?.map} eventTitle={props.title} eventLocation={data?.geoContext||""} caseData={data} run={run}/></>;
 }
 const cur=episode?.steps[step];
 const ids=cur?.relations||[];
 return <>
 {picker}
 {review&&<div className="netOptions"><small>{review.engine} · {new Date(review.checkedAt).toLocaleDateString()} · 基于档案 v{review.baseVersion} · 未经专家审定</small>
 <label><input type="checkbox" checked={direct} onChange={e=>{setDirect(e.target.checked);setStep(-1)}}/> 仅看直接作用</label>
 {!direct&&!topic&&<label><input type="checkbox" checked={unified} onChange={e=>{setUnified(e.target.checked);setStep(-1)}}/> 合并到总链（根本致灾驱动）</label>}
 {!direct&&shown.some(isPending)&&<label><input type="checkbox" checked={pending} onChange={e=>{setPending(e.target.checked);setStep(-1)}}/> 包含风险、文献解释和条件待核（{shown.filter(isPending).length}）</label>}</div>}
 {!review&&<div className="netOptions">
 <label><input type="checkbox" checked={direct} onChange={e=>{setDirect(e.target.checked);setStep(-1)}}/> 仅看直接作用</label>
 {!direct&&<label><input type="checkbox" checked={unified} onChange={e=>{setUnified(e.target.checked);setStep(-1)}}/> 合并到总链（根本致灾驱动）</label>}</div>}
 {review&&<AuditList key={topic} review={review} topic={topic} open={props.open}/>}
 {episode&&!!episode.steps.length&&<section className="netSequence">
 <div className="sectionHead"><b>{episode.focus} · {episode.steps.length} 步</b><small>点击步骤核对原句，排列顺序不代表因果</small></div>
 <div className="netSteps">{episode.steps.map((t,i)=><button key={i} aria-pressed={step===i} onClick={()=>{if(step===i)setStep(-1);else{if(t.relations?.some(n=>rows[n-1]&&contextual(rows[n-1].kind)))setDirect(false);if(t.relations?.some(n=>rows[n-1]&&isPending(rows[n-1])))setPending(true);onStep(i)}}}><small>{i+1}　{t.time||"时间未列"}</small>{t.label}</button>)}</div>
 {episode.outcome&&<details className="geoOutcome"><summary>调查结论 · {episode.outcome.page}</summary>{episode.outcome.quote}</details>}
 {cur&&<div className="netStepQuote"><b>{cur.label}</b>　{cur.note}<blockquote>{cur.quote}</blockquote><small>{cur.file||episode.file} · {cur.page} · {cur.origin||episode.engine}</small> {(cur.sourceId||episode.sourceId)&&<button className="linkButton" onClick={()=>props.open(cur.sourceId||episode.sourceId)}>查看原件</button>}</div>}
 </section>}
 <NetworkView key={[topic,pending,direct,step].join("/")} selectedIds={ids} records={records} {...props} curated={curated}/>
 </>;
}
function NetworkView({records,run,open,title,curated,selectedIds}:Props&{selectedIds:number[];records:RecordEdge[];curated:boolean}){
 const [overview,setOverview]=useState(true);
 const [search,setSearch]=useState(""),[index,setIndex]=useState(0);
 const groups=useMemo(()=>buildNetworks(records),[records]);
 const query=search.trim().toLowerCase();
 const hits=useMemo(()=>!query?[]:records.filter(r=>[...r.left,...r.right,r.note,r.topic,...[r.link,...r.support||[]].flatMap(l=>[l.sourceFile,l.quote,l.originalQuote])].join(" ").toLowerCase().includes(query)).map(r=>r.index),[records,query]);
 const match=groups.filter(g=>!query||g.records.some(r=>hits.includes(r.index)));
 const list=match;
 const all=useMemo(()=>{
  if(!overview||!list.length)return null;
  // Tile disconnected components without adding inferred connections.
  const width=Math.max(...list.map(g=>g.width),list.length>3?1100:820);
  let x=0,y=0,h=0;
  const nodes=list.flatMap(g=>{
   if(x+g.width>width){x=0;y+=h;h=0}
   const part=g.nodes.map(n=>({...n,x:n.x+x,y:n.y+y}));
   h=Math.max(h,g.height);x+=g.width+24;return part;
  });
  return {title:"全图",nodes,arcs:list.flatMap(g=>g.arcs),records:list.flatMap(g=>g.records),width,height:y+h,directMany:false,fork:false,merge:false};
 },[overview,list]);
 const current=all||list[index]||list[0];
 return <section className="panel netPanel">
 <div className="sectionHead"><div><h3>灾害链路图</h3><p className="compactMeta">{run?"运行预览 · "+run.engine:"事件档案"}　{records.length} 条关系 · {records.filter(r=>!contextual(r.kind)).length} 条实线关系 · {records.filter(r=>contextual(r.kind)).length} 条虚线关系</p></div>
 <label className="netSearch"><Search size={16}/><input aria-label="搜索链路图" value={search} placeholder="搜索节点、原句或文件" onChange={e=>{setSearch(e.target.value);setIndex(0)}}/></label></div>
 <p className="compactMeta">{query&&<strong>命中 {hits.length} 条关系　</strong>}{curated?"主图展示作用与响应，紫线标出响应。":"本图为未逐条复核的历史或规则预览。"}{records.some(r=>contextual(r.kind))&&"虚线表示同场总链归属、时序、背景或待核判断（不冒充直接单点因果）。"}点击连线核对原句。</p>
 {current?<><div className="netOptions">
 {list.length>1&&<><button aria-pressed={overview} onClick={()=>setOverview(!overview)}>{overview?"返回分组":"查看全图"}</button>
 <button disabled={!index||overview} onClick={()=>setIndex(index-1)}>上一组</button>
 <select disabled={overview} style={{maxWidth:"min(100%,420px)"}} aria-label="选择连通子网" value={list.indexOf(current)} onChange={e=>setIndex(+e.target.value)}>{list.map((g,j)=><option key={j} value={j}>{j+1} / {list.length}　{g.title.slice(0,42)} · {g.records.length} 条</option>)}</select>
 <button disabled={overview||index+1>=list.length} onClick={()=>setIndex(index+1)}>下一组</button></>}
 </div>
 <Diagram selectedIds={query?hits:selectedIds} key={overview?"all:"+search:groups.indexOf(current)} title={title} g={current} open={open}/></>:<p className="quietNote">{records.length?"没有匹配的子网，请更改筛选条件。":curated?"当前范围没有满足入图条件的作用或响应。时间记录与未入图原因可在上方查看。":"暂无可绘制关系。请先选择本场材料识链。"}</p>}
 </section>
}
