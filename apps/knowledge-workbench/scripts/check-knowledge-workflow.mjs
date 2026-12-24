import assert from 'node:assert/strict';
import {isReviewKnowledge,aiApprovalStatus,isCuratedKnowledge,isCallableKnowledge,reviewProblems,isLibraryKnowledge,isPendingKnowledge,dispositionProblems} from '../lib/knowledge-workflow.ts';
import {publicEntries} from '../lib/public-snapshot.ts';
const data={title:'LOCAL FICTIONAL RULE',claim:'Fictional functional check only',cause:'A',effect:'B',relation:'功能依赖',topics:'',scope:'Local synthetic test, not research evidence',conditions:[],evidence:[{id:'e',sourceId:'s',quote:'Fictional source sentence.',page:'test segment',stance:'支持'}],review:'文献提取',status:'草稿',progress:'待复核',knowledgeClass:'mechanism',knowledgeStage:'candidate'};
assert.equal(isCuratedKnowledge(data),false);assert.equal(isCallableKnowledge(data),false);
assert.equal(isCuratedKnowledge({...data,knowledgeStage:undefined}),false);
const reviewed={...data,attribution:'原文表述',polarity:'肯定',knowledgeStage:'curated',review:'本人复核',reviewer:'Local fictional tester',reviewDate:'2026-12-07',reviewNote:'Fictional functional check',status:'暂停'};
assert.deepEqual(reviewProblems(reviewed),[]);assert.equal(isCuratedKnowledge(reviewed),true);assert.equal(isCallableKnowledge(reviewed),false);
assert.equal(isCuratedKnowledge({...reviewed,reviewNote:''}),false);assert.equal(isCuratedKnowledge({...reviewed,knowledgeClass:'methodology'}),false);
const callable={...reviewed,status:'可调用',conditions:[{id:'c',text:'Fictional source',origin:'原文摘录',evidenceId:'e',kind:'适用条件'}]};assert.equal(isCallableKnowledge(callable),true);
assert.equal(isCallableKnowledge({...callable,knowledgeClass:'model_assumption'}),false);const assumption={...callable,knowledgeClass:'model_assumption',attribution:'作者假设'};
assert(isReviewKnowledge(assumption));assert(!isCallableKnowledge(assumption));
assert(!isReviewKnowledge({...assumption,attribution:'原文表述'}));
assert(!isReviewKnowledge({...assumption,status:'暂停'}));
for(const knowledgeClass of ['condition_check','exception','quality_limit']){
 const guide={...callable,knowledgeClass,conditions:callable.conditions.map(x=>({...x,kind:knowledgeClass==='exception'?'例外条件':'适用条件'}))};
 assert(isReviewKnowledge(guide));assert(!isCallableKnowledge(guide));
 assert(!isReviewKnowledge({...guide,conditions:[]}));
 assert(!isReviewKnowledge({...guide,knowledgeStage:'candidate'}));
}
const entry=(id,type,data)=>({id,type,data,deletedAt:null,version:1,createdAt:'2026-12-07',updatedAt:'2026-12-07'});
const source=entry('s','source',{title:'source',files:['private-file'],localFiles:[{path:'private'}]});const pending=entry('pending','knowledge',data),ready=entry('ready','knowledge',reviewed);
const snapshot=publicEntries([source,pending,ready,entry('badtrial','trial',{title:'bad',knowledgeId:'pending'})]);assert.deepEqual(snapshot.map(x=>x.id),['s','ready']);assert.deepEqual(snapshot[0].data.files,[]);assert.deepEqual(source.data.files,['private-file']);
assert.equal(isCuratedKnowledge({...data,knowledgeStage:undefined,review:'本人复核',status:'暂停'}),true);
const anchor={documentId:'doc',pageId:'1',pageHash:'hash',start:0,end:26,page:data.evidence[0].page,quote:data.evidence[0].quote};
const aiDisposition={decision:'保留',note:'test',by:'AI',date:reviewed.reviewDate,targets:[]};
const ai={...reviewed,knowledgeStage:'ai_reviewed',review:'AI 代审',reviewer:'AI',aiDisposition,extraction:{runId:'test'},
 evidence:[{...data.evidence[0],anchor}],conditions:[{id:'c',evidence:anchor,evidenceId:'e',origin:'原文摘录',text:anchor.quote,kind:'适用条件'}]};
const screened={...data,knowledgeStage:'screened',aiDisposition};
assert.deepEqual(dispositionProblems(ai),[]);
assert.equal(isLibraryKnowledge(ai),true);
assert.equal(isLibraryKnowledge(screened),false);
assert.equal(isLibraryKnowledge({...ai,status:'可调用'}),false);
assert.equal(isLibraryKnowledge({...ai,evidence:data.evidence}),false);
const accepted={...ai,attribution:'AI 推断',aiDisposition:{...aiDisposition,decision:'代审入库',note:ai.reviewNote}};
assert.equal(aiApprovalStatus({...accepted,status:'暂停'}),'可调用');
assert.equal(aiApprovalStatus({...accepted,polarity:'证据不足'}),'暂停');
assert.equal(isCallableKnowledge(accepted),false);
const enabled={...accepted,status:'可调用'};
assert.equal(isCallableKnowledge(enabled),true);
assert.equal(isCallableKnowledge({...enabled,knowledgeStage:'candidate'}),false);
assert.equal(isCallableKnowledge({...enabled,reviewNote:'changed'}),false);
assert.equal(isCallableKnowledge({...enabled,evidence:[{...enabled.evidence[0],stance:'反驳'}]}),false);
assert.equal(isCallableKnowledge({...enabled,conditions:[{...enabled.conditions[0],origin:'AI 推断'}]}),false);
assert.equal(isCallableKnowledge({...enabled,knowledgeClass:'model_assumption'},true),false);
for(const row of [ai,screened,enabled]){
 assert.equal(isPendingKnowledge(row),false);
 assert.equal(isCuratedKnowledge(row),false);
 assert.equal(isCallableKnowledge({...row,status:'可调用',review:'本人复核'}),false);
 assert.deepEqual(publicEntries([entry('ai','knowledge',row)]),[]);
}
console.log('PASS: candidates, explicit review, paused vs callable, model assumptions, legacy reviewed records and public draft exclusion.');
