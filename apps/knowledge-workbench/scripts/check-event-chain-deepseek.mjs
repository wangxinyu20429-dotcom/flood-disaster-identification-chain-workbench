import assert from 'node:assert/strict';
import {EVENT_POLICY} from '../lib/event-quality.ts';
import {caseDraft} from '../lib/event-chain.ts';
import {
 identifyEventChunkWithDeepSeek,
 synthesizeCaseSummaryWithDeepSeek,
} from '../lib/extraction/event-chain-deepseek.ts';

const event={
 id:'zz720-test',
 title:'郑州“7·20”特大暴雨洪涝',
 country:'中国·河南郑州',
 date:'2021-07-17 至 2021-07-23',
 summary:'',
 local:true,
};

// 1. Missing API key must fail cleanly with 400
const prevKey=process.env.DEEPSEEK_API_KEY;
delete process.env.DEEPSEEK_API_KEY;
await assert.rejects(
 ()=>identifyEventChunkWithDeepSeek(event,'',[
  {
   title:'测试通报',
   sourceId:'src-1',
   file:'report.pdf',
   hash:'h1',
   multi:false,
   kind:'report',
   pages:[{id:'p1',label:'PDF第1页',text:'暴雨导致常庄水库水位超汛限。'}],
   warnings:[],
   eventId:event.id,
  },
 ]),
 /DEEPSEEK_API_KEY/,
);
if(prevKey!==undefined)process.env.DEEPSEEK_API_KEY=prevKey;

// 2. Quote grounding + hallucination filtering + truncated auto-split + multi-event check isolation + CSV deterministic path
let batchCalls=0;
const mockFetch=async(_url,init)=>{
 const req=JSON.parse(init.body);
 const sys=req.messages[0].content;
 if(sys.includes('事件综述整理助手')){
  return new Response(JSON.stringify({
   choices:[{finish_reason:'stop',message:{content:JSON.stringify({
    summary:'2021年7月20日郑州出现特大暴雨，引发常庄水库水位超汛限并泄洪，市区多条下穿隧道积水阻断交通，同时五龙口地铁停车场周边雨水倒灌并影响供电运行。',
   })}}],
  }),{status:200,headers:{'Content-Type':'application/json'}});
 }

 batchCalls++;
 const user=JSON.parse(req.messages[1].content);
 const pages=user.pages;
 // Simulate truncation on a multi-page batch to verify recursive split
 if(pages.length>=2){
  return new Response(JSON.stringify({
   choices:[{finish_reason:'length',message:{content:'{"objects":[{"name":"截取未闭合'}}],
  }),{status:200,headers:{'Content-Type':'application/json'}});
 }

 const page=pages[0];
 if(page.pageId==='p1'){
  return new Response(JSON.stringify({
   choices:[{finish_reason:'stop',message:{content:JSON.stringify({
    objects:[
     {name:'特大暴雨',type:'气象致灾因子',location:'郑州市区'},
     {name:'常庄水库',type:'水利工程',location:'郑州市西南'},
     {name:'京广北路隧道',type:'交通设施',location:'中原区'},
    ],
    summaryPoints:['7月20日特大暴雨致使常庄水库水位快速上涨。'],
    findings:[
     {
      kind:'link',
      pageId:'p1',
      from:'特大暴雨',
      to:'常庄水库水位超汛限',
      cue:'致使',
      time:'7月20日',
      reason:'强降雨推高水库蓄水位',
      quote:'7月20日特大暴雨致使常庄水库水位超汛限。',
     },
     {
      kind:'link',
      pageId:'p1',
      from:'捏造前因',
      to:'捏造后果',
      cue:'导致',
      time:'',
      reason:'不存在于原文',
      quote:'这段话根本不在原文里出现。',
     },
    ],
   })}}],
  }),{status:200,headers:{'Content-Type':'application/json'}});
 }

 return new Response(JSON.stringify({
  choices:[{finish_reason:'stop',message:{content:JSON.stringify({
   objects:[{name:'京广北路隧道',type:'交通设施',location:'郑州市区'}],
   summaryPoints:['京广北路隧道因强降雨迅速积水阻断通行。'],
   findings:[
    {
     kind:'state',
     pageId:page.pageId,
     from:'京广北路隧道',
     to:'积水阻断通行',
     cue:'观测状态',
     time:'7月20日17时',
     reason:'现场观测记录',
     quote:page.text,
    },
   ],
  })}}],
 }),{status:200,headers:{'Content-Type':'application/json'}});
};

const docs=[
 {
  title:'官方调查报告',
  sourceId:'src-report',
  file:'zz_report.pdf',
  hash:'hash-report',
  multi:false,
  kind:'report',
  pages:[
   {id:'p1',label:'PDF第1页',text:'7月20日特大暴雨致使常庄水库水位超汛限。'},
   {id:'p2',label:'PDF第2页',text:'7月20日17时京广北路隧道积水阻断通行。'},
  ],
  warnings:[],
  eventId:event.id,
 },
 {
  title:'跨区域对比论文',
  sourceId:'src-multi',
  file:'multi_paper.pdf',
  hash:'hash-multi',
  multi:true,
  kind:'paper',
  pages:[{id:'m1',label:'PDF第1页',text:'对比分析郑州与北京暴雨引发城市内涝阻断。'}],
  warnings:[],
  eventId:event.id,
 },
 {
  title:'水文监测表',
  sourceId:'src-csv',
  file:'station.csv',
  hash:'hash-csv',
  multi:false,
  kind:'data',
  pages:[{id:'body',label:'数据表',text:'对象,状态,时间\n郑州站,小时雨强达201.9mm,2021-07-20 16:00'}],
  warnings:[],
  eventId:event.id,
 },
];

const chunkRes=await identifyEventChunkWithDeepSeek(event,'郑州中心城区',docs,{
 apiKey:'test-key',
 fetchImpl:mockFetch,
});

// Multi-page batch must have been split cleanly (1 initial length-truncated + 2 split calls + 1 multi doc = 4 calls)
assert.equal(batchCalls,4);
// Hallucinated quote must be dropped and counted
assert.ok(chunkRes.warnings.some(w=>w.includes('1 条')));
// Verified link from p1, state from p2, check from multi doc, and CSV deterministic state must all be present
assert.equal(chunkRes.findings.filter(f=>f.kind==='link').length,1);
assert.equal(chunkRes.findings.filter(f=>f.kind==='state').length,2);
assert.equal(chunkRes.findings.filter(f=>f.kind==='check').length,1);
assert.equal(chunkRes.findings.find(f=>f.kind==='check')?.source,1);
assert.ok(chunkRes.objects.some(o=>o.name==='常庄水库'&&o.type==='水利工程'));

const summary=await synthesizeCaseSummaryWithDeepSeek(
 event,
 '郑州中心城区',
 chunkRes.summaryPoints,
 chunkRes.findings,
 {apiKey:'test-key',fetchImpl:mockFetch},
);
assert.ok(summary.includes('常庄水库'));

// 3. caseDraft must populate object type/location and summary when ChainRun provides them
const run={
 policy:EVENT_POLICY,id:'run-deepseek-1',
 eventId:event.id,
 eventTitle:event.title,
 date:'2026-12-18T12:00:00.000Z',
 engine:'deepseek/deepseek-chat',
 geo:'郑州中心城区',
 inputs:docs.map(({pages,...rest})=>({...rest,pageCount:pages.length})),
 results:chunkRes.findings,
 warnings:chunkRes.warnings,
 objects:chunkRes.objects,
 summary,
};

const selectableIds=chunkRes.findings.filter(f=>f.kind!=='check').map(f=>f.id);
const draft=caseDraft(event,undefined,run,selectableIds);
assert.equal(draft.summary,summary);
assert.equal(draft.links.length,1);
assert.equal(draft.events.length,2);
assert.equal(draft.objects.length,2);
assert.equal(draft.links[0].from,'特大暴雨');
assert.equal(draft.links[0].to,'常庄水库水位超汛限');
assert.equal(draft.objects.find(o=>o.name==='京广北路隧道')?.location,'');

console.log('check-event-chain-deepseek: OK');
