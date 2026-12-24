/** Private import contract. Reading progress never implies human or expert review. */
export const CORPUS_FORMAT='flood-corpus-reading/v1' as const;
export const CORPUS_BATCH_SIZE=20;
export const CORPUS_MAX_BYTES=3*1024*1024;
export const corpusStatusLabels={rules_scanned_all_text:'全文规则扫描完成，尚未逐篇解读',semantic_read_complete:'AI逐页阅读完成，待复核',semantic_read_partial:'AI已读部分原文，尚未读完',partial_text_gaps:'已阅读可用文字，仍有缺页或文字缺口',text_extracted_all_pages:'各页文字已提取，尚未完成语义阅读',text_extracted_complete:'文字已提取，尚未完成语义阅读',data_parsed_complete:'数据已解析',data_reader_pending:'数据尚待解析',reader_error:'读取失败，待重试',full_text_not_obtained:'全文未取得',derived_material:'衍生资料，不能代替原件'};
export const corpusKindLabels={literature:'领域论文',event_report:'调查报告',news:'新闻通报',data_note:'数据与方法资料',derived:'衍生资料',geospatial:'地理资料',archive:'归档资料',index:'索引'};
export const corpusClassLabels={exception:'例外与反例',mechanism:'机制候选',conditional_rule:'条件关系',domain_principle:'领域原则',model_assumption:'模型假设',methodology:'方法知识',event_observation:'个案事实',association:'关联线索'};
export const corpusStatementLabels={author_mechanism:'作者机制表述',author_assumption:'作者假设',reported_event:'事件报道',method:'研究方法',government_assessment:'调查与工程评估',analyst_hypothesis:'分析者假设'};
export type CorpusCandidate={attribution?:string;modality?:string;polarity?:"肯定"|"否定或不成立"|"证据不足";id:string;title:string;claim:string;cause:string;effect:string;relation:string;knowledgeClass:keyof typeof corpusClassLabels;conditions:{evidenceIndex?:number;logic?:'且'|'或'|'待核';group?:string;kind:'必要条件'|'适用条件'|'例外条件';text:string}[];scope:string;sourceStatementType:keyof typeof corpusStatementLabels;evidence:{page:string|number;quote:string;anchor?:import("./extraction/engine").Anchor;sourceHash?:string}[]};
export type CorpusCoverage={totalPages:number;readPages:number;ocrPages?:number[];unreadPages?:number[];pagesInspected?:number[];bytes?:number;records?:number};
export type CorpusDocument={documentId:string;title:string;sourceHash:string;sourceRecordId?:string;sourceKind:keyof typeof corpusKindLabels;localPaths?:string[];zoteroKeys?:string[];status:keyof typeof corpusStatusLabels;coverage:CorpusCoverage;overview:string;dataMethods:string|string[];findings:string|string[];limitations:string|string[];knowledge:CorpusCandidate[];notes?:string;processing?:Record<string,unknown>};
export type CorpusPackage={format:typeof CORPUS_FORMAT;documents:CorpusDocument[]};
export type CorpusSummary=Pick<CorpusDocument,'documentId'|'title'|'sourceHash'|'sourceRecordId'|'sourceKind'|'status'|'coverage'> & {candidateCount:number;updatedAt:string;sourceWorkId?:string;localPaths?:string[]};
export type CorpusTotals={documents:number;readComplete:number;partial:number;textExtracted:number;rulesScanned:number;dataParsed:number;missingFullText:number;totalPages:number;readPages:number;candidates:number;aiCandidates:number;ruleCandidates:number};
export function corpusBytes(value:unknown){return new TextEncoder().encode(typeof value==='string'?value:JSON.stringify(value)).byteLength;}
function invalid(message:string):never{throw new Error(message);}
function object(value:any,label:string){if(!value||typeof value!=='object'||Array.isArray(value))invalid(label+'必须是对象');}
function text(value:any,label:string,max=12000,allowEmpty=false):string{if(typeof value!=='string'||(!allowEmpty&&!value.trim())||value.length>max)invalid(label+'为空或过长');return value;}
function integer(value:any,label:string,max=1000000000000){if(!Number.isSafeInteger(value)||value<0||value>max)invalid(label+'必须是有效非负整数');return value as number;}
function list(value:any,label:string,max=60){if(!Array.isArray(value)||value.length>max)invalid(label+'列表无效或过长');return value as any[];}
function hash(value:any,label:string){text(value,label,80);const normalized=value.replace(/^sha256:/i,'').toLowerCase();if(!/^[a-f0-9]{64}$/.test(normalized))invalid(label+'必须是SHA-256摘要');return normalized;}
function prose(value:any,label:string){return Array.isArray(value)?list(value,label,100).map(v=>text(v,label,12000)):text(value,label,30000,true);}
function optionalStrings(value:any,label:string){return value===undefined?undefined:list(value,label,100).map(v=>text(v,label,2000));}
function pageList(value:any,total:number,label:string){if(value===undefined)return undefined;const pages=list(value,label,100000).map(p=>integer(p,label,100000));if(pages.some(p=>p<1||p>total)||new Set(pages).size!==pages.length)invalid(label+'含重复或越界页码');return pages;}
export function validateCorpusDocument(value:unknown):CorpusDocument{
 const d=value as any;object(d,'阅读文档');if(corpusBytes(d)>900000)invalid('单篇阅读结果不得超过900000字节，请缩短摘录');
 const documentId=text(d.documentId,'文档编号',150),title=text(d.title,'标题',500),sourceHash=hash(d.sourceHash,'来源摘要');
 if(!(Object.hasOwn(corpusKindLabels,d.sourceKind)))invalid('资料类型无效');if(!Object.hasOwn(corpusStatusLabels,d.status))invalid('阅读状态无效');object(d.coverage,'覆盖范围');
 const totalPages=integer(d.coverage.totalPages,'总页数',100000),readPages=integer(d.coverage.readPages,'已读页数',100000);if(readPages>totalPages)invalid('已读页数不能大于总页数');
 const coverage:CorpusCoverage={totalPages,readPages,ocrPages:pageList(d.coverage.ocrPages,totalPages,'OCR页码'),unreadPages:pageList(d.coverage.unreadPages,totalPages,'未读页码'),pagesInspected:pageList(d.coverage.pagesInspected,totalPages,'已检查页码')};
 if(coverage.unreadPages&&coverage.unreadPages.length+readPages>totalPages)invalid('未读页数与已读页数冲突');
 if(coverage.pagesInspected&&coverage.pagesInspected.length!==readPages)invalid('已检查页码数量与已读页数不一致');
 if(coverage.pagesInspected?.some(p=>coverage.unreadPages?.includes(p)))invalid('已检查页码与未读页码冲突');
 for(const key of ['bytes','records'] as const)if(d.coverage[key]!==undefined)coverage[key]=integer(d.coverage[key],key==='bytes'?'文件字节数':'数据记录数');
 if(d.status==='semantic_read_complete'&&(!totalPages||readPages!==totalPages||coverage.unreadPages?.length))invalid('语义阅读完成须覆盖全部页码且没有未读页');
 if(d.status==='full_text_not_obtained'&&readPages)invalid('全文未取得不能同时登记已读页数');
 const seen=new Set<string>();const knowledge=list(d.knowledge,'知识候选',1000).map((c:any):CorpusCandidate=>{object(c,'候选');const id=text(c.id,'候选编号',150);if(seen.has(id))invalid('候选编号重复');seen.add(id);
  if(!Object.hasOwn(corpusClassLabels,c.knowledgeClass)||!Object.hasOwn(corpusStatementLabels,c.sourceStatementType))invalid('候选分类或原文表述类型无效');
  const evidence=list(c.evidence,'原句证据',60).map((e:any)=>{object(e,'原句证据');let page=e.page;if(typeof page==='number'){integer(page,'证据页码',100000);if(!page||totalPages&&page>totalPages)invalid('证据页码越界');}else{text(page,'页码或段落位置',300);if(/^\d+$/.test(page)&&(!Number(page)||totalPages&&Number(page)>totalPages))invalid('证据页码越界');}const evidenceHash=e.sourceHash===undefined?undefined:hash(e.sourceHash,'证据来源摘要');if(evidenceHash&&evidenceHash!==sourceHash)invalid('证据摘要与文档摘要不一致');const a=e.anchor;
  if(a!==undefined){
   object(a,'位置');integer(a.start,'起点');integer(a.end,'终点');hash(a.pageHash,'页摘要');
   if(a.documentId!==documentId||String(a.page)!==String(page)||a.offsetBasis!=='normalized-utf16'||a.quote!==e.quote||a.end-a.start!==e.quote.length)invalid('摘录位置与资料不一致');
  }
  return {page,quote:text(e.quote,'原句',12000),sourceHash:evidenceHash,anchor:a};});if(!evidence.length)invalid('每条候选必须保留至少一条非空原句');
  const conditions=list(c.conditions,'条件',60).map((v:any)=>{object(v,'条件');if(!['必要条件','适用条件','例外条件'].includes(v.kind))invalid('条件类型无效');const idx=v.evidenceIndex;
  if(idx!==undefined)integer(idx,'条件对应原文',evidence.length-1);
  if(v.logic!==undefined&&!['且','或','待核'].includes(v.logic))invalid('条件组合无效');
  return {kind:v.kind,text:text(v.text,'条件表述',4000),logic:v.logic,group:v.group===undefined?undefined:text(v.group,'条件组',100),evidenceIndex:idx};});
  if(c.polarity!==undefined&&!['肯定','否定或不成立','证据不足'].includes(c.polarity))invalid('肯否分类无效');
  return {attribution:c.attribution&&text(c.attribution,'表述来源',50),modality:c.modality&&text(c.modality,'语气',50),polarity:c.polarity,id,title:text(c.title,'候选标题',500),claim:text(c.claim,'知识表述'),cause:text(c.cause,'前因',4000,true),effect:text(c.effect,'后果',4000,true),relation:text(c.relation,'关系',500,true),knowledgeClass:c.knowledgeClass,conditions,scope:text(c.scope,'适用边界',6000,true),sourceStatementType:c.sourceStatementType,evidence};
 });
 if(d.processing!==undefined){object(d.processing,'处理记录');if(corpusBytes(d.processing)>16000)invalid('处理记录过长');}
 return {documentId,title,sourceHash,sourceRecordId:d.sourceRecordId===undefined?undefined:text(d.sourceRecordId,'关联来源编号',200),sourceKind:d.sourceKind,localPaths:optionalStrings(d.localPaths,'本机文件位置'),zoteroKeys:optionalStrings(d.zoteroKeys,'Zotero条目键'),status:d.status,coverage,overview:text(d.overview,'全文概览',30000,true),dataMethods:prose(d.dataMethods,'数据与方法'),findings:prose(d.findings,'主要认识'),limitations:prose(d.limitations,'边界与不足'),knowledge,notes:d.notes===undefined?undefined:text(d.notes,'备注',12000,true),processing:d.processing};
}
export function validateCorpusPackage(value:unknown,maxDocuments=CORPUS_BATCH_SIZE):CorpusPackage{const p=value as any;object(p,'导入包');if(p.format!==CORPUS_FORMAT)invalid('导入格式须为'+CORPUS_FORMAT);const docs=list(p.documents,'文档',maxDocuments);if(!docs.length)invalid('导入包没有文档');const documents=docs.map(validateCorpusDocument);if(new Set(documents.map(d=>d.documentId)).size!==documents.length)invalid('文档编号重复');return {format:CORPUS_FORMAT,documents};}
export function canAdoptCorpus(candidate:CorpusCandidate){return ['exception','mechanism','conditional_rule','domain_principle','model_assumption'].includes(candidate.knowledgeClass)&&(!candidate.polarity||candidate.polarity==='肯定'||candidate.knowledgeClass==='exception')&&!['reported_event','method'].includes(candidate.sourceStatementType);}
