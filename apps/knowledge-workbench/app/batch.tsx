import {useState} from 'react';
import type {MaterialRow} from '../lib/material-library';
import type {Material} from '../lib/extraction/engine';
import {preferReadableFiles,sourceFiles} from '../lib/evidence';
import {materialFromFile} from '../lib/extraction/files';
import {validateInput} from '../lib/extraction/engine';
import {useLocalFiles} from './local-files';
import type {SourceData} from '../lib/domain';
export function readable(r:MaterialRow,connected?:{zotero?:boolean;workbench?:boolean}){return preferReadableFiles(sourceFiles(r),connected)}
export function Batch({picked,change,begin,rows}:{picked:MaterialRow[],change:(ids:string[])=>void,begin:(m:Material[])=>void,rows:MaterialRow[]}){
 const local=useLocalFiles(),[busy,setBusy]=useState(false),[messages,setMessages]=useState<string[]>([]),[files,setFiles]=useState<Record<string,string>>({}),[ready,setReady]=useState<Material[]>([]);
 const connected={zotero:!!local.zoteroRoot,workbench:!!local.roots.length};
 async function prepare(){
  setBusy(true);setMessages([]);setReady([]);const list:Material[]=[],errors:string[]=[];
  try{for(const row of picked){
   try{const options=readable(row,connected),ref=options.find(f=>f.path===files[row.id])||(options.length===1?options[0]:null);if(!ref)throw Error('请指定原件版本');
    const file=await local.read(ref);
    if((ref.size>0&&ref.size!==file.size)||ref.lastModified>0&&file.lastModified!==ref.lastModified)throw Error('本地版本已变化，请先核对原件');
    const [m]=await materialFromFile(file);
    const src=row.sources.find(s=>(s.data as SourceData).localFiles?.some(f=>f.path===ref.path))||row.sources[0],data=src?.data as SourceData|undefined;
    const item:Material={...m,title:data?.title||row.title,kind:row.category==='knowledge'?'literature':data?.sourceType==='新闻通报'?'news':row.category==='event'?'event_report':'data_note',sourceRecordId:src?.id,eventId:row.eventIds.length===1?row.eventIds[0]:undefined,authors:data?.authors,year:data?.year,doi:data?.doi,url:data?.url,sourceSha256:Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('')};
    validateInput({title:'批量阅读',materials:[...list,item]});list.push(item);
   }catch(e){errors.push(row.title+' · '+(e as Error).message)}
  }}finally{setMessages(errors);setReady(list);setBusy(false)}
 }
 return <section className="evBatch"><div className="buttonRow"><b>已选 {picked.length} 份</b>
 <button className="btn small" disabled={busy} onClick={()=>change([...new Set([...picked,...rows.filter(r=>readable(r).length)].map(r=>r.id))])}>全选筛选内原件</button>
 <button className="btn small" disabled={busy} onClick={()=>change([])}>清空</button>
 <button className="btn primary" disabled={busy||!picked.length||picked.length>20} onClick={prepare}>{busy?'正在本机读取…':'读取所选原文'}</button>
 {!!ready.length&&<button className="btn primary" onClick={()=>begin(ready)}>带入知识提炼 · {ready.length} 份</button>}</div>
 <small>批量读取已关联的本地 PDF、MD、TXT、HTML，每批最多 20 份、60 万字符。勾选保存在本机，跨页保留。其他材料可从新建提炼导入。</small>
 {picked.length>0&&<details open={picked.length>20||picked.some(r=>readable(r,connected).length>1)}><summary>核对选择与版本</summary>{picked.map(r=>{const opts=readable(r,connected);return <div className="fileRow" key={r.id}><span>{r.title}</span>{opts.length>1&&<select value={files[r.id]||''} onChange={e=>{setFiles({...files,[r.id]:e.target.value});setReady([])}}><option value="">指定原件</option>{opts.map(f=><option key={f.path} value={f.path}>{f.path}</option>)}</select>}<button className="linkButton" onClick={()=>change(picked.filter(x=>x.id!==r.id).map(x=>x.id))}>移除</button></div>;})}</details>}
 {messages.map((m,i)=><p role="alert" key={i}>{m}</p>)}</section>
}
