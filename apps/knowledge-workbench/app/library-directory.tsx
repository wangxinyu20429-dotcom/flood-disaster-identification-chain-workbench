'use client';
import './library-directory.css';
import {ArrowRight,ChevronRight,Globe2,BookOpen,Inbox,Plus,Search} from 'lucide-react';
import type {FloodEvent} from '../lib/event-library';
import type {MaterialRow} from '../lib/material-library';
import {indexEvents,initialFilters,searchEvents,type Filters} from '../lib/event-search';

type DirectoryProps={
 events:FloodEvent[];materials:MaterialRow[];loading:boolean;go:(id:string)=>void;
};

export function LibraryHome({events,materials,loading,go,add,query,search}:DirectoryProps&{
 add?:()=>void;query:string;search:(text:string)=>void;
}){
 const folders=[
  {id:'events',Icon:Globe2,title:'洪涝事件',hint:'按洲、国家、年份或事件名称查找',count:materials.filter(r=>r.eventIds.length).length},
  {id:'shared',Icon:BookOpen,title:'跨事件通用资料',hint:'多事件研究、通用方法与基础数据',count:materials.filter(r=>r.shared).length},
  {id:'unassigned',Icon:Inbox,title:'待归属资料',hint:'尚未指定事件或通用用途的资料',count:materials.filter(r=>r.unassigned).length}
 ];
 return <>
  <div className="libraryActions">
   <form role="search" onSubmit={e=>{e.preventDefault();go('all')}}>
    <input type="search" aria-label="检索全库" placeholder="搜索全库标题、来源或说明" value={query} onChange={e=>search(e.target.value)}/>
    <button aria-label="搜索全库" title="搜索全库"><Search size={18}/></button>
   </form>
   {add&&<button className="btn primary" onClick={add}><Plus size={16}/>添加资料</button>}
  </div>
  <nav className="libraryDoors" aria-label="资料库入口">
   {folders.map(({id,Icon,title,hint,count})=><button key={id} onClick={()=>go(id)}>
    <span className="doorIcon"><Icon size={23}/></span>
    <strong>{title}</strong><span className="doorHint">{hint}</span>
    <span className="doorCount">{loading?'读取中…':(id==='events'?events.length+' 个档案 · ':'')+count+' 项资料'}<ArrowRight size={18}/></span>
   </button>)}
  </nav>
  <p className="directoryNote" role="status">{loading?'正在汇总资料…':'全库共 '+materials.length+' 项资料，同一份资料关联多场洪涝时仅统计一次。'}</p>
 </>;
}

const pageSize=10;
const labels=(values:string[])=>[...new Set(values)].sort((a,b)=>a.localeCompare(b,'zh-CN'));
export function EventDirectory({events,materials,loading,go,add,filters:f,update,context='library'}:DirectoryProps&{
 add?:()=>void;context?:'library'|'chain';filters:Filters;update:(f:Filters)=>void;
}){
 const index=indexEvents(events),results=searchEvents(index,f);
 const countries=labels(index.filter(x=>!f.continent||x.continent===f.continent).map(x=>x.country));
 const continents=labels(index.map(x=>x.continent));
 const dated=index.filter(x=>x.start);
 const first=Math.min(...dated.map(x=>x.start)),last=Math.max(...dated.map(x=>x.end));
 const years=dated.length?Array.from({length:last-first+1},(_,i)=>String(last-i)):[];
 const pages=Math.max(1,Math.ceil(results.length/pageSize)),page=Math.min(f.page,pages-1);
 const counts=new Map<string,number>();
 for(const row of materials)for(const id of row.eventIds)counts.set(id,(counts.get(id)||0)+1);
 function change(patch:Partial<Filters>){update({...f,page:0,...patch})}
 function turn(n:number){change({page:n});window.scrollTo({top:0})}
 return <section className="floodDirectory" aria-label="洪涝事件目录">
  {context==='library'&&<button className="linkButton" onClick={()=>go('home')}>返回资料库</button>}
  <div className="sectionHead"><div><h2>{context==='chain'?'选择洪涝事件':'洪涝事件'}</h2>{context==='chain'&&add&&<p className="compactMeta">选择一场洪涝事件，再勾选报告、新闻或观测数据开始识链。</p>}</div>{add&&<button className="btn primary" onClick={add}><Plus size={16}/>添加洪涝事件</button>}</div>
  <div className="directoryFilters">
   <label>事件名称或地区<input type="search" placeholder="如郑州720、密云" value={f.term} onChange={e=>change({term:e.target.value})}/></label>
   <label>洲<select value={f.continent} onChange={e=>change({continent:e.target.value,country:''})}><option value="">全部洲</option>{continents.map(v=><option key={v}>{v}</option>)}</select></label>
   <label>国家 / 地区<select value={f.country} onChange={e=>change({country:e.target.value})}><option value="">全部国家 / 地区</option>{countries.map(v=><option key={v}>{v}</option>)}</select></label>
   <label>年份<select disabled={f.undated} value={f.year} onChange={e=>change({year:e.target.value})}><option value="">全部年份</option>{years.map(y=><option key={y}>{y}</option>)}</select></label>

  </div>
  <div className="directorySummary">
   <span role="status">找到 <b>{results.length}</b> 个事件档案</span>
   <label><input type="checkbox" checked={f.undated} onChange={e=>change({undated:e.target.checked,year:''})}/>仅看日期待核</label>
   <button className="linkButton" onClick={()=>update(initialFilters)}>重置筛选</button>
  </div>
  <div className="directoryResults">
   <div className="directoryLine directoryColumns" aria-hidden="true"><span>事件名称</span><span>洲与国家 / 地区</span><span>发生时间</span><span>资料数</span><span/></div>
   {results.slice(page*pageSize,(page+1)*pageSize).map(({event:e,continent})=>
    <button className="directoryLine" key={e.id} onClick={()=>go(e.id)}>
     <strong>{e.title}</strong><span>{continent} · {e.country||'地区待核'}</span>
     <span>{e.date||'日期待核'}</span><b>{loading?'…':(counts.get(e.id)||0)+' 项'}</b><ChevronRight size={17}/>
    </button>)}
   {!results.length&&<div className="empty"><h3>没有匹配的洪涝事件</h3><p>试试缩短关键词或选择其他年份。</p></div>}
  </div>
  {pages>1&&<div className="corpusPagination"><span>第 {page+1} / {pages} 页</span><button className="btn small" disabled={!page} onClick={()=>turn(page-1)}>上一页</button><button className="btn small" disabled={page+1>=pages} onClick={()=>turn(page+1)}>下一页</button></div>}
 </section>;
}
