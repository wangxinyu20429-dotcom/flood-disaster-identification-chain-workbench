"use client";
import {useState} from "react";
import type {ReviewedNetwork} from "../lib/process-network";
import {onGraph} from "../lib/edge-audit";

export function AuditList({review,topic,open}:{review:ReviewedNetwork;topic:string;open:(id:string)=>void}){
 const [group,setGroup]=useState(""),[query,setQuery]=useState("");
 const rows=review.relations.map((r,i)=>({r,i})).filter(({r})=>r.decision&&(!topic||r.topic===topic));
 if(!rows.length)return null;
 const decisions=Array.from(new Set(rows.map(({r})=>r.decision!)));
 const hits=rows.filter(({r,i})=>(!group||group===r.decision)&&("#"+(i+1)+" "+JSON.stringify(r)).toLowerCase().includes(query.trim().toLowerCase()));
 return <details className="panel chainAudit">
  <summary>逐条复核 · {rows.length} 条　入图 {rows.filter(({r})=>onGraph(r)).length} 条　其余仅作记录</summary>
  <div className="netOptions"><select aria-label="按复核结论筛选" value={group} onChange={e=>setGroup(e.target.value)}>
   <option value="">全部结论</option>{decisions.map(k=><option key={k} value={k}>{k} · {rows.filter(({r})=>r.decision===k).length}</option>)}</select>
   <input aria-label="搜索复核清单" placeholder="检索对象、原句或 #编号" value={query} onChange={e=>setQuery(e.target.value)}/><small>{hits.length} 条 · {review.policy}</small></div>
  <div className="auditRows">{hits.map(({r,i})=><details key={i}><summary><b>#{i+1}　{r.decision}</b>　{r.revision||r.inputs.join("、")+(onGraph(r)?" → ":" ／ ")+r.outputs.join("、")}</summary>
   <p>{r.topic}　{r.time}　{r.reason}</p>
   {r.original&&<p>原图　{r.original}</p>}
   {r.condition&&<p>{r.condition}</p>}{r.geo&&<p>空间核对　{r.geo}</p>}
   {r.rules?.map((t,k)=><p key={k}>知识核对　{t}</p>)}
   {r.refs.map(([k,p,q],n)=><blockquote key={n}>{q}<br/>{review.sources[k].sourceId?<button className="linkButton" onClick={()=>open(review.sources[k].sourceId)}>{review.sources[k].file} · {p}</button>:<small>{review.sources[k].file} · {p}</small>}</blockquote>)}
   {r.links?.map(([t,url])=>/^https:\/\//i.test(url)&&<a key={url} target="_blank" rel="noopener noreferrer" href={url}>{t} ↗　</a>)}
  </details>)}</div>
 </details>;
}
