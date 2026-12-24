'use client';
import {Index} from './evidence';
import {Batch,readable} from './batch';
import {inMaterial,sourceFiles} from '../lib/evidence';
import type {Material} from '../lib/extraction/engine';
import {useEffect,useContext,useState} from 'react';
import {Search,Plus,X} from 'lucide-react';
import {LibraryHome,EventDirectory} from './library-directory';
import {initialFilters} from '../lib/event-search';
import type {Entry,SourceData} from '../lib/domain';
import {safeUrl} from '../lib/domain';
import {buildMaterials,type LibraryFile,type MaterialRow} from '../lib/material-library';
import {floodEvents} from '../lib/event-library';
import {corpusStatusLabels,type CorpusSummary,type CorpusTotals} from '../lib/corpus-contract';
import catalogue from '../lib/zhengzhou-catalogue.json';
import {LocalFileButton,LocalConnectionPanel} from './local-files';
import CorpusReading from './corpus-reading';

export default function ResearchLibrary({initialMissing,focus,onNewEvent,onBatch,sources,cases,knowledge,readOnly,demo,onAdd,onSelect,onExtract,onImported,eventScope:event='home',setEvent,entries=[]}:{initialMissing:boolean;focus:string;onNewEvent:()=>void;onBatch:(list:Material[])=>void;sources:Entry[];cases:Entry[];knowledge:Entry[];readOnly:boolean;demo:boolean;onAdd:(initial?:Partial<SourceData>)=>void;onSelect:(id:string)=>void;onExtract:(id?:string)=>void;onImported:()=>Promise<void>;eventScope?:string;setEvent:(id:string)=>void;entries?:Entry[]}){
 const {rows:main,loading,event:openEvent}=useContext(Index);
 const [query,setQuery]=useState(''),[category,setCategory]=useState('all'),[selected,setSelected]=useState<MaterialRow|null>(null),[version,setVersion]=useState(''),[showReserve,setShowReserve]=useState(false),[offset,setOffset]=useState(0),[status,setStatus]=useState(initialMissing?'full_text_not_obtained':'all'),[filters,setFilters]=useState(initialFilters);
 const [chosen,setChosen]=useState<string[]>(()=>{try{return JSON.parse(localStorage.getItem('flood.batch.v1')||'[]')}catch{return []}});
 const docs=main.flatMap(r=>r.documents);
 const materials=showReserve&&!demo&&!readOnly?buildMaterials(sources,docs,catalogue.files as LibraryFile[],cases):main;
 const picked=materials.filter(r=>chosen.includes(r.id));
 const scanPicked=main.filter(r=>chosen.includes(r.id)&&r.eventIds.includes(event)).map(r=>r.id);
 function change(ids:string[]){setChosen(ids);localStorage.setItem('flood.batch.v1',JSON.stringify(ids))}
 useEffect(()=>{setStatus(initialMissing?'full_text_not_obtained':'all')},[initialMissing]);
 function go(id:string){
  setEvent(id);setCategory('all');setStatus('all');setOffset(0);
  if(id!=='all')setQuery('');
  window.scrollTo({top:0});
 }

 useEffect(()=>{if(!selected)return;const prev=document.body.style.overflow;document.body.style.overflow='hidden';const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')setSelected(null);};document.addEventListener('keydown',onKey);return()=>{document.body.style.overflow=prev;document.removeEventListener('keydown',onKey);};},[selected]);
 useEffect(()=>{if(focus&&!loading){const match=main.find(r=>r.id===focus);if(match)open(match)}},[focus,loading]);
  const events=floodEvents(cases,demo),rows=materials.filter(r=>(status==="all"||status==="none"&&!r.documents.length||r.documents.some(d=>d.status===status))&&(event==='all'||event==='home'||event==='shared'&&r.shared||event==='unassigned'&&r.unassigned||r.eventIds.includes(event))&&(category==='all'||r.category===category)&&(!query||[r.title,...r.sources.map(s=>JSON.stringify(s.data)),...r.files.map(f=>f.description)].join(' ').toLowerCase().includes(query.toLowerCase())));
 useEffect(()=>setOffset(0),[query,event,category,showReserve,status]);
 const labels:Record<string,string>={event:'报告与新闻',knowledge:'研究论文',geography:'观测与空间数据',identification:'数据说明与整理',uncategorized:'待分类'};
 function addHere(){onAdd(event==='shared'?{eventScope:'shared',eventIds:[]}:events.some(e=>e.id===event)?{eventScope:'event',eventIds:[event],caseIds:cases.filter(c=>c.id===event).map(c=>c.id)}:undefined);}
 function open(row:MaterialRow){setSelected(row);setVersion([...row.documents].sort((a,b)=>b.coverage.readPages-a.coverage.readPages)[0]?.documentId||'');}
 return <div className="researchLibrary">
 {event==='home'?<><LibraryHome events={events} materials={materials} loading={loading} go={go} add={readOnly?undefined:addHere} query={query} search={setQuery}/>{!readOnly&&!demo&&<LocalConnectionPanel compact/>}</>:
 event==='events'?<EventDirectory events={events} materials={materials} loading={loading} go={go} add={readOnly?undefined:onNewEvent} filters={filters} update={setFilters}/>:<>
 <div className="sectionHead"><div><div className="libraryBack"><button className="linkButton" onClick={()=>go('home')}>返回资料库</button>{events.some(e=>e.id===event)&&<button className="linkButton" onClick={()=>go('events')}>返回洪涝事件列表</button>}</div><h2>{events.find(e=>e.id===event)?.title||({all:'全部资料',shared:'跨事件通用资料',unassigned:'待归属资料'} as Record<string,string>)[event]}</h2></div>{!readOnly&&<button className="btn primary" onClick={addHere}><Plus size={16}/>添加资料</button>}</div>
 {events.some(e=>e.id===event)&&<button className="btn small" onClick={()=>openEvent(event,scanPicked)}>{readOnly||demo?"进入本场洪涝事件识链":scanPicked.length?"带入事件识链 · 本场 "+scanPicked.length+" 份":"选择数据识链"} ›</button>}
 <div className="listToolbar"><label className="search"><Search size={17}/><input aria-label="搜索统一资料库" placeholder="搜索标题、来源或说明" value={query} onChange={e=>setQuery(e.target.value)}/></label><select aria-label="资料分类" value={category} onChange={e=>setCategory(e.target.value)}><option value="all">全部类型</option>{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select><select aria-label="阅读状态" value={status} onChange={e=>setStatus(e.target.value)}><option value="all">全部阅读状态</option><option value="none">尚无阅读记录</option>{Object.entries(corpusStatusLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select><span>{rows.length} 项</span></div>
 {!readOnly&&!demo&&!loading&&<Batch key={JSON.stringify(chosen)} picked={picked} change={change} rows={rows} begin={onBatch}/>} 
 <section className="panel unifiedMaterials"><div className="tableWrap"><table><thead><tr><th>材料</th><th>阅读 / 处理状态</th><th>关联情况</th></tr></thead><tbody>{rows.slice(offset,offset+30).map(row=><tr key={row.id}><td>{!readOnly&&!demo&&!!readable(row).length&&<input type="checkbox" className="evTick" aria-label={'勾选 '+row.title} checked={chosen.includes(row.id)} onChange={e=>change(e.target.checked?[...chosen,row.id]:chosen.filter(id=>id!==row.id))}/>}<button className="materialTitle" onClick={()=>open(row)}>{row.title}</button><small>{labels[row.category]||'待分类'}{row.documents.length>1?` · ${row.documents.length}个原件版本`:''}</small></td><td>{row.documents.length?<><span>{row.documents.some(d=>d.status==='semantic_read_complete')?'有正文文字已读版本':corpusStatusLabels[row.documents[0].status]}</span><small>{row.documents.reduce((n,d)=>n+d.candidateCount,0)} 条提炼线索 · 各版本分别记录</small></>:<span>尚无阅读记录</span>}</td><td><span>{knowledge.filter(k=>(k.data as any).evidence?.some((e:any)=>row.sources.some(s=>s.id===e.sourceId))).length} 条已入库知识</span><small>{entries.filter(k=>!knowledge.includes(k)&&inMaterial(row,k.data as any)).length} 条待审</small><small>{row.files.length} 个本地文件 · {row.sources.length} 条来源记录</small></td></tr>)}</tbody></table></div>{!rows.length&&<div className="empty">{event==='unassigned'&&!loading&&!materials.some(r=>r.unassigned)?<h3>暂无待归属资料</h3>:<><h3>没有匹配材料</h3><p>调整筛选，或添加原文。</p></>}</div>}</section>
 <div className="corpusPagination"><span>共{rows.length}项 · {rows.length?offset+1:0}—{Math.min(offset+30,rows.length)}</span><button className="btn small" disabled={offset===0} onClick={()=>setOffset(n=>Math.max(0,n-30))}>上一页</button><button className="btn small" disabled={offset+30>=rows.length} onClick={()=>setOffset(n=>n+30)}>下一页</button></div><details className="advancedTools"><summary>目录与维护</summary><label><input type="checkbox" checked={showReserve} onChange={e=>setShowReserve(e.target.checked)}/>显示暂缓参考与打包副本</label><p>按明确作品标识、文件路径或来源编号关联；相同标题不会自动合并。目录存在、数据解析与原文阅读分别记录。</p></details>
 </>}{selected&&<div className="detailShade" onClick={()=>setSelected(null)}><aside className="detail libraryDetail" aria-label="材料与阅读详情" onClick={e=>e.stopPropagation()}><div className="detailTop"><span>材料详情</span><button className="iconBtn" aria-label="关闭材料详情" onClick={()=>setSelected(null)}><X/></button></div><div className="detailBody"><h2>{selected.title}</h2>
 <div className="materialOriginals"><small>统一材料 · {selected.id}</small><h3>原文与出处</h3>{!readOnly&&!selected.sources.length&&selected.documents.length>0&&<button className="btn small" onClick={()=>{const doc=selected.documents.find(d=>d.documentId===version)||selected.documents[0];const doi=doc.sourceWorkId?.startsWith('doi:')?doc.sourceWorkId.slice(4):'';setSelected(null);onAdd({title:doc.title,category:selected.category,sourceType:doc.sourceKind==='literature'?'研究论文':'其他',doi,url:doi?'https://doi.org/'+doi:'',corpusSourceHash:doc.sourceHash,eventIds:selected.eventIds,eventScope:'event'} as Partial<SourceData>)}}>登记来源并选择所属事件</button>}{selected.sources.map(s=><div key={s.id}><button className="linkButton" onClick={()=>{setSelected(null);onSelect(s.id);}}>{s.data.title} · 来源与附件</button>{safeUrl((s.data as SourceData).url)&&<a className="ext" href={safeUrl((s.data as SourceData).url)} target="_blank" rel="noreferrer">原文链接</a>}</div>)}{selected.documents.filter(d=>d.sourceWorkId?.startsWith('doi:')&&!selected.sources.some(s=>(s.data as SourceData).url)).slice(0,1).map(d=><a key={d.documentId} className="ext" href={'https://doi.org/'+d.sourceWorkId!.slice(4)} target="_blank" rel="noreferrer">查看 DOI 原文 ↗</a>)}{sourceFiles(selected).map(f=><div className="fileRow" key={f.path}><span>{f.name}<small>{f.path}</small><p className="compactMeta">{f.description}</p>{safeUrl(f.url||'')&&<a className="ext" href={safeUrl(f.url||'')} target="_blank" rel="noreferrer">原始来源链接</a>}</span>{!f.directory&&<LocalFileButton file={f} label="打开原文"/>}</div>)}{!selected.sources.length&&!selected.files.length&&<p className="compactMeta">原件位置与Zotero索引见阅读报告底部的处理记录。</p>}</div>
 {selected.documents.length>1&&<label className="field"><span>原件版本（分别记录阅读进度）</span><select value={version} onChange={e=>setVersion(e.target.value)}>{selected.documents.map(d=><option key={d.documentId} value={d.documentId}>{d.localPaths?.[0]?.split(/[\\/]/).pop()||d.title} · 已读{d.coverage.readPages}/{d.coverage.totalPages}页</option>)}</select></label>}
 {knowledge.some(k=>(k.data as any).evidence?.some((e:any)=>selected.sources.some(s=>s.id===e.sourceId)))&&<section><h3>由此材料支持的已入库知识</h3>{knowledge.filter(k=>(k.data as any).evidence?.some((e:any)=>selected.sources.some(s=>s.id===e.sourceId))).map(k=><button className="related" key={k.id} onClick={()=>{setSelected(null);onSelect(k.id);}}>{k.data.title}</button>)}</section>}
 {entries.filter(k=>!knowledge.includes(k)&&inMaterial(selected,k.data as any)).map(k=><button key={k.id} className="related" onClick={()=>{setSelected(null);onSelect(k.id)}}>待审阅 · {k.data.title}</button>)}
 {version?<CorpusReading key={version} compact entries={entries} focusId={version} readOnly={readOnly} sources={sources} onImported={async()=>{await onImported();}}/>:<p className="quietNote">这份材料尚无逐篇阅读报告。</p>}</div>
 {!readOnly&&<div className="detailActions"><button className="btn primary" onClick={()=>{const id=selected.sources[0]?.id;setSelected(null);onExtract(id);}}>新建提炼</button></div>}</aside></div>}
 </div>;
}
