import {createContext,useContext,useEffect,useState} from 'react';
import type {Entry,KnowledgeData,Evidence,SourceData} from '../lib/domain';
import {safeUrl} from '../lib/domain';
import {floodEvents} from '../lib/event-library';
import {isPendingKnowledge} from '../lib/knowledge-workflow';
import {sourceFiles,overlap,locate,inMaterial,combine,relatedTo} from '../lib/evidence';
import type {MaterialRow} from '../lib/material-library';
import {useLocalFiles,LocalFileButton} from './local-files';
import {materialFromFile} from '../lib/extraction/files';
import {corpusStatusLabels} from '../lib/corpus-contract';
export const Index=createContext<{rows:MaterialRow[],open:(id:string)=>void,loading:boolean,all:Entry[],event:(id:string,selection?:string[])=>void}>({rows:[],open:()=>{},loading:false,all:[],event:()=>{}});
export function findRow(rows:MaterialRow[],id:string){return rows.find(r=>r.sources.some(s=>s.id===id))}
export function SourcePanel({row}:{row:MaterialRow}){
 const {open,all,event}=useContext(Index);
 const cases=all.filter(x=>x.type==='case');
 const urls=[...new Set([...row.documents.filter(d=>d.sourceWorkId?.startsWith('doi:')).map(d=>safeUrl('https://doi.org/'+d.sourceWorkId!.slice(4))),...row.sources.map(s=>safeUrl((s.data as SourceData).url)),...row.files.map(f=>safeUrl(f.url||''))].filter(Boolean))];
 return <div className="evBox"><small>统一材料 · {row.id}</small><h3>{row.title}</h3>
 <div className="buttonRow">{floodEvents(cases).filter(e=>row.eventIds.includes(e.id)).map(e=><button key={e.id} className="linkButton" onClick={()=>event(e.id)}>{e.title} ›</button>)}{row.shared&&'跨事件通用资料'}{row.unassigned&&'待归属资料'}</div>
 {urls.map((u,i)=><a className="related" target="_blank" rel="noreferrer" href={u} key={u}>原文链接 {i+1} · {new URL(u!).hostname} ↗</a>)}
 {sourceFiles(row).map(f=><div className="fileRow" key={f.path}><span>{f.name}</span><LocalFileButton file={f} label="打开原文"/></div>)}
 {row.documents.map(d=><p key={d.documentId}>{corpusStatusLabels[d.status]} · {d.coverage.readPages}/{d.coverage.totalPages} 页 · {d.candidateCount} 条提炼记录</p>)}
 <button className="btn small" onClick={()=>open(row.id)}>查看材料、阅读解读与全部来源</button></div>;
}
function Anchor({item,row,onReplace}:{item:Evidence,row:MaterialRow,onReplace:(x:Evidence)=>void}){
 const local=useLocalFiles(),[result,setResult]=useState<any>(null),[note,setNote]=useState(''),[manual,setManual]=useState('');
 async function read(f:ReturnType<typeof sourceFiles>[number]|File){
  setManual("");setResult(null);setNote('正在本机定位…');
  try{
   const file=f instanceof File?f:await local.read(f),changed=!(f instanceof File)&&f.size>0&&(file.size!==f.size||!!f.lastModified&&file.lastModified!==f.lastModified);
   if(f instanceof File&&row.documents.length){
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
    if(!row.documents.some(d=>d.sourceHash===hash))throw Error('文件摘要与阅读版本不一致，未自动定位。请核对原件版本。');
   }
   const [doc]=await materialFromFile(file);
   const matches=doc.pages.flatMap(page=>{const pos=locate(page.text,item.quote);return pos?[{...pos,page}]:[]});
   if(!matches.length){
    const page=doc.pages.find(p=>p.label===item.page);
    if(page&&/\.pdf$/i.test(file.name)){
     setResult({page,label:page.label,unmatched:true});
     setNote("未能匹配旧摘录。下方按新顺序显示登记页，请人工对照。");return;
    }
    throw Error('未匹配原句，请打开原件核对文字层、标点和版本。');
   }
   const m=matches.find(x=>x.exact)||matches[0];
   const label=/\.pdf$/i.test(f.name)?m.page.label:f.name+' · 第 '+m.line+' 行';
   setResult({...m,label});setNote([label,changed?'文件有变动，请核对版本':'',matches.length>1||!m.unique?'多处匹配，需确认位置':'',m.exact?'摘录匹配':'仅首段匹配'].filter(Boolean).join(' · '));
  }catch(e){setNote((e as Error).message)}
 }
 return <section className="evBox"><strong>{item.stance} · {item.page||'位置待补'}</strong><blockquote>{item.quote}</blockquote>
 {sourceFiles(row).filter(f=>/\.(pdf|md|txt|html?)$/i.test(f.name)).map(f=><button className="btn small" key={f.path} onClick={()=>read(f)}>定位原句 · {f.name}</button>)}
 {row.documents.length>0&&<details><summary>选择本机原件核对（校验文件摘要）</summary><input type="file" accept=".pdf,.md,.txt,.html,.htm" onChange={e=>{const f=e.target.files?.[0];if(f)void read(f);e.target.value=''}}/></details>}<small role="status">{note}</small>
 {result?.unmatched&&<details open><summary>{result.label} · 重新读取的页面</summary><div className="evContext">{result.page.text}</div></details>}
 {result&&!result.unmatched&&<><div className="evContext" onMouseUp={e=>{const sel=window.getSelection();if(sel&&e.currentTarget.contains(sel.anchorNode)&&e.currentTarget.contains(sel.focusNode))setManual(sel.toString().trim())}}>{result.page.text.slice(Math.max(0,result.a-260),result.a)}<mark>{result.page.text.slice(result.a,result.b)}</mark>{result.page.text.slice(result.b,result.b+230)}</div>
 <p>可选取上下文中的原文。修改会先进入编辑窗口。</p>
 <button className="btn" onClick={()=>onReplace({...item,page:result.label,quote:manual||item.quote})}>{manual?'使用选中文字与位置':'补入定位信息'}</button>
 {result.sentence&&result.sentence!==item.quote&&<details><summary>核对首句边界</summary><p>{result.sentence}</p><button className="btn small" onClick={()=>onReplace({...item,page:result.label,quote:result.sentence})}>使用此句和位置</button></details>}</>}
 </section>
}
export function EvidencePane({entry,edit,select}:{entry:Entry,edit:(x:Entry)=>void,select:(id:string)=>void}){
 const {rows,all,loading,event}=useContext(Index),d=entry.data as KnowledgeData;
 const linked=rows.filter(r=>inMaterial(r,d)),cases=all.filter(x=>x.type==='case'),trials=all.filter(x=>x.type==='trial');
 const similar=all.filter(x=>x.type==='knowledge'&&x.id!==entry.id&&overlap(d,x.data as KnowledgeData));
 const [other,setOther]=useState('');
 const merge=all.find(x=>x.id===other),curated=!isPendingKnowledge(d);
 return <section className="evPane" aria-label="证据核对"><h2>证据核对</h2>
 {loading&&<p>正在关联阅读记录…</p>}
 {d.evidence.map((e,i)=>{const row=findRow(rows,e.sourceId);return row?<Anchor key={e.id+i} item={e} row={row} onReplace={x=>edit({...entry,data:{...d,evidence:d.evidence.map((v,j)=>i===j?x:v)}})}/>:<p key={i}>未关联来源 · {e.quote}</p>})}
 {linked.map(r=><SourcePanel key={r.id} row={r}/>)}
 <h3>关联事件与实际判读</h3>{trials.filter(t=>(t.data as any).knowledgeId===entry.id).map(t=><button className="related" key={t.id} onClick={()=>select(t.id)}>{t.data.title} · {(t.data as any).result}</button>)}
 {cases.filter(c=>linked.some(r=>relatedTo(r,entry.id,trials,cases).includes(c))||trials.some(t=>(t.data as any).knowledgeId===entry.id&&(t.data as any).caseId===c.id)||((d as any).eventRefs||[]).includes(c.id)).map(c=><button className="related" key={c.id} onClick={()=>event((c.data as any).catalogueKey||c.id)}>{c.data.title} · {trials.filter(t=>(t.data as any).caseId===c.id&&(t.data as any).knowledgeId===entry.id).length} 次判读</button>)}
 <small>材料归属和研究关联不证明该机制在事件中成立。</small>
 {similar.length>0&&<><h3>原句重合 · {similar.length}</h3>{similar.map(s=><button key={s.id} className="related" onClick={()=>select(s.id)}>{s.data.title}</button>)}</>}
 {(d as any).mergedFrom?.map((s:any)=><button className="related" key={s.id} onClick={()=>select(s.id)}>合并来源 · {s.title} v{s.version}</button>)}
 {!curated&&<details open={similar.length>0}><summary>合并待审候选与证据</summary>
 <select aria-label="选择合并来源" value={other} onChange={e=>setOther(e.target.value)}><option value="">选择同类型候选</option>{all.filter(x=>x.id!==entry.id&&x.type==='knowledge'&&isPendingKnowledge(x.data as KnowledgeData)&&(x.data as KnowledgeData).knowledgeClass===d.knowledgeClass&&!(d as any).mergedFrom?.some((v:any)=>v.id===x.id)).map(x=><option key={x.id} value={x.id}>{similar.includes(x)?'原句重合 · ':''}{x.data.title}</option>)}</select>
 {merge&&<><p>{(merge.data as KnowledgeData).claim}</p><p>边界 · {(merge.data as KnowledgeData).scope}</p><p>仅汇集原句，保留双方记录。来源条件另存，不自动拼接为同时成立。请核对方向、冲突与边界。</p><button className="btn" onClick={()=>edit({...entry,data:combine(entry,merge)})}>预览合并并编辑</button></>}</details>}
 </section>;
}
