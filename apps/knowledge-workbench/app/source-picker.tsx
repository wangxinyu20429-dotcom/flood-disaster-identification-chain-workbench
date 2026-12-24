"use client";
import {useContext,useEffect,useMemo,useRef,useState} from "react";
import {BookOpen,FileText,Newspaper,Mic,Map,Database,NotebookPen,Folder,Layers,Search,X,ChevronRight,ChevronLeft,Check,Unlink} from "lucide-react";
import type {Entry,SourceData} from "../lib/domain";
import {categoryName} from "../lib/source-categories";
import {emptyFilters,filterChoices,groupOf,groups,indexSources,type Filters,type Group} from "../lib/extraction/source-choices";
import {Index} from "./evidence";
import "./source-picker.css";

type Props={sources:Entry[];current?:string;currentIds?:string[];busy:boolean;demo:boolean;choose:(entry:Entry)=>void;chooseMany?:(entries:Entry[])=>void;unlink:()=>void};
const icons={all:Layers,paper:BookOpen,report:Newspaper,interview:Mic,geo:Map,data:Database,notes:NotebookPen,other:Folder};
const scopes=[["all","全部范围"],["event","洪涝事件"],["shared","跨事件通用"],["unassigned","待归属"]] as const;
const fileLabels:Record<string,string>={zotero:"Zotero PDF",pdf:"本地 PDF",text:"MD / TXT",none:"无可读附件"};
const size=12;

export default function SourcePicker(props:Props){
 const [open,setOpen]=useState(false);
 const selected=props.sources.find(s=>s.id===props.current);
 const loadedCount=props.currentIds?.length||0;
 const triggerLabel=loadedCount>1?`已加入 ${loadedCount} 份来源（可继续批量添加）`:(selected?.data.title||"按类型或洪涝事件查找来源");
 return <div className="pickField">
  <span>关联已有来源</span>
  <button type="button" className="pickTrigger" aria-label="选择已有来源" aria-haspopup="dialog" disabled={props.busy} onClick={()=>setOpen(true)}>
   <Search size={17}/><span title={triggerLabel}>{triggerLabel}</span>
   <b>{loadedCount>1?"批量添加":selected?"更换":"选择"}</b>
  </button>
  {open&&<PickerDialog {...props} close={()=>setOpen(false)}/>}
 </div>;
}

function PickerDialog({sources,current,currentIds=[],demo,choose,chooseMany,unlink,close}:Props&{close:()=>void}){
 const {rows,all}=useContext(Index);
 const dialog=useRef<HTMLDialogElement>(null),search=useRef<HTMLInputElement>(null),list=useRef<HTMLDivElement>(null);
 const {items,events}=useMemo(()=>indexSources(sources,rows,all.filter(e=>e.type==="case"),demo),[sources,rows,all,demo]);
 const selected=sources.find(e=>e.id===current);
 const [group,setGroup]=useState<Group>(()=>selected?groupOf(selected.data as SourceData):items.some(i=>i.group==="paper")?"paper":"all");
 const [filters,setFilters]=useState(emptyFilters),[page,setPage]=useState(0);
 const [checkedIds,setCheckedIds]=useState<string[]>([]);
 const filtered=filterChoices(items,filters);
 const results=filtered.filter(i=>group==="all"||i.group===group);
 const readableResults=results.filter(i=>i.file!=="none");
 const checkedSet=useMemo(()=>new Set(checkedIds),[checkedIds]);
 const alreadySet=useMemo(()=>new Set(currentIds),[currentIds]);
 const years=Array.from(new Set(items.map(i=>i.year).filter(Boolean))).sort().reverse();
 const pages=Math.max(1,Math.ceil(results.length/size)),at=Math.min(page,pages-1);
 function update(patch:Partial<Filters>){setFilters(old=>({...old,...patch}));setPage(0)}
 function reset(){setFilters(emptyFilters);setGroup("all");setPage(0);search.current?.focus()}
 function toggleChecked(id:string){setCheckedIds(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);}
 function selectScope(scopeItems:typeof results){
  setCheckedIds(old=>[...new Set([...old,...scopeItems.map(x=>x.entry.id)])]);
 }
 function confirmMany(){
  if(!chooseMany||!checkedIds.length)return;
  const byId=new globalThis.Map(items.map(i=>[i.entry.id,i.entry]));
  const chosen=checkedIds.map(id=>byId.get(id)).filter((x):x is Entry=>Boolean(x));
  close();
  if(chosen.length)chooseMany(chosen);
 }
 useEffect(()=>{
  const el=dialog.current!;
  el.showModal();search.current?.focus({preventScroll:true});
  return ()=>el.close();
 },[]);
 useEffect(()=>{list.current?.scrollTo(0,0)},[filters,group,at]);
 const categories=[["all","全部类型"],...groups] as const;
 return <dialog className="pickDialog" ref={dialog} aria-label="选择已有来源" onCancel={close} onClick={e=>{if(e.target===dialog.current)close()}}>
  <div className="pickShell">
   <div className="pickHeader"><h2>选择已有来源</h2>
    <button type="button" className="pickIcon" aria-label="关闭来源选择" onClick={close}><X size={21}/></button>
   </div>
   <div className="pickTools">
    <div className="pickSearch"><Search size={18}/><input ref={search} type="search" aria-label="搜索来源" placeholder="题名、作者、DOI、事件或 Zotero 编号" value={filters.query} onChange={e=>update({query:e.target.value})}/></div>
    <select aria-label="资料年份" value={filters.year} onChange={e=>update({year:e.target.value})}>
     <option value="">全部年份</option>{years.map(year=><option key={year}>{year}</option>)}<option value="unknown">年份未登记</option>
    </select>
    <select aria-label="附件筛选" value={filters.file} onChange={e=>update({file:e.target.value})}>
     <option value="">全部附件状态</option><option value="linked">有可读附件</option>
     {Object.entries(fileLabels).map(([id,name])=><option key={id} value={id}>{name}</option>)}
    </select>
    <button type="button" className="pickReset" onClick={reset}>重置</button>
   </div>
   <div className="pickBody">
    <nav className="pickGroups" aria-label="按资料类型筛选">
     {categories.map(([id,name])=>{
      const Icon=icons[id];
      if(id!=="all"&&!items.some(i=>i.group===id))return null;
      const count=id==="all"?filtered.length:filtered.filter(i=>i.group===id).length;
      return <button type="button" key={id} aria-pressed={group===id} onClick={()=>{setGroup(id);setPage(0)}}>
       <Icon size={16}/>{name}<span>{count}</span>
      </button>;
     })}
    </nav>
    <div className="pickMain">
     <div className="pickScope" role="group" aria-label="按资料归属筛选">
      {scopes.map(([id,name])=><button type="button" key={id} aria-pressed={filters.scope===id} onClick={()=>update({scope:id,eventId:""})}>{name}</button>)}
     </div>
     {filters.scope==="event"&&<div className="pickEvent"><select aria-label="选择洪涝事件" value={filters.eventId} onChange={e=>update({eventId:e.target.value})}>
      <option value="">全部洪涝事件</option>
      {events.map(e=><option key={e.id} value={e.id}>{e.title} · {e.country}</option>)}
     </select></div>}
     {chooseMany&&results.length>0&&<div className="pickBulkBar">
      <button type="button" className="pickBulkBtn" onClick={()=>selectScope(results)}>全选当前筛选（{results.length}）</button>
      {readableResults.length>0&&readableResults.length<results.length&&<button type="button" className="pickBulkBtn" onClick={()=>selectScope(readableResults)}>全选可读附件（{readableResults.length}）</button>}
      {checkedIds.length>0&&<button type="button" className="pickReset" onClick={()=>setCheckedIds([])}>清空勾选（{checkedIds.length}）</button>}
     </div>}
     <div className="pickResults" ref={list}>
      {results.slice(at*size,(at+1)*size).map(i=>{
       const {entry,d,names}=i,active=current===entry.id,inList=alreadySet.has(entry.id),isChecked=checkedSet.has(entry.id);
       const eventName=filters.eventId?events.find(e=>e.id===filters.eventId)?.title:names[0];
       const authors=d.authors?.split(/[、；;]/).filter(Boolean)||[];
       const author=authors.length>2?authors[0]+" 等":d.authors;
       return <div key={entry.id} className={`pickItem ${isChecked?"checked":""}`} aria-current={active?"true":undefined}>
        {chooseMany&&<input type="checkbox" className="pickCheck" aria-label={`勾选 ${d.title}`} checked={isChecked} onChange={()=>toggleChecked(entry.id)}/>}
        <button type="button" className="pickRowBtn" onClick={()=>{if(chooseMany&&checkedIds.length>0){toggleChecked(entry.id);return;}close();if(!active)choose(entry)}}>
         <span className="pickDetails"><strong>{d.title}</strong>
          <span className="pickMeta" title={[d.authors,...names,d.doi].filter(Boolean).join(" · ")}>
           {[d.sourceType,i.year,author,eventName+(names.length>1?" 等 "+names.length+" 项":""),i.duplicate?categoryName(d.category||""):null].filter(Boolean).join(" · ")}
          </span>
          {i.version&&<span className="pickVersion">{i.version}</span>}
         </span>
         <span className="pickFile" data-file={i.file}>{active?<><Check size={15}/>当前来源</>:inList?<><Check size={15}/>已加入</>:<><FileText size={14}/>{fileLabels[i.file]}</>}</span>
         <ChevronRight className="pickNext" size={17}/>
        </button>
       </div>;
      })}
      {!results.length&&<div className="pickEmpty"><strong>当前筛选下没有来源</strong>
       {filtered.length&&group!=="all"?<button type="button" className="pickReset" onClick={()=>{setGroup("all");setPage(0)}}>查看其他类型的 {filtered.length} 条结果</button>:<button type="button" className="pickReset" onClick={reset}>清除筛选条件</button>}
      </div>}
     </div>
    </div>
   </div>
   <div className="pickFoot">
    {current&&<button type="button" title="保留当前正文，仅移除来源关联" onClick={()=>{close();unlink()}}><Unlink size={14}/>取消关联</button>}
    {chooseMany&&<button type="button" className="pickConfirm" disabled={!checkedIds.length} onClick={confirmMany}><Check size={15}/>加入所选（{checkedIds.length}）</button>}
    <span role="status">共 {results.length} 条</span>
    {pages>1&&<><button type="button" aria-label="上一页" disabled={!at} onClick={()=>setPage(at-1)}><ChevronLeft size={16}/></button>
    <span>{at+1} / {pages}</span><button type="button" aria-label="下一页" disabled={at+1>=pages} onClick={()=>setPage(at+1)}><ChevronRight size={16}/></button></>}
   </div>
  </div>
 </dialog>;
}
