import assert from 'node:assert/strict';
import {selectCandidates,submitCandidateBatches,planMaterialBatches} from '../lib/extraction/selection.ts';
const candidate=(id,knowledgeClass='mechanism',polarity='肯定')=>({id,knowledgeClass,polarity,cause:'洪水',effect:'设施中断'});
const eligible=Array.from({length:45},(_,i)=>candidate(String(i))),all=[...eligible,candidate('event','event_observation'),candidate('assoc','association'),candidate('negative','mechanism','否定或不成立')];
assert.deepEqual(selectCandidates(['0','stale'],all,all),eligible.map(c=>c.id));
assert.deepEqual(selectCandidates(['30'],eligible.slice(0,2),all),['30','0','1']);
assert.deepEqual(selectCandidates([],all.slice(45),all),[]);
let batches=[],done=[];
const result=await submitCandidateBatches([...eligible.map(c=>c.id),'0'],async batch=>{batches.push(batch);return{created:batch,skipped:[]};},batch=>done.push(...batch));
assert.deepEqual(batches.map(b=>b.length),[20,20,5]);assert.equal(new Set(done).size,45);assert.deepEqual(result,{created:45,skipped:0});
let remaining=eligible.map(c=>c.id),calls=0;
await assert.rejects(()=>submitCandidateBatches(remaining,async batch=>{if(++calls===2)throw Error('temporary failure');return{created:batch,skipped:[]};},batch=>{remaining=remaining.filter(id=>!batch.includes(id));}),/temporary failure/);
assert.deepEqual(remaining,eligible.slice(20).map(c=>c.id));

const mats=[
 {documentId:'empty',title:'空材料',kind:'literature',pages:[{id:'p1',label:'第1页',text:'   '}]},
 ...Array.from({length:25},(_,i)=>({
  documentId:`doc-${i}`,
  title:`材料${i}`,
  kind:'literature',
  pages:Array.from({length:i===0?14:2},(__,p)=>({id:`p${p+1}`,label:`第${p+1}页`,text:'强降雨导致山洪暴发并冲毁路基。'.repeat(20)})),
 })),
];
const ruleBatches=planMaterialBatches(mats,'rules');
assert.ok(ruleBatches.length>=2&&ruleBatches.every(b=>b.length<=20),'rules mode respects <=20 materials per batch and skips empty');
const dsBatches=planMaterialBatches(mats,'deepseek');
assert.ok(dsBatches.every(b=>b.length<=3&&b.reduce((n,m)=>n+m.pages.length,0)<=10),'deepseek mode chunks oversized docs and packs small batches');
assert.equal(dsBatches.flat().some(m=>m.documentId==='empty'),false);

console.log('PASS: selection skips ineligible candidates, preserves other categories, batches all 45 without truncation, and keeps failed/unsubmitted candidates for retry.');
