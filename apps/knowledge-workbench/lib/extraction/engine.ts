/** Evidence-first, bilingual RULE BASELINE. No model weights or empirical confidence. */
import {possibleColumnMix,chineseSummary,gloss,needsZh} from "../bilingual.ts";
export const ENGINE_VERSION="expert-extract/rules-0.4.0";
export const MAX_CANDIDATES=2000;
export const CONTRACT_VERSION="flood-expert-knowledge/v1";
export type MaterialKind="literature"|"event_report"|"news"|"expert_record"|"data_note";
export type KnowledgeClass="condition_check"|"quality_limit"|"exception"|"mechanism"|"conditional_rule"|"domain_principle"|"model_assumption"|"methodology"|"event_observation"|"association";
export type TextPage={id:string;label:string;text:string};
export type Material={documentId:string;title:string;kind:MaterialKind;authors?:string;year?:string;url?:string;doi?:string;zoteroKey?:string;sourceRecordId?:string;sourceSha256?:string;eventId?:string;pages:TextPage[]};
export type ExtractionInput={title:string;materials:Material[]};
export type Anchor={documentId:string;pageId:string;page:string;pageHash:string;quote:string;start:number;end:number;offsetBasis:"normalized-utf16"};
export type ExtractedCondition={zh?:string;logic?:Logic;group?:string;id:string;text:string;kind:"必要条件"|"适用条件"|"例外条件";evidence:Anchor};
export type PaperReview={version:string;key:string;english:string;route:string;reason:string;basis:string;boundary:string;related?:{id:string;title:string;action:string}[]};
export type Candidate={support?:Anchor[];paperReview?:PaperReview;counterEvidence?:Anchor;zh?:ReturnType<typeof chineseSummary>;context?:Anchor[];section?:string;attribution?:string;id:string;documentId:string;title:string;claim:string;cause:string;effect:string;relation:string;knowledgeClass:KnowledgeClass;polarity:"证据不足"|"肯定"|"否定或不成立";modality:"确定性表述"|"可能性表述";conditions:ExtractedCondition[];unknowns:string[];evidence:Anchor;matchedRule:string;priorityScore:number;status:"待审";eligibleForModelExport:false};
export type ExtractionRun={contract:typeof CONTRACT_VERSION;id:string;engine:string;createdAt:string;inputHash:string;input:ExtractionInput;candidates:Candidate[];warnings:string[];statistics:{documents:number;pages:number;sentences:number;candidates:number;eventObservations:number;potentialKnowledge:number};};
const kinds=["literature","event_report","news","expert_record","data_note"];
export const classLabels:Record<KnowledgeClass,string>={quality_limit:"方法与数据局限",condition_check:"适用条件核查",exception:"例外与反例",mechanism:"机制候选",conditional_rule:"条件关系",domain_principle:"领域原则",model_assumption:"模型假设",methodology:"方法知识",event_observation:"个案事实/示例",association:"关联线索"};
export function normalizeText(s:string){return s.normalize("NFKC").replace(/([A-Za-z])-\s+([a-z])/g,"$1$2").replace(/([\u4e00-\u9fff])\s+(?=[\u4e00-\u9fff])/g,"$1").replace(/\s+/g," ").trim();}
export async function sha256(text:string){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text)))).map(b=>b.toString(16).padStart(2,"0")).join("");}
export function validateInput(input:ExtractionInput){
 if(!input||!Array.isArray(input.materials)||!input.materials.length||input.materials.length>20)throw new Error("请选择1—20份材料");
 if(typeof input.title!=="string"||!input.title.trim()||input.title.length>300)throw new Error("请填写本次提炼名称（300字以内）");
 const ids=new Set<string>();let length=0,pages=0;
 for(const d of input.materials){if(!d||typeof d.documentId!=="string"||!d.documentId||d.documentId.length>150||ids.has(d.documentId)||typeof d.title!=="string"||!d.title.trim()||d.title.length>500||!kinds.includes(d.kind)||!Array.isArray(d.pages)||!d.pages.length)throw new Error("材料名称、类型、页码或独立编号无效");ids.add(d.documentId);const ps=new Set<string>();
  for(const p of d.pages){if(!p||typeof p.id!=="string"||!p.id||ps.has(p.id)||typeof p.label!=="string"||typeof p.text!=="string")throw new Error("页或段落编号必须唯一，文本须为字符串");ps.add(p.id);length+=p.text.length;pages++;}
  for(const f of [d.url,d.doi,d.authors,d.year,d.zoteroKey,d.sourceSha256,d.sourceRecordId,d.eventId])if(f!==undefined&&(typeof f!=="string"||f.length>2000))throw new Error("来源元信息过长或格式不正确");
 }
 if(length>600000||pages>500)throw new Error("单次最多60万字符、500页，请按章节分批");
 if(length===0)throw new Error("尚未载入正文。请选择有附件的来源并连接 Zotero storage 或工作目录，也可读取本地文件或粘贴原文。");
 if(length<10)throw new Error("可提炼文字不足10个字符；若是纯图片扫描 PDF，需先做 OCR 转成可复制文字");
}
export async function normalizedPages(input:ExtractionInput){return Promise.all(input.materials.flatMap(d=>d.pages.map(async p=>({documentId:d.documentId,id:p.id,label:p.label,text:normalizeText(p.text),hash:await sha256(normalizeText(p.text))}))));}
export async function inputDigest(input:ExtractionInput){return sha256(JSON.stringify(input));}
type Pattern={id:string;re:RegExp;relation:string;reverse?:boolean;necessary?:boolean;association?:boolean};
const patterns:Pattern[]=[
 {id:"en-negative-cause",re:/\b(?:does?\s+not|did\s+not|cannot|can\s+not|may\s+not)\s+(?:cause|lead\s+to|result\s+in|trigger)\b/i,relation:"触发"},
 {id:"zh-negative-cause",re:/(?:并未|不会|不能|未能|并不|不一定|未必)(?:直接)?(?:导致|引发|造成|触发)/,relation:"触发"},
 {id:"zh-amplification",re:/(?:加剧|放大|加重|增强)/,relation:"放大"},
 {id:"zh-cause",re:/(?:导致|引发|造成|诱发|触发|使得)/,relation:"触发"},
 {id:"en-passive-cause",re:/\b(?:caused|triggered|induced)\s+by\b|\bresults?\s+from\b|\bdue\s+to\b/i,relation:"触发",reverse:true},
 {id:"en-cause",re:/\b(?:causes?|caused|causing|leads?\s+to|led\s+to|results?\s+in|resulted\s+in|triggers?|triggered)\b/i,relation:"触发"},
 {id:"en-dependency",re:/\b(?:depends?\s+on|dependent\s+on|rel(?:y|ies)\s+on|requires?)\b/i,relation:"功能依赖",reverse:true},
 {id:"zh-dependency",re:/(?:依赖于?|取决于|需要)/,relation:"功能依赖",reverse:true},
 {id:"en-necessity",re:/\bmust\s+be\b/i,relation:"功能依赖",reverse:true,necessary:true},
 {id:"zh-necessity",re:/(?:必须|只有|才能)/,relation:"功能依赖",reverse:true,necessary:true},
 {id:"en-prevention",re:/\b(?:prevents?|prevented|mitigates?|reduces?)\b/i,relation:"阻断"},
 {id:"zh-prevention",re:/(?:阻止|阻断|防止|避免|减轻)/,relation:"阻断"},
 {id:"en-amplification",re:/\b(?:amplif(?:y|ies|ied)|exacerbat(?:e|es|ed))\b/i,relation:"放大"},
 {id:"zh-association",re:/(?:同时发生|相邻|空间相关|相关性)/,relation:"空间关联",association:true},
 {id:"en-association",re:/\b(?:correlat(?:ed|ion)|co-occur|nearby)\b/i,relation:"空间关联",association:true},
];
function classify(d:Material,text:string,pattern:Pattern):KnowledgeClass{
 // A report can contain engineering assessments as well as event facts. Classify
 // the statement, not just the container. Counterfactuals remain assumptions.
 if(/we (?:assume|set)|模型假设|设定为|阈值设为|建模假设|假如|假设/i.test(text))return "model_assumption";
 if(/heuristic\s*:|we (?:assume|set)|we therefore use|generally set|dependence heuristics rely|structural damage.*50%|模型假设|设定为|阈值设为|建模假设/i.test(text))return "model_assumption";
 if(/\b(?:LLM|RAG|PEUK|Brier|MLE|Dirichlet|prompts?|triplets?|narratives?|knowledge graph|Bayesian network|precision|recall|language model|embedding|retrieval|questionnaire|parameter learning|conditional probabilit(?:y|ies)|prior probabilit(?:y|ies)|fuzzy set|parent nodes?|baseline scenario|posterior probability|we analy[sz]e|performance was measured)\b|大语言模型|贝叶斯|知识图谱|精确率|提示工程|参数学习|语义检索|专家问卷|条件概率|先验概率/i.test(text))return "methodology";
 if(pattern.association)return "association";
 if(/for instance|for example|例如|本案例|本次|这次|五龙口|郑州|[“”"']?7[·.\-/]20|\b(?:in|on)\s+(?:19|20)\d{2}\b/i.test(text))return "event_observation";
 if(/\b(?:if|when|unless|provided that|in the absence|without)\b|如果|若|仅当|当.{1,100}时|在.{1,100}条件下|除非|只有/i.test(text))return "conditional_rule";
 if(d.kind==="news"||d.kind==="event_report")return "event_observation";
 if(pattern.necessary)return "domain_principle";
 return "mechanism";
}
type Logic='且'|'或'|'待核';
type Sentence={text:string;anchor:Anchor;section:string;index:number};
const ends=/[。.!?！？;；\s]+$/;
const clean=(v:string)=>v.replace(ends,'').replace(/^[,:\s]+|[,\s]+$/g,'');
const refHeading=/^\s*(?:\d+\.?\s*)?(?:references|bibliography|参考文献)\s*[:：]?\s*$/im;
const sectionHeading=/^(?:\d+(?:\.\d+)*\.?\s*)?(methods?|methodology|materials and methods|results?|discussion|conclusions?|model assumptions?|assumptions?|方法|研究方法|研究结果|结果|讨论|结论|模型假设|附录|appendix)\s*[:：]?$/i;
function documentSentences(pages:Awaited<ReturnType<typeof normalizedPages>>,d:Material){
 const all:Sentence[]=[];let section='',references=false,idx=0;
 const segmenter=new Intl.Segmenter('zh',{granularity:'sentence'});
 for(const p of pages.filter(x=>x.documentId===d.documentId)){
  // Locate section boundaries before normalization removes PDF line breaks.
  const original=d.pages.find(x=>x.id===p.id)!.text;
  const markers:{at:number;name:string}[]=[];
  let cursor=0;
  for(const raw of original.split(/\r?\n/)){
   const line=normalizeText(raw);if(!line)continue;
   const start=p.text.indexOf(line.slice(0,25),cursor);
   if(start<0)continue;
   cursor=start+Math.min(25,line.length);
   if(sectionHeading.test(line)||refHeading.test(line))markers.push({at:start,name:line});
  }
  const boundaries=[{at:0,name:''},...markers,{at:p.text.length,name:''}];
  for(let j=0;j<boundaries.length-1;j++){
   const {at,name}=boundaries[j];
   if(name){section=name;references=refHeading.test(name);idx++}
   if(references)continue;
   const offset=at+name.length;
   for(const part of segmenter.segment(p.text.slice(offset,boundaries[j+1].at))){
    const text=part.segment.trim();idx++;
    if(text.length<3||text.length>1200||/^(?:References|Bibliography|参考文献|\[\d+\]|Fig\.?\s*\d|Table\s*\d|[图表]\s*\d)/i.test(text))continue;
    const start=offset+part.index+part.segment.indexOf(text);
    all.push({text,section,index:idx,anchor:{documentId:d.documentId,pageId:p.id,page:p.label,pageHash:p.hash,quote:text,start,end:start+text.length,offsetBasis:'normalized-utf16'}});
   }
  }
  if(!p.text)idx++;
 }
 return all;
}
export const layoutNoise=/\b(?:show abstract|citation excerpt|view pdf|download full|open access article|graphical abstract|all rights reserved|copyright|related articles|predefined categories|relation types|examples? of extracted (?:triples?|relations?)|table of contents)\b|•\s*(?:volume|article)|https?:\/\/|(?:because of.{0,50}){2}|[⟶→]\s*(?:causes?|prevents?)\s*[⟶→]|^[([]\d+[)\]]\s*(?:consequence|hazard|impact)\b/i;
export const methodContext=/\b(?:pagerank|centrality|parent vertices|random walk|graph.reasoning|time step|numerical errors?|end.to.end latency|approximate matching|training data|computational cost|loss function|simulation model|knowledge graphs?|parameter estimation|model performance|model accuracy|modeling of|modelling of|network model|rule sets?|language models?|machine learning|classification algorithms?|content analysis|probability models?|calculation method|data extraction|sample size|node degrees?|out.degree|execution time|we (?:propose|proposed|developed|apply|train|use|employ|extract|classify))\b|算法性能|计算步长|模型精度|数值误差|损失函数|学习率|模型训练|提取算法|预测精度/i;
// Lexical matches can be a noun ("cause of") or a list item, not a predicate.
export const weakSyntax=/(?:\b(?:causes?|triggers?|increase|delay|reduction)\s+of\b|\b(?:increase|delay)\s+in\b|\b(?:the|a|an|root|main|primary|proximate|common|major|direct|possible|potential|underlying|single|leading)\s+(?:causes?|triggers?|delay|increase)\b|[-‐‑](?:causes?|triggers?)\b|\b(?:causes?|triggers?)[-‐‑]|\bresults? from (?:the )?(?:fig|table|experiments?|our (?:model|study))\b)/i;
const unresolvedSubject=/^(?:this|these|those|that|they|she|he|it|we|such|its|which|who|there|their|that in turn|这些|它们|这也|其|该|这一现象)$/i;
const exception=/^(?:但(?:是)?(?:如果|若)|除非|例外(?:情况)?(?:是|为|包括)|反例(?:是|为)|(?:however,\s*)?unless\b|except (?:when|if)\b|an exception is\b)/i;
const followCondition=/^(?:this (?:effect|relationship|mechanism|process|failure|disruption) (?:occurs|applies|holds)|this (?:occurs|applies|holds)) (only if|only when|when|if|provided that) (.+)|^(?:这一|这种|该)(?:机制|关系|现象|过程|结论)(只在|仅在|在|仅当)(.{2,180}?)(?:时|条件下)(?:适用|成立|发生|有效|才成立|才发生)[。.!]?$/i;
const followException=/^(?:但(?:是)?|然而|不过|however[,\s]).{1,150}(?:避免这种|避免该|例外|并非如此|不适用|prevent this|avoid this|does not apply)/i;
const priorReference=/^(?:这(?:一变化|一过程|一现象|种情况|种变化)?(?:又|进而|进一步)?(?=导致|引发|造成|加剧|使得)|因此,?|从而|进而|由此|this(?: in turn)?(?= (?:caused|led to|leads to|results? in|triggered|may|could|can|causes?))|as a result,|consequently,)/i;
const uncertain=/证据不足|尚不能确定|未证明|并不意味着|没有发现|未能证明|\b(?:lack of evidence|not proven|no evidence|not established|cannot be attributed|not enough evidence)\b|尚无证据|缺乏证据|没有证据|无充分证据|不能证明|无法(?:证实|确认|证明|判断|确定)|未能证实|尚未证实|不能排除|不一定|未必|是否|不明确|未发现.{0,45}证据|\b(?:no (?:direct |clear |convincing )?evidence|insufficient evidence|unclear|unknown whether|cannot (?:confirm|establish|rule out)|not necessarily|may not|might not|whether)\b/i;
const negative=/\b(?:no|none|nor|failed to|hasn’t|didn’t|doesn’t|does not|do not|isn’t|wasn’t)\b|(?:没有|未|并未|不|绝非|并非|不会|不能)(?:直接|显著|必然|间接|进一步)?(?:引致|使|导致|致使|说明|代表|意味着)|(?:并未|未能|没有|未曾|并不|不能|不会|不曾|并非|未|不)(?:直接|间接|显著|必然)?(?:造成|引起|导致|引发|加剧|触发|依赖|需要|由|取决于|使得|诱发|阻止|避免|加重|放大)|不等于|并非由|\b(?:not|never|neither|cannot|didn't|doesn't|wasn't|weren't)\b/i;
const weak=/可能会|\b(?:would|suggests?|appears?|probable)\b|\b(?:may|might|could|can|possible|potential|possibly|likely)\b|可能|或许|可以|易于|倾向|有可能|或将/i;
const splitLogic=/以及|并且|或者|且|或是|或(?!许|将)|\s+(?:and|or)\s+/i;
function addCondition(out:ExtractedCondition[],value:string,kind:ExtractedCondition['kind'],a:Anchor,split=true){
 const clause=clean(value);
 const hasOr=/或(?!许|将)|\bor\b/i.test(clause),hasAnd=/且|以及|\band\b/i.test(clause);
 const logic:Logic=hasOr&&hasAnd?'待核':hasOr?'或':'且';
 const parts=split&&!/[()]/.test(clause)&&logic!=='待核'?clause.split(splitLogic).map(clean):[clause];
 const items=parts.some(x=>x.length<2)||parts.length>12?[clause]:parts;
 let cursor=0;
 const group='g'+out.length;
 for(const text of items){
  if(!text||!a.quote.includes(text))continue;
  const at=a.quote.indexOf(text,cursor);if(at<0)continue;cursor=at+text.length;
  const start=a.start+at;
  out.push({id:'c'+out.length,text,zh:needsZh(text)?gloss(text)||undefined:undefined,kind,group,logic,evidence:{...a,quote:text,start,end:start+text.length}});
 }
}
type Pair={cause:string;effect:string;pattern:Pattern};
const special:Pattern[]=[
 {id:'zh-passive',re:/由(?:于)?(.{2,180}?)(?:所)?(?:引起|引发|造成|导致|触发)$/,reverse:true,relation:'触发'},
 {id:'en-delay',re:/\b(?:delays?|delayed|disrupts?|disrupted|impedes?|impeded)\b/i,relation:'阻断'},
 {id:'zh-delay',re:/延误|延缓|妨碍|影响了|中断了/,relation:'阻断'},
 {id:'en-amplification-more',re:/\b(?:increases?|increased|worsen(?:s|ed)?)\b/i,relation:'放大'},
 {id:'zh-exclusion',re:/不等于|不代表|不能说明/,relation:'排除原则',necessary:true},
 {id:'en-access-block',re:/\b(?:does|do|did) not allow (?:one |them |vehicles |people )?to\b/i,relation:'阻断'},
 {id:'zh-trigger',re:/引起|使其|致使|引致/,relation:'触发'}
];
const conditional:Pattern={id:'if-then',re:/^$/,relation:'条件关联'};
function parsePair(v:string,prior:string,conditions:ExtractedCondition[]):Pair|undefined{
 const passive=v.match(special[0].re);
 if(passive&&passive.index)return {cause:clean(passive[1]),effect:clean(v.slice(0,passive.index).replace(/并非$|不是$/,'')),pattern:special[0]};
 const candidates=[...patterns,...special.slice(1)].map(pattern=>({pattern,m:pattern.re.exec(v)}))
 .filter(({pattern,m})=>m&&!(pattern.id==='en-passive-cause'&&/\b(?:collect|collected|questionnaire|survey|obtain|obtained)\b[^.;]{0,70}\bresults?\s+from\b/i.test(v)))
 .sort((x,y)=>x.m!.index-y.m!.index);
 const match=candidates[0];
 if(!match){
  const cond=conditions.filter(c=>c.kind!=='例外条件');
  if(cond.length&&v.length>1&&/(?:会|将|无法|停止|失效|发生|中断|可能|积水|进水|失去|受阻|增加|减小|破坏|淹没|关闭|延误|停运|断电|fails?|stops?|disrupt|cannot|will|would|may|could|flooded|inundated|shutdown|shut down)/i.test(v))return {pattern:conditional,cause:cond.map(c=>c.text).join(cond[0].logic==='或'?' 或 ':' 且 '),effect:clean(v.replace(/^(?:则|那么|才能|才可|then\s+)/i,''))};
  return;
 }
 const {pattern,m}=match;
 const left=clean(v.slice(0,m!.index).trim().replace(/^(?:研究表明|结果显示|现场调查显示|调查发现|假设|模型假设|we assume that |results show that )[,]?\s*/i,'')
  .replace(/(?:并未|没有|未|并不|不|不会|不能|可能|或许|可以|会|将|直接|进一步|从而|进而|又|可)+$/,'')
  .replace(/(?:\s+(?:was|were|is|are|not|did|does|do|might|may|will|can|could|directly|also|has|been))+$/i,''))||prior;
 const right=clean(v.slice(m!.index+m![0].length).split(/,\s*(?:不符合|属于|但未|并违反|违反|however\b)/i)[0]);
 if(!left||!right||/(?:^|\s)(?:in order to|to)$|(?:为了?|以便)$/i.test(left))return;
 return {pattern,cause:pattern.reverse?right:left,effect:pattern.reverse?left:right};
}
function clauses(text:string){
 // Split chained predicates, never the comma separating a premise from its outcome.
 const pieces=clean(text).split(/[;；]|,\s*(?=(?:从而|进而|由此|这又|thereby |which (?:in turn )?)?[^,;]{0,90}(?:导致|造成|引发|触发|加剧|引起|caus(?:es?|ed|ing)\b|led to|leads? to|triggered))/i);
 const out:string[]=[];
 for(const v of pieces){
  const last=out.at(-1);
  if(last&&(/^(?:当|若|如果|仅当|只有|只要|在|除非|if |when |unless |provided |only if )/i.test(last)&&!last.includes(',')||uncertain.test(last)))out[out.length-1]+=','+v;
  else out.push(v);
 }
 return out;
}
function readConditions(value:string,a:Anchor,conditions:ExtractedCondition[]){
 let v=clean(value).replace(/^(?:(?:the )?results (?:show|indicate|suggest) that |研究结果表明,?|研究发现,?)/i,'');
 const scenario=v.match(/^((?:for|under|in) (?:the )?(?:extreme |flood |high.water |low.water )?scenarios?(?:\s*\([^)]*\))?),\s*(.+)$/i);
 if(scenario){addCondition(conditions,scenario[1],'适用条件',a,false);v=scenario[2]}
 const suffix=v.match(/(?:,?\s*)(除非|但如果|但若|但在.{1,50}时|unless\b|except when\b)(.+)$/i);
 if(suffix&&suffix.index){addCondition(conditions,suffix[1]+suffix[2],'例外条件',a,false);v=clean(v.slice(0,suffix.index))}
 const prefix=v.match(/^(如果|若|仅当|只有|只要|除非|当|在|only if |if |when |provided that |unless )([^,;]{1,300}?),\s*(.+)$/i);
 if(prefix&&(!['当','在'].includes(prefix[1])||/时|条件下|情况下|情景下/.test(prefix[2]))){
  const kind=/只有|仅当|only if/i.test(prefix[1])?'必要条件':exception.test(prefix[1])?'例外条件':'适用条件';
  const val=prefix[2].replace(/(?:时|条件下|情况下)$/,'');
  addCondition(conditions,val,kind,a);
  v=prefix[3].replace(/^(?:则|那么|才能|才可|then )/i,'');
 }else{
  const tail=v.match(/\s+(only if|if|when|provided that)\s+(.+)$/i);
  if(tail){addCondition(conditions,tail[2],tail[1].toLowerCase()==='only if'?'必要条件':'适用条件',a);v=v.slice(0,tail.index)}
 }
 return v;
}
export async function extractKnowledge(input:ExtractionInput):Promise<ExtractionRun>{
 validateInput(input);
 const pages=await normalizedPages(input),inputHash=await inputDigest(input),candidates:Candidate[]=[],seen=new Set<string>();
 let count=0;
 for(const doc of input.materials){
  const sentences=documentSentences(pages,doc);count+=sentences.length;
  let previousEffect='';
  for(let i=0;i<sentences.length;i++){
   const {text,anchor,section,index}=sentences[i];
   const previous=sentences[i-1]?.index===index-1?sentences[i-1]:undefined;
   const next=sentences[i+1]?.index===index+1?sentences[i+1]:undefined;
   const antecedent=previousEffect;previousEffect='';
   if(layoutNoise.test(text)||/^(?:调查组|工作组).{0,40}(?:对造成|对导致)|(?:causes?\s*[/、]\s*(?:and\s+)?effects?|causes?\s+and\s+consequences?)|^(?:根据|依据).{0,60}(?:条例|规定|法第)|第[一二三四五六七八九十\d]+条.{0,60}(?:应当|必须|不得|造成)/i.test(text))continue;
   if(followCondition.test(text)&&previous)continue;
   const segments=clauses(text);
   let inherited:ExtractedCondition[]=[];
   let previousPolarity="";
   for(const [n,part] of segments.entries()){
    const conditions:ExtractedCondition[]=[],context:Anchor[]=[];
    let v=readConditions(part,anchor,conditions);
    const refer=priorReference.test(v)||/^(?:which |thereby |从而|进而)/i.test(v);
    const implicit=refer&&n===0;
    if(implicit&&previous)context.push(previous.anchor);
    const following=next&&segments.length===1?next.text.match(followCondition):null;
    if(following&&next){
     addCondition(conditions,following[2]||following[4],/only|仅|只在/i.test(following[1]||following[3])?"必要条件":"适用条件",next.anchor);
     context.push(next.anchor);
    }
    if(refer&&n>0&&!conditions.length&&inherited.length)conditions.push(...structuredClone(inherited));
    const prior=refer?(n?previousEffect:previous?antecedent||clean(previous.text):''):'';
    if(refer)v=v.replace(priorReference,'').replace(/^(?:which (?:in turn )?|thereby |从而|进而)/i,'').trim();
    if(next&&segments.length===1&&(exception.test(next.text)||followException.test(next.text))){
     addCondition(conditions,next.text,'例外条件',next.anchor,false);context.push(next.anchor);
    }
    inherited=conditions.filter(c=>c.kind!=='例外条件');
    let standalone=exception.test(part)||followException.test(part);
    let pair=parsePair(v,prior,conditions);
    if(!pair&&refer&&prior&&v.length>1&&!/^(?:can|may|could|will) be /i.test(v))pair={cause:prior,effect:clean(v),pattern:{id:'discourse',re:/^$/,relation:'触发'}};
    if(pair&&implicit&&!prior)continue;
    const isAssumption=/^(?:we assume |it is assumed|假设|模型假设|设定为)/i.test(v);
    if(!pair&&conditions.some(x=>x.kind==='例外条件'&&x.evidence.pageId===anchor.pageId&&x.evidence.start>=anchor.start&&x.evidence.end<=anchor.end)&&!/creative commons|licen[cs]e|credit line|permission|identify the individual/i.test(text))standalone=true;
    if(!pair&&!standalone&&!isAssumption)continue;
    if(standalone&&!conditions.length)addCondition(conditions,part,'例外条件',anchor,false);
    const {cause,effect,pattern}=pair||{cause:'',effect:'',pattern:{...conditional,id:'statement',relation:'限定'}};
    const fragment=!!pair&&(weakSyntax.test(v)||unresolvedSubject.test(cause)||unresolvedSubject.test(effect)||/(?:\band|\bor|\bthat|\bof|\bthe|\ba|\bto|[-:“])$/i.test(cause)||/^(?:and |or |of |to |in |factor\b|,|”)/i.test(effect)||/^(?:and|or|the|our|an|a|t|s)$/i.test(cause));
    const insufficient=fragment||possibleColumnMix(text)||uncertain.test(v)||refer&&n>0&&previousPolarity!=='肯定'||implicit&&!!previous&&(layoutNoise.test(previous.text)||methodContext.test(previous.text)||!antecedent&&/^(?:this|it|these|这|其)/i.test(previous.text))||/^(?:what|why|how|can |could |would )[^.]*\?$/i.test(part)||/[?？]$/.test(text)||implicit&&(!previous||!prior||negative.test(previous.text)||uncertain.test(previous.text))||conditions.some(x=>x.logic==='待核');
    const polarity=insufficient?'证据不足':(negative.test(v)&&pattern.id!=='en-access-block')||/negative/.test(pattern.id)?'否定或不成立':'肯定';
    previousPolarity=polarity;
    const modality=weak.test(v)||implicit&&!!previous&&weak.test(previous.text)?'可能性表述':'确定性表述';
    let knowledgeClass=classify(doc,part,pattern);
    if(methodContext.test(text)||/simulation results|algorithm|sensitivity analysis/i.test(v)||doc.kind==='data_note')knowledgeClass='methodology';
    else if(isAssumption||/assumptions|假设/i.test(section))knowledgeClass='model_assumption';
    else if(standalone&&doc.kind==='literature')knowledgeClass='exception';
    else if(pattern.id==='zh-exclusion')knowledgeClass='domain_principle';
    else if(doc.kind==='event_report'||doc.kind==='news'||classify(doc,text,pattern)==='event_observation')knowledgeClass='event_observation';
    else if(conditions.length&&knowledgeClass==='mechanism')knowledgeClass='conditional_rule';
    previousEffect=polarity==='肯定'&&pair?effect:'';
    const key=JSON.stringify([doc.documentId,section,part,cause,effect,knowledgeClass,conditions.map(c=>c.text),context.map(x=>x.quote)]);
    if(seen.has(key))continue;seen.add(key);
    const unknowns=['核对研究对象、地区与尺度是否适用'];
    if(!conditions.some(x=>x.kind!=='例外条件'))unknowns.push('未识别明确前提，需回读原文');
    if(!conditions.some(x=>x.kind==='例外条件'))unknowns.push('未检出例外，不代表不存在');
    if(possibleColumnMix(text))unknowns.push('疑似双栏文字交错，请核对版面与原句');
    if(fragment)unknowns.push('可能是名词、断句或未解析的指代，不能作为完整因果关系送审');
    if(refer)unknowns.push('指代衔接为规则推断，需核对上文对象与时序');
    if(following)unknowns.push('后句限定了适用范围，需确认指向本条关系');
    if(polarity!=='肯定')unknowns.push('不能用作正向关系');
    if(knowledgeClass==='model_assumption')unknowns.push('作者设定，不能视为普遍规律');
    const summary=pair?cause.slice(0,32)+' → '+effect.slice(0,32):v.slice(0,70);
    candidates.push({id:(await sha256(key)).slice(0,24),documentId:doc.documentId,title:classLabels[knowledgeClass]+' · '+summary,
     claim:part,cause,effect,relation:pattern.relation,knowledgeClass,polarity,modality,conditions,unknowns,evidence:anchor,
     context,section,attribution:refer||following?'规则推断':knowledgeClass==='model_assumption'?'作者假设':doc.kind==='literature'&&/^(?:we (?:conclude|found|find) that|our (?:results|findings) (?:show|indicate) that|本研究(?:发现|表明)|研究结果表明)/i.test(part)?'作者结论':'原文表述',matchedRule:pattern.id,
     priorityScore:Math.max(0,45+(conditions.length?18:0)+(polarity==='肯定'?15:0)-(pattern.association||knowledgeClass==='methodology'?30:0)),
     status:'待审',eligibleForModelExport:false});
    const added=candidates.at(-1)!;added.zh=chineseSummary(added);
    if(candidates.length>MAX_CANDIDATES)throw Error('候选超过保存上限，请按章节分批，未保存部分结果');
   }
  }
 }

 // Search across all submitted pages of each work, including distant sections.
 // Opposing statements can have different scopes. Flag both without merging them.
 const directions=new Map<string,Candidate[]>();
 for(const c of candidates){
  if(!c.cause||!c.effect||!["mechanism","conditional_rule","exception"].includes(c.knowledgeClass))continue;
  const key=JSON.stringify([c.documentId,c.cause.toLowerCase(),c.effect.toLowerCase(),c.relation]);
  const group=directions.get(key)||[];group.push(c);directions.set(key,group);
 }
 for(const group of directions.values()){
  const positive=group.find(c=>c.polarity==="肯定"),negative=group.find(c=>c.polarity==="否定或不成立");
  if(!positive||!negative)continue;
  for(const c of group){
   const other=c.polarity==="肯定"?negative:positive;
   c.counterEvidence=other.evidence;
   c.unknowns.push("同文另有相反表述，需核对情景、尺度和条件差异，不能直接作为正向规则。");
  }
 }
 const ordered=candidates.sort((a,b)=>b.priorityScore-a.priorityScore||a.id.localeCompare(b.id));
 return {contract:CONTRACT_VERSION,id:crypto.randomUUID(),engine:ENGINE_VERSION,createdAt:new Date().toISOString(),inputHash,input,candidates:ordered,warnings:["规则基线只发现显式表达，不能理解所有隐含机制；排序分不是正确概率。","所有产出均待审，不构成专家共识或已验证的跨事件规则。","方法、个案、模型假设与可迁移机制分别保留；无候选不代表已理解全文。"],statistics:{documents:input.materials.length,pages:pages.length,sentences:count,candidates:ordered.length,eventObservations:ordered.filter(c=>c.knowledgeClass==="event_observation").length,potentialKnowledge:ordered.filter(c=>["mechanism","conditional_rule","domain_principle","model_assumption"].includes(c.knowledgeClass)).length}};
}
function matches(anchor:Anchor,pages:Awaited<ReturnType<typeof normalizedPages>>){
 const p=pages.find(x=>x.documentId===anchor.documentId&&x.id===anchor.pageId);
 return !!p&&p.hash===anchor.pageHash&&p.label===anchor.page&&anchor.offsetBasis==="normalized-utf16"&&Number.isInteger(anchor.start)&&Number.isInteger(anchor.end)&&anchor.start>=0&&anchor.end>anchor.start&&anchor.end<=p.text.length&&p.text.slice(anchor.start,anchor.end)===anchor.quote;
}
export async function verifyAnchor(anchor:Anchor,input:ExtractionInput){return matches(anchor,await normalizedPages(input))}
export async function validateRun(run:ExtractionRun){
 validateInput(run?.input);
 if(run.contract!==CONTRACT_VERSION||typeof run.id!=="string"||run.id.length>100||typeof run.createdAt!=="string"||typeof run.engine!=="string"||run.inputHash!==await inputDigest(run.input)||!Array.isArray(run.candidates)||run.candidates.length>MAX_CANDIDATES)throw new Error("提炼运行结构或输入摘要无效");
 const ids=new Set<string>(),pages=await normalizedPages(run.input);
 for(const c of run.candidates){
  const valid=(a:Anchor)=>a&&a.documentId===c.documentId&&matches(a,pages);
  if(!c||typeof c.id!=='string'||ids.has(c.id)||!Object.hasOwn(classLabels,c.knowledgeClass)||c.status!=='待审'||c.eligibleForModelExport!==false||!Array.isArray(c.conditions)||!Array.isArray(c.unknowns)||!valid(c.evidence)||c.counterEvidence&&!valid(c.counterEvidence)||!(c.context||[]).every(valid)||c.support&&(!Array.isArray(c.support)||!c.support.every(a=>matches(a,pages)&&!!run.input.materials.find(m=>m.documentId===a.documentId)?.sourceRecordId)))throw Error('候选或证据锚点无效');
  ids.add(c.id);
  for(const x of c.conditions)if(!['必要条件','适用条件','例外条件'].includes(x.kind)||!valid(x.evidence)||!x.text?.trim()||!x.evidence.quote.includes(x.text))throw Error('条件证据无效');
 }
 return true;
}
export function canAdopt(c:Candidate){
 if(c.paperReview && (!["机制","例外"].includes(c.paperReview.route)||c.paperReview.related?.some(x=>x.action==="同源重复"||x.action==="合并证据")))return false;
 if(c.knowledgeClass==='exception'||c.knowledgeClass==='domain_principle'||c.knowledgeClass==='model_assumption')return c.polarity==='肯定'||c.knowledgeClass==='exception'&&c.polarity==='否定或不成立'||c.matchedRule==='zh-exclusion';
 return ['mechanism','conditional_rule'].includes(c.knowledgeClass)&&c.polarity==='肯定'&&!!c.cause&&!!c.effect;
}
export function toKnowledgeDraft(run:ExtractionRun,c:Candidate,sourceId:string){
 if(!canAdopt(c))throw Error('该候选不能作为正向知识送审');
 const doc=run.input.materials.find(d=>d.documentId===c.documentId)!;
 const anchors=[c.evidence,...(c.context||[]),...(c.counterEvidence?[c.counterEvidence]:[])];
 for(const x of c.conditions)if(!anchors.some(a=>a.pageId===x.evidence.pageId&&a.start<=x.evidence.start&&a.end>=x.evidence.end))anchors.push(x.evidence);
 const evidence=[...anchors,...(c.support||[])].map((a,i)=>({id:'ev-'+c.id+'-'+i,sourceId:a.documentId===c.documentId?sourceId:run.input.materials.find(m=>m.documentId===a.documentId)!.sourceRecordId!,quote:a.quote,page:a.page,anchor:a,stance:'待判断'}));
 const conditions=c.conditions.map(x=>{
  const linked=evidence.find(e=>e.anchor.documentId===c.documentId&&e.anchor.pageId===x.evidence.pageId&&e.anchor.start<=x.evidence.start&&e.anchor.end>=x.evidence.end);
  if(!linked)throw Error('条件缺少对应原句');
  return {...x,evidenceId:linked.id,origin:'原文摘录'};
 });
 const zh=chineseSummary(c);
 return {title:zh.title||c.title,claim:zh.partial?c.claim:zh.claim,cause:gloss(c.cause)||c.cause,effect:gloss(c.effect)||c.effect,
 englishClaim:c.paperReview?.english||(needsZh(c.claim)?c.claim:""),englishCause:needsZh(c.cause)?c.cause:"",englishEffect:needsZh(c.effect)?c.effect:"",
 relation:c.relation,topics:classLabels[c.knowledgeClass],
 scope:(c.paperReview?.boundary||"适用边界待复核。")+" 来源材料 "+doc.title,conditions,evidence,attribution:c.attribution||'待核实',
 polarity:c.polarity,progress:'待复核',review:'文献提取',status:'草稿',knowledgeStage:'candidate',reviewer:'',reviewDate:'',reviewNote:'',
 knowledgeClass:c.knowledgeClass,extraction:{...(c.paperReview?{paperReview:c.paperReview}:{}),sourceFields:{title:c.title,claim:c.claim,cause:c.cause,effect:c.effect},translation:needsZh(c.claim)?(zh.partial?'待译核':'术语规则转述'):'原始中文或模型表述',runId:run.id,documentId:c.documentId,sourceHash:doc.sourceSha256,candidateId:c.id,engine:run.engine,inputHash:run.inputHash,anchor:c.evidence,counterEvidence:c.counterEvidence,context:c.context,section:c.section,matchedRule:c.matchedRule,unknowns:c.unknowns,modality:c.modality,polarity:c.polarity,attribution:c.attribution},demo:false};
}
