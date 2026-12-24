"use client";
import {useMemo,useState} from "react";
import type {CaseData} from "../lib/domain";
import {categories,organize} from "../lib/event-quality";

export default function EventTimeline({data,eventId,open}:{data:CaseData;eventId:string;open:(id:string)=>void}){
 const {groups,objectReason,points,rows}=useMemo(()=>organize(data,eventId),[data,eventId]);
 const [all,setAll]=useState(false),[tab,setTab]=useState<string>("main"),[search,setSearch]=useState("");
 const contains=(...items:string[])=>items.join(" ").toLowerCase().includes(search.trim().toLowerCase());
 const visible=(tab==="all"?rows:points.filter(r=>r.bucket===tab)).filter(r=>contains(r.rawName,r.raw.state,r.raw.time,r.reason,...(r.audit?.refs.flatMap(x=>[x.file,x.quote,x.locator])||[]))||[r.e,...r.extra].some(e=>contains(e.state,e.time,e.quote,rows.find(x=>x.e.id===e.id)?.name||"")));
 const audited=rows.filter(r=>r.audit);
 function checked({audit:a,raw,rawName}:typeof rows[number]){
  if(!a)return null;
  return <details style={{marginTop:8,overflowWrap:"anywhere"}}><summary>核对依据与原始提取 · {a.refs.length} 处原文</summary>
   <p className="compactMeta">AI 对照原件 · {a.checkedAt} · 未经专家复核</p>
   {a.refs.map((x,j)=><div key={j}><b>{x.file} · {x.locator}</b><blockquote>{x.quote}</blockquote>
    {x.sourceId&&<button className="linkButton" onClick={()=>open(x.sourceId)}>查看核对来源</button>}</div>)}
   {a.targets.map(id=>{const r=rows.find(t=>t.e.id===id);return r&&<p key={id}>补证原记录 {r.i+1} · {r.name}　{r.e.time}　{r.e.state}</p>})}
   {tab!=="all"&&<><p>原始提取 · {rawName} · {raw.time||"时间未知"} · {a.origin}</p><p>{raw.state}</p>{evidence(raw)}</>}
  </details>;
 }
 function evidence(e:typeof rows[number]["e"]){
  return <>{e.quote&&<blockquote>{e.quote}</blockquote>}{e.sourceId&&<button className="linkButton" onClick={()=>open(e.sourceId)}>查看依据</button>}</>;
 }
 const peaks=points.filter(r=>r.bucket==="observation"&&r.extra.length>0&&/雨量|雨强/.test(r.e.state));
 const objects=(all?data.objects.map(o=>[o]):groups).filter(g=>g.some(o=>contains(o.name,o.location,o.type)));
 return <>
 <section className="panel">
  <div className="sectionHead"><h3>对象与时间线</h3><input style={{width:"min(340px,100%)",minWidth:0,border:"1px solid #c7dcd9",borderRadius:7,padding:"10px 12px",font:"inherit"}} aria-label="检索事件档案" placeholder="检索名称、时间、状态或原句" value={search} onChange={e=>setSearch(e.target.value)}/></div>
  <p className="compactMeta">关系短语单列在「链路与关系」。同日时刻不明的记录列在当天末尾，相对时间保留原文。排序不代表因果。</p>
 </section>
 <div className="eventTwoColumns">
 <section className="panel"><h3>主要对象 · {groups.length} 组</h3>
 <button className="linkButton" onClick={()=>setAll(!all)}>{all?"返回主要对象":"查看全部对象记录 · "+data.objects.length}</button>
 {objects.map(([o,...others])=><div className="miniRecord" key={o.id}><strong>{o.name}</strong>
 <p>{o.type} · {o.location||"位置未知"}</p>
 {all&&objectReason.has(o.id)&&<small>{objectReason.get(o.id)}</small>}
 {!!others.length&&<details><summary>同组名称 · {others.length}</summary>{others.map(x=><p key={x.id}>{x.name} · {x.type} · {x.location||"位置未知"}</p>)}</details>}
 </div>)}{!objects.length&&<p>本组暂无匹配对象。</p>}</section>
 <section className="panel"><h3>状态变化时间线</h3>
 <div className="workspaceTabs" style={{flexWrap:"wrap"}}>{Object.entries({...categories,all:"全部原记录"}).filter(([id])=>id!=="support"||rows.some(r=>r.bucket===id)).map(([id,label])=><button key={id} className={id===tab?"active":""} onClick={()=>setTab(id)}>{label} · {id==="all"?rows.length:rows.filter(x=>x.bucket===id).length}</button>)}</div>
 <p className="compactMeta">{tab==="all"?"按原始录入顺序展示。":"同类记录可展开核对各自出处，计数按原条目。"} 原有记录及模型候选均须核对。</p>
 {!!audited.length&&<p className="compactMeta">AI 已对照原件 {audited.length} 条，其中 {audited.filter(r=>r.bucket==="main").length} 条补入关键过程。核对结果可展开查看，尚待人工复核。</p>}
 {tab==="main"&&!search&&peaks.map(r=><div className="miniRecord" key={r.e.id}><small>相关降雨观测 · 同时段同数值，站名与口径需核对</small><strong>{r.e.state}</strong><button className="linkButton" onClick={()=>setTab("observation")}>查看 {1+r.extra.length} 条记录及出处</button></div>)}
 {visible.map(r=>{const {reason,extra,bucket,audit}=r,e=tab==="all"?r.raw:r.e,name=tab==="all"?r.rawName:r.name;
 return <div className="miniRecord" key={e.id}>
 <small>#{r.i+1} · {e.time||"时间未知"} · {tab==="all"?categories[bucket]+" · ":""}{audit?"AI 核对":reason}</small>
 <strong>{name||"对象待核"}　{e.state}</strong>
 {(!audit||tab==="all")&&evidence(e)}
 {audit&&<>{tab==="all"&&<p>核对后 · {audit.name} · {audit.time}　{audit.state}</p>}<p className="compactMeta">{reason}</p>{checked(r)}</>}
 {tab==="main"&&audited.some(v=>v.audit?.targets.includes(e.id))&&<details><summary>已有节点补证</summary>{audited.filter(v=>v.audit?.targets.includes(e.id)).map(v=><div key={v.e.id}><p>#{v.i+1} · {v.reason}</p>{checked(v)}</div>)}</details>}
 {!!extra.length&&<details><summary>相似记录另有 {extra.length} 条 · 口径待核，不累加</summary>{extra.map(x=><div key={x.id}><b>{rows.find(v=>v.e.id===x.id)?.name}　{x.time}</b><p>{x.state}</p>{evidence(x)}</div>)}</details>}
 </div>})}{!visible.length&&<p>本组暂无匹配记录，可查看全部原记录。</p>}</section></div></>;
}
