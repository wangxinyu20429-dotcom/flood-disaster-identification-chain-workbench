import type {KnowledgeData} from './domain';
export const libraryClasses=['mechanism','conditional_rule','domain_principle','model_assumption','exception','condition_check','quality_limit'];
export function usageFor(d:KnowledgeData){
 switch(d.knowledgeClass){
  case 'exception':return '例外核查';
  case 'quality_limit':return '可信度提示';
  case 'model_assumption':return '模型假设';
  case 'condition_check':return '条件核查';
  case 'conditional_rule':return '条件关系';
  case 'domain_principle':return '领域原则';
  case 'mechanism':return '机制核对';
  default:return '不参与识链';
 }
}
export const contextual=(d:KnowledgeData)=>['model_assumption','exception','quality_limit','condition_check'].includes(d.knowledgeClass||'');

export const relational=(k?:string)=>['mechanism','conditional_rule'].includes(k||'');
export const origins=['待核实','原文表述','作者结论','作者假设','原文摘录','调查报告','AI 推断','规则推断','研究者推断','专家意见'];
export function checkEvidence(d:KnowledgeData){
 // AI inference stays labelled and is eligible only via the separate private review path.
 const reviewedInference=d.knowledgeStage==='ai_reviewed'&&d.review==='AI 代审'&&d.attribution==='AI 推断';
 const errors:string[]=[];
 const evidence=d.evidence||[];
 const valid=(e:KnowledgeData['evidence'][number])=>e.sourceId&&e.page?.trim()&&e.quote?.trim();
 if(evidence.some(e=>e.anchor&&(e.anchor.quote!==e.quote||String(e.anchor.page)!==String(e.page))))errors.push('摘录或页码与提炼时的原文位置不符，请另增摘录');
 if(!origins.includes(d.attribution||'')||d.attribution==='待核实')errors.push('请标明原文表述、假设或推断来源');
 if(!['肯定','否定或不成立','证据不足'].includes(d.polarity||''))errors.push('请核对原句的肯否和证据强度');
 if(evidence.some(e=>!valid(e)||!['支持','反驳','限定','背景'].includes(e.stance)))errors.push('请逐条核对原句、位置和证据作用');
 if(new Set(evidence.map(e=>e.id)).size!==evidence.length||evidence.some(e=>!e.id))errors.push('摘录编号无效');
 if(d.knowledgeClass==='conditional_rule'&&!d.conditions?.some(c=>c.kind!=='例外条件'))errors.push('条件关系需有原文支持的前提');
 if(d.knowledgeClass==='exception'&&!d.conditions?.some(c=>c.kind==='例外条件'))errors.push('请列出例外及对应原句');
 for(const [i,c] of (d.conditions||[]).entries()){
  const e=evidence.find(e=>e.id===c.evidenceId);
  if(!e||!valid(e)||e.stance==='背景'||!origins.includes(c.origin||'')||c.origin==='待核实')
   errors.push('第'+(i+1)+'项条件需关联原句并标明来源');
  else if(c.evidence&&e.anchor&&(c.evidence.documentId!==e.anchor.documentId||c.evidence.pageId!==e.anchor.pageId||c.evidence.pageHash!==e.anchor.pageHash||c.evidence.start<e.anchor.start||c.evidence.end>e.anchor.end||e.quote.slice(c.evidence.start-e.anchor.start,c.evidence.end-e.anchor.start)!==c.evidence.quote))errors.push('第'+(i+1)+'项条件与原文位置不一致');
  else if(c.origin==='原文摘录' &&!e.quote.includes(c.text))errors.push('第'+(i+1)+'项与摘录不符，请核对原话或改标为解释');
  if(!['且','或'].includes(c.logic||'且')||d.conditions.some(x=>x.group&&x.group===c.group&&(x.kind!==c.kind||x.logic!==c.logic)))errors.push('第'+(i+1)+'项条件组合待核对');
 }
 if(d.attribution==='专家意见'&&d.review!=='真实专家审阅')errors.push('专家意见需要真实专家审阅记录');
 if(d.status==='可调用'&&contextual(d)){
  // Negative exceptions and methodological cautions are never positive evidence.
  if(d.polarity!=='肯定'&&!(d.knowledgeClass==='exception'&&d.polarity==='否定或不成立'))errors.push('条件依据不足，先保留待核');
  if(d.knowledgeClass==='model_assumption'&&d.attribution!=='作者假设')errors.push('模型假设必须核对作者的实际设定');
  if(!reviewedInference&&!['作者假设','作者结论','原文表述','原文摘录','专家意见','调查报告'].includes(d.attribution||''))errors.push('请核对依据来源');
  if(!d.conditions?.length||!evidence.some(e=>e.stance==='支持'&&valid(e))||evidence.some(e=>e.stance==='反驳')||
    d.conditions.some(c=>!c.text?.trim()||!['支持','限定'].includes(evidence.find(e=>e.id===c.evidenceId)?.stance||'')||/推断/.test(c.origin||'')||c.origin==='专家意见'&&d.review!=='真实专家审阅'))
   errors.push('辅助核查需要有原文支持的条件、边界和无冲突的证据');
 }else if(d.status==='可调用'){
  if(d.polarity!=='肯定'||!reviewedInference&&!['作者结论','原文表述','原文摘录','专家意见','调查报告','作者假设'].includes(d.attribution||'')||
    (d.attribution==='作者假设'&&d.knowledgeClass!=='model_assumption')||d.knowledgeClass==='exception')errors.push('否定、推断、单独例外和未核实的知识不能作为正向规则调用');
  if(!d.conditions?.some(c=>c.kind!=='例外条件')||!evidence.some(e=>e.stance==='支持'&&valid(e))||evidence.some(e=>e.stance==='反驳'))errors.push('调用需要成立条件和支持原文，反证须先处理');
  if(d.conditions?.some(c=>c.origin==='专家意见'&&d.review!=='真实专家审阅'||/推断/.test(c.origin||'')||c.origin==='作者假设'&&d.knowledgeClass!=='model_assumption'||!evidence.some(e=>e.id===c.evidenceId&&(e.stance==='支持'||e.stance==='限定'))))errors.push('推断条件或缺少依据的条件不能调用');
 }
 return errors;
}
function problems(d:KnowledgeData,ai:boolean){const errors:string[]=[];
 for(const [key,label] of [['title','名称'],['claim','知识表述'],['cause','前因'],['effect','后果'],['scope','适用边界']] as const)if((relational(d.knowledgeClass)||!['cause','effect'].includes(key))&&!d[key]?.trim())errors.push(`请填写${label}`);
 if(!libraryClasses.includes(d.knowledgeClass||''))errors.push('请将知识分为领域机制、条件关系、例外、领域原则或模型假设；方法与个案不进入条件知识库');
 if(d.scope?.startsWith('适用边界待复核'))errors.push('请回读原文，改写自动生成的待复核边界说明');
 if(!Array.isArray(d.evidence)||!d.evidence.some(e=>e.sourceId&&e.quote?.trim()&&e.page?.trim()))errors.push('请提供来源、原句和页码或段落位置');
 if(!ai&&!['本人复核','真实专家审阅'].includes(d.review))errors.push('请明确记录本人复核或实际专家审阅');
 if(!d.reviewer?.trim()||!d.reviewDate?.trim()||!d.reviewNote?.trim())errors.push('请记录实际复核人、日期和复核意见');
 if(!['暂停','可调用','争议','归档'].includes(d.status))errors.push('入库知识需明确调用状态，不能仍是草稿');
 return [...errors,...checkEvidence(d)];
}
export function reviewProblems(d:KnowledgeData){return problems(d,false)}
// Private AI reviews are retrievable for inference, never public or classified as human approval.
export function dispositionProblems(d:KnowledgeData){
 const a=d.aiDisposition;
 const errors:string[]=[];
 if(!a?.note?.trim()||!a.by?.trim()||!a.date?.trim()||!a.decision?.trim()||!Array.isArray(a.targets))
  errors.push('请保留代审方式、日期、处理结论和理由');
 if(d.knowledgeStage==='screened'){
  if(d.status!=='草稿'||d.review!=='文献提取')errors.push('留存线索不能标成已复核知识');
 }else if(d.knowledgeStage==='ai_reviewed'){
  errors.push(...problems(d,true));
  if(d.review!=='AI 代审'||!['暂停','可调用'].includes(d.status)||d.reviewer!==a?.by||d.reviewDate!==a?.date||d.attribution==='专家意见')
   errors.push('代审知识需保留 AI 身份及实际审阅信息');
  if(d.status==='可调用'&&(a?.decision!=='代审入库'||a.note!==d.reviewNote||!libraryClasses.includes(d.knowledgeClass||'')))
   errors.push('只允许审核通过且意见完整的领域知识参与识链');
  const legacyCard=d.extraction?.auditCardId&&/^[0-9a-f]{64}$/i.test(d.extraction?.sourceFileHash||'')&&d.evidence.every(e=>e.anchor?.documentId==='source-'+d.extraction.sourceFileHash.slice(0,16));
  if((!d.extraction?.runId&&!legacyCard)||!d.conditions?.length||!d.evidence.some(e=>e.stance==='支持')||
     d.evidence.some(e=>!e.anchor?.pageHash||!e.anchor.documentId||!e.anchor.pageId||e.stance==='反驳')||
     d.conditions.some(c=>!c.evidence||c.origin==='专家意见'))
   errors.push('代审需要可追溯的提炼、支持原句和条件，存在反证请暂缓');
 }
 return errors;
}
export function aiApprovalStatus(d:KnowledgeData){
 if(d.knowledgeStage!=='ai_reviewed'||d.aiDisposition?.decision!=='代审入库')return d.status;
 return dispositionProblems({...d,status:'可调用'}).length?'暂停':'可调用';
}
export function isLibraryKnowledge(d:KnowledgeData){
 return d.knowledgeStage==='ai_reviewed'?dispositionProblems(d).length===0:isCuratedKnowledge(d);
}
export function isPendingKnowledge(d:KnowledgeData){
 return d.knowledgeStage!=='screened'&&!isLibraryKnowledge(d);
}
export function isCuratedKnowledge(d:KnowledgeData){
 if(['candidate','ai_reviewed','screened'].includes(d.knowledgeStage||''))return false;
 if(d.knowledgeStage==='curated')return reviewProblems(d).length===0;
 // Existing reviewed records stay in place; no automatic promotion of old drafts.
 return d.status!=='草稿'&&['本人复核','真实专家审阅'].includes(d.review)&&(!d.knowledgeClass||libraryClasses.includes(d.knowledgeClass));
}
// Model assumptions, caveats and exceptions appear only in the review channel.
export function isReviewKnowledge(d:KnowledgeData){
 if(!contextual(d))return isCallableKnowledge(d);
 return d.status==='可调用'&&isLibraryKnowledge(d)&&(d.knowledgeStage==='ai_reviewed'||reviewProblems(d).length===0);
}
export function isCallableKnowledge(d:KnowledgeData,includeAssumptions=false){
 if(contextual(d)&&(!includeAssumptions||d.knowledgeClass!=='model_assumption'))return false;
 if(d.status!=='可调用')return false;
 if(d.knowledgeStage==='ai_reviewed')return dispositionProblems(d).length===0;
 return isCuratedKnowledge(d)&&reviewProblems(d).length===0&&['mechanism','conditional_rule','domain_principle',...(includeAssumptions?['model_assumption']:[])].includes(d.knowledgeClass||'')&&!!d.conditions?.length&&!!d.evidence?.some(e=>e.sourceId&&e.quote?.trim());}
