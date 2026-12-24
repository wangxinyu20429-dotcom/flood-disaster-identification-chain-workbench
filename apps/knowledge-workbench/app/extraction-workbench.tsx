"use client";
import {Zh,CandidateZh,TranslationControl,translatedDrafts} from "./zh-knowledge";
import {useState,useEffect,useRef,useContext} from "react";
import {ScanText,FileUp,Play,Save,Download,BookOpen,Check,FolderOpen,Plus,X,ShieldCheck,RefreshCw} from "lucide-react";
import {useLocalFiles} from "./local-files";
import {Index,findRow} from "./evidence";
import SourcePicker from "./source-picker";
import {sourceAttachments} from "../lib/extraction/source-choices";
import {ZOTERO_ROOT} from "../lib/device-paths";
import catalogue from "../lib/zhengzhou-catalogue.json";
import {extractKnowledge,validateInput,ENGINE_VERSION,CONTRACT_VERSION,classLabels,canAdopt,type ExtractionInput,type ExtractionRun,type Material,type Candidate} from "../lib/extraction/engine";
import {materialFromFile,materialFromFileWithReport} from "../lib/extraction/files";
import {selectCandidates,submitCandidateBatches,planMaterialBatches} from "../lib/extraction/selection";
import type {Entry,LocalFileRef,SourceData} from "../lib/domain";
import "./extraction-workbench.css";
import {ReadingTasks,Semantic} from './reading-task';
import KnowledgeInbox from './knowledge-inbox';
const localTexts=catalogue.files.filter(f=>!f.reserve&&!f.directory&&/\.(pdf|md|txt)$/i.test(f.name));
const folderOf=(path:string)=>path.includes("/")?path.split("/")[0]:"总览与说明";
const textFolders=Array.from(new Set(localTexts.map(f=>folderOf(f.path))));
const kindLabels={literature:"领域论文",event_report:"事件调查报告",news:"事件新闻",expert_record:"专家原始记录",data_note:"数据/方法说明"};
function fresh():Material{return {documentId:crypto.randomUUID(),title:"待命名材料",kind:"literature",pages:[{id:"text",label:"原文段落（页码待补）",text:""}]};}
function download(name:string,data:unknown){const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function request<T=any>(path:string,body?:unknown):Promise<T>{const r=await fetch(path,body?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:undefined);const result:any=await r.json();if(!r.ok)throw new Error(result.error||"请求未完成");return result as T;}
export default function ExtractionWorkbench({initialBatch=[],onDraft,readOnly,sources,initialSourceId,onImported,onReview,entries=[],demo=false}:{initialBatch?:Material[];onDraft:(d:any)=>void;demo?:boolean;entries?:Entry[];readOnly:boolean;sources:Entry[];initialSourceId?:string;onImported:()=>Promise<void>;onReview:()=>void}){
 const [creating,setCreating]=useState(!!initialSourceId||!!initialBatch.length);
 const local=useLocalFiles(),{rows}=useContext(Index),[materials,setMaterials]=useState<Material[]>(()=>initialBatch.length?initialBatch:[fresh()]),[active,setActive]=useState(0),[page,setPage]=useState(0),[title,setTitle]=useState("洪涝领域知识提炼"),[run,setRun]=useState<ExtractionRun|null>(null),[savedId,setSavedId]=useState(""),[busy,setBusy]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState(""),[filter,setFilter]=useState("knowledge"),[selected,setSelected]=useState<string[]>([]),[history,setHistory]=useState<any[]>([]),[showScans,setShowScans]=useState(false),[reference,setReference]=useState<any>(null),[sourceId,setSourceId]=useState(initialSourceId||""),[pendingRef,setPendingRef]=useState<Entry|null>(null),[zoteroSlotInput,setZoteroSlotInput]=useState(""),[engineChoice,setEngineChoice]=useState<"rules"|"deepseek">("rules"),[llmInfo,setLlmInfo]=useState<{configured:boolean;engine:string;label:string}>({configured:false,engine:"deepseek/deepseek-chat",label:"DeepSeek 大模型精炼"});
 const [textFolder,setTextFolder]=useState("");
 const fileRef=useRef<HTMLInputElement>(null),d=materials[active],p=d?.pages[page];
 useEffect(()=>{if(initialSourceId){setCreating(true);const e=sources.find(x=>x.id===initialSourceId);if(e)chooseSource(e);}},[initialSourceId]);
 useEffect(()=>{if(!readOnly)void request("/api/extraction").then(x=>{setHistory(x.runs);if(x.llm)setLlmInfo(x.llm);}).catch(()=>{});},[readOnly]);
 const loadSerial=useRef(0),autoDocs=useRef(new WeakSet<Material>()),candidateRunMap=useRef(new Map<string,string>());
 function cancelPending(){loadSerial.current++;setPendingRef(null);}
 async function readSourceDoc(e:Entry,seq:number){
  const {refs,keys,reg}=attachments(e);
  const options:Array<()=>Promise<LocalFileRef>>=[];
  if(local.zoteroRoot)for(const key of keys)options.push(()=>local.resolveZoteroKey(key));
  for(const ref of refs.filter(connected).sort((a,b)=>Number(/\.pdf$/i.test(b.name))-Number(/\.pdf$/i.test(a.name))))options.push(async()=>ref);
  let failure="";
  for(const resolve of options){
   if(seq!==loadSerial.current)return null;
   let ref:LocalFileRef,file:File,hash:string;
   try{
    ref=await resolve();file=await local.read(ref);
    if(file.size>40*1024*1024)throw Error("文件超过 40 MB，请拆分章节");
    hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await file.arrayBuffer())),b=>b.toString(16).padStart(2,"0")).join("");
    if(reg?.pdfSha256&&/\.pdf$/i.test(file.name)&&hash!==reg.pdfSha256)throw Error("文件与登记的 PDF 校验值不符，请核对附件版本");
   }catch(err){failure||=(err as Error).message;continue;}
   const {materials:docs,warnings}=await materialFromFileWithReport(file);
   if(seq!==loadSerial.current)return null;
   if(docs.length!==1)throw Error("关联文件包含多份材料，请手动检查");
   applySourceToDocs(docs,e);
   const doc=docs[0];doc.sourceSha256=hash;
   validateInput({title:"读取原文",materials:docs});
   autoDocs.current.add(doc);
   const origin=ref.rootId===ZOTERO_ROOT?"Zotero":"工作目录";
   return {doc,origin,fileName:file.name,version:reg?.pdfVersion,warnings};
  }
  throw Error((failure||"未找到可读的本地附件")+"。请检查 Zotero 的 storage 目录或工作目录后重试。");
 }
 async function loadBatchSources(targets:Entry[]){
  const seq=++loadSerial.current;
  setPendingRef(null);
  await action("正在读取关联原文",async()=>{
   let loaded=0,skipped=0,firstErr="";
   for(let i=0;i<targets.length;i++){
    if(seq!==loadSerial.current)return;
    const e=targets[i],s=e.data as SourceData;
    const {refs,keys}=attachments(e);
    if(!((local.zoteroRoot&&keys.length)||refs.some(connected))){skipped++;continue;}
    setNotice(`正在批量读取原文（${i+1}/${targets.length}）：${s.title}`);
    try{
     const res=await readSourceDoc(e,seq);
     if(!res)return;
     loaded++;
     setMaterials(old=>old.map(m=>m.sourceRecordId===e.id?res.doc:m));
    }catch(err){
     skipped++;
     firstErr||=`${s.title}：${(err as Error).message}`;
    }
   }
   setNotice(`批量加入 ${targets.length} 份来源：成功载入 ${loaded} 份正文${skipped?`，${skipped} 份待连接目录或无可读文本（${firstErr||"可先连接 Zotero / 工作目录"}）`:""}。`);
  });
 }
 useEffect(()=>{
  if(busy||readOnly)return;
  if(pendingRef&&pendingRef.id===d?.sourceRecordId){
   const {refs,keys}=attachments(pendingRef);
   if((local.zoteroRoot&&keys.length)||refs.some(connected)){void loadSource(pendingRef);return;}
  }
  const unread=materials
   .filter(m=>m.sourceRecordId&&!m.pages.some(pg=>pg.text.trim()))
   .map(m=>sources.find(x=>x.id===m.sourceRecordId))
   .filter((e):e is Entry=>Boolean(e))
   .filter(e=>{const {refs,keys}=attachments(e);return Boolean((local.zoteroRoot&&keys.length)||refs.some(connected));});
  if(unread.length>0)void loadBatchSources(unread);
 },[pendingRef,local.zoteroRoot,local.roots,rows,materials.length]);
 function editDoc(patch:Partial<Material>){cancelPending();setRun(null);setSavedId("");setSelected([]);setMaterials(old=>old.map((m,i)=>i===active?{...m,...patch}:m));}
 function sourceKind(s:SourceData):Material["kind"]{return s.sourceType==="研究论文"?"literature":s.sourceType==="新闻通报"?"news":s.sourceType==="专家访谈"?"expert_record":"event_report";}
 function applySourceToDocs(docs:Material[],e:Entry){const s=e.data as SourceData;if(docs.length===1)Object.assign(docs[0],{title:s.title,sourceRecordId:e.id,authors:s.authors,year:s.year,url:s.url,doi:s.doi,zoteroKey:(s as any).registration?.zoteroKey||docs[0].zoteroKey||(s as any).zoteroKey||"",kind:sourceKind(s)});}
 function connected(ref:LocalFileRef){return ref.rootId===ZOTERO_ROOT?!!local.zoteroRoot:!!local.roots.length}
 function attachments(e:Entry){return sourceAttachments(e,findRow(rows,e.id));}
 async function loadSource(e:Entry){
  const seq=++loadSerial.current;
  setPendingRef(null);
  await action("正在读取关联原文",async()=>{
   const res=await readSourceDoc(e,seq);
   if(!res)return;
   setMaterials(old=>old.map((m,i)=>i===active&&m.sourceRecordId===e.id?res.doc:m));
   setPage(Math.max(0,res.doc.pages.findIndex(p=>p.text.trim())));
   setNotice(["已从 "+res.origin+" 载入 "+res.fileName+" · "+res.doc.pages.length+" 页/段",res.version,...res.warnings].filter(Boolean).join("　"));
  });
 }
 function makeStub(e:Entry){const doc=fresh();applySourceToDocs([doc],e);return doc;}
 function chooseSource(e:Entry){
  const s=e.data as SourceData;
  if(d?.pages.some(p=>p.text.trim())&&!autoDocs.current.has(d)&&!window.confirm("当前材料已有手动输入或编辑的正文。切换来源会替换这份正文，是否继续？"))return;
  cancelPending();setError("");setSourceId(e.id);setPage(0);setRun(null);setSavedId("");setSelected([]);
  const doc=makeStub(e);
  setMaterials(old=>old.map((m,i)=>i===active?doc:m));
  const {refs,keys}=attachments(e);
  if(!refs.length&&!keys.length){setNotice("该来源暂无可读附件。可手动读取本地文件，或在资料库关联 Zotero 附件。");return;}
  setNotice("已选中「"+s.title+"」，连接文件夹后自动读取正文。");
  setPendingRef(e);
 }
 function chooseSources(entries:Entry[]){
  if(!entries.length)return;
  cancelPending();setError("");setRun(null);setSavedId("");setSelected([]);
  const existingIds=new Set(materials.map(m=>m.sourceRecordId).filter(Boolean));
  const freshEntries=entries.filter(e=>!existingIds.has(e.id));
  if(!freshEntries.length){setNotice("所选来源均已在待提炼列表中。");return;}
  const stubs=freshEntries.map(makeStub);
  const replaceEmpty=materials.length===1&&!materials[0].sourceRecordId&&!materials[0].pages.some(pg=>pg.text.trim());
  setMaterials(old=>replaceEmpty?stubs:[...old,...stubs]);
  setActive(0);setPage(0);setSourceId(freshEntries[0].id);
  const needConnect=freshEntries.some(e=>{const {refs,keys}=attachments(e);return (keys.length&&!local.zoteroRoot)||refs.some(r=>r.rootId!==ZOTERO_ROOT&&!local.roots.length);});
  const anyReady=freshEntries.some(e=>{const {refs,keys}=attachments(e);return (local.zoteroRoot&&keys.length)||refs.some(connected);});
  if(anyReady){
   void loadBatchSources(freshEntries);
  }else if(needConnect){
   setNotice(`已批量加入 ${freshEntries.length} 份来源；请点击上方按钮连接 Zotero storage 或工作目录以自动载入正文。`);
  }else{
   setNotice(`已批量加入 ${freshEntries.length} 份来源（暂无本地 PDF/MD/TXT 附件，可按需手动导入或剔除）。`);
  }
 }
 async function action(label:string,fn:()=>Promise<void>){setBusy(label);setError("");setNotice("");try{await fn();}catch(e){setError((e as Error).message);}finally{setBusy("");}}
 function useFiles(docs:Material[]){setRun(null);setSavedId("");setSelected([]);if(!docs.length)return;setMaterials(old=>{const placeholder=old.length===1&&!old[0].pages.some(p=>p.text.trim());return placeholder?docs:[...old,...docs];});setActive(0);setPage(0);setRun(null);setSavedId("");}
 async function importFile(file:File,targetSource?:Entry){const {materials:docs,warnings}=await materialFromFileWithReport(file);validateInput({title:"导入材料校验",materials:docs});const srcEntry=targetSource||(sourceId?sources.find(x=>x.id===sourceId):undefined);const replaceEmpty=!!targetSource||(!!srcEntry&&materials.length===1&&!d?.pages.some(p=>p.text.trim()));if(srcEntry&&docs.length===1&&replaceEmpty){applySourceToDocs(docs,srcEntry);setMaterials(docs);setActive(0);setPage(0);}else useFiles(docs);setPendingRef(null);setNotice([`已在本机读取${docs.length}份材料；尚未上传或保存。`,...warnings].join(" "));}
 async function loadSeed(){await action("读取试跑材料",async()=>{const seed=await request("/api/extraction/seed");setMaterials(seed.input.materials);setTitle(seed.input.title);setActive(0);setPage(0);setReference(seed.manualReference);setRun(null);setSavedId("");setSourceId("");setNotice("已读取四篇论文和郑州材料节选；人工参考与自动产出分开展示。来源均为公开论文或官方/新闻原文。");});}
 const input:ExtractionInput={title,materials};
 const visible=run?.candidates.filter(c=>filter==="all"||filter==="caseOnly"&&c.knowledgeClass==="event_observation"||filter==="scenario"&&c.paperReview?.route==="情景"||filter==="check"&&c.knowledgeClass==="association"&&c.paperReview?.route!=="情景"||filter===c.knowledgeClass||filter==="knowledge"&&["mechanism","conditional_rule","domain_principle","exception","model_assumption"].includes(c.knowledgeClass)||filter==="event"&&["event_observation","association"].includes(c.knowledgeClass))||[];
 async function persistRun(){if(!run)throw new Error("请先运行提炼");if(savedId)return run;const batches=planMaterialBatches(run.input.materials,"rules");if(batches.length<=1){const saved:ExtractionRun=await request("/api/extraction",{action:"run",engine:run.engine||ENGINE_VERSION,input:run.input});setRun(saved);setSavedId(saved.id);setSelected(ids=>ids.filter(id=>saved.candidates.some(c=>c.id===id&&canAdopt(c))));setHistory(items=>[{id:saved.id,title:saved.input.title,engine:saved.engine,createdAt:saved.createdAt,candidates:saved.candidates.length},...items.filter(h=>h.id!==saved.id)].slice(0,150));return saved;}throw new Error("多批本机规则结果请直接加入候选审阅");}
 async function runExtraction(){
  const batches=planMaterialBatches(materials,engineChoice);
  if(!batches.length){validateInput(input);return;}
  candidateRunMap.current.clear();
  if(engineChoice==="deepseek"){
   if(readOnly)throw new Error("公开阅览模式不能调用服务端大模型，请先登录所有者管理。");
   if(!llmInfo.configured)throw new Error("服务端尚未配置 DEEPSEEK_API_KEY 环境变量，请先在 Railway Variables 中添加后重试。");
   const merged:Candidate[]=[],seen=new Set<string>(),runs:ExtractionRun[]=[];
   for(let i=0;i<batches.length;i++){
    const bTitle=batches.length>1?`${title}（第${i+1}/${batches.length}批）`.slice(0,290):title;
    setNotice(`正在执行 DeepSeek 通用提炼（第 ${i+1}/${batches.length} 批），已完成 ${merged.length} 条…`);
    const saved:ExtractionRun=await request("/api/extraction",{action:"run",engine:llmInfo.engine,input:{title:bTitle,materials:batches[i]}});
    runs.push(saved);
    for(const c of saved.candidates){
     if(seen.has(c.id))continue;
     seen.add(c.id);
     candidateRunMap.current.set(c.id,saved.id);
     merged.push(c);
    }
    setHistory(items=>[{id:saved.id,title:saved.input.title,engine:saved.engine,createdAt:saved.createdAt,candidates:saved.candidates.length},...items.filter(h=>h.id!==saved.id)].slice(0,150));
   }
   const first=runs[0],combined:ExtractionRun={...first,input:{title,materials:batches.flat()},candidates:merged.sort((a,b)=>b.priorityScore-a.priorityScore||a.id.localeCompare(b.id)),statistics:{documents:materials.filter(m=>m.pages.some(pg=>pg.text.trim())).length,pages:batches.flat().reduce((n,m)=>n+m.pages.length,0),sentences:0,candidates:merged.length,eventObservations:merged.filter(c=>c.knowledgeClass==="event_observation").length,potentialKnowledge:merged.filter(c=>["mechanism","conditional_rule","domain_principle","exception"].includes(c.knowledgeClass)).length}};
   setRun(combined);setSavedId(runs.length===1?runs[0].id:"__multi__");setSelected([]);
   setNotice(`DeepSeek 提炼完成（共 ${batches.length} 批，合计 ${merged.length} 条通用知识候选），已通过原文锚点校验并保存到你的私人运行记录。`);
   return;
  }
  const merged:Candidate[]=[],seen=new Set<string>();
  let firstRun:ExtractionRun|null=null,totalSentences=0,totalPages=0;
  for(let i=0;i<batches.length;i++){
   if(batches.length>1)setNotice(`正在执行本机规则提炼（第 ${i+1}/${batches.length} 批）…`);
   const next=await extractKnowledge({title:batches.length>1?`${title}（第${i+1}/${batches.length}批）`.slice(0,290):title,materials:batches[i]});
   if(!firstRun)firstRun=next;
   totalSentences+=next.statistics.sentences;totalPages+=next.statistics.pages;
   for(const c of next.candidates){if(!seen.has(c.id)){seen.add(c.id);merged.push(c);}}
  }
  const combined:ExtractionRun={...firstRun!,input:{title,materials:batches.flat()},candidates:merged.sort((a,b)=>b.priorityScore-a.priorityScore||a.id.localeCompare(b.id)),statistics:{documents:materials.filter(m=>m.pages.some(pg=>pg.text.trim())).length,pages:totalPages,sentences:totalSentences,candidates:merged.length,eventObservations:merged.filter(c=>c.knowledgeClass==="event_observation").length,potentialKnowledge:merged.filter(c=>["mechanism","conditional_rule","domain_principle","exception"].includes(c.knowledgeClass)).length}};
  setRun(combined);setSavedId("");setSelected([]);
  setNotice(`本机提炼已完成（共 ${batches.length} 批，合计 ${merged.length} 条）。先读原句、检查方向与条件，再转为知识草稿。`);
 }
 async function saveRun(){if(!run)return;await action("保存提炼结果",async()=>{await persistRun();setNotice("本次原文和全部候选已保存到你的私人空间，可在下方“已保存的提炼结果”继续打开。勾选项仍保留；不会自动公开或认定为已审知识。");});}
 async function adopt(){if(!run||!selected.length||readOnly)return;const chosen=[...selected];await action("加入候选审阅",async()=>{
  if(savedId==="__multi__"){
   const byRun=new Map<string,string[]>();
   for(const id of chosen){
    const rid=candidateRunMap.current.get(id);
    if(rid)byRun.set(rid,[...(byRun.get(rid)||[]),id]);
   }
   let totalCreated=0,totalSkipped=0,done=0;
   for(const [rid,ids] of byRun){
    const res=await submitCandidateBatches(ids,async batch=>request("/api/extraction",{action:"adopt",runId:rid,candidateIds:batch,translations:await translatedDrafts(run.candidates.filter(c=>batch.includes(c.id)))}),batch=>{done+=batch.length;setSelected(cur=>cur.filter(x=>!batch.includes(x)));setNotice(`正在加入候选审阅：已处理 ${done}/${chosen.length} 条。`);});
    totalCreated+=res.created;totalSkipped+=res.skipped;
   }
   setNotice(`已加入 ${totalCreated} 条待审候选，跳过 ${totalSkipped} 条重复记录。请到“候选审阅”修改并复核；尚未进入已审知识库。`);
   await onImported();
   return;
  }
  const saved=await persistRun();if(chosen.some(id=>!saved.candidates.some(c=>c.id===id&&canAdopt(c))))throw new Error("保存后候选有变化，请重新检查勾选项；提炼结果已保留。");let done=0;try{const result=await submitCandidateBatches(chosen,async batch=>request("/api/extraction",{action:"adopt",runId:saved.id,candidateIds:batch,translations:await translatedDrafts(saved.candidates.filter(c=>batch.includes(c.id)))}),(batch,count)=>{done=count;setSelected(ids=>ids.filter(id=>!batch.includes(id)));setNotice(`正在加入候选审阅：已处理${count}/${chosen.length}条。`);});setNotice(`已加入${result.created}条待审候选，跳过${result.skipped}条重复记录。请到“候选审阅”修改并复核；尚未进入已审知识库。`);await onImported();}catch(e){throw new Error(`已处理${done}/${chosen.length}条，剩余候选仍保持勾选，可重试。${(e as Error).message}`);}});}
 function toggleCandidate(id:string){if(busy)return;setSelected(ids=>ids.includes(id)?ids.filter(x=>x!==id):[...ids,id]);}
 function selectAll(scope:Candidate[]){if(!run||busy)return;setSelected(ids=>selectCandidates(ids,scope,run.candidates));}
 return <div className="extractionWorkbench">
 <div className="sectionHead"><div><h2>尚未送审的知识线索</h2><p className="compactMeta">先核对原文、分类和条件，再选择线索送审。方法与个案仅供查阅。</p></div>{!readOnly&&<button className="btn primary" onClick={()=>{setCreating(!creating);}}>{creating?"收起新建提炼":"新建提炼"}</button>}</div>
 {!readOnly&&!demo&&<ReadingTasks snapshot={creating?()=>({id:crypto.randomUUID(),title,materials,active,page,selected,savedId,run,time:new Date().toISOString()}):undefined} restore={t=>{cancelPending();setCreating(true);setMaterials(t.materials);setActive(t.active);setPage(t.page);setTitle(t.title);setRun(t.run);setSelected(t.selected);setSavedId(t.savedId);setSourceId(t.materials[t.active]?.sourceRecordId||'');setReference(null)}}/>}
 {!demo&&!creating&&<KnowledgeInbox readOnly={readOnly} sources={sources} entries={entries} onImported={onImported}/>}
 {creating&&<div className="newExtraction">
 <section className="extractIntro panel"><div><span className="pill teal">知识提炼 · {ENGINE_VERSION}</span><h2>把机制提成知识，把原句留在旁边</h2><p>从论文、报告或专家记录中寻找明确表述，提取机制、条件与例外。个案事实、方法和模型假设单独标记。提取结果先送候选审阅，复核后才决定是否入条件知识库。</p><small>规则在本机运行。选择 DeepSeek 后，材料会发至该服务处理。两种方式均未经独立标注数据验证。所有结果先进入待审状态。</small></div><ScanText size={42}/></section>
 {(error||local.error)&&<div className="banner error" role="alert">{error||local.error}</div>}{notice&&<div className="banner" role="status">{notice}</div>}
 {busy==="正在读取关联原文"&&<div className="banner" role="status">正在读取关联原文并解析各页文字…</div>}
 {(pendingRef||materials.some(m=>m.sourceRecordId&&!m.pages.some(pg=>pg.text.trim())))&&!readOnly&&(()=>{const targets=pendingRef?[pendingRef]:materials.filter(m=>m.sourceRecordId&&!m.pages.some(pg=>pg.text.trim())).map(m=>sources.find(x=>x.id===m.sourceRecordId)).filter((e):e is Entry=>Boolean(e));const needZ=targets.some(e=>attachments(e).keys.length>0)&&!local.zoteroRoot;const needW=targets.some(e=>attachments(e).refs.some(f=>f.rootId!==ZOTERO_ROOT))&&!local.roots.length;return (needZ||needW)?<div className="banner" role="status">{needZ&&<button className="btn small primary" disabled={!!busy} onClick={()=>void local.connectZotero()}>连接 Zotero storage 并自动载入</button>}{needW&&<button className="btn small" disabled={!!busy} onClick={()=>void local.connect()}>连接工作目录并自动载入</button>}</div>:null;})()}
 {error&&sourceId&&!readOnly&&<button className="btn small" disabled={!!busy} onClick={()=>{const e=sources.find(x=>x.id===sourceId);if(e)chooseSource(e)}}>重新读取关联原文</button>}
 <div className="extractActions"><button className="btn" disabled={!!busy} onClick={()=>fileRef.current?.click()}><FileUp size={17}/>读取本地 PDF / MD / TXT / JSON</button><input type="file" ref={fileRef} className="hidden" accept=".pdf,.md,.txt,.json" onChange={e=>{const f=e.target.files?.[0];if(f)void action("读取本地文件",()=>importFile(f));e.target.value="";}}/>
 {!readOnly&&<details className="inlineTools"><summary>示例与高级工具</summary><button className="btn" disabled={!!busy} onClick={()=>void loadSeed()}><BookOpen size={16}/>载入郑州与文献试跑材料</button></details>}
 <button className="btn" disabled={!!busy} onClick={()=>{setRun(null);setSavedId("");setSelected([]);setPendingRef(null);setMaterials(m=>[...m,fresh()]);setActive(materials.length);setPage(0);setSourceId("");}}><Plus size={16}/>添加材料</button></div>
 <section className="panel extractInput"><div className="extractInputHeader"><label>本次提炼名称<input aria-label="本次提炼名称" value={title} onChange={e=>{setTitle(e.target.value);setRun(null);setSavedId("");setSelected([])}}/></label>{!readOnly&&<SourcePicker sources={sources} current={d?.sourceRecordId} currentIds={materials.map(m=>m.sourceRecordId).filter((x):x is string=>Boolean(x))} busy={!!busy} demo={demo} choose={chooseSource} chooseMany={chooseSources} unlink={()=>{editDoc({sourceRecordId:undefined,zoteroKey:""});setSourceId("");setNotice("");setError("")}}/>}</div>
 <div className="extractEditor" inert={busy==="正在读取关联原文"?true:undefined}><aside className="extractDocList" aria-label="待提炼材料">{materials.length>1&&<div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"4px 6px",fontSize:12,color:"var(--muted)"}}><span>共 {materials.length} 份 · 已载入 {materials.filter(m=>m.pages.some(pg=>pg.text.trim())).length} 份</span><button type="button" className="btn small" disabled={!!busy} onClick={()=>{cancelPending();setRun(null);setSavedId("");setSelected([]);setMaterials([fresh()]);setActive(0);setPage(0);setSourceId("");}}>清空</button></div>}{materials.map((m,i)=><button key={m.documentId} className={active===i?"selected":""} disabled={!!busy} onClick={()=>{cancelPending();setActive(i);setPage(0);setSourceId(m.sourceRecordId||"");}}><strong>{m.title}</strong><span>{kindLabels[m.kind]} · {m.pages.some(pg=>pg.text.trim())?`${m.pages.length}页/段`:"待读取正文"}</span></button>)}
 {!readOnly&&<details className="extractLocal"><summary><FolderOpen size={16}/>从 Zotero / 本地目录读取</summary>
 <button className="btn small" disabled={!!busy} onClick={()=>void local.connectZotero()}>{local.zoteroRoot?`重选 Zotero（${local.zoteroRoot.name}）`:"连接 Zotero storage"}</button>
 <div style={{display:"flex",gap:6,alignItems:"center"}}><input aria-label="Zotero 格子号" placeholder="8位格子号（如 WNF95FIK）" value={zoteroSlotInput} onChange={e=>setZoteroSlotInput(e.target.value)} style={{flex:1,minWidth:0}}/><button className="btn small" disabled={!!busy||!zoteroSlotInput.trim()} onClick={()=>void action("读取 Zotero 格子原文",async()=>{const ref=await local.resolveZoteroKey(zoteroSlotInput);const f=await local.read(ref);const src=sourceId?sources.find(x=>x.id===sourceId):undefined;await importFile(f,src);})}>读取</button></div>
 <button className="btn small" disabled={!!busy} onClick={()=>void local.connect()}>{local.roots[0]?`重选工作目录（${local.roots[0].name}）`:"选择工作目录"}</button>
 <select aria-label="郑州资料目录" value={textFolder} disabled={!!busy} onChange={e=>setTextFolder(e.target.value)}><option value="">选择郑州资料目录…</option>{textFolders.map(name=><option key={name} value={name}>{name.replace(/^\d+_/,"")}</option>)}</select>
 <select aria-label="郑州本地材料" defaultValue="" disabled={!!busy||!textFolder} onChange={e=>{const file=catalogue.files.find(x=>x.path===e.target.value);if(file)void action("读取郑州原文",async()=>{const f=await local.read({rootId:catalogue.rootId,rootName:catalogue.rootName,path:file.path,name:file.name,size:file.size,lastModified:file.lastModified});const docs=await materialFromFile(f);docs.forEach(d=>{d.kind=/01_调查报告与新闻/.test(file.path)?"event_report":"data_note";d.eventId="zhengzhou720";d.url=file.url||"";});useFiles(docs);});e.target.value="";}}><option value="">选择原文文件…</option>{localTexts.filter(f=>folderOf(f.path)===textFolder).map(f=><option key={f.path} value={f.path}>{f.path.split("/").slice(1).join("/")||f.name}</option>)}</select><small>原文件按浏览器授权从本机读取。尚未保存运行时，正文只在本机处理。</small></details>}</aside>
 {d&&<div className="extractText"><div className="extractMeta"><label>材料标题<input aria-label="材料标题" value={d.title} onChange={e=>editDoc({title:e.target.value})}/></label><label>材料性质<select aria-label="材料性质" value={d.kind} onChange={e=>editDoc({kind:e.target.value as Material["kind"]})}>{Object.entries(kindLabels).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label><button className="iconBtn" aria-label="移除当前材料" disabled={!!busy||materials.length===1} onClick={()=>{cancelPending();setRun(null);setSavedId("");setSelected([]);setMaterials(m=>m.filter((_,i)=>i!==active));setActive(0);setPage(0);}}><X size={17}/></button></div>
 <details className="extractMetadata"><summary>作者、链接、Zotero条目与来源信息</summary><div className="formGrid">{([["authors","作者/机构"],["year","年份/日期"],["url","原文链接"],["doi","DOI"],["zoteroKey","Zotero条目键"]] as const).map(([k,label])=><label key={k}>{label}<input value={d[k]||""} onChange={e=>editDoc({[k]:e.target.value})}/></label>)}</div></details>
 <div className="extractPage"><select aria-label="原文页或段落" value={page} onChange={e=>setPage(Number(e.target.value))}>{d.pages.map((p,i)=><option key={p.id} value={i}>{p.label}</option>)}</select><label>来源位置<input aria-label="来源位置" value={p?.label||""} onChange={e=>editDoc({pages:d.pages.map((p,i)=>i===page?{...p,label:e.target.value}:p)})}/></label></div>
 <textarea className="extractOriginal" aria-label="待提炼原文" value={p?.text||""} placeholder="粘贴论文或报告原文；资料说明、阅读笔记不应冒充原文。PDF会在本机逐页提取文字，扫描件需先OCR。" onChange={e=>editDoc({pages:d.pages.map((p,i)=>i===page?{...p,text:e.target.value}:p)})}/>{!readOnly&&!demo&&p&&<Semantic key={d.documentId+":"+page+":"+p.text.length} doc={d} page={page} draft={onDraft}/>}<small>已提供 {materials.reduce((n,d)=>n+d.pages.reduce((n,p)=>n+p.text.length,0),0).toLocaleString()} 字符。支持批量选择多份来源，提炼时将自动按批拆分运行；PDF分栏、表格与OCR文字需核对阅读顺序。</small></div>}
 </div><div className="extractRunBar"><div><strong>论文全文提炼与证据复核</strong><span>按原句区分个案、方法、工程条件和假设；任何候选都须复核，不能自动升级为跨事件规律。</span></div><label style={{minWidth:220}}>提炼引擎<select aria-label="提炼引擎" value={engineChoice} disabled={!!busy} onChange={e=>setEngineChoice(e.target.value as "rules"|"deepseek")}><option value="rules">本地规则基线（{ENGINE_VERSION}）</option><option value="deepseek" disabled={readOnly||!llmInfo.configured}>{llmInfo.label}{readOnly?"（需管理登录）":llmInfo.configured?"（已就绪）":"（未配置 DEEPSEEK_API_KEY）"}</option></select></label><button className="btn primary" disabled={!!busy} onClick={()=>void action(engineChoice==="deepseek"?"DeepSeek 提炼中":"本机提炼中",runExtraction)}><Play size={16}/>{busy||(engineChoice==="deepseek"?"开始 DeepSeek 提炼":"开始本机提炼")}</button></div></section>
 {run&&<section className="panel extractResults"><div className="sectionHead"><div><h2>本次结果 · {run.candidates.length}条</h2><p>{run.statistics.documents}份材料，{run.statistics.pages}页/段；模型 {run.engine}。{savedId?"私人运行已保存":"尚未保存到云端"}。</p></div><button className="btn" onClick={()=>download("知识提炼运行.json",run)}><Download size={16}/>导出运行 JSON</button></div>{run.warnings?.map((w,i)=><small key={i} style={{display:"block"}}>{w}</small>)}<TranslationControl/><div className="tabs" style={{flexWrap:"wrap"}}>{[["knowledge","机制与例外"],["mechanism","机制"],["conditional_rule","条件"],["exception","例外"],["domain_principle","原则"],["model_assumption","假设"],["caseOnly","事件过程"],["scenario","模拟情景"],["check","待核与关联"],["event","个案与关联"],["methodology","方法"],["all","全部"]].map(([value,label])=><button key={value} className={filter===value?"active":""} onClick={()=>setFilter(value)}>{label}</button>)}</div>
 {!readOnly&&<div className="extractSaveBar extractSelectionBar" aria-label="候选入库操作"><div className="extractSelectionSummary"><strong>已选 {selected.length} 条 · 本次共 {run.candidates.filter(canAdopt).length} 条可选</strong><div className="extractBulkActions"><button className="btn small" disabled={!!busy||!visible.some(canAdopt)} onClick={()=>selectAll(visible)}>全选当前分类（{visible.filter(canAdopt).length}）</button><button className="btn small" disabled={!!busy||!run.candidates.some(canAdopt)} onClick={()=>selectAll(run.candidates)}>全选全部可选（{run.candidates.filter(canAdopt).length}）</button><button className="btn small" disabled={!!busy||!selected.length} onClick={()=>setSelected([])}>取消全选</button></div><p>全选只勾选可入库候选，不代表已经复核。个案、关联和否定表述会自动跳过。{savedId?"本次提炼结果已保存。":"加入候选审阅时会自动保存本次提炼结果。"}</p><small>“保存本次提炼结果”会保存本次使用的原文、全部候选和出处，方便下次继续；不会自动公开，也不等于已经复核或入知识库。</small></div><div className="extractCommitActions"><button className="btn" disabled={!!busy||!!savedId} onClick={()=>void saveRun()}><Save size={16}/>{savedId?"本次结果已保存":"保存本次提炼结果"}</button><button className="btn primary" disabled={!!busy||!selected.length} onClick={()=>void adopt()}><Check size={16}/>{busy||`所选加入候选审阅（${selected.length}）`}</button></div></div>}
 <p className="extractCaveat">原句定位使用NFKC与版式空白归一化后的字符位置；排序分只是筛选优先级，不是正确率或概率。未写明的条件保留未知。</p>
 {!visible.length&&<div className="empty"><ScanText/><h3>这一类暂未检出候选</h3><p>规则只覆盖显式表述；没有检出不等于材料里没有知识。请查看其他分组或补充原文。</p></div>}
 <div className="extractCandidates">{visible.map(c=><CandidateCard key={c.id} candidate={c} docs={run.input.materials} material={run.input.materials.find(d=>d.documentId===c.documentId)!} selected={selected.includes(c.id)} readOnly={readOnly} busy={!!busy} onToggle={()=>toggleCandidate(c.id)}/>)}</div>
 {!readOnly&&<p className="extractCaveat">加入候选审阅时一律标为待审、文献提取；请在“候选审阅”继续修改和复核。公开版不会自动更新。</p>}
 {!readOnly&&<button className="btn primary" onClick={onReview}>打开候选审阅</button>}
 {readOnly&&<p className="extractCaveat">可在本机试用和导出。保存私人运行、读取研究者试跑材料或入库，需要所有者管理权限。</p>}</section>}
 {reference&&<details className="panel extractReference"><summary>查看人工精读参考：{reference.candidates.length}条（与自动结果分开）</summary><p>{reference.label}。用于检查知识层级和方法遗漏，不计为提炼模型的结果或精度验证。</p>{reference.candidates.map((c:any)=><div key={c.id}><strong>{c.title}</strong><span className="pill">{c.knowledgeLevel}</span><p>{c.claim}</p><blockquote>{c.evidence[0]?.quote}</blockquote><small>{c.sourceTitle} · {c.evidence[0]?.page}</small></div>)}</details>}
 {!readOnly&&<details className="panel extractHistory"><summary>历史提炼与导出</summary><div className="sectionHead"><h2>已保存的提炼结果</h2><button className="btn subtle" onClick={()=>void action("刷新记录",async()=>setHistory((await request("/api/extraction")).runs))}><RefreshCw size={15}/>刷新</button></div><p className="extractCaveat"><label><input type="checkbox" checked={showScans} onChange={e=>setShowScans(e.target.checked)}/> 显示初筛中间记录</label>　复核结果和历史记录分别保存。</p>{history.length?history.filter(h=>showScans||!h.stage?.startsWith("paper-review/")).sort((a,b)=>Number(!!b.engine?.includes("证据复核"))-Number(!!a.engine?.includes("证据复核"))).map(h=><button key={h.id} onClick={()=>void action("读取提炼结果",async()=>{const r=await request<ExtractionRun>(`/api/extraction?id=${encodeURIComponent(h.id)}`);setRun(r);setSavedId(r.id);setFilter(r.engine?.includes("证据复核")?"all":"knowledge");setMaterials(r.input.materials);setSourceId(r.input.materials[0]?.sourceRecordId||"");setTitle(r.input.title);setActive(0);setPage(0);setSelected([]);})}><span><strong>{h.engine?.includes("证据复核")?"【汇总】":h.stage?.startsWith("evidence-review/")?"【原句复核】":h.stage?.startsWith("paper-review/")?"【初筛】":""}{h.title}</strong><small>{h.engine} · {new Date(h.createdAt).toLocaleString("zh-CN")}</small></span><b>{h.candidates}条</b></button>):<p>还没有保存的提炼结果。本机试跑不会自动上传正文。</p>}<a className="btn" href="/api/knowledge/export" download="可调用领域知识.json"><Download size={16}/>导出已复核可调用知识</a><p className="extractCaveat">供后续识链模型使用；正向规则与辅助核查分开导出，草稿和个案不参与。第一版没有已审规则时，导出为空是正常结果。</p></details>}
 <details className="panel extractMethod"><summary><ShieldCheck size={17}/>模型步骤与后续接口</summary><ol><li>按材料与页码规范原文，保留输入摘要和字符锚点。</li><li>使用中英文关系词、否定词、条件词寻找候选，区分被动句方向。</li><li>原文明确出现的条件才摘录；条件不等同于“必要条件”，例外单列。</li><li>事件材料、方法说明和模型假设分层，不能自动升级为通用事实。</li><li>AI 代审通过且满足证据要求的知识自动参与识链，保留来源与版本。</li></ol><p>输入、运行与候选采用 {CONTRACT_VERSION} 结构。规则基线和后续大模型共用 KnowledgeExtractor 接口；大模型适配器仍须通过原句锚点校验，不能直接写入已审知识。</p></details>
 </div>}
 </div>;
}
function CandidateCard({candidate:c,docs,material,selected,readOnly,busy,onToggle}: {candidate:Candidate;docs:Material[];material:Material;selected:boolean;readOnly:boolean;busy:boolean;onToggle:()=>void}){const allowed=canAdopt(c),suspected=c.paperReview?.related?.filter(t=>t.action==="疑似重复")||[],reason=!allowed&&c.paperReview?c.paperReview.route+" · 仅作证据对照，重复项不再送审":readOnly?"公开阅览：进入所有者管理模式后可入库。":c.knowledgeClass==="event_observation"?"个案事实或示例：保留在运行中，不能直接转为通用知识。":c.knowledgeClass==="association"?"仅为关联线索：尚不能转为因果知识。":c.polarity==="否定或不成立"?"否定表述：作为反例对照保留，需人工改写后方可入库。":c.polarity==="证据不足"?"条件或证据尚待核实：暂不自动勾选，可回读原文补全后再入库。":"前因或后果不完整，请先回读原文。";return <article className={`extractCandidate ${selected?"picked":""}`}><div className="extractCandidateHead"><div><span className="pill teal">{classLabels[c.knowledgeClass]}</span><span className="pill">{c.modality}</span>{c.polarity!=="肯定"&&<span className="pill amber">{c.polarity}</span>}{suspected.length>0&&<span className="pill red">疑似重复</span>}</div><div className="extractSelection"><label><input type="checkbox" checked={selected} disabled={readOnly||!allowed||busy} onChange={onToggle} aria-describedby={!allowed||readOnly?`blocked-${c.id}`:undefined}/>选入候选</label>{(!allowed||readOnly)&&<small id={`blocked-${c.id}`}>{reason}</small>}</div></div>{c.paperReview&&<div className="notice"><strong>{c.paperReview.route} · {c.paperReview.basis}</strong>　{c.paperReview.reason}<div>适用边界　{c.paperReview.boundary}</div><div lang="en">{c.paperReview.english}</div>{c.paperReview.related?.map(t=><div key={t.id} style={t.action==="疑似重复"?{color:"#b42318",fontWeight:600}:undefined}>{t.action}　{t.title}</div>)}</div>}<div className="candidateColumns"><section aria-label="原文与证据" className="candidateEvidence"><details open><summary>原文证据与来源</summary><blockquote>{c.evidence.quote}</blockquote><p>{c.attribution||'表述来源待核'}　{c.section}</p>{c.counterEvidence&&<div className="quietNote"><strong>同文相反表述 · {c.counterEvidence.page} · 需核对是否同一情景</strong><blockquote>{c.counterEvidence.quote}</blockquote></div>}{c.support?.map(a=><blockquote key={a.documentId+a.pageId+a.start}><strong>跨文献补证 · {docs.find(d=>d.documentId===a.documentId)?.title} · {a.page}</strong><br/>{a.quote}</blockquote>)}{c.context?.map(a=><blockquote key={a.pageId+'-'+a.start}>{a.page}　{a.quote}</blockquote>)}<p><strong>{material.title}</strong><br/>{c.evidence.page}{material.zoteroKey?` · Zotero ${material.zoteroKey}`:""}</p>{material.url&&/^https?:\/\//.test(material.url)&&<a className="ext" href={material.url} target="_blank" rel="noreferrer">查看原始来源</a>}<small>证据位置 {c.evidence.start}—{c.evidence.end} · 规则 {c.matchedRule} · 排序分 {c.priorityScore}</small></details></section><section aria-label="中文知识候选" className="candidateMeaning"><small>中文知识候选 · 释义待复核</small><h3><CandidateZh d={c} title/></h3><p><CandidateZh d={c}/></p><div className="extractPair"><span><Zh value={c.cause}/></span><b>{c.polarity==="肯定"?c.relation:"否定/限定"}</b><span><Zh value={c.effect}/></span></div><div className="extractConditions"><h4>条件与例外 · 逐项对照原文</h4>{c.conditions.length?c.conditions.map(x=><p key={x.id}><span className="pill">{x.kind} · {x.logic||'待核'}</span>{x.zh?<>{x.zh} <small>{x.text}</small></>:<Zh value={x.text} original/>}<small>　{x.evidence.page}　字符 {x.evidence.start}–{x.evidence.end}</small></p>):<p>未检出明确条件，请回读上下文。</p>}<h4>待回读与补充</h4><ul>{c.unknowns.map(x=><li key={x}>{x}</li>)}</ul></div></section></div></article>;}
