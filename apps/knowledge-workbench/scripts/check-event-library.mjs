import assert from 'node:assert/strict';
import {floodEvents,inEvent,sourceEventIds,eventLabels} from '../lib/event-library.ts';
const stamp='2026-12-04T00:00:00Z';
const entry=(id,data)=>({id,type:'case',data:{title:id,country:'',date:'',summary:'',objects:[],events:[],links:[],...data},version:1,createdAt:stamp,updatedAt:stamp,deletedAt:null});
const cases=[entry('zz-case',{catalogueKey:'zhengzhou720'}),entry('event-b',{}),entry('demo-case',{demo:true})];
assert.deepEqual(floodEvents(cases).map(e=>e.id),['zhengzhou720','event-b']);
assert.equal(floodEvents(cases)[0].caseId,'zz-case');
assert.deepEqual(floodEvents(cases,true).map(e=>e.id),['demo-case']);
assert.deepEqual(sourceEventIds({caseIds:['zz-case']},cases),['zhengzhou720']);
assert.deepEqual(sourceEventIds({localFiles:[{rootId:'zhengzhou720'}]},cases),['zhengzhou720']);
assert.deepEqual(sourceEventIds({eventIds:[],localFiles:[{rootId:'zhengzhou720'}]},cases),[],'An explicit unassigned choice is preserved');
assert.equal(inEvent({eventIds:['event-b']},'zhengzhou720',cases),false);
assert.equal(inEvent({eventIds:['event-b','zhengzhou720']},'event-b',cases),true);
assert.equal(inEvent({eventScope:'shared'},'shared',cases),true);
assert.equal(inEvent({eventScope:'shared'},'unassigned',cases),false);
assert.equal(inEvent({},'unassigned',cases),true);
assert.equal(eventLabels({eventScope:'shared'},cases),'跨事件通用资料');
assert.equal(eventLabels({},cases),'待归属事件');
assert.deepEqual(sourceEventIds({eventIds:['zhengzhou720','zz-case']},cases),['zhengzhou720']);
console.log('PASS: event directory, catalogue/case identity, legacy links, multiple events, shared sources, explicit unassigned, and demo separation.');

if(process.argv.includes('--api')){
 const base='http://127.0.0.1:5173';
 const cookie=(await fetch(base+'/signin-with-chatgpt?return_to=/',{redirect:'manual'})).headers.get('set-cookie').split(';')[0];
 const headers={cookie,Origin:base,'Content-Type':'application/json'};
 const ids=[];
 async function save(type,data,expected=200){const r=await fetch(base+'/api/workspace',{method:'POST',headers,body:JSON.stringify({type,data})});const d=await r.json();assert.equal(r.status,expected,JSON.stringify(d));if(r.ok)ids.push(d.id);return d;}
 try{
  const c=await save('case',{title:'TEST second flood event',country:'test',date:'',summary:'',objects:[],events:[],links:[]});
  const source={title:'TEST event-scoped source',sourceType:'研究论文',authors:'',year:'',url:'',doi:'',notes:'',category:'knowledge',files:[],caseIds:[],eventIds:[c.id],eventScope:'event'};
  const s=await save('source',source);
  await save('source',{...source,eventIds:['not-owned-or-missing']},400);
  await save('source',{...source,eventIds:null},400);
  await save('source',{...source,eventIds:['zhengzhou720'],demo:true},400);
  await save('source',{...source,eventScope:'shared'},400);
  const shared=await save('source',{...source,eventScope:'shared',eventIds:[]});
  const all=await (await fetch(base+'/api/workspace',{headers:{cookie}})).json();
  assert.deepEqual(all.records.find(x=>x.id===s.id).data.eventIds,[c.id]);
  assert.equal(all.records.find(x=>x.id===shared.id).data.eventScope,'shared');
  const response=await fetch(base+'/api/backup',{headers:{cookie}}),lines=(await response.text()).trim().split('\n').map(JSON.parse);
  assert.deepEqual(lines[0].records.find(x=>x.id===s.id).data.eventIds,[c.id]);
 }finally{
  for(const id of ids.reverse())await fetch(base+'/api/workspace',{method:'PATCH',headers,body:JSON.stringify({id,version:1})});
 }
 console.log('PASS: event association persists in records/backup; missing event, demo crossover and conflicting shared scope rejected. Local test records archived.');
}
