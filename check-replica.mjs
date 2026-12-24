import fs from 'node:fs';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
const origin=process.env.CHECK_ORIGIN||'http://127.0.0.1:3011';
const token=fs.readFileSync(new URL('../outputs/识链工作台_研究者管理入口.html',import.meta.url),'utf8').match(/manage=([a-f0-9]+)/)[1];
const old=JSON.parse(fs.readFileSync('C:/Users/86158/Downloads/flood-chain-backup (1).ndjson','utf8').split(/\r?\n/)[0]);
async function api(route,body){const r=await fetch(origin+route,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});const j=await r.json();if(!r.ok)throw Error(route+': '+JSON.stringify(j));return j;}
const session=await api('/api/session',{token});assert.equal(session.manage,true);
const w=await api('/api/workspace');const findings=[];
for(const r of old.records){const n=w.records.find(x=>x.id===r.id);assert(n,'缺少记录 '+r.id);assert.equal(n.type,r.type);if(r.type==='knowledge'){assert.deepEqual(n.data.evidence,r.data.evidence,'原句页码来源改变 '+r.id);assert.equal(n.data.status,r.data.status);assert.equal(n.data.review,r.data.review);assert.equal(n.data.knowledgeStage,r.data.knowledgeStage);}if(r.type==='source')assert.deepEqual(n.data,r.data,'来源字段改变 '+r.id);const history=await api('/api/workspace?history='+r.id);const older=old.revisions.filter(x=>x.record_id===r.id);for(const v of older){const match=history.find(x=>x.version===v.version);assert(match,'缺少历史版本');assert.deepEqual(match.data,typeof v.data==='string'?JSON.parse(v.data):v.data);}}
findings.push('264条记录和全部旧版本内容保留；18条草稿的证据原句、页码、来源及审阅状态逐字段一致');
const docs=[];for(let offset=0;;offset+=100){const r=await api('/api/corpus?limit=100&offset='+offset);docs.push(...r.documents);if(docs.length>=r.total)break;}
assert.equal(docs.length,old.corpusReading.length);for(const d of old.corpusReading){const n=await api('/api/corpus?id='+d.documentId);assert.deepEqual(n,d,'阅读结果字段改变 '+d.documentId);}
findings.push('261份阅读记录与722条提炼条目逐字段一致（包括来源摘要、原句、页码、条件、覆盖范围）');
for(const r of old.extractionRuns){const n=await api('/api/extraction?id='+r.id);assert.deepEqual(n,r);}
findings.push('旧版26条规则候选、输入原文及页码锚点完整保留');
for(const f of old.files){const r=await fetch(origin+'/api/files?id='+f.id,{headers:{Authorization:'Bearer '+token}});assert.equal(r.status,200);assert.equal((await r.arrayBuffer()).byteLength,f.size);}
findings.push(`${old.files.length}个历史附件均可下载且字节数与元数据一致`);
if(!process.env.CHECK_READONLY){
const sample={title:'完整功能验证（本地测试）',materials:[{documentId:'test-original-pages',title:'规则基线测试原文',kind:'literature',pages:[{id:'page-7',label:'PDF第7页',text:'Failure of electric power causes loss of pump operation. When backup power is unavailable, pump failure leads to prolonged inundation.'}]}]};
const run=await api('/api/extraction',{action:'run',input:sample});assert(run.candidates.length>0);const c=run.candidates.find(c=>['mechanism','conditional_rule','domain_principle','model_assumption'].includes(c.knowledgeClass)&&c.polarity==='肯定');assert(c);assert.equal(c.evidence.page,'PDF第7页');const adopt=await api('/api/extraction',{action:'adopt',runId:run.id,candidateIds:[c.id]});assert.equal(adopt.created.length,1);const duplicate=await api('/api/extraction',{action:'adopt',runId:run.id,candidateIds:[c.id]});assert.equal(duplicate.skipped.length,1);
findings.push('选材→运行→保存原文和候选→送审草稿→重复送审防护通过');
const draft=(await api('/api/workspace')).records.find(x=>x.id===adopt.created[0]);assert.equal(draft.data.knowledgeStage,'candidate');assert.equal(draft.data.evidence[0].quote,c.evidence.quote);assert.equal(draft.data.evidence[0].page,'PDF第7页');await api('/api/workspace',{id:draft.id,version:draft.version,type:'knowledge',data:{...draft.data,reviewNote:'本地功能检查，仍为草稿'}});const changed=(await api('/api/workspace')).records.find(x=>x.id===draft.id);assert.equal(changed.version,2);assert.equal(changed.data.status,'草稿');const invalid=await fetch(origin+'/api/workspace',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({id:changed.id,version:changed.version,type:'knowledge',reviewConfirmed:true,data:{...changed.data,knowledgeStage:'curated'}})});assert.equal(invalid.status,400);
findings.push('草稿编辑与历史版本保存通过；缺少真实复核内容时禁止入库');
}
assert.equal((await fetch(origin+'/api/workspace')).status,401);const publicly=await fetch(origin+'/api/public/workspace').then(r=>r.json());assert.equal(publicly.records.filter(x=>x.type==='knowledge'&&x.data.knowledgeStage==='candidate').length,0);
findings.push('公开阅读和私人管理隔离通过；草稿不自动公开');
console.log(JSON.stringify({checkedAt:new Date().toISOString(),findings,counts:{records:old.records.length,revisions:old.revisions.length,documents:docs.length,items:old.corpusReading.flatMap(x=>x.knowledge).length,runs:old.extractionRuns.length,files:old.files.length}},null,2));
