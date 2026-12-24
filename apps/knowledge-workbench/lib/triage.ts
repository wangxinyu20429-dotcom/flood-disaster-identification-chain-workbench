import {layoutNoise,methodContext,weakSyntax} from './extraction/engine.ts';
import type {CorpusDocument,CorpusCandidate} from './corpus-contract.ts';
import {canAdoptCorpus,corpusClassLabels} from './corpus-contract.ts';

const key=(v:string)=>v.normalize('NFKC').toLowerCase().replace(/\s+/g,'');
export const categories={all:'全部线索',review:'优先复核',duplicate:'同源同句',parallel:'同一作品的其他版本',noise:'低价值命中',classify:'分类待核',hold:'否定或证据不足',outside:'方法、个案与关联',missing:'条件缺少原文关联'};
export function suggest(c:CorpusCandidate){
 const quote=c.evidence.map(e=>e.quote).join(' ');
 if(c.sourceStatementType==='method'||c.knowledgeClass==='association')return c.knowledgeClass;
 if(methodContext.test(quote)&&c.sourceStatementType==='analyst_hypothesis')return 'methodology';
 if(/we (?:assume|set)\b|assumed that|heuristic:|模型假设|假设为|设定为/i.test(quote))return 'model_assumption';
 if(/training data|time step|numerical error|performance metric|simulation results|parameter estimation|损失函数|学习率|模型精度|模型训练|计算步长/i.test(quote))return 'methodology';
 if(c.sourceStatementType==='reported_event')return 'event_observation';
 if(/^(?:除非|例外|unless |except when )/i.test(quote))return 'exception';
 if(/相关性|correlated with|correlation between/i.test(quote)&&!/(?:caus|导致|造成)/i.test(quote))return 'association';
 if(c.knowledgeClass==='mechanism'&&/\b(?:if|when|unless)\b|若|只有|除非|当.{1,80}时/i.test(quote))return 'conditional_rule';
 return c.knowledgeClass;
}
export function triage(documents:CorpusDocument[],sent=new Set<string>()){
 const seen=new Map<string,string>(),versions=new Map<string,Set<string>>();
 const work=(d:CorpusDocument)=>String(d.processing?.sourceWorkId||d.sourceHash||d.documentId);
 for(const d of documents){
  const w=work(d);
  if(!versions.has(w))versions.set(w,new Set());
  versions.get(w)!.add(d.documentId);
 }
 return documents.slice().sort((a,b)=>Number(!!b.processing?.aiReading)-Number(!!a.processing?.aiReading)||a.documentId.localeCompare(b.documentId)).flatMap(d=>d.knowledge.map(c=>{
  const origin=d.processing?.aiReading?'ai':'rules',tags:string[]=[];
  const id=d.documentId+'|'+c.id,quote=c.evidence[0]?.quote||'',w=work(d);
  const fingerprint=JSON.stringify([w,key(quote),key(c.cause),key(c.effect),c.polarity||'',c.conditions.map(x=>[x.kind,key(x.text)])]);
  const duplicate=seen.get(fingerprint);
  if(!duplicate)seen.set(fingerprint,id);
  const proposed=suggest(c);
  if(duplicate&&key(quote).length>=14)tags.push('duplicate');
  if(proposed!==c.knowledgeClass)tags.push('classify');
  if(origin==='rules'&&(layoutNoise.test(quote)||weakSyntax.test(quote)||/^(?:fig(?:ure)?\.?\s*\d|table\s*\d|\[\d+\]|references|参考文献|表\s*\d)|doi\.org|copyright|all rights reserved|et al\..{0,45}\b(?:19|20)\d\d[,.:]|(?:^|\s)https?:\/\//i.test(quote)||/results? from (?:fig|table|a survey)|(?:et al\.|fig\.)\s*\[?\d+|based on the framework|volume \d+|trigger disasters?\b|^abstract\b/i.test(quote)||key(quote).length<12||!c.cause.trim()||!c.effect.trim()))tags.push('noise');
  if(c.polarity&&c.polarity!=='肯定'||/尚无证据|未导致|没有导致|无证据|并非|\b(?:neither|no evidence|not caused|did not)\b/i.test(quote))tags.push('hold');
  if(!canAdoptCorpus(c))tags.push('outside');
  if(origin==='rules'&&versions.get(w)!.size>1)tags.push('parallel');
  if(!tags.length)tags.push('review');
  if(c.conditions.some(x=>x.evidenceIndex===undefined&&!c.evidence.some(e=>e.quote.includes(x.text))))tags.push('missing');
  return {documentId:d.documentId,documentTitle:d.title,candidateId:c.id,title:c.title,claim:c.claim.slice(0,500),knowledgeClass:c.knowledgeClass,
   proposed,origin,tags,duplicate,workId:w,submitted:sent.has(id),polarity:c.polarity||'待判断',suggestion:corpusClassLabels[proposed]};
 }));
}

