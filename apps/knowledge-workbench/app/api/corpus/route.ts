import {matchesKnowledge,needsZh,gloss,chineseSummary} from "../../../lib/bilingual";
import {triage} from '../../../lib/triage';
import {context,fail,ok,validate} from '../../../lib/server';
import {CORPUS_FORMAT,CORPUS_MAX_BYTES,validateCorpusPackage,validateCorpusDocument,canAdoptCorpus,type CorpusDocument} from '../../../lib/corpus-contract';
import type {SourceData,KnowledgeData} from '../../../lib/domain';
export const dynamic='force-dynamic';
const normalized=(value:string)=>value.normalize('NFKC').replace(/\s+/g,'').toLowerCase();
async function digest(value:string){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))).map(v=>v.toString(16).padStart(2,'0')).join('');}
function matchSource(data:any,doc:CorpusDocument){return !data.demo&&normalized(data.title||'')===normalized(doc.title)&&(!data.corpusSourceHash||data.corpusSourceHash===doc.sourceHash);}
async function checkSource(db:D1Database,owner:string,doc:CorpusDocument){if(!doc.sourceRecordId)return;const row:any=await db.prepare("SELECT data FROM records WHERE owner=? AND id=? AND type='source' AND deleted_at IS NULL").bind(owner,doc.sourceRecordId).first();if(!row||!matchSource(JSON.parse(row.data),doc))throw new Error('400|关联来源不存在、属于演示数据，或与原资料标题/摘要不匹配');}
export async function GET(request:Request){try{const {owner,db}=await context(request),url=new URL(request.url),id=url.searchParams.get('id');
 if(id){if(id.length>150)throw new Error('400|文档编号过长');const row:any=await db.prepare('SELECT data FROM corpus_reading_documents WHERE owner=? AND id=?').bind(owner,id).first();if(!row)throw new Error('404|阅读结果不存在');return ok(JSON.parse(row.data));}
 const offset=Number(url.searchParams.get('offset')||0),limit=Number(url.searchParams.get('limit')||30);if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>100)throw new Error('400|分页范围无效');
 if(url.searchParams.get('view')==='candidates'){
  const q=url.searchParams.get('q')||'',origin=url.searchParams.get('origin')||'';if(q.length>300||!['','ai','rules'].includes(origin))throw new Error('400|候选筛选无效');
  const category=url.searchParams.get('category')||'all';
  const docs=await db.prepare("SELECT data FROM corpus_reading_documents WHERE owner=? AND json_array_length(data,'$.knowledge')>0").bind(owner).all();
  const sent=await db.prepare("SELECT json_extract(data,'$.extraction.documentId') AS doc,json_extract(data,'$.extraction.candidateId') AS cid FROM records WHERE owner=? AND type='knowledge' AND json_extract(data,'$.extraction.format')=?").bind(owner,CORPUS_FORMAT).all();
  const all=triage(docs.results.map((r:any)=>JSON.parse(r.data)),new Set(sent.results.map((r:any)=>r.doc+'|'+r.cid)));
  const filtered=all.filter(c=>!c.submitted&&(!origin||origin===c.origin)&&(matchesKnowledge({title:c.title,claim:c.claim},q)||[c.documentTitle,c.workId].join(' ').toLowerCase().includes(q.toLowerCase())));
  const counts:Record<string,number>={all:filtered.length};
  for(const c of filtered)for(const tag of c.tags)counts[tag]=(counts[tag]||0)+1;
  const rows=filtered.filter(c=>category==='all'||c.tags.includes(category));
  return ok({candidates:rows.slice(offset,offset+limit),total:rows.length,counts,offset,limit});
 }
 // Keep original empty registrations accessible by ID and in backups, but count a resolved work only once.
 const currentDocs=`NOT (json_extract(data,'$.status')='full_text_not_obtained' AND json_array_length(data,'$.knowledge')=0 AND EXISTS (
  SELECT 1 FROM corpus_reading_documents pdf WHERE pdf.owner=corpus_reading_documents.owner
  AND json_extract(pdf.data,'$.processing.replaces')=corpus_reading_documents.id
  AND json_extract(pdf.data,'$.status') IN ('text_extracted_all_pages','text_extracted_complete','semantic_read_complete','semantic_read_partial','partial_text_gaps')
  AND json_extract(pdf.data,'$.coverage.totalPages')>0
  AND lower(json_extract(pdf.data,'$.processing.doi'))=lower(json_extract(corpus_reading_documents.data,'$.processing.doi'))
 ))`;
 const where=['owner=?',currentDocs],args:any[]=[owner];for(const [param,field] of [['kind','sourceKind'],['status','status']] as const){const value=url.searchParams.get(param);if(value){if(value.length>80)throw new Error('400|筛选值过长');where.push(`json_extract(data,'$.${field}')=?`);args.push(value);}}
 const q=url.searchParams.get('q')||'';if(q.length>300)throw new Error('400|搜索词过长');if(q){where.push("json_extract(data,'$.title') LIKE ? ESCAPE '\\'");args.push('%'+q.replace(/[\\%_]/g,'\\$&')+'%');}
 const clause=where.join(' AND '),count:any=await db.prepare(`SELECT COUNT(*) AS count FROM corpus_reading_documents WHERE ${clause}`).bind(...args).first();
 const rows=await db.prepare(`SELECT id AS documentId,source_hash AS sourceHash,updated_at AS updatedAt,json_extract(data,'$.title') AS title,json_extract(data,'$.sourceRecordId') AS sourceRecordId,json_extract(data,'$.processing.sourceWorkId') AS sourceWorkId,json_extract(data,'$.localPaths') AS localPaths,json_extract(data,'$.sourceKind') AS sourceKind,json_extract(data,'$.status') AS status,json_extract(data,'$.coverage') AS coverage,json_array_length(data,'$.knowledge') AS candidateCount FROM corpus_reading_documents WHERE ${clause} ORDER BY updated_at DESC,id LIMIT ? OFFSET ?`).bind(...args,limit,offset).all();
 const totals=await db.prepare(`SELECT COUNT(*) AS documents,COALESCE(SUM(json_extract(data,'$.status')='rules_scanned_all_text'),0) AS rulesScanned,COALESCE(SUM(json_extract(data,'$.status')='semantic_read_complete'),0) AS readComplete,COALESCE(SUM(json_extract(data,'$.status') IN ('partial_text_gaps','semantic_read_partial')),0) AS partial,COALESCE(SUM(json_extract(data,'$.status') IN ('text_extracted_all_pages','text_extracted_complete')),0) AS textExtracted,COALESCE(SUM(json_extract(data,'$.status')='data_parsed_complete'),0) AS dataParsed,COALESCE(SUM(json_extract(data,'$.status')='full_text_not_obtained'),0) AS missingFullText,COALESCE(SUM(json_extract(data,'$.coverage.totalPages')),0) AS totalPages,COALESCE(SUM(json_extract(data,'$.coverage.readPages')),0) AS readPages,COALESCE(SUM(CASE WHEN json_extract(data,'$.processing.aiReading')=1 THEN json_array_length(data,'$.knowledge') ELSE 0 END),0) AS aiCandidates,COALESCE(SUM(CASE WHEN COALESCE(json_extract(data,'$.processing.aiReading'),0)=0 THEN json_array_length(data,'$.knowledge') ELSE 0 END),0) AS ruleCandidates,COALESCE(SUM(json_array_length(data,'$.knowledge')),0) AS candidates FROM corpus_reading_documents WHERE owner=? AND ${currentDocs}`).bind(owner).first();
 return ok({format:CORPUS_FORMAT,documents:rows.results.map((r:any)=>({...r,coverage:JSON.parse(r.coverage),localPaths:r.localPaths?JSON.parse(r.localPaths):[]})),total:count.count,offset,limit,totals});
}catch(e){return fail(e);}}
export async function POST(request:Request){try{const {owner,db}=await context(request,true);const reader=request.body?.getReader();if(!reader)throw new Error('400|请提供导入内容');const chunks:Uint8Array[]=[];let bytes=0;while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>CORPUS_MAX_BYTES){await reader.cancel();throw new Error('413|每批不能超过3MB，请减少每批篇数');}chunks.push(value);}const raw=new Uint8Array(bytes);let position=0;for(const c of chunks){raw.set(c,position);position+=c.length;}let body:any;try{body=JSON.parse(new TextDecoder().decode(raw));}catch{throw new Error('400|JSON格式无效');}
 if(body?.action!=='adopt'){
  let pack;try{pack=validateCorpusPackage(body);}catch(e){throw new Error('400|'+(e as Error).message);}const now=new Date().toISOString(),statements:D1PreparedStatement[]=[];
  for(const doc of pack.documents){await checkSource(db,owner,doc);const existing:any=await db.prepare('SELECT source_hash FROM corpus_reading_documents WHERE owner=? AND id=?').bind(owner,doc.documentId).first();if(existing&&existing.source_hash!==doc.sourceHash)throw new Error('409|文档编号已对应另一份原件，请使用新的文档编号');statements.push(db.prepare('INSERT INTO corpus_reading_documents(owner,id,source_hash,data,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(owner,id) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at WHERE corpus_reading_documents.source_hash=excluded.source_hash').bind(owner,doc.documentId,doc.sourceHash,JSON.stringify(doc),now));}
  await db.batch(statements);return ok({imported:pack.documents.length,documentIds:pack.documents.map(d=>d.documentId),review:'文献提取',status:'草稿'});
 }
 if(typeof body.documentId!=='string'||body.documentId.length>150||!Array.isArray(body.candidateIds)||!body.candidateIds.length||body.candidateIds.length>20||body.candidateIds.some((id:any)=>typeof id!=='string'||!id||id.length>150))throw new Error('400|请选择同一篇中1—20条候选');
 const row:any=await db.prepare('SELECT data FROM corpus_reading_documents WHERE owner=? AND id=?').bind(owner,body.documentId).first();if(!row)throw new Error('404|阅读结果不存在');const doc=validateCorpusDocument(JSON.parse(row.data));await checkSource(db,owner,doc);
 const ids=[...new Set<string>(body.candidateIds)],candidates=ids.map(id=>doc.knowledge.find(c=>c.id===id));if(candidates.some(c=>!c||!canAdoptCorpus(c)))throw new Error('400|只支持本篇已保存的机制、条件、例外、原则或模型假设；事件与方法单独保留');
 const statements:D1PreparedStatement[]=[],created:string[]=[],skipped:string[]=[],now=new Date().toISOString();let sourceId=doc.sourceRecordId;
 if(!sourceId){const same:any=await db.prepare("SELECT id,data FROM records WHERE owner=? AND type='source' AND deleted_at IS NULL AND json_extract(data,'$.corpusSourceHash')=? LIMIT 1").bind(owner,doc.sourceHash).first();if(same&&matchSource(JSON.parse(same.data),doc))sourceId=same.id;}
 if(!sourceId){const titled=await db.prepare("SELECT id,data FROM records WHERE owner=? AND type='source' AND deleted_at IS NULL AND json_extract(data,'$.title')=? LIMIT 10").bind(owner,doc.title).all();const match=(titled.results as any[]).find(r=>matchSource(JSON.parse(r.data),doc));if(match)sourceId=match.id;}
 if(!sourceId){sourceId='corpus-source-'+(await digest(doc.sourceHash+'|'+normalized(doc.title))).slice(0,32);const existing:any=await db.prepare('SELECT type,data,deleted_at FROM records WHERE owner=? AND id=?').bind(owner,sourceId).first();if(existing&&(existing.deleted_at||existing.type!=='source'||!matchSource(JSON.parse(existing.data),doc)))throw new Error('409|对应来源已归档或不匹配，请先检查来源');if(!existing){const source:SourceData&{corpusSourceHash:string}={title:doc.title,sourceType:doc.sourceKind==='literature'?'研究论文':doc.sourceKind==='news'?'新闻通报':doc.sourceKind==='event_report'?'官方报告':'数据与方法资料',authors:'',year:'',url:'',doi:'',notes:'全库阅读来源索引。阅读报告保存在所有者私人空间；AI辅助提炼不属于专家审阅。',files:[],category:doc.sourceKind==='literature'?'knowledge':'event',eventScope:doc.sourceKind==='literature'?'shared':'event',eventIds:[],caseIds:[],localFiles:[],demo:false,corpusSourceHash:doc.sourceHash};validate('source',source);statements.push(db.prepare('INSERT OR IGNORE INTO records(owner,id,type,data,version,created_at,updated_at) VALUES(?,?,?,?,1,?,?)').bind(owner,sourceId,'source',JSON.stringify(source),now,now),db.prepare('INSERT OR IGNORE INTO revisions VALUES(?,?,1,?,?,?)').bind(owner,sourceId,JSON.stringify(source),'全库阅读来源登记',now));}}
 for(const c of candidates){if(!c)continue;const id='corpus-'+(await digest(doc.documentId+'|'+doc.sourceHash+'|'+c.id)).slice(0,40),exists=await db.prepare('SELECT id FROM records WHERE owner=? AND id=?').bind(owner,id).first();if(exists){skipped.push(id);continue;}const ai=!!doc.processing?.aiReading;
 const engine=ai?'AI 阅读整理':(doc.processing?.ruleScan as any)?.engine||'规则扫描';
 const evidence=c.evidence.map((e,i)=>({id:c.id+'-evidence-'+i,sourceId:sourceId!,quote:e.quote,page:String(e.page),anchor:e.anchor,stance:'待判断'}));
 const inference=c.sourceStatementType==='analyst_hypothesis';
 const zh=chineseSummary(c);
 const draft:KnowledgeData={title:zh.title||c.title,claim:zh.partial?c.claim:zh.claim,cause:gloss(c.cause)||c.cause,effect:gloss(c.effect)||c.effect,
  englishClaim:needsZh(c.claim)?c.claim:"",englishCause:needsZh(c.cause)?c.cause:"",englishEffect:needsZh(c.effect)?c.effect:"",relation:c.relation,topics:'全库阅读与提炼',scope:c.scope,
  attribution:inference?(ai?'AI 推断':'规则推断'):c.sourceStatementType==='author_assumption'?'作者假设':'待核实',polarity:c.polarity||'待判断',
  conditions:c.conditions.map((v,i)=>{
   const matches=evidence.filter(e=>e.quote.includes(v.text));
   const linked=v.evidenceIndex!==undefined?evidence[v.evidenceIndex]:matches.length===1?matches[0]:undefined;
   return {...v,zh:needsZh(v.text)?gloss(v.text)||undefined:undefined,id:c.id+'-condition-'+i,evidenceId:linked?.id,origin:linked?.quote.includes(v.text)?'原文摘录':'待核实'};
  }),evidence,progress:'待复核',review:'文献提取',status:'草稿',knowledgeStage:'candidate',reviewer:'',reviewDate:'',reviewNote:'',
  knowledgeClass:c.knowledgeClass,extraction:{sourceFields:{title:c.title,claim:c.claim,cause:c.cause,effect:c.effect},format:CORPUS_FORMAT,engine,documentId:doc.documentId,candidateId:c.id,sourceHash:doc.sourceHash,sourceWorkId:doc.processing?.sourceWorkId,sourceStatementType:c.sourceStatementType,polarity:c.polarity||'待判断',modality:c.modality,attribution:c.attribution,coverage:doc.coverage},demo:false};
 validate('knowledge',draft);statements.push(db.prepare('INSERT OR IGNORE INTO records(owner,id,type,data,version,created_at,updated_at) VALUES(?,?,?,?,1,?,?)').bind(owner,id,'knowledge',JSON.stringify(draft),now,now),db.prepare('INSERT OR IGNORE INTO revisions VALUES(?,?,1,?,?,?)').bind(owner,id,JSON.stringify(draft),engine+'候选，尚未复核',now));created.push(id);}
 if(statements.length)await db.batch(statements);return ok({created,skipped,status:'草稿',review:'文献提取'});
}catch(e){return fail(e);}}
