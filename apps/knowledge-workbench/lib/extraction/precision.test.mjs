import test from 'node:test';
import assert from 'node:assert/strict';
import {extractKnowledge,validateRun,toKnowledgeDraft,canAdopt,verifyAnchor} from './engine.ts';
import {isCallableKnowledge,reviewProblems} from '../knowledge-workflow.ts';
import {combine} from '../evidence.ts';
import {applicability} from '../domain.ts';
import {triage} from '../triage.ts';

const material=(...texts)=>({documentId:'A',title:'test',kind:'literature',pages:texts.map((text,i)=>({id:String(i),label:String(i+1),text:text+'  '}))});
const run=(...texts)=>extractKnowledge({title:'test',materials:[material(...texts)]});
export const cases=[
 ['暴雨导致河水上涨。',c=>c.cause==='暴雨'&&c.effect==='河水上涨'&&canAdopt(c)],
 ...['持续暴雨未导致桥梁损坏。','持续暴雨没有导致桥梁损坏。','现场调查显示，洪水并未导致桥梁损坏。'].map(t=>[t,c=>c.polarity==='否定或不成立'&&!canAdopt(c)]),
 ['当水位超过挡墙顶部时，漫流可能导致泵房进水。',c=>c.conditions[0]?.text==='水位超过挡墙顶部'&&c.modality==='可能性表述'&&c.cause==='漫流'],
 ['暴雨导致道路积水，道路积水导致救援车辆无法通行。',(c,all)=>all.length===2&&c.effect==='道路积水'&&all.some(y=>y.cause===c.effect&&y.effect==='救援车辆无法通行')],
 ['地铁隧道进水由挡水围墙破坏引起。',c=>c.effect==='地铁隧道进水'&&c.cause==='挡水围墙破坏'],
 ['The simulation results show that reducing the time step reduces numerical errors.',c=>c.knowledgeClass==='methodology'&&!canAdopt(c)],
 ['Flooding was not caused by the dam failure.',c=>!canAdopt(c)&&c.polarity==='否定或不成立'],
 ['The two failures were correlated but neither caused the other.',c=>!canAdopt(c)&&c.polarity!=='肯定'],
 ['Road flooding may delay pump repairs unless crews are deployed in advance.',c=>c.conditions[0]?.kind==='例外条件'&&c.modality==='可能性表述'&&c.cause==='Road flooding'],
 ['道路积水导致维修受阻。但是提前调派人员可避免这种延误。',c=>c.cause==='道路积水'&&c.conditions[0]?.kind==='例外条件'&&c.conditions[0].text.includes('提前调派')],
 ['若供电中断且备用电源失效，则泵站会停止运行。',c=>c.knowledgeClass==='conditional_rule'&&c.conditions.length===2&&c.conditions[1].logic==='且'],
 ['路面积水与停电同时发生，尚无证据表明积水导致停电。',c=>c.polarity==='证据不足'&&!canAdopt(c)]
];
for(const [t,check] of cases)test(t,async()=>{
 const r=await run(t);await validateRun(r);
 assert(r.candidates.some(c=>check(c,r.candidates)));
});
test('跨页指代和下一句例外各自定位，不跨文档推断',async()=>{
 const r=await run('强降水导致河道漫溢。','这又导致道路封闭。','除非提前启用分洪工程。');
 await validateRun(r);
 const c=r.candidates.find(x=>x.effect==='道路封闭');
 assert.equal(c.cause,'河道漫溢');assert.equal(c.attribution,'规则推断');
 const d=toKnowledgeDraft(r,c,'s');
 assert.equal(d.evidence.find(e=>e.id===d.conditions[0].evidenceId).page,'3');
 assert.equal(d.extraction.context[0].page,'1');
 assert(await verifyAnchor(c.conditions[0].evidence,r.input));
 c.conditions[0].text='伪造';await assert.rejects(validateRun(r));
 const isolated=await extractKnowledge({title:'A',materials:[material('水位持续上涨。'),{...material('这导致停运。'),documentId:'B'}]});
 assert.equal(isolated.candidates.length,0);
});
test('不把文献目录、示例三元组和方法指标当机制',async()=>{
 const r=await run('Results\nFlooding caused traffic disruption.\nReferences\nFlooding causes damage.','A dam causes failure.');
 assert.equal(r.candidates.length,1);
 assert(!(await run('Examples of extracted triples include <Rain ⟶ causes ⟶ damage>.')).candidates.some(canAdopt));
});
test('模型设定和事件材料分别存放',async()=>{
 const r=await run('We assume that a backup generator prevents service loss.');
 assert.equal(r.candidates[0].knowledgeClass,'model_assumption');
 const s=await extractKnowledge({title:'case',materials:[{...material('当水位超过堤顶时，洪水导致道路受淹。'),kind:'event_report'}]});
 assert(!s.candidates.some(canAdopt));
});
test('原文之外的反驳、未明肯否和未关联条件均不能调用',async()=>{
 const r=await run('若供电中断或水泵损坏，则泵站会停止运行。');
 const d={...toKnowledgeDraft(r,r.candidates[0],'s'),review:'本人复核',knowledgeStage:'curated',reviewer:'测试',reviewDate:'2026-01-01',reviewNote:'测试',status:'可调用',scope:'限定试验'};
 assert(!isCallableKnowledge(d));d.evidence[0].stance='支持';assert(isCallableKnowledge(d));
 assert(!isCallableKnowledge({...d,polarity:undefined}));
 assert(!isCallableKnowledge({...d,conditions:[{...d.conditions[0],evidenceId:'wrong'}]}));
 assert(!isCallableKnowledge({...d,evidence:[{...d.evidence[0],stance:'反驳'}]}));
 assert(!isCallableKnowledge({...d,attribution:'AI 推断'}));
 assert.equal(reviewProblems({...d,knowledgeClass:'domain_principle',cause:'',effect:'',conditions:[],status:'暂停'}).length,0);
 assert.match(applicability(d,[{id:'c0',status:'反驳'},{id:'c1',status:'支持'}]),/条件相容/);
 assert.match(applicability(d,[{id:'c0',status:'反驳'}]),/信息不足/);
});
test('同源同句保留原条目，合并不追加异情景条件',async()=>{
 const r=await run('当水位上涨时，暴雨导致路面积水。');
 const d=toKnowledgeDraft(r,r.candidates[0],'a'),other=structuredClone(d);
 other.conditions[0].text='另一情景';const result=combine({id:'1',data:d},{id:'2',data:other});
 assert.deepEqual(result.conditions,d.conditions);assert.equal(result.mergedFrom[0].conditions[0].text,'另一情景');
 const docs=['a','b'].map(documentId=>({documentId,processing:{sourceWorkId:'same'},knowledge:[{...d,id:'id'}]}));
 const t=triage(docs);assert.equal(t.length,2);assert(t[1].tags.includes('duplicate'));
});

