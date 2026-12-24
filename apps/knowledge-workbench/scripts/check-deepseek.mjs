import assert from 'node:assert/strict';
import {canAdopt,toKnowledgeDraft,validateRun,verifyAnchor} from '../lib/extraction/engine.ts';
import {extractLegacy as extractWithDeepSeek,isDeepSeekEngine} from '../lib/extraction/deepseek.ts';

assert.equal(isDeepSeekEngine('deepseek'),true);
assert.equal(isDeepSeekEngine('deepseek/deepseek-chat'),true);
assert.equal(isDeepSeekEngine('expert-extract/rules-0.3.0'),false);

const prevKey=process.env.DEEPSEEK_API_KEY;
delete process.env.DEEPSEEK_API_KEY;
const input={
 title:'DeepSeek Harness Functional Test',
 materials:[
  {
   documentId:'doc-lit-1',
   title:'Flood Pump Failure Study',
   kind:'literature',
   pages:[{id:'p1',label:'PDF第1页',text:'当水位超过挡墙顶部时，漫流可能导致泵房进水。若备用电源失效，泵站停止运行。'}],
  },
  {
   documentId:'doc-news-1',
   title:'News Report',
   kind:'news',
   pages:[{id:'p1',label:'新闻第1段',text:'昨日暴雨导致某路段积水。'}],
  },
 ],
};

await assert.rejects(()=>extractWithDeepSeek(input),/DEEPSEEK_API_KEY/);

const mockFetch=async(_url,init)=>{
 const body=JSON.parse(init.body);
 const userPayload=JSON.parse(body.messages[1].content);
 const docId=userPayload.material.documentId;
 if(docId==='doc-lit-1'){
  return new Response(JSON.stringify({
   choices:[{message:{content:JSON.stringify({
    candidates:[
     {
      documentId:'doc-lit-1',
      pageId:'p1',
      section:'Results',
      title:'漫流导致泵房进水',
      claim:'当水位超过挡墙顶部时，漫流可能导致泵房进水',
      cause:'漫流',
      effect:'泵房进水',
      relation:'触发',
      knowledgeClass:'conditional_rule',
      polarity:'肯定',
      modality:'可能性表述',
      quote:'当水位超过挡墙顶部时，漫流可能导致泵房进水。',
      conditions:[{kind:'适用条件',logic:'且',text:'水位超过挡墙顶部',quote:'当水位超过挡墙顶部时'}],
      unknowns:['需核实具体挡墙高程与研究区尺度'],
     },
     {
      documentId:'doc-lit-1',
      pageId:'p1',
      title:'虚构候选应被过滤',
      claim:'虚构机制',
      cause:'A',
      effect:'B',
      relation:'触发',
      knowledgeClass:'mechanism',
      polarity:'肯定',
      modality:'确定性表述',
      quote:'原文中根本不存在的句子。',
      conditions:[],
      unknowns:[],
     },
    ],
   })}}],
  }),{status:200,headers:{'Content-Type':'application/json'}});
 }
 return new Response(JSON.stringify({
  choices:[{message:{content:JSON.stringify({
   candidates:[{
    documentId:'doc-news-1',
    pageId:'p1',
    title:'新闻中的积水事件',
    claim:'昨日暴雨导致某路段积水',
    cause:'暴雨',
    effect:'路段积水',
    relation:'触发',
    knowledgeClass:'mechanism',
    polarity:'肯定',
    modality:'确定性表述',
    quote:'昨日暴雨导致某路段积水。',
    conditions:[],
    unknowns:[],
   }],
  })}}],
 }),{status:200,headers:{'Content-Type':'application/json'}});
};

const run=await extractWithDeepSeek(input,{apiKey:'test-key-not-real',model:'deepseek-chat',fetchImpl:mockFetch});
assert.equal(run.engine,'deepseek/deepseek-chat');
assert.equal(run.candidates.length,2,'hallucinated quote must be filtered out');
assert.ok(run.warnings.some(w=>w.includes('已自动过滤 1 条')));
assert.equal(await validateRun(run),true);

const lit=run.candidates.find(c=>c.documentId==='doc-lit-1');
assert.ok(lit);
assert.equal(lit.attribution,'AI 推断');
assert.equal(lit.status,'待审');
assert.equal(lit.eligibleForModelExport,false);
assert.equal(lit.conditions.length,1);
assert.equal(await verifyAnchor(lit.evidence,input),true);
assert.equal(await verifyAnchor(lit.conditions[0].evidence,input),true);
assert.equal(canAdopt(lit),true);
const draft=toKnowledgeDraft(run,lit,'src-1');
assert.equal(draft.status,'草稿');
assert.equal(draft.knowledgeStage,'candidate');

const news=run.candidates.find(c=>c.documentId==='doc-news-1');
assert.ok(news);
assert.equal(news.knowledgeClass,'event_observation','news mechanism must stay isolated as event_observation');
assert.equal(canAdopt(news),false);

// Regression check: max_tokens=8192 & auto-split retry when a multi-page batch truncates (finish_reason=length)
let seenMaxTokens=0,batchCalls=0;
const multiPageInput={
 title:'Split On Truncation Test',
 materials:[{
  documentId:'doc-split',
  title:'Multi Page Study',
  kind:'literature',
  pages:[
   {id:'p1',label:'第1页',text:'持续强降雨会导致山洪暴发并威胁沿岸道路安全。'},
   {id:'p2',label:'第2页',text:'当泥沙淤积堵塞涵洞时，上游积水深度会迅速抬升。'},
  ],
 }],
};
const splitMockFetch=async(_url,init)=>{
 batchCalls++;
 const body=JSON.parse(init.body);
 seenMaxTokens=body.max_tokens;
 const reqPages=JSON.parse(body.messages[1].content).pages;
 if(reqPages.length>1){
  return new Response(JSON.stringify({
   choices:[{finish_reason:'length',message:{content:'{"candidates":[{"title":"truncated"'}}],
  }),{status:200,headers:{'Content-Type':'application/json'}});
 }
 const p=reqPages[0];
 const cand=p.pageId==='p1'
  ? {documentId:'doc-split',pageId:'p1',title:'强降雨引发山洪威胁道路',claim:'持续强降雨会导致山洪暴发并威胁沿岸道路安全',cause:'持续强降雨',effect:'山洪暴发并威胁沿岸道路安全',relation:'触发',knowledgeClass:'mechanism',polarity:'肯定',modality:'确定性表述',quote:'持续强降雨会导致山洪暴发并威胁沿岸道路安全。',conditions:[],unknowns:[]}
  : {documentId:'doc-split',pageId:'p2',title:'涵洞淤堵抬升上游积水深度',claim:'当泥沙淤积堵塞涵洞时，上游积水深度会迅速抬升',cause:'泥沙淤积堵塞涵洞',effect:'上游积水深度迅速抬升',relation:'触发',knowledgeClass:'conditional_rule',polarity:'肯定',modality:'确定性表述',quote:'当泥沙淤积堵塞涵洞时，上游积水深度会迅速抬升。',conditions:[{kind:'适用条件',logic:'且',text:'泥沙淤积堵塞涵洞',quote:'当泥沙淤积堵塞涵洞时'}],unknowns:[]};
 return new Response(JSON.stringify({
  choices:[{finish_reason:'stop',message:{content:JSON.stringify({candidates:[cand]})}}],
 }),{status:200,headers:{'Content-Type':'application/json'}});
};
const splitRun=await extractWithDeepSeek(multiPageInput,{apiKey:'test-key-not-real',model:'deepseek-chat',fetchImpl:splitMockFetch});
assert.equal(seenMaxTokens,8192);
assert.equal(batchCalls,3,'2-page truncated batch must split into 2 single-page retries');
assert.equal(splitRun.candidates.length,2);
assert.equal(await validateRun(splitRun),true);

// Regression check: filter out methodology/table-caption noise & keep single-condition logic='待核' adoptable
const noiseAndLogicInput={
 title:'Concise Filter & Single Condition Logic Test',
 materials:[{
  documentId:'doc-concise',
  title:'Flash Flood Cascade Study',
  kind:'literature',
  pages:[{
   id:'p1',
   label:'第1页',
   text:'源充足的前提下，中等强度的山洪是触发灾害的绝对控制性因子。研究使用网络爬虫采集2380篇新闻。表 6 山洪灾害链网络节点统计。',
  }],
 }],
};
const noiseAndLogicFetch=async()=>new Response(JSON.stringify({
 choices:[{finish_reason:'stop',message:{content:JSON.stringify({
  candidates:[
   {
    documentId:'doc-concise',
    pageId:'p1',
    title:'物源充足时中等山洪控制灾害触发',
    claim:'源充足的前提下，中等强度的山洪是触发灾害的绝对控制性因子',
    cause:'物源充足且出现中等强度山洪',
    effect:'触发灾害',
    relation:'触发',
    knowledgeClass:'conditional_rule',
    polarity:'肯定',
    modality:'确定性表述',
    quote:'源充足的前提下，中等强度的山洪是触发灾害的绝对控制性因子。',
    conditions:[{kind:'必要条件',logic:'待核',text:'源充足的前提下',quote:'源充足的前提下'}],
    unknowns:[],
   },
   {
    documentId:'doc-concise',
    pageId:'p1',
    title:'爬虫采集新闻数量统计',
    claim:'研究使用网络爬虫采集2380篇新闻',
    cause:'网络爬虫',
    effect:'采集2380篇新闻',
    relation:'方法',
    knowledgeClass:'methodology',
    polarity:'肯定',
    modality:'确定性表述',
    quote:'研究使用网络爬虫采集2380篇新闻。',
    conditions:[],
    unknowns:[],
   },
   {
    documentId:'doc-concise',
    pageId:'p1',
    title:'表6节点统计',
    claim:'表 6 山洪灾害链网络节点统计',
    cause:'',
    effect:'',
    relation:'统计',
    knowledgeClass:'event_observation',
    polarity:'肯定',
    modality:'确定性表述',
    quote:'表 6 山洪灾害链网络节点统计。',
    conditions:[],
    unknowns:[],
   },
   {
    documentId:'doc-concise',
    pageId:'p1',
    title:'临界雨量阈值法的局限',
    claim:'临界雨量阈值法依赖密集观测数据',
    cause:'临界雨量阈值法',
    effect:'难以覆盖次生灾害演进',
    relation:'局限',
    knowledgeClass:'domain_principle',
    polarity:'肯定',
    modality:'确定性表述',
    quote:'源充足的前提下，中等强度的山洪是触发灾害的绝对控制性因子。',
    conditions:[],
    unknowns:[],
   },
   {
    documentId:'doc-concise',
    pageId:'p1',
    title:'文献中的纯个案背景',
    claim:'研究利用2380篇新闻统计历史事件',
    cause:'新闻统计',
    effect:'记录历史灾害',
    relation:'记录',
    knowledgeClass:'event_observation',
    polarity:'肯定',
    modality:'确定性表述',
    quote:'研究使用网络爬虫采集2380篇新闻。',
    conditions:[],
    unknowns:[],
   },
  ],
 })}}],
}),{status:200,headers:{'Content-Type':'application/json'}});
const conciseRun=await extractWithDeepSeek(noiseAndLogicInput,{apiKey:'test-key-not-real',model:'deepseek-chat',fetchImpl:noiseAndLogicFetch});
assert.equal(conciseRun.candidates.length,1,'methodology and table-caption noise must be filtered out');
assert.equal(conciseRun.candidates[0].polarity,'肯定');
assert.equal(conciseRun.candidates[0].conditions[0].logic,'且');
assert.equal(canAdopt(conciseRun.candidates[0]),true,'single condition with logic 待核 must stay adoptable');
assert.equal(await validateRun(conciseRun),true);

if(prevKey!==undefined) process.env.DEEPSEEK_API_KEY=prevKey;

// Regression check: universal flood-cascade filter drops literature-gap, RS/InSAR signal processing, and event-specific study-area leakage
const universalInput={
 title:'Universal Cascade Filter Test',
 materials:[{
  documentId:'doc-univ',
  title:'Flood Cascade Generalization Test',
  kind:'literature',
  pages:[{
   id:'p1',
   label:'第1页',
   text:'干流洪水顶托支流汇流口会导致支流下游水位壅高并延缓泄洪。早期研究主要依赖解析方法无法充分刻画异质性。InSAR提取的15天滤波形变信号易受大气延迟掩盖。2022年绕阳河曙四联段溃堤洪水由辽河洪水顶托造成。',
  }],
 }],
};
const universalFetch=async()=>new Response(JSON.stringify({
 choices:[{finish_reason:'stop',message:{content:JSON.stringify({
  candidates:[
   {
    documentId:'doc-univ',
    pageId:'p1',
    title:'干流洪水顶托支流汇流口导致支流下游水位壅高',
    claim:'当干流高水位洪水顶托支流汇流口时，支流下游水位壅高并降低泄洪流速',
    cause:'干流洪水顶托支流汇流口',
    effect:'支流下游水位壅高、泄洪受阻',
    relation:'顶托阻水',
    knowledgeClass:'mechanism',
    polarity:'肯定',
    modality:'确定性表述',
    quote:'干流洪水顶托支流汇流口会导致支流下游水位壅高并延缓泄洪。',
    conditions:[],
    unknowns:[],
   },
   {
    documentId:'doc-univ',
    pageId:'p1',
    title:'早期地下水动态研究方法的局限',
    claim:'早期研究主要依赖解析方法无法充分刻画异质性',
    cause:'依赖解析方法',
    effect:'无法充分刻画异质性',
    relation:'局限',
    knowledgeClass:'exception',
    polarity:'肯定',
    modality:'确定性表述',
    quote:'早期研究主要依赖解析方法无法充分刻画异质性。',
    conditions:[],
    unknowns:[],
   },
   {
    documentId:'doc-univ',
    pageId:'p1',
    title:'15天时间滤波形变信号易受大气延迟掩盖',
    claim:'InSAR提取的15天滤波形变信号易受大气延迟掩盖',
    cause:'大气延迟',
    effect:'掩盖短周期形变信号',
    relation:'干扰',
    knowledgeClass:'domain_principle',
    polarity:'肯定',
    modality:'确定性表述',
    quote:'InSAR提取的15天滤波形变信号易受大气延迟掩盖。',
    conditions:[],
    unknowns:[],
   },
   {
    documentId:'doc-univ',
    pageId:'p1',
    title:'2022年绕阳河曙四联段溃堤由辽河顶托造成',
    claim:'2022年绕阳河曙四联段溃堤洪水由辽河洪水顶托造成',
    cause:'辽河洪水顶托',
    effect:'绕阳河曙四联段溃堤',
    relation:'触发',
    knowledgeClass:'mechanism',
    polarity:'肯定',
    modality:'确定性表述',
    quote:'2022年绕阳河曙四联段溃堤洪水由辽河洪水顶托造成。',
    conditions:[],
    unknowns:[],
   },
  ],
 })}}],
}),{status:200,headers:{'Content-Type':'application/json'}});
const univRun=await extractWithDeepSeek(universalInput,{apiKey:'test-key-not-real',model:'deepseek-chat',fetchImpl:universalFetch});
assert.equal(univRun.candidates.length,1,'only generalized flood-cascade knowledge may pass universal filter');
assert.equal(univRun.candidates[0].title,'干流洪水顶托支流汇流口导致支流下游水位壅高');

console.log('PASS: DeepSeek harness grounding, hallucination filtering, condition anchor, news isolation, max_tokens/split-retry and draft-only contract checks.');
