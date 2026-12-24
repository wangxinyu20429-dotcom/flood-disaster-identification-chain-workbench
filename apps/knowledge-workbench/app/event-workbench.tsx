'use client';
import EventNetwork from "./event-network";
import type {ChainRun} from "../lib/event-chain";
import EventTimeline from "./event-timeline";
import EventScan from './event-scan';
import {Index} from './evidence';
import {inMaterial} from '../lib/evidence';
import {geoKey} from "../lib/event-geo";
import {validProfile,type Spatial} from "../lib/spatial";
import {useContext,useState,useEffect} from 'react';
import {BookOpen} from 'lucide-react';
import {EventDirectory} from './library-directory';
import {initialFilters} from '../lib/event-search';
import type {CaseData,Entry,TrialData} from '../lib/domain';
import {floodEvents,type FloodEvent} from '../lib/event-library';
export default function EventWorkbench({owner,initialSelection,onDraft,initialEvent,cases,trials,demo,readOnly,onEdit,onNew,onSelect,onSource,onTrial,canTrial}:{owner:string;initialSelection:string[];onDraft:(e:Entry|undefined,d:CaseData)=>void;initialEvent:string;cases:Entry[];trials:Entry[];demo:boolean;readOnly:boolean;onEdit:(e:Entry)=>void;onNew:(e?:FloodEvent)=>void;onSelect:(id:string)=>void;onSource:(id:string)=>void;onTrial:(id:string,rule?:string)=>void;canTrial:boolean}){
 const {all,rows,loading}=useContext(Index),[filters,setFilters]=useState(initialFilters),[eventId,setEventId]=useState(initialEvent),[view,setView]=useState(readOnly||demo?'overview':'scan');const events=floodEvents(cases,demo),event=events.find(e=>e.id===eventId),record=cases.find(e=>e.id===event?.caseId),d=record?.data as CaseData|undefined;
 const [loaded,setLoaded]=useState<Spatial>();
 const points=loaded?.eventId===eventId?loaded:undefined;
 useEffect(()=>{
  try{const p=JSON.parse(localStorage.getItem(geoKey(owner,eventId))||"null");setLoaded(!readOnly&&!demo&&validProfile(p,eventId)?p:undefined)}catch{setLoaded(undefined)}
 },[owner,eventId,readOnly,demo]);
 const [preview,setPreview]=useState<ChainRun>();
 const [live,setLive]=useState(false);
 const run=!readOnly&&!demo&&preview?.eventId===eventId?preview:undefined;
 const names=(id:string)=>d?.objects.find(o=>o.id===id)?.name||id;
 const related=trials.filter(t=>(t.data as TrialData).caseId===record?.id);
 const materials=rows.filter(r=>r.eventIds.includes(eventId));
 const linked=all.filter(x=>x.type==='knowledge'&&(materials.some(r=>inMaterial(r,x.data as any))||related.some(t=>(t.data as any).knowledgeId===x.id)||(x.data as any).eventRefs?.includes(record?.id)));
 if(!event)return <EventDirectory context="chain" events={events} materials={rows} loading={loading} filters={filters} update={setFilters} add={readOnly?undefined:()=>onNew()} go={id=>{setLive(false);setPreview(undefined);setEventId(id);setView(readOnly||demo?'overview':'scan');window.scrollTo({top:0})}}/>;
 return <div className="eventWorkbench"><div className="sectionHead"><div><button className="linkButton" onClick={()=>setEventId('')}>返回事件列表</button><h2>{event.title}</h2><p>{event.country} · {event.date}</p></div><div className="buttonRow"><button className="btn" onClick={()=>onSource(event.id)}>查看事件资料</button>{!readOnly&&<button className="btn primary" onClick={()=>record?onEdit(record):onNew(event)}>{record?'编辑事件记录':'建立识链档案'}</button>}</div></div>
 <div className="workspaceTabs" aria-label="事件研究内容">{!readOnly&&!demo&&<button className={view==='scan'?'active':''} onClick={()=>setView('scan')}>选择数据识链</button>}{[['overview','事件概况'],['objects','对象与时间线'],['map','空间地图'],['network','灾害链路图'],['links','历史识链记录'],['conditions','条件判读']].map(([id,label])=><button key={id} className={view===id?'active':''} onClick={()=>setView(id)}>{label}</button>)}</div>
 {!readOnly&&!demo&&<div hidden={view!=='scan'}><EventScan points={points} setPoints={setLoaded} onRun={r=>{setPreview(r);setLive(true)}} graph={()=>{setLive(true);setView('network');window.scrollTo({top:0})}} knowledge={all} trial={rule=>record&&onTrial(record.id,rule)} key={event.id} event={event} owner={owner} materials={materials} initial={event.id===initialEvent?initialSelection:[]} record={record} loading={loading} draft={d=>onDraft(record,d)} open={onSelect} library={()=>onSource(event.id)}/></div>}
 {view==='overview'&&<section className="panel eventSummary"><h3>事件概况</h3><p>{d?.summary||event.summary}</p><h3>识链前的地理背景</h3><p>{d?.geoContext||'尚未整理地理背景。原文支持的事件关系可以先记录，实际连接未知时保持未知。'}</p><div className="progressStrip"><span>{d?.objects.length||0} 条对象原记录（含关系端点）</span><span>{d?.events.length||0} 条时间原记录</span><span>{d?.links.length||0} 条关系记录</span><span>{related.length} 次条件判读</span></div><p className="compactMeta">这些数量表示已有记录，不代表链路已经验证。事件事实可直接来自报告和通报，条件知识用于辅助解释。</p></section>}
 {view==='overview'&&<section className="panel"><h3>事件关联知识 · {linked.length}</h3><p className="compactMeta">按材料归属、人工关联或历史判读汇集。关联不代表已验证。</p>{linked.map(x=><button className="related" key={x.id} onClick={()=>onSelect(x.id)}>{x.data.title} · {(x.data as any).knowledgeStage==='candidate'?'待审阅':(x.data as any).knowledgeStage==='screened'?'已处理未入库':(x.data as any).knowledgeStage==='ai_reviewed'?'AI 代审 · '+(x.data as any).status:'已入库'}</button>)}</section>}
 {view==='objects'&&(d?<EventTimeline key={event.id} data={d} eventId={event.id} open={onSelect}/>:<section className="panel">尚无对象与时间线记录。</section>)}
 {(view==='network'||view==='map')&&<>{run&&<div className="netOptions">
 <button aria-pressed={!live} onClick={()=>setLive(false)}>事件档案</button>
 <button aria-pressed={live} onClick={()=>setLive(true)}>本次运行 · {new Date(run.date).toLocaleString()}</button>
 <span className="compactMeta">运行预览与档案分开，选入并保存后才会写入档案。</span></div>}
 <EventNetwork points={points} wide={view==='map'} key={(live&&run?run.id:event.id)+view} data={d} run={live?run:undefined} title={event.title} open={onSelect}/></>}
 {view==='links'&&<section className="panel"><h3>历史识链记录 · 原始关系</h3><p className="compactMeta">图形仅表达已录入的关系，不自动补出缺失因果，也不把条件判读结果当作已发生事件。</p><div className="chainRows">{d?.links.map((l,i)=><div className="chainRow" key={i}><span>{names(l.from)}</span><div><small>{l.type}</small><span className="chainConnector" aria-label="指向"/></div><span>{names(l.to)}</span></div>)}</div>{d?.links.length?<div className="tableWrap"><table><thead><tr><th>起点 / 终点</th><th>关系</th><th>事件依据</th></tr></thead><tbody>{d.links.map((l,i)=><tr key={i}><td>{names(l.from)} / {names(l.to)}</td><td>{l.type}</td><td><p>{l.quote||'依据尚未填写'}</p>{l.sourceId&&<button className="linkButton" onClick={()=>onSelect(l.sourceId)}>查看原文</button>}</td></tr>)}</tbody></table></div>:<p>尚无关系记录。可以先从原文明确说明的连接开始。</p>}</section>}
 {view==='conditions'&&<section className="panel"><div className="sectionHead"><div><h3>借鉴知识，判断本次条件</h3><p>保留当时采用的知识版本、地理背景和逐项判断。</p></div>{!readOnly&&record&&<button className="btn primary" disabled={!canTrial} onClick={()=>onTrial(record.id)}><BookOpen size={16}/>新建条件判读</button>}</div>{!canTrial&&!readOnly&&<p className="quietNote">尚无已复核且可调用的条件知识。先在知识库完成审阅；这不妨碍整理事件事实。</p>}{!record&&<p>先建立此事件的识链档案，才能关联判读记录。</p>}{related.map(t=><button className="related" key={t.id} onClick={()=>onSelect(t.id)}><span>{t.data.title}</span><small>{(t.data as TrialData).result} · 知识v{(t.data as TrialData).ruleVersion}</small></button>)}{record&&!related.length&&<p className="compactMeta">暂无已保存的条件判读。</p>}</section>}
 </div>;
}
