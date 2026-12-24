"use client";
import {Zh,CandidateZh,TermPairs} from "./zh-knowledge";
import {contextual,usageFor} from "../lib/knowledge-workflow";
import {indexCallable,retrieveForReview,matchesKnowledge} from "../lib/bilingual";
import {useEffect,useRef,useState,useMemo} from "react";
import {ArrowRight,Download,Play,Search} from "lucide-react";
import type {CaseData,Entry,LocalFileRef,SourceData} from "../lib/domain";
import type {FloodEvent} from "../lib/event-library";
import type {MaterialRow} from "../lib/material-library";
import {EVENT_POLICY,normalizeBatch} from "../lib/event-quality";
import {caseDraft,identify,type ChainObject,type ChainRun,type ChainSource,type Finding,type LineKind} from "../lib/event-chain";
import {preferReadableFiles,sourceFiles} from "../lib/evidence";
import {ZOTERO_ROOT} from "../lib/device-paths";
import {groupOf,sourceAttachments} from "../lib/extraction/source-choices";
import {materialFromFileWithReport} from "../lib/extraction/files";
import {decodeTextBytes,extractHtmlText} from "../lib/html-text";
import {useLocalFiles} from "./local-files";
import "./event-scan.css";
import {completeSteps,focusPages,spatialContext,spatialGuard} from "../lib/spatial";
import {auditRun,onGraph,reviewDraft} from "../lib/edge-audit";
import {pointProfile,geoKey} from "../lib/event-geo";
import {validProfile,type Spatial} from "../lib/spatial";
import {readProfile} from "./spatial-view";
import {buildAutoEpisode} from "../lib/spatial-linkage";

function historyFor(owner:string,eventId:string,save?:ChainRun){
 return new Promise<ChainRun[]>((resolve,reject)=>{
  const request=indexedDB.open("flood.local.event-runs",1);
  request.onupgradeneeded=()=>request.result.createObjectStore("runs",{keyPath:"key"}).createIndex("scope","scope");
  request.onerror=()=>reject(request.error);
  request.onsuccess=()=>{
   const db=request.result,tx=db.transaction("runs",save?"readwrite":"readonly"),store=tx.objectStore("runs");
   const scope=[owner,eventId];
   if(save)store.add({key:save.id,scope,run:save});
   const query=store.index("scope").getAll(scope);
   tx.oncomplete=()=>{db.close();resolve(query.result.map(x=>x.run).sort((a,b)=>b.date.localeCompare(a.date)))};
   tx.onabort=()=>{db.close();reject(tx.error)};
  };
 });
}
const types:Record<string,string>={report:"报告与新闻",data:"数据与说明",geo:"地理与设施",paper:"研究论文",notes:"研究记录",interview:"专家访谈",other:"其他"};
const labels:Record<LineKind,string>={link:"候选链路",state:"状态与观测",check:"待辨别表述"};
const label=(ref:LocalFileRef)=>ref.rootId===ZOTERO_ROOT?"Zotero":"工作目录";
function optionsFor(row:MaterialRow,connectedRoots?:{zotero?:boolean;workbench?:boolean}){
 const source=row.sources[0],data=source?.data as SourceData|undefined;
 const raw=sourceFiles(row).filter(f=>/\.(pdf|md|txt|csv|html?)$/i.test(f.name)&&!/(supplementary|补充材料|supporting information|数据总目录|产品目录|未保存原件|数据缺口与获取路径|对象定位索引|试跑证据索引|来源清单|资料清单|文献目录)/i.test(f.name));
 if(source){
  for(const key of sourceAttachments(source,row).keys){
   if(!raw.some(o=>o.rootId===ZOTERO_ROOT&&o.path.startsWith(key+"/")))
    raw.push({rootId:ZOTERO_ROOT,rootName:"Zotero storage",path:key,name:key+".pdf",size:0,lastModified:0});
  }
 }
 const docs=preferReadableFiles(raw,connectedRoots);
 const seenCsv=new Set<string>(),csvs=raw.filter(f=>{
  if(!/\.csv$/i.test(f.name))return false;
  const k=`${f.name.trim().toLowerCase()}:${f.size}`;
  if(seenCsv.has(k))return false;
  seenCsv.add(k);
  return true;
 });
 const options=[...docs,...csvs];
 const type=data?groupOf(data):row.category==="knowledge"?"paper":row.category==="event"?"report":"data";
 return {row,source,data,type,options};
}
type Selection=ReturnType<typeof optionsFor>;
function exportRun(run:ChainRun){
 const a=document.createElement("a"),url=URL.createObjectURL(new Blob([JSON.stringify(run,null,2)],{type:"application/json"}));
 a.href=url;a.download="事件识链_"+run.eventTitle.replace(/[\\/:*?"<>|]/g,"_")+"_"+run.id.slice(0,8)+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
}
type Props={setPoints:(s?:Spatial)=>void;points?:Spatial;onRun:(r:ChainRun)=>void;graph:()=>void;knowledge:Entry[];trial:(id:string)=>void;event:FloodEvent;owner:string;materials:MaterialRow[];initial:string[];record?:Entry;loading:boolean;draft:(d:CaseData)=>void;open:(id:string)=>void;library:()=>void};
export default function EventScan({points,setPoints,onRun,graph,knowledge,trial,event,owner,materials,record,initial,loading,draft,open,library}:Props){
 const rules=useMemo(()=>indexCallable(knowledge,true),[knowledge]);
 const local=useLocalFiles(),data=record?.data as CaseData|undefined;
 const [chosen,setChosen]=useState<string[]>(initial),[files,setFiles]=useState<Record<string,string>>({}),[query,setQuery]=useState(""),[group,setGroup]=useState("all");
 const [busy,setBusy]=useState(""),[issues,setIssues]=useState<string[]>([]),[runs,setRuns]=useState<ChainRun[]>([]),[run,setRun]=useState<ChainRun>(),[view,setView]=useState<LineKind>("link"),[checked,setChecked]=useState<string[]>([]),[filter,setFilter]=useState("");
 const [draftError,setDraftError]=useState("");
 const [historyError,setHistoryError]=useState(""),output=useRef<HTMLDivElement>(null),[limit,setLimit]=useState(20);
 const [llmStatus,setLlmStatus]=useState<{configured:boolean;engine:string;label:string}>();
 const [gis,setGis]=useState(true),[focus,setFocus]=useState("");
 async function importSites(file:File){
  try{
   const p=await pointProfile(event.id,await file.text());
   localStorage.setItem(geoKey(owner,event.id),JSON.stringify(p));setPoints(p);setIssues([]);
  }catch(e){setIssues(["未更改点位 · "+(e as Error).message])}
 }
 const [useDeepSeek,setUseDeepSeek]=useState(false);
 useEffect(()=>{let live=true;historyFor(owner,event.id).then(x=>{if(live)setRuns(old=>old.length?old:x)}).catch(()=>{if(live)setHistoryError("无法打开本机记录，请在识链后导出结果。")});return()=>{live=false}},[owner,event.id]);
 useEffect(()=>{let live=true;fetch("/api/event-chain").then(r=>r.ok?r.json() as Promise<any>:null).then((j:any)=>{if(live&&j?.llm){setLlmStatus(j.llm);if(j.llm.configured)setUseDeepSeek(true)}}).catch(()=>{});return()=>{live=false}},[]);
 const all=materials.map(r=>optionsFor(r,{zotero:!!local.zoteroRoot,workbench:!!local.roots.length})).filter(x=>x.options.length).sort((a,b)=>Number(b.type==="report")-Number(a.type==="report")||Number(a.type==="paper")-Number(b.type==="paper")||a.row.title.localeCompare(b.row.title,"zh"));
 const picked=all.filter(x=>chosen.includes(x.row.id));
 const visible=all.filter(x=>(group==="all"||group==="picked"&&chosen.includes(x.row.id)||group===x.type)&&[x.row.title,x.data?.authors,...x.options.map(o=>o.name)].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
 const connected=(ref:LocalFileRef)=>ref.rootId===ZOTERO_ROOT?!!local.zoteroRoot:!!local.roots.length;
 function preferred(x:Selection){
  const pdf=(x.data as any)?.registration?.pdfSha256;
  return x.options.find(f=>f.rootId+":"+f.path===files[x.row.id])||
   (x.options.length===1?x.options[0]:
    x.options.find(f=>f.rootId===ZOTERO_ROOT&&/\.pdf$/i.test(f.name)&&connected(f))||
    x.options.find(f=>/\.pdf$/i.test(f.name)&&connected(f))||
    (pdf?x.options[0]:x.options.find(f=>connected(f))||x.options[0]));
 }
 function show(r:ChainRun){
  if(r.engine.startsWith("deepseek")&&r.policy!==EVENT_POLICY){
   const current=normalizeBatch(event.id,r.inputs,r.results,r.objects||[]);
   r={...r,results:current.findings,objects:current.objects,warnings:["历史运行按当前筛选规则展示，原始记录未改。导出保留历史版本。",...r.warnings]};
  }
  onRun(r);setRun(r);setDraftError("");setChecked([]);setFilter("");setLimit(20);setView(r.results.some(x=>x.kind==="link")?"link":r.results[0]?.kind||"link");
  requestAnimationFrame(()=>output.current?.scrollIntoView({block:"start"}));
 }
 function change(ids:string[]){setChosen(ids);setIssues([]);setRun(undefined);setChecked([])}
 async function read(x:Selection):Promise<ChainSource>{
  const ref=preferred(x);
  if(!ref)throw Error("请选择本次使用的文件版本");
  let file:File;
  if(ref.rootId===ZOTERO_ROOT&&!ref.path.includes("/"))file=await local.read(await local.resolveZoteroKey(ref.path));
  else try{file=await local.read(ref)}catch(e){
   if(ref.rootId!==ZOTERO_ROOT||!/\.pdf$/i.test(ref.name))throw e;
   file=await local.read(await local.resolveZoteroKey(ref.path.split("/")[0]));
  }
  if(file.size>40*1024*1024)throw Error("文件超过 40 MB，请先拆分");
  const bytes=await file.arrayBuffer();
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
  const source=x.row.sources.find(s=>(s.data as SourceData).localFiles?.some(f=>f.rootId===ref.rootId&&f.path===ref.path))||x.source;
  const reg=(source?.data as any)?.registration;
  if(/\.pdf$/i.test(ref.name)&&reg?.pdfSha256&&hash!==reg.pdfSha256)throw Error("PDF 与登记的校验值不符，请核对版本");
  const meta={eventId:event.id,title:x.row.title,sourceId:source?.id||"",hash,file:file.name,sourceType:source?(source.data as SourceData).sourceType:undefined,kind:source?groupOf(source.data as SourceData):x.type,multi:x.row.eventIds.length>1};
  const warnings:string[]=reg?.pdfVersion?[reg.pdfVersion]:[];
  if(ref.size>0&&ref.size!==file.size)warnings.push("文件大小已变化，请核对版本");
  if(/\.pdf$/i.test(file.name)){
   const result=await materialFromFileWithReport(file);
   return {...meta,pages:result.materials[0].pages,warnings:[...warnings,...result.warnings]};
  }
  const rawText=decodeTextBytes(bytes);
  const isHtml=/\.html?$/i.test(file.name);
  const text=isHtml?extractHtmlText(rawText):rawText;
  if(!text.trim()||(isHtml&&text.trim().length<20))throw Error(isHtml?"网页快照没有可读正文文字":"没有可读文字");
  return {...meta,pages:[{id:"body",label:/\.csv$/i.test(file.name)?"数据表":isHtml?"网页正文":"原文",text}],warnings};
 }
function buildHttpChunks(items:{doc:ChainSource;origIndex:number}[]){
 const MAX_CHARS=120000,MAX_DOCS=3;
 const chunks:{docs:ChainSource[];origIndices:number[]}[]=[];
 let curDocs:ChainSource[]=[],curIdx:number[]=[],curChars=0;
 const flush=()=>{if(curDocs.length){chunks.push({docs:curDocs,origIndices:curIdx});curDocs=[];curIdx=[];curChars=0}};
 for(const {doc:d,origIndex:i} of items){
  const docChars=d.pages.reduce((n,p)=>n+p.text.length,0);
  if(docChars>MAX_CHARS&&d.pages.length>1){
   flush();
   let partPages:ChainSource["pages"]=[],partChars=0;
   for(const p of d.pages){
    if(partPages.length&&partChars+p.text.length>MAX_CHARS){
     chunks.push({docs:[{...d,pages:partPages}],origIndices:[i]});
     partPages=[];partChars=0;
    }
    partPages.push(p);partChars+=p.text.length;
   }
   if(partPages.length)chunks.push({docs:[{...d,pages:partPages}],origIndices:[i]});
   continue;
  }
  if(curDocs.length&&(curDocs.length>=MAX_DOCS||curChars+docChars>MAX_CHARS))flush();
  curDocs.push(d);curIdx.push(i);curChars+=docChars;
 }
 flush();
 return chunks;
}
function mergeChainObjects(target:ChainObject[],incoming:ChainObject[]|undefined){
 for(const o of incoming||[]){
  if(!o?.name?.trim())continue;
  const hit=target.find(x=>x.name===o.name.trim());
  if(!hit)target.push({name:o.name.trim(),type:o.type||"待核对象或过程",location:o.location||""});
  else{
   if((!hit.type||hit.type==="待核对象或过程")&&o.type)hit.type=o.type;
   if(!hit.location&&o.location)hit.location=o.location;
  }
 }
}
async function scan(){
  setIssues([]);setRun(undefined);setChecked([]);
  const docs:ChainSource[]=[],readWarnings:string[]=[],seenHashes=new Set<string>();
  try{
   for(const [n,x] of picked.entries()){
    setBusy("读取 "+(n+1)+" / "+picked.length);
    try{
     const doc=await read(x);
     if(seenHashes.has(doc.hash)){
      readWarnings.push("已去重跳过相同原件 · "+x.row.title+"（"+doc.file+"）");
      continue;
     }
     seenHashes.add(doc.hash);
     docs.push(doc);
    }catch(e){readWarnings.push("跳过未读资料 · "+x.row.title+" · "+(e as Error).message)}
   }
   if(!docs.length){
    setIssues([...readWarnings,"没有可读取的资料。请先连接本地工作目录或 Zotero 目录，或检查文件是否含可读文字层。"]);
    return;
   }

   let result:ChainRun;
   let profile=gis?(points||data?.spatialStudy?.profile):undefined;
   if(profile&&!validProfile(profile,event.id))profile=undefined;
   if(gis&&!points&&event.id==="zhengzhou720"&&local.roots.length){
    try{
     const current=await readProfile(local.read);
     if(!profile||current.digest===profile.digest)profile=current;
     else readWarnings.push("本地版本与档案不同，沿用档案空间摘要。");
    }catch{readWarnings.push(profile?"使用档案中已核对的空间摘要。":"空间摘要未读取，未进行 GIS 辅助。")}
   }
   const spatial=spatialContext(profile,event.id,docs.map(d=>d.pages.map(p=>p.text).join(" ")).join(" "));
   const geo=spatial||data?.geoContext||"";
   if(profile&&!spatial)readWarnings.push("选材没有匹配已定位的地点，本次不补充空间关系。");
   if(useDeepSeek&&llmStatus?.configured){
    const findings:Finding[]=[],objects:ChainObject[]=[],batchWarnings:string[]=[];
    const indexed=docs.map((doc,origIndex)=>({doc,origIndex}));
    const csvItems=indexed.filter(x=>/\.csv$/i.test(x.doc.file));
    const textItems=indexed.filter(x=>!/\.csv$/i.test(x.doc.file));
    if(csvItems.length){
     setBusy(`解析 ${csvItems.length} 份结构化 CSV 数据表`);
     const csvRun=identify(event,data?.geoContext||"",csvItems.map(x=>x.doc));
     for(const f of csvRun.results){
      const orig=csvItems[f.source]?.origIndex??0;
      findings.push({...f,source:orig});
      if(f.from)mergeChainObjects(objects,[{name:f.from,type:"监测站点/表格对象",location:""}]);
     }
     batchWarnings.push(...csvRun.warnings);
    }
    const chunks=buildHttpChunks(textItems);
    let okBatches=csvItems.length>0?1:0;
    for(let b=0;b<chunks.length;b++){
     const ch=chunks[b];
     setBusy(`DeepSeek 识链第 ${b+1} / ${chunks.length} 批（共 ${textItems.length} 份文本/PDF）`);
     try{
      const resp=await fetch("/api/event-chain",{
       method:"POST",
       headers:{"Content-Type":"application/json"},
       body:JSON.stringify({action:"scan",event,geoContext:spatialContext(profile,event.id,ch.docs.flatMap(d=>d.pages.map(p=>p.text)).join(" "))||data?.geoContext||"",docs:ch.docs}),
      });
      const json=await resp.json() as any;
      if(!resp.ok)throw Error(json?.error||`HTTP ${resp.status}`);
      okBatches++;
      for(const f of (json.findings||[]) as Finding[]){
       const orig=ch.origIndices[f.source]??ch.origIndices[0]??0;
       findings.push({...f,source:orig});
      }
      mergeChainObjects(objects,json.objects);

      for(const w of json.warnings||[])if(typeof w==="string"&&w.trim())batchWarnings.push(w);
     }catch(e){
      batchWarnings.push(`第 ${b+1} 批识链异常：${(e as Error).message}`);
     }
    }
    if(!okBatches)throw Error(batchWarnings[0]||"DeepSeek 识链请求全部失败，请检查服务或稍后重试。");
    const gated=normalizeBatch(event.id,docs,profile&&spatial?findings.map(x=>spatialGuard(x,profile!)):findings,objects);
    const summaryKeys=new Set<string>();
    const usable=gated.findings.filter(f=>{
     if(f.kind==="check")return false;
     const key=JSON.stringify([f.kind,f.from,f.to,f.time]);
     if(summaryKeys.has(key))return false;
     summaryKeys.add(key);return true;
    });
    let summary="";
    if(usable.length){
     setBusy("DeepSeek 综合归纳事件概况");
     try{
      const sResp=await fetch("/api/event-chain",{
       method:"POST",
       headers:{"Content-Type":"application/json"},
       body:JSON.stringify({action:"synthesize",event,geoContext:geo,summaryPoints:[],findings:usable}),
      });
      const sJson=await sResp.json() as any;
      if(sResp.ok&&typeof sJson?.summary==="string")summary=sJson.summary;
      else if(!sResp.ok)batchWarnings.push("事件概况归纳未完成："+(sJson?.error||`HTTP ${sResp.status}`));
     }catch(e){batchWarnings.push("事件概况归纳未完成："+(e as Error).message)}
    }
    result={
     id:crypto.randomUUID(),
     eventId:event.id,
     eventTitle:event.title,
     date:new Date().toISOString(),
     engine:llmStatus.engine||"deepseek/deepseek-chat",
     geo,
     inputs:docs.map(({pages,...rest})=>({...rest,pageCount:pages.length})),
     policy:EVENT_POLICY,results:gated.findings,
     warnings:[...batchWarnings,...readWarnings],
     objects:gated.objects,
     summary,
    };
   }else{
    result=identify(event,data?.geoContext||"",docs);
    result={...result,warnings:[...result.warnings,...readWarnings]};
   }
   if(profile&&spatial&&focus.trim()&&result.engine.startsWith("deepseek")){
    const query=focus.trim();
    const targets=docs.filter(d=>!d.multi&&d.kind==="report"&&focusPages(d.pages,query).length);
    if(!targets.length)result.warnings.push("重点词未匹配单事件报告或新闻，未另做时序整理。");
    for(const [i,target] of targets.entries()){
     try{
      setBusy("DeepSeek 核对重点过程时序 "+(i+1)+" / "+targets.length);
      const pages=focusPages(target.pages,query);
      const res=await fetch("/api/event-chain",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"sequence",input:{pages,focus:query,context:spatial.slice(0,3000),title:target.title}})});
      if(!res.ok)throw Error("时序核对请求失败");
      const out=await res.json() as any;
      const steps=event.id==="zhengzhou720"?completeSteps(out.steps,pages):out.steps;
      if(!steps.length)throw Error("未匹配可定位的时序");
      const trace={file:target.file,sourceId:target.sourceId,hash:target.hash};
      result.episode??={steps:[],...trace,engine:out.engine,date:result.date,runId:result.id,digest:profile.digest,context:spatial,focus:query};
      for(const t of steps)result.episode.steps.push({...t,...trace,note:[target.file,t.note].filter(Boolean).join(" · ")});
     }catch(e){result.warnings.push("保留基础识链结果 · "+(e as Error).message)}
    }
   }
   if(profile&&!result.episode?.steps.length){
    const autoEp=buildAutoEpisode(profile,undefined,data,result,event.title);
    if(autoEp)result.episode=autoEp;
   }
   if(result.engine.startsWith("deepseek")){
    setBusy("回查原文、反证与已审知识");
    try{result.reviewedNetwork=await auditRun(result,docs,rules,record?.version||0,profile,async(rows,start,total)=>{
     setBusy("DeepSeek 逐条复核 "+(start+1)+"–"+(start+rows.length)+" / "+total);
     const res=await fetch("/api/event-chain",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"review",event:event.title,rows})});
     if(!res.ok)throw Error("复核请求未完成");
     const json=await res.json() as {engine:string;reviews:import("../lib/extraction/edge-review").Verdict[]};
     if(!Array.isArray(json.reviews)||json.engine!==result.engine)throw Error("复核格式或模型异常");
     return json.reviews;
    })}catch(e){result.warnings.push("独立复核未完成，保留原始运行 · "+(e as Error).message);result.reviewedNetwork={runId:result.id,engine:result.engine,policy:"未完成",baseVersion:record?.version||0,checkedAt:new Date().toISOString(),relations:[],sources:{}}}
   }
   show(result);
   if(readWarnings.length)setIssues(readWarnings.slice(0,8).concat(readWarnings.length>8?[`……另有 ${readWarnings.length-8} 条读取/去重提示（已写入本次识链说明）`]:[]));
   try{setRuns(await historyFor(owner,event.id,result));setHistoryError("")}catch{setHistoryError("本机保存失败，请导出本次结果后再离开。")}
  }catch(e){setIssues([(e as Error).message])}finally{setBusy("")}
 }
 const results=run?.results.filter(x=>x.kind===view&&matchesKnowledge({claim:x.quote,cause:x.from,effect:x.to,title:run.inputs[x.source].title},filter))||[];
 const selectableResults=results.filter(x=>x.kind!=="check");
 const ready=picked.length>0&&picked.every(x=>!!preferred(x));
 return <section className="scanArea">
  <section className="panel">
   <div className="sectionHead"><div><h3>选择本场事件的数据</h3><p className="compactMeta">勾选报告、新闻或观测数据，从原文识别关系和状态变化；原件在本机读取。</p></div>
    <div className="buttonRow"><button className="btn small" disabled={!!busy} onClick={()=>void local.connect()}>{local.roots.length?"切换工作目录":"连接工作目录"}</button><button className="btn small" disabled={!!busy} onClick={()=>void local.connectZotero()}>{local.zoteroRoot?"切换 Zotero 目录":"连接 Zotero"}</button></div>
   </div>
   <div className="scanFilters">
    <label><Search size={17}/><input aria-label="搜索识链数据" placeholder="检索本场事件的题名、作者或文件名" value={query} onChange={e=>setQuery(e.target.value)}/></label>
    <select aria-label="识链数据类型" value={group} onChange={e=>setGroup(e.target.value)}><option value="all">全部类型 · {all.length}</option><option value="picked">仅看已选 · {picked.length}</option>{Object.keys(types).filter(k=>all.some(x=>x.type===k)).map(k=><option value={k} key={k}>{types[k]} · {all.filter(x=>x.type===k).length}</option>)}</select>
    <button className="linkButton" disabled={!!busy||!visible.length} onClick={()=>change([...new Set([...chosen,...visible.map(x=>x.row.id)])])}>全选筛选结果</button>
    <button className="linkButton" disabled={!!busy||!all.length} onClick={()=>change(all.map(x=>x.row.id))}>全选本场全部（{all.length}）</button>
   </div>
   {useDeepSeek&&<div className="gisToggle">
    <label><input type="checkbox" checked={gis} onChange={e=>setGis(e.target.checked)} disabled={!!busy}/> GIS 辅助识链</label>
    {gis&&<><label className="btn small">导入本事件点位<input type="file" hidden accept=".geojson,.json" disabled={!!busy} onChange={e=>{const f=e.target.files?.[0];if(f)void importSites(f);e.target.value=""}}/></label>
    {points&&<button className="linkButton" disabled={!!busy} onClick={()=>{localStorage.removeItem(geoKey(owner,event.id));setPoints()}}>取消使用本地点位（{points.sites.length}）</button>}
    <input type="text" aria-label="重点过程" placeholder="重点过程（可选，如五龙口）" maxLength={52} value={focus} disabled={!!busy} onChange={e=>setFocus(e.target.value)}/>
    <small>GeoJSON 点位使用 WGS84 经纬度和 name，可附 aliases 数组、district、date、precision。按事件保存在此浏览器，仅将命中位置的摘要用于识链。重点词逐份核对匹配报告的相关页，按来源展示。</small></>}
   </div>}
   {useDeepSeek&&<p className="compactMeta">自动回查原文、比对同场材料并检查已审知识条件。第二轮 DeepSeek 复核会按批发送匹配的机制、条件、例外、模型假设及可信度提示，会增加用量。缺证或复核失败的关系不进主图。</p>}
   <div className="scanBar"><b>已选 {picked.length} 份</b><button className="linkButton" disabled={!!busy||!chosen.length} onClick={()=>change([])}>清空</button>
    <select aria-label="识链引擎" disabled={!!busy} value={useDeepSeek&&llmStatus?.configured?"deepseek":"rules"} onChange={e=>setUseDeepSeek(e.target.value==="deepseek")}>
     {llmStatus?.configured&&<option value="deepseek">{llmStatus.label}（{llmStatus.engine}）</option>}
     <option value="rules">本机规则识链（event-rules/1.1）</option>
    </select>
    <button className="btn primary" disabled={!!busy||loading||!ready} onClick={()=>void scan()}><Play size={15}/>{busy||(useDeepSeek&&llmStatus?.configured?"DeepSeek 开始识链":"开始识链")}</button></div>
   {picked.some(x=>!preferred(x))&&<p className="pickVersion">有多份原件待指定。请切换至「仅看已选」核对版本。</p>}
   <div className="scanList">{loading?<p>正在同步事件资料…</p>:visible.map(x=>{
    const id=x.row.id,selected=chosen.includes(id),ref=preferred(x);
    return <div key={id} className={selected?"scanRow picked":"scanRow"}>
     <label><input type="checkbox" disabled={!!busy} checked={selected} onChange={()=>change(selected?chosen.filter(v=>v!==id):[...chosen,id])}/>
      <span><strong>{x.row.title}</strong><small>{types[x.type]} · {(ref||x.options[0]).name.split(".").at(-1)?.toUpperCase()}{x.row.eventIds.length>1?" · 涉及多场事件":""}</small></span></label>
     {selected&&x.options.length>1?<select aria-label={"文件版本 "+x.row.title} disabled={!!busy} value={ref?ref.rootId+":"+ref.path:""} onChange={e=>{setFiles({...files,[id]:e.target.value});change(chosen)}}><option value="">请选择文件版本</option>{x.options.map(o=><option key={o.rootId+":"+o.path} value={o.rootId+":"+o.path}>{label(o)} · {o.path}</option>)}</select>:<small>{ref?label(ref)+(connected(ref)?"":" · 未连接"):x.options.length+" 个文件"}</small>}
    </div>;
   })}{!loading&&!visible.length&&<p>当前范围内没有可选文件。<button className="linkButton" onClick={library}>查看事件资料</button></p>}</div>
   <details className="scanHelp"><summary>可选文件与识链依据</summary>
    <p>本场共 {materials.length} 项资料，其中 {all.length} 项已关联 PDF、MD、TXT、HTML 或 CSV。CSV 需要对象与状态列，或对象、指标和值列。网页快照自动去除脚本与导航。图层由空间模块读取。图像和压缩包不直接作为文本原文。</p>
    <p>地理背景 · {data?.geoContext||"未登记"}。启用 GIS 时，空间摘要在提取前参与地点和关系核查。本机规则仅标出原文的显式关系、状态及观测。时间先后、地理邻近和共同受灾均不作为因果依据。论文与多事件陈述单独待辨别。</p>
   </details>
   {local.error&&<p role="alert">{local.error}</p>}{issues.map((m,i)=><p key={i} className="banner error" role="alert">{m}</p>)}
  </section>
  {historyError&&<p role="alert">{historyError}</p>}
  <div ref={output} className="scanOutput">
   {run&&<section className="panel">
    <div className="sectionHead"><div><h3>本次识链结果</h3><p className="compactMeta">{run.inputs.length} 份原件 · {new Date(run.date).toLocaleString()} · {run.engine.startsWith("deepseek")?"DeepSeek 识链 · 已检查引文和字段，仍需核对含义":"本机规则识别，待人工核对"}{run.objects?.length?` · 原文关联对象候选 ${run.objects.length} 个`:""}</p></div>
     <button className="btn small" onClick={()=>exportRun(runs.find(r=>r.id===run.id)||run)}><Download size={15}/>导出结果</button></div>
    <div className="buttonRow"><button className="btn primary" onClick={graph}>查看灾害链路图</button>{run.reviewedNetwork?<><small>{run.reviewedNetwork.relations.filter(onGraph).length} 条入图 / {run.reviewedNetwork.relations.length} 条复核记录（含待核线索）</small>
    <button className="btn small" disabled={!!busy||!run.reviewedNetwork.relations.some(onGraph)} onClick={()=>{
     try{
      const current=data||{title:event.title,country:event.country,date:event.date,summary:event.summary,catalogueKey:event.local?event.id:undefined,geoContext:"",geoUrl:"",geoDate:"",objects:[],events:[],links:[]};
      draft(reviewDraft(current,run,record?.version||0,event.id));
     }catch(e){setDraftError((e as Error).message)}
    }}>将本次复核图带入档案</button><small>保存后采用本次全图，旧图留在版本历史。下方勾选只追加单条记录。</small></>:<small>本次为未复核预览。</small>}</div>
    {run.geo?.includes("GIS约束 v1")&&<details className="scanHelp"><summary>本次空间判据{run.episode?" · 已提取 "+run.episode.steps.length+" 步过程":""}</summary><p style={{whiteSpace:"pre-line"}}>{run.geo}</p></details>}
    {run.summary&&<div className="banner"><strong>AI 归纳事件概况（供对照，保留已有概况）</strong><p>{run.summary}</p></div>}
    <details className="scanHelp" open={!!run.warnings.length}><summary>原件与读取说明 · {run.engine}</summary>
     {run.inputs.map((s,i)=><p key={i}>{s.file} · {s.pageCount} 页或文件段　{s.warnings.join(" ")}</p>)}{run.warnings.map((w,i)=><p key={i}>{w}</p>)}
    </details>
    <p className="compactMeta">{rules.length?"按方向和用途检索 "+rules.length+" 条可调用知识，其中辅助核查 "+rules.filter(r=>contextual(r.data)).length+" 条，AI 代审 "+rules.filter(r=>r.data.knowledgeStage==="ai_reviewed").length+" 条。历史结果重新打开时使用当前版本，判读保存后保留当时版本。":"暂无已复核且可调用的知识。当前结果只依据本场材料。"} </p>
    <div className="workspaceTabs">{(Object.keys(labels) as LineKind[]).map(k=><button key={k} className={view===k?"active":""} onClick={()=>{setView(k);setFilter("");setLimit(20)}}>{labels[k]} · {run.results.filter(x=>x.kind===k).length}</button>)}</div>
    <div className="scanBar"><input aria-label="检索识链结果" placeholder="检索对象、原句或来源" value={filter} onChange={e=>{setFilter(e.target.value);setLimit(20)}}/>
     {!!selectableResults.length&&<button className="linkButton" disabled={!!busy} onClick={()=>{setDraftError("");setChecked([...new Set([...checked,...selectableResults.map(x=>x.id)])])}}>全选当前列表（{selectableResults.length}）</button>}
     {!!checked.length&&<button className="linkButton" disabled={!!busy} onClick={()=>{setDraftError("");setChecked([])}}>取消全选</button>}
     <button className="btn primary" disabled={!checked.length||!!busy} onClick={()=>{try{draft(caseDraft(event,data,run,checked))}catch(e){setDraftError((e as Error).message)}}}>带入事件档案 · {checked.length}</button></div>
    {draftError&&<p role="alert">{draftError}</p>}
    <p className="compactMeta">{view==="check"?"缺少时间、主体或因果依据，以及模拟、否定、多事件或二次整理等线索，需回查原文。":"关系短语单独保存。只有选入的状态记录才关联对象。仅在点击保存后写入事件档案，不进入知识库。"}</p>
    {!results.length&&<p>未找到匹配的{labels[view]}。没有命中不代表灾害链不存在。</p>}
    {results.slice(0,limit).map(x=>{
     const src=run.inputs[x.source],matches=retrieveForReview(rules,x,src);
     return <article key={x.id} className="scanFinding">
      <div className="scanPair">{x.kind!=="check"&&<input type="checkbox" aria-label={"选入档案 "+x.to.slice(0,40)} checked={checked.includes(x.id)} onChange={()=>{setDraftError("");setChecked(checked.includes(x.id)?checked.filter(i=>i!==x.id):[...checked,x.id])}}/>}
       {x.kind==="link"?<><strong>{x.from}</strong><span>{x.cue}<ArrowRight size={17}/></span><strong>{x.to}</strong></>:<strong>{x.kind==="check"?x.reason:[x.from,x.to].filter(Boolean).join(" · ")}</strong>}
      </div>
      {x.kind==="link"&&x.process&&<small>{x.process.via==="continuation"?"同句规则补充 · ":""}{x.process.inputs.length} 对 {x.process.outputs.length} · {x.process.inputs.length>1?x.process.logic==="joint"?"原文有共同作用措辞":"组合逻辑待核":"按原文方向"}</small>}
      {(x.kind==="link"||x.kind==="check"||x.from||x.to!==x.quote)&&<blockquote>{x.quote}</blockquote>}
      <small>{src.sourceId?<button className="linkButton" onClick={()=>open(src.sourceId)}>{src.title}</button>:src.title} · {x.page}{x.page==="原文"?" · "+(x.offsetBasis==="normalized-utf16"?"规范化文本":"")+"字符 "+(x.offset+1):""} · {x.time?"原文时间 "+x.time:"时间待核"}</small>
      {!!matches.length&&<div className="matchedRules"><b>中英双语检索 · {matches.length} 条相关知识</b><p>仅供对照。前提和例外仍需逐项判断。</p>
       {matches.map(r=><details key={r.id}><summary>{usageFor(r.data)} · <CandidateZh d={r.data} title/> · v{r.version} · {r.data.review}</summary>
        <p><CandidateZh d={r.data}/></p><TermPairs d={r.data}/><p>适用范围　{r.data.scope}</p>
        {r.data.conditions.map(c=><p key={c.id}><b>{c.kind} · {c.logic||"且"}</b>　{c.zh||<Zh value={c.text}/>}　<span>待核</span></p>)}
        <div className="buttonRow"><button className="linkButton" onClick={()=>open(r.id)}>查看知识与依据</button>{contextual(r.data)?<small>仅辅助核查，不作为因果证据</small>:record?<button className="btn small" onClick={()=>trial(r.id)}>用这条知识判读</button>:<small>请先建立事件档案再判读</small>}</div>
       </details>)}</div>}
     </article>;
    })}
    {results.length>limit&&<button className="btn small" onClick={()=>setLimit(limit+20)}>再显示 20 条</button>}
   </section>}
  </div>
  <section className="panel"><h3>本机识链记录 · {runs.length}</h3><p className="compactMeta">本浏览器按事件保存原件索引、命中片段和候选结果。清除网站数据会移除本机记录。云端仅备份你保存到档案的内容。</p>
   {runs.map(r=><button className="related" key={r.id} disabled={!!busy} onClick={()=>show(r)}>{new Date(r.date).toLocaleString()} · {r.inputs.length} 份 · {r.results.filter(x=>x.kind==="link").length} 条候选链路 · {r.inputs[0]?.title}</button>)}
  </section>
 </section>;
}
