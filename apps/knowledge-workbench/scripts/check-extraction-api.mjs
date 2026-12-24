import assert from 'node:assert/strict';
const base='http://127.0.0.1:5173';
for(const path of ['/api/extraction','/api/extraction/seed','/api/knowledge/export'])assert.equal((await fetch(base+path)).status,401);
const cookie=(await fetch(base+'/signin-with-chatgpt?return_to=/',{redirect:'manual'})).headers.get('set-cookie').split(';')[0];
async function req(path,body,expected=200,origin=base){const r=await fetch(base+path,{method:body?'POST':'GET',headers:{cookie,Origin:origin,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});const raw=await r.text();let j;try{j=JSON.parse(raw);}catch{j={error:raw};}assert.equal(r.status,expected,JSON.stringify(j));return j;}
const corpus=await(await import('node:fs/promises')).readFile(new URL('../lib/extraction/zhengzhou-literature-seed.json',import.meta.url),'utf8').then(JSON.parse);
const seed=await req('/api/extraction/seed',undefined,corpus.input.materials.length?200:404);if(corpus.input.materials.length){assert.equal(seed.input.materials.length,corpus.input.materials.length);assert.equal(seed.manualReference.candidates.length,corpus.manualReference.candidates.length);}
const input={title:'LOCAL FUNCTIONAL TEST — FICTIONAL',materials:[{documentId:crypto.randomUUID(),title:'LOCAL TEST NOT RESEARCH',kind:'literature',pages:[{id:'p1',label:'Local fictional test',text:'Physical accessibility: the service-providing infrastructure must be physically accessible.'}]},{documentId:crypto.randomUUID(),title:'LOCAL FICTIONAL EVENT',kind:'event_report',pages:[{id:'p1',label:'Local fictional test',text:'虚构案例：2021年某地暴雨导致道路中断。'}]}]};
await req('/api/extraction',{action:'preview',input},403,'https://other.example');
await req('/api/extraction',{action:'preview',input:{title:'empty',materials:[]}},400);
await req('/api/extraction',{action:'run',engine:'unconfigured-ai',input},400);
const before=(await req('/api/extraction')).runs.length;
const preview=await req('/api/extraction',{action:'preview',input});assert.equal((await req('/api/extraction')).runs.length,before);
const run=await req('/api/extraction',{action:'run',input});assert.equal(run.inputHash,preview.inputHash);
assert.equal((await req('/api/extraction?id='+run.id)).inputHash,run.inputHash);
const event=run.candidates.find(c=>c.knowledgeClass==='event_observation'),rule=run.candidates.find(c=>c.knowledgeClass==='domain_principle');assert.ok(rule&&event);
await req('/api/extraction',{action:'adopt',runId:run.id,candidateIds:[event.id]},400);
const result=await req('/api/extraction',{action:'adopt',runId:run.id,candidateIds:[rule.id],candidate:{claim:'fake overwritten content'}});assert.equal(result.created.length,1);
const duplicate=await req('/api/extraction',{action:'adopt',runId:run.id,candidateIds:[rule.id]});assert.equal(duplicate.created.length,0);assert.equal(duplicate.skipped.length,1);
const workspace=await req('/api/workspace');const saved=workspace.records.find(x=>x.id===result.created[0]);assert.equal(saved.data.status,'草稿');assert.equal(saved.data.review,'文献提取');assert.equal(saved.data.evidence[0].quote,rule.evidence.quote);assert.notEqual(saved.data.claim,'fake overwritten content');
assert.ok(!(await req('/api/knowledge/export')).rules.some(x=>x.id===saved.id));
const backup=(await(await fetch(base+'/api/backup',{headers:{cookie}})).text()).trim().split('\n').map(JSON.parse);assert.ok(backup[0].extractionRuns.some(r=>r.id===run.id));
await req('/api/extraction',{action:'restore',run:{...run,inputHash:'tampered'}},400);assert.equal((await req('/api/extraction',{action:'restore',run})).skipped,true);
const invalid={...saved.data,review:'真实专家审阅',status:'可调用'};await req('/api/workspace',{type:'knowledge',id:saved.id,version:saved.version,data:invalid},400);
// Candidate review is separate from extraction. These are synthetic functional checks.
assert.equal(saved.data.knowledgeStage,'candidate');
const reviewed={...saved.data,knowledgeStage:'curated',knowledgeClass:'domain_principle',review:'本人复核',status:'暂停',reviewer:'LOCAL FICTIONAL TESTER',reviewDate:'2026-12-07',reviewNote:'Synthetic functional review only',conditions:[],scope:'Synthetic local test only'};
await req('/api/workspace',{type:'knowledge',data:reviewed,reviewConfirmed:true},400);
await req('/api/workspace',{type:'knowledge',id:saved.id,version:saved.version,data:reviewed},400);
await req('/api/workspace',{type:'knowledge',id:saved.id,version:saved.version,data:{...reviewed,reviewNote:''},reviewConfirmed:true},400);
await req('/api/workspace',{type:'knowledge',id:saved.id,version:saved.version,data:reviewed,reviewConfirmed:true});
assert.ok(!(await req('/api/knowledge/export')).rules.some(x=>x.id===saved.id));
const paused=(await req('/api/workspace')).records.find(x=>x.id===saved.id);assert.equal(paused.data.status,'暂停');
const callable={...reviewed,status:'可调用',conditions:[{id:'test-condition',kind:'适用条件',text:'Fictional local condition, not research evidence'}]};
await req('/api/workspace',{type:'knowledge',id:saved.id,version:paused.version,data:callable});
assert.ok((await req('/api/knowledge/export')).rules.some(x=>x.id===saved.id));
const latest=(await req('/api/workspace')).records;
// Archive test-only records through the ordinary recoverable path; no production database is used.
for(const id of [saved.id,saved.data.evidence[0].sourceId]){const item=latest.find(r=>r.id===id);const response=await fetch(base+'/api/workspace',{method:'PATCH',headers:{cookie,Origin:base,'Content-Type':'application/json'},body:JSON.stringify({id,version:item.version})});assert.equal(response.status,200);}
console.log('PASS: private corpus/auth, CSRF, preview vs save, event isolation, server-trusted adoption, idempotence, draft-only status, callable export exclusion, backup/restore hash validation and expert review guard.');
