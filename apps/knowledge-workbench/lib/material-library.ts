import type {Entry,SourceData} from './domain';
import type {CorpusSummary} from './corpus-contract';
import {sourceEventIds} from './event-library.ts';
export type LibraryFile={path:string;name:string;category:string;format:string;size:number;lastModified:number;description:string;url?:string;reserve:boolean;directory:boolean};
export type MaterialRow={id:string;title:string;sources:Entry[];documents:CorpusSummary[];files:LibraryFile[];eventIds:string[];shared:boolean;unassigned:boolean;category:string};
const norm=(s:string)=>s.replaceAll('\\','/').normalize('NFKC').toLowerCase();
const doi=(s:string)=>s.trim().replace(/^https?:\/\/(?:dx\.)?doi\.org\//i,'').replace(/^doi:\s*/i,'').toLowerCase();
/** Join by source id, exact hash/path or explicit work identity. A similar title is never identity. */
export function buildMaterials(sources:Entry[],documents:CorpusSummary[],files:LibraryFile[],cases:Entry[]):MaterialRow[]{
 const nodes:MaterialRow[]=[],keys=new Map<string,MaterialRow>();
 function add(keysFor:string[],seed:MaterialRow){
  const matches=[...new Set(keysFor.map(k=>keys.get(k)).filter((r):r is MaterialRow=>!!r))];
  const row=matches[0]||seed;if(!matches.length)nodes.push(row);
  for(const other of matches.slice(1)){row.sources.push(...other.sources);row.documents.push(...other.documents);row.files.push(...other.files);row.eventIds.push(...other.eventIds);row.shared ||= other.shared;row.unassigned ||= other.unassigned;for(const [k,v] of keys)if(v===other)keys.set(k,row);nodes.splice(nodes.indexOf(other),1);}
  if(row!==seed){row.sources.push(...seed.sources);row.documents.push(...seed.documents);row.files.push(...seed.files);row.eventIds.push(...seed.eventIds);row.shared ||= seed.shared;row.unassigned ||= seed.unassigned;if(row.category==='uncategorized')row.category=seed.category;}
  for(const k of keysFor)keys.set(k,row);return row;
 }
 const seed=(id:string,title:string,category:string):MaterialRow=>({id,title,category,sources:[],documents:[],files:[],eventIds:[],shared:false,unassigned:false});
 for(const s of sources){const d=s.data as SourceData,keysFor=['source:'+s.id];if((d as any).corpusSourceHash)keysFor.push('hash:'+(d as any).corpusSourceHash);if(d.doi)keysFor.push('work:doi:'+doi(d.doi));for(const f of d.localFiles||[])keysFor.push('path:'+norm(f.path));const r=seed(s.id,d.title,d.category||'uncategorized');r.sources=[s];r.eventIds=sourceEventIds(d,cases);r.shared=d.eventScope==='shared';r.unassigned=!r.shared&&!r.eventIds.length;add(keysFor,r);}
 for(const d of documents){const k=['doc:'+d.documentId,'hash:'+d.sourceHash];if(d.sourceRecordId)k.push('source:'+d.sourceRecordId);if(d.sourceWorkId)k.push('work:'+d.sourceWorkId);for(const p of d.localPaths||[]){k.push('path:'+norm(p));const rel=norm(p).split('/郑州720/')[1];if(rel)k.push('path:'+rel);}
  const r=seed(d.documentId,d.title,d.sourceKind==='literature'?'knowledge':d.sourceKind==='geospatial'?'geography':['data_note','derived','archive','index'].includes(d.sourceKind)?'identification':'event');r.documents=[d];r.unassigned=true;add(k,r);
 }
 for(const f of files){const r=seed('file:'+f.path,f.name,f.category);r.files=[f];r.eventIds=['zhengzhou720'];add(['path:'+norm(f.path)],r);}
 // Stable across source edits and pagination order. Keep original ids in every child record.
 return nodes.map(r=>({...r,id:r.documents.map(d=>d.documentId).sort()[0]||r.sources.map(s=>s.id).sort()[0]||r.id,eventIds:[...new Set(r.eventIds)],unassigned:!r.shared&&!r.eventIds.length}));
}
