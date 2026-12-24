"use client";
import {useState,useEffect} from "react";
import {Files,BookOpen,MapPinned,Network,FolderOpen,Search,Plus,Download,Link2,FileText,ChevronLeft,CalendarDays,Globe2} from "lucide-react";
import type {Entry,KnowledgeData,SourceData,LocalFileRef} from "../lib/domain";
import {safeUrl} from "../lib/domain";
import {sourceCategories,categoryName,sourceCategory,formatBytes} from "../lib/source-categories";
import {floodEvents,inEvent,eventLabels,ZHENGZHOU_EVENT,type FloodEvent} from "../lib/event-library";
import catalogue from "../lib/zhengzhou-catalogue.json";
import {LocalConnectionPanel,LocalFileButton,useLocalFiles} from "./local-files";

const icons={event:Files,knowledge:BookOpen,geography:MapPinned,identification:Network};
type CatalogFile=(typeof catalogue.files)[number];
type Props={readOnly?:boolean;sources:Entry[];cases:Entry[];knowledge:Entry[];demo:boolean;onAdd:(category:string,seed?:Partial<SourceData>)=>void;onSelect:(id:string)=>void;onExport:(entries:Entry[])=>void;onAddEvent:()=>void;onOpenCase:(event:FloodEvent)=>void;onOpenKnowledge:()=>void};

export function SourceLibrary({sources,cases,knowledge,demo,onAdd,onSelect,onExport,readOnly=false,onAddEvent,onOpenCase,onOpenKnowledge}:Props){
 const local=useLocalFiles();
 const [eventId,setEventId]=useState("home"),[category,setCategory]=useState("all"),[mode,setMode]=useState<"local"|"evidence">(demo?"evidence":"local"),[query,setQuery]=useState(""),[eventQuery,setEventQuery]=useState(""),[folder,setFolder]=useState("全部"),[format,setFormat]=useState("全部"),[showReserve,setShowReserve]=useState(false),[connect,setConnect]=useState(false);
 useEffect(()=>{setEventId("home");setCategory("all");setMode(demo?"evidence":"local");},[demo]);
 const events=floodEvents(cases,demo),event=events.find(e=>e.id===eventId);
 const eventSources=(id:string)=>sources.filter(s=>inEvent(s.data as SourceData,id,cases));
 const localFor=(id:string)=>!demo&&(id===ZHENGZHOU_EVENT||id==="all")?catalogue.files.filter(f=>showReserve||!f.reserve):[];
 const hasCatalogue=!demo&&(eventId===ZHENGZHOU_EVENT||eventId==="all");
 const count=(id:string)=>({local:localFor(eventId).filter(f=>id==="all"||f.category===id).length,records:eventSources(eventId).filter(s=>id==="all"||sourceCategory(s.data as SourceData)===id).length});
 const localRows=localFor(eventId).filter(f=>category==="all"||f.category===category).filter(f=>folder==="全部"||f.folder===folder).filter(f=>format==="全部"||f.format===format).filter(f=>!query||`${f.path} ${f.description} ${f.role}`.toLowerCase().includes(query.toLowerCase()));
 const evidenceRows=eventSources(eventId).filter(s=>category==="all"||sourceCategory(s.data as SourceData)===category).filter(s=>!query||JSON.stringify(s.data).toLowerCase().includes(query.toLowerCase()));
 function openEvent(id:string){setEventId(id);setCategory("all");setQuery("");setFolder("全部");setFormat("全部");setMode(!demo&&(id===ZHENGZHOU_EVENT||id==="all")?"local":"evidence");}
 function chooseCategory(id:string){setCategory(id);setQuery("");setFolder("全部");setFormat("全部");if(id==="uncategorized")setMode("evidence");}
 function newSource(cat="uncategorized",seed:Partial<SourceData>={}){onAdd(cat,{category:cat,eventScope:eventId==="shared"?"shared":"event",eventIds:event?[event.id]:[],caseIds:event?.caseId&&event.id!==ZHENGZHOU_EVENT?[event.caseId]:[],...seed});}
 function addFile(f:CatalogFile){const ref:LocalFileRef={rootId:catalogue.rootId,rootName:catalogue.rootName,path:f.path,name:f.name,size:f.size,lastModified:f.lastModified};newSource(f.category,{title:f.name.replace(/\.[^.]+$/,""),sourceType:f.folder==="06_论文及数据溯源"&&f.format==="PDF"?"研究论文":f.name.includes("调查报告")?"官方报告":"数据说明",authors:"",year:"",url:safeUrl(f.url)||"",doi:"",notes:`${f.description}\n资料性质：${f.role}。\n由本地目录关联，尚需阅读原文并摘录证据。`,files:[],localFiles:[ref],eventScope:"event",eventIds:[ZHENGZHOU_EVENT],caseIds:[]});}
 const title=event?.title||(eventId==="shared"?"跨事件通用资料":eventId==="unassigned"?"待归属资料":"全部事件资料");

 return <div className="sourceWorkspace eventWorkspace">
 <div className="libraryLogic" aria-label="资料与知识的分工">
  <div className="current"><Files size={20}/><strong>事件资料</strong><span>原文、附件与数据，按洪涝事件归档</span></div>
  <button onClick={onOpenKnowledge}><BookOpen size={20}/><strong>条件与专家知识</strong><span>从原文提炼机制、条件和例外，保留出处</span></button>
  <div><Network size={20}/><strong>识链成果</strong><span>在具体事件中记录对象、变化和关系</span></div>
 </div>
 <div className="sourceUtilityBar"><span><FolderOpen size={16}/>本地目录与人工登记的来源分开统计</span><button onClick={()=>setConnect(!connect)}><Link2 size={15}/>{connect?"收起连接设置":"存储与连接"}</button></div>
 {connect&&<LocalConnectionPanel/>}
 {eventId==="home"?<>
  <div className="eventDirectoryHead"><div><h2>按洪涝事件找资料</h2><p>先进入一次洪涝，再查看该事件的报告、新闻、论文和空间数据。</p></div><button className="btn primary" data-owner-action onClick={onAddEvent}><Plus size={17}/>登记洪涝事件</button></div>
  <div className="eventDirectoryTools"><label className="search"><Search size={18}/><input aria-label="搜索洪涝事件" placeholder="搜索事件名称、国家或年份" value={eventQuery} onChange={e=>setEventQuery(e.target.value)}/></label><span>{events.length} 个已登记或已有目录的洪涝事件</span><button className="linkButton" onClick={()=>openEvent("all")}>跨事件检索资料</button></div>
  <div className="eventDirectoryGrid"><div className="eventCards">
  {events.filter(e=>!eventQuery||`${e.title} ${e.country} ${e.date}`.toLowerCase().includes(eventQuery.toLowerCase())).map(e=>{
   const ss=eventSources(e.id),localCount=e.local?catalogue.files.filter(f=>!f.reserve).length:0,sourceIds=new Set(ss.map(s=>s.id)),kn=knowledge.filter(k=>(k.data as KnowledgeData).evidence.some(v=>sourceIds.has(v.sourceId))).length;
   return <article className="floodEventCard" key={e.id}>
    <div className="eventCardIdentity"><span className="eventDateMark"><CalendarDays size={22}/>{e.date?.match(/\d{4}/)?.[0]||"时间待填"}</span><div><div className="eventCardTags"><span>{e.country||"地区待填"}</span>{e.local&&<span>已接入本地目录</span>}</div><h3>{e.title}</h3><p>{e.date||"事件时间待填"}</p></div></div>
    <p className="eventCardSummary">{e.summary||"已登记事件，可继续添加原始资料和识链记录。"}</p>
    <div className="eventFileBreakdown">{sourceCategories.map(c=>{const Icon=icons[c.id],n=e.local?catalogue.files.filter(f=>f.category===c.id&&!f.reserve).length:ss.filter(s=>sourceCategory(s.data as SourceData)===c.id).length;return <div key={c.id}><Icon size={17}/><span>{c.name}</span><strong>{n}</strong></div>;})}</div>
    <div className="eventCardFooter"><div><strong>{localCount} 份本地目录</strong><span>{ss.length} 条已登记来源 · {kn} 条已关联知识</span></div><button className="btn primary" onClick={()=>openEvent(e.id)}>进入事件资料</button><button className="btn" data-owner-action={!e.caseId?true:undefined} onClick={()=>onOpenCase(e)}>{e.caseId?"查看识链档案":"建立识链档案"}</button></div>
    {e.local&&<small className="eventCardNote">另有34份暂缓参考与副本，进入后可显示。目录不代表已读、已提取或已识链。</small>}
   </article>;
  })}
  {!events.filter(e=>!eventQuery||`${e.title} ${e.country} ${e.date}`.toLowerCase().includes(eventQuery.toLowerCase())).length&&<div className="panel empty"><h3>没有匹配的洪涝事件</h3><p>调整搜索条件，或登记一个真实事件后添加资料。</p></div>}
  </div><aside className="eventSideShelf">
   <section><Globe2 size={23}/><h3>跨事件通用资料</h3><p>通用机制论文、方法文档和访谈原文放在这里。一份资料可支持多条知识，无需在每个事件中复制。</p><button className="btn" onClick={()=>openEvent("shared")}>查看通用资料 · {eventSources("shared").length}</button></section>
   <section><FolderOpen size={23}/><h3>待归属资料</h3><p>尚未指定洪涝事件或通用用途的旧记录，保留在这里等待整理。</p><button className="btn" onClick={()=>openEvent("unassigned")}>整理待归属 · {eventSources("unassigned").length}</button></section>
   <p className="shelfNote">新增事件后会出现独立资料入口。一个事件可有多条链路；不同事件可借鉴同一条条件知识。</p>
  </aside></div>
 </>:<>
  <button className="eventBack" onClick={()=>openEvent("home")}><ChevronLeft size={16}/>返回洪涝事件目录</button>
  <div className="eventDetailHead"><div><span className="eventDetailMeta">{event?[event.country,event.date].filter(Boolean).join(" · "):"资料归属"}</span><h2>{title}</h2><p>{event?.summary||(eventId==="shared"?"保存可供多个事件参考的原文；提炼后的条件知识在独立知识页维护。":"先补充归属和来源，再提炼知识或整理链路。")}</p></div><div className="buttonRow">{event?.local&&<a className="btn" href={catalogue.yuqueUrl} target="_blank" rel="noreferrer">语雀资料介绍</a>}{event&&(event.caseId||!readOnly)&&<button className="btn" onClick={()=>onOpenCase(event)}>{event.caseId?"查看识链档案":"建立识链档案"}</button>}<button className="btn primary" data-owner-action onClick={()=>newSource(category==="all"?"uncategorized":category)}><Plus size={16}/>登记来源资料</button></div></div>
  <div className="eventCategoryTabs" aria-label="事件内资料类型"><button className={category==="all"?"active":""} onClick={()=>chooseCategory("all")}>全部资料 <b>{count("all").local}份目录 · {count("all").records}条来源</b></button>{sourceCategories.map(c=><button key={c.id} className={category===c.id?"active":""} onClick={()=>chooseCategory(c.id)}>{c.name}<b>{count(c.id).local}份目录 · {count(c.id).records}条来源</b></button>)}<button className={category==="uncategorized"?"active":""} onClick={()=>chooseCategory("uncategorized")}>待分类型 <b>{count("uncategorized").records}</b></button></div>
  {category==="knowledge"&&<div className="originalSourceNote"><BookOpen size={20}/><p><strong>这里是论文和访谈原文。</strong>阅读后，在“条件与专家知识”提炼机制、条件、例外，并关联原句与页码。</p><button className="btn" onClick={onOpenKnowledge}>查看提炼后的知识</button></div>}
  <section className="panel categoryContent eventContent"><div className="tabs">{hasCatalogue&&category!=="uncategorized"&&<button className={mode==="local"?"active":""} onClick={()=>setMode("local")}>本地文件目录 · {localRows.length}</button>}<button className={mode==="evidence"||!hasCatalogue?"active":""} onClick={()=>setMode("evidence")}>已登记来源 · {evidenceRows.length}</button></div>
  <div className="listToolbar"><label className="search"><Search size={17}/><input aria-label="搜索事件内资料" placeholder="搜索文件、标题、说明或来源" value={query} onChange={e=>setQuery(e.target.value)}/></label>{mode==="local"&&hasCatalogue&&category!=="uncategorized"?<><select aria-label="按本地子目录筛选" value={folder} onChange={e=>setFolder(e.target.value)}><option>全部</option>{catalogue.folders.filter(f=>catalogue.files.some(x=>x.folder===f.id&&(category==="all"||x.category===category))).map(f=><option value={f.id} key={f.id}>{f.name}</option>)}</select><select aria-label="按文件格式筛选" value={format} onChange={e=>setFormat(e.target.value)}><option>全部</option>{[...new Set(catalogue.files.filter(f=>category==="all"||f.category===category).map(f=>f.format))].sort().map(x=><option key={x}>{x}</option>)}</select></>:<button className="btn" onClick={()=>onExport(evidenceRows)}><Download size={15}/>导出来源表</button>}</div>
  {mode==="local"&&hasCatalogue&&category!=="uncategorized"?<>
   <div className="catalogueNote"><span>{localRows.length} 份文件 / 数据包目录，尚未等同于证据摘录</span><label><input type="checkbox" checked={showReserve} onChange={e=>setShowReserve(e.target.checked)}/>显示暂缓参考与副本</label></div>
   <div className="tableWrap"><table className="catalogueTable"><thead><tr><th>文件与存放位置</th><th>内容 / 使用边界</th><th>格式 / 大小</th><th>读取与登记</th></tr></thead><tbody>{localRows.map(f=>{const group=catalogue.folders.find(g=>g.id===f.folder)!;return <tr key={f.path}><td><strong>{f.name}</strong><small className="pathText">{f.path}</small><span className="pill">{categoryName(f.category)}</span>{f.reserve&&<span className="pill amber">暂缓参考</span>}</td><td><p>{f.description}</p><small>{group.boundary}</small>{safeUrl(f.url)&&<a className="ext" href={safeUrl(f.url)} target="_blank" rel="noreferrer">原始来源</a>}</td><td>{f.format}<small>{formatBytes(f.size)}</small></td><td>{f.directory?<span className="tiny">用本地GIS软件打开<br/>{f.path}</span>:<div className="catalogueActions">{readOnly&&!local.roots.length?<span className="tiny">{safeUrl(f.url)?<a className="ext" href={safeUrl(f.url)} target="_blank" rel="noreferrer">查看原始来源</a>:"授权此电脑文件夹后可读"}</span>:<LocalFileButton file={{rootId:catalogue.rootId,rootName:catalogue.rootName,path:f.path,name:f.name,size:f.size,lastModified:f.lastModified}} label={/\.(md|csv|txt|json|geojson|html)$/i.test(f.name)?"阅读本地原文":f.format==="PDF"?"打开本地PDF":"调用本地文件"}/>}<button className="linkButton" data-owner-action onClick={()=>addFile(f)}>登记为来源资料</button></div>}</td></tr>;})}</tbody></table></div>
   {!localRows.length&&<div className="empty"><h3>当前条件下没有文件</h3><p>调整类型、子目录、格式或搜索条件。</p></div>}
  </>:<>
   <div className="catalogueNote">{evidenceRows.length} 条来源记录；原句和页码在知识或事件记录中摘录。</div>
   {evidenceRows.length?<div className="tableWrap"><table><thead><tr><th>资料标题 / 来源</th><th>所属事件 / 类型</th><th>文件与提炼进度</th><th>操作</th></tr></thead><tbody>{evidenceRows.map(e=>{const d=e.data as SourceData;return <tr key={e.id} onClick={()=>onSelect(e.id)} tabIndex={0} onKeyDown={ev=>{if(ev.key==="Enter")onSelect(e.id);}}><td><strong>{d.title}</strong><small>{[d.authors,d.year,d.sourceType].filter(Boolean).join(" · ")}</small></td><td><span className="pill">{categoryName(sourceCategory(d))}</span><small>{eventLabels(d,cases,demo)}</small></td><td>{d.localFiles?.length||0} 个本地索引 / {d.files.length} 个云端附件<small>已关联 {knowledge.filter(k=>(k.data as KnowledgeData).evidence.some(x=>x.sourceId===e.id)).length} 条条件知识</small></td><td><button className="btn small" onClick={ev=>{ev.stopPropagation();onSelect(e.id);}}>查看原文与关联</button></td></tr>;})}</tbody></table></div>:<div className="empty"><FileText size={28}/><h3>尚未登记来源资料</h3><p>{hasCatalogue?"已有本地目录。阅读后点击“登记为来源资料”，再摘录依据、提炼知识。":"添加报告、新闻、论文或访谈，保留原文及其出处。"}</p><button className="btn" data-owner-action onClick={()=>newSource(category==="all"?"uncategorized":category)}><Plus size={15}/>登记来源资料</button></div>}
  </>}
  </section>
 </>}
 <div className="sourceFootnote">本地目录快照：{catalogue.snapshotDate}；资料说明参考本地README和语雀目录。原文件保留原位置，登记来源不会自动生成知识或链路。</div>
 </div>;
}
