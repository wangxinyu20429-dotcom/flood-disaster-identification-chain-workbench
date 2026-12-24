import type {Entry,KnowledgeData,LocalFileRef,SourceData} from './domain';
import type {MaterialRow} from './material-library';
import {isPendingKnowledge} from './knowledge-workflow.ts';
import {ZOTERO_ROOT,localRefFromRecordedPath} from './device-paths.ts';

export type ResolvedFile=LocalFileRef&{description?:string;url?:string;directory?:boolean};
export function sourceFiles(row:MaterialRow){
 const map=new Map<string,ResolvedFile>();
 const put=(ref:ResolvedFile)=>{
  const key=`${ref.rootId}:${ref.path}`;
  const prev=map.get(key);
  if(!prev||(prev.size===0&&ref.size>0))map.set(key,{...prev,...ref});
 };
 for(const f of row.files)if(!f.directory)put({...f,rootName:'郑州720',rootId:'zhengzhou720'});
 for(const s of row.sources)for(const f of (s.data as SourceData).localFiles||[])put(f);
 for(const d of row.documents)for(const p of d.localPaths||[]){const ref=localRefFromRecordedPath(p);if(ref)put(ref);}
 return [...map.values()];
}
const fileExt=(name:string)=>(name.match(/\.[^.]+$/)?.[0]||'').toLowerCase();
const normFileName=(name:string)=>name.trim().normalize('NFKC').toLowerCase();
export function preferReadableFiles(files:ResolvedFile[],connected?:{zotero?:boolean;workbench?:boolean}){
 const readable=files.filter(f=>/\.(pdf|md|txt|html?)$/i.test(f.name));
 const groups:ResolvedFile[][]=[];
 for(const f of readable){
  const ext=fileExt(f.name),name=normFileName(f.name);
  const match=groups.find(g=>g.some(x=>fileExt(x.name)===ext&&(
   (f.size>0&&x.size>0&&f.size===x.size)||
   (normFileName(x.name)===name&&(f.size===0||x.size===0||f.size===x.size))
  )));
  if(match)match.push(f);else groups.push([f]);
 }
 const score=(f:ResolvedFile)=>{
  const isZ=f.rootId===ZOTERO_ROOT;
  const okRoot=isZ?connected?.zotero:connected?.workbench;
  return (okRoot?100:0)+(isZ?20:0)+(f.size>0?10:0)+(/\.pdf$/i.test(f.name)?2:0);
 };
 return groups.map(g=>[...g].sort((a,b)=>score(b)-score(a))[0]);
}
export function inMaterial(row:MaterialRow,k:KnowledgeData){
 return k.evidence.some(e=>row.sources.some(s=>s.id===e.sourceId))||row.documents.some(d=>d.documentId===k.extraction?.documentId);
}
export function relatedTo(row:MaterialRow,id:string,trials:Entry[],cases:Entry[]){
 return cases.filter(c=>c.id && (row.eventIds.includes((c.data as any).catalogueKey||c.id)||trials.some(t=>(t.data as any).caseId===c.id&&(t.data as any).knowledgeId===id)));
}
const compact=(s:string)=>s.toLowerCase().replace(/[\s，。,.、；;:：*]/g,'');
export function overlap(x:KnowledgeData,y:KnowledgeData){
 return x.evidence.some(a=>y.evidence.some(b=>{
  const u=compact(a.quote),v=compact(b.quote);
  if(Math.min(u.length,v.length)<14)return false;
  // A truncated excerpt may begin halfway through a sentence.
  return a.sourceId===b.sourceId&&!!a.sourceId&&(u.includes(v)||v.includes(u));
 }));
}
export function combine(target:Entry,source:Entry){
 const t=structuredClone(target.data as KnowledgeData),s=source.data as KnowledgeData;
 if(target.id===source.id||!isPendingKnowledge(t)||!isPendingKnowledge(s)||t.knowledgeClass!==s.knowledgeClass)throw Error('只可合并同类型的不同待审候选');
 for(const e of s.evidence)if(!t.evidence.some(q=>q.sourceId===e.sourceId&&q.page===e.page&&q.quote===e.quote&&q.stance===e.stance))t.evidence.push({...e,id:crypto.randomUUID(),stance:e.stance==='反驳'?'反驳':'待判断'});
 // Retain alternative scenarios separately until the reviewer establishes equivalence.
 return {...t,mergedFrom:[...((t as any).mergedFrom||[]),{id:source.id,version:source.version,title:s.title,scope:s.scope,conditions:s.conditions,polarity:s.polarity,claim:s.claim}],status:'草稿',progress:'待复核'};
}
export function locate(text:string,quote:string){
 const offsets:number[]=[],chars:string[]=[];
 for(let i=0;i<text.length;i++)if(!/\s/.test(text[i])){chars.push(text[i]);offsets.push(i)}
 const raw=chars.join(''),needle=quote.replace(/\s/g,'');
 const fragment=needle.split(/[。！？]/)[0];
 const match=[needle,fragment].find(s=>s.length>=6&&raw.includes(s));
 if(!match)return null;
 const i=raw.indexOf(match),a=offsets[i],b=offsets[i+match.length-1]+1;
 const start=Math.max(text.lastIndexOf('\n',a-1),text.lastIndexOf('。',a-1))+1;
 const end=text.slice(start).search(/[。！？\n]/);
 return {a,b,line:text.slice(0,a).split('\n').length,unique:raw.indexOf(match,i+1)<0,exact:match===needle,sentence:text.slice(start,end<0?b:start+end+1).trim()};
}
