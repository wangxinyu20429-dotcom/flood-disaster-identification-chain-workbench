import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {gunzipSync} from 'node:zlib';

const seed=JSON.parse(fs.readFileSync(new URL('./migration-seed.json',import.meta.url),'utf8'));
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
let workspace;
const dataDir=process.env.RAILWAY_VOLUME_MOUNT_PATH||(!process.env.RAILWAY_ENVIRONMENT_ID?path.resolve('.review-data'):null);
function unlock(token){
 if(!token||hash(token)!==seed.tokenHash)throw Object.assign(new Error('请使用研究者管理入口'),{status:401});
 if(!workspace){const dec=crypto.createDecipheriv('aes-256-gcm',Buffer.from(hash(token),'hex'),Buffer.from(seed.iv,'hex'));dec.setAuthTag(Buffer.from(seed.tag,'hex'));workspace=JSON.parse(gunzipSync(Buffer.concat([dec.update(Buffer.from(seed.ciphertext,'base64')),dec.final()])).toString());if(dataDir){fs.mkdirSync(dataDir,{recursive:true});const file=path.join(dataDir,'review-workspace.json');if(fs.existsSync(file))workspace=JSON.parse(fs.readFileSync(file,'utf8'));}}
 return workspace;
}
function persist(){if(!dataDir)throw Object.assign(new Error('云端持久存储未连接，尚未保存；请先挂载研究数据卷'),{status:503});const file=path.join(dataDir,'review-workspace.json');fs.writeFileSync(file+'.tmp',JSON.stringify(workspace));fs.renameSync(file+'.tmp',file);}
function send(res,status,data){res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(JSON.stringify(data));}
function candidateItems(w){const drafted=new Set(w.records.filter(r=>r.type==='knowledge').map(r=>[r.data.extraction?.documentId,r.data.extraction?.candidateId].join('|')));return (w.corpusReading||[]).flatMap(doc=>(doc.knowledge||[]).map(c=>({...c,documentId:doc.documentId,documentTitle:doc.title,sourceHash:doc.sourceHash,sourceRecordId:doc.sourceRecordId,coverage:doc.coverage,origin:doc.processing?.aiReading?'AI辅助阅读':'规则扫描',adopted:drafted.has(doc.documentId+'|'+c.id)})));}
function eligible(c){return ['mechanism','conditional_rule','domain_principle','model_assumption'].includes(c.knowledgeClass)&&c.polarity!=='否定或不成立'&&!['reported_event','method'].includes(c.sourceStatementType);}
async function body(req){let text='';for await(const chunk of req){text+=chunk;if(text.length>5000000)throw new Error('内容过大');}return JSON.parse(text||'{}');}
export async function handleReview(req,res){
 const url=new URL(req.url,'http://localhost');
 if(url.pathname==='/review-client.js'){res.writeHead(200,{'content-type':'text/javascript; charset=utf-8'});res.end(fs.readFileSync(new URL('./review-client.js',import.meta.url)));return true;}
 if(!url.pathname.startsWith('/api/research/'))return false;
 try{
  if(req.method!=='GET'&&req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)throw new Error('请求来源不匹配');
  const w=unlock(String(req.headers.authorization||'').replace(/^Bearer /,''));
  if(req.method==='GET'){
   if(url.pathname.endsWith('/workspace'))send(res,200,{...w,files:(w.files||[]).map(x=>({id:x.id,name:x.name})),persistent:!!dataDir,candidates:candidateItems(w),migration:seed.summary});
   else if(url.pathname.endsWith('/backup'))send(res,200,w);else send(res,404,{error:'接口不存在'});return true;
  }
  if(req.method!=='POST'){send(res,405,{error:'不支持的操作'});return true;}
  const b=await body(req),before=structuredClone(w);
  try{
   if(url.pathname.endsWith('/adopt')){
    const c=candidateItems(w).find(x=>x.documentId===b.documentId&&x.id===b.id);if(!c||!eligible(c))throw new Error('个案、方法和否定关系须保留在阅读结果，不能直接转为条件知识');
    if(c.adopted)throw new Error('这个候选已转为知识草稿，请到待审草稿继续处理');
    const now=new Date().toISOString(),id='migrated-'+hash(c.documentId+'|'+c.id).slice(0,32);
    w.records.push({id,type:'knowledge',version:1,createdAt:now,updatedAt:now,deletedAt:null,data:{...c,knowledgeStage:'candidate',status:'草稿',review:'文献提取',reviewer:'',reviewDate:'',reviewNote:'',extraction:{documentId:c.documentId,candidateId:c.id,sourceHash:c.sourceHash},evidence:c.evidence.map((e,i)=>({...e,id:'ev-'+i,sourceId:c.sourceRecordId||'',sourceTitle:c.documentTitle})),conditions:c.conditions.map((e,i)=>({...e,id:'cond-'+i}))}});
    w.revisions.push({record_id:id,version:1,data:JSON.stringify(w.records.at(-1).data),action:'迁移候选转为草稿',created_at:now});
   }else if(url.pathname.endsWith('/review')){
    const r=w.records.find(x=>x.type==='knowledge'&&x.id===b.id);if(!r)throw new Error('知识草稿不存在');if(r.version!==b.version)throw Object.assign(new Error('已有新版本，请刷新后再编辑'),{status:409});
    const d={...r.data,...b.data};if(!d.title?.trim()||!d.claim?.trim())throw new Error('请填写标题和知识表述');
    if(b.decision==='approve'){
     if(!eligible(d)||!d.cause?.trim()||!d.effect?.trim()||!d.scope?.trim()||!d.conditions?.length||!d.evidence?.some(e=>e.quote?.trim()&&String(e.page||'').trim()&&(e.sourceId||e.sourceTitle))||!d.reviewer?.trim()||!d.reviewDate||!d.reviewNote?.trim())throw new Error('复核入库需填写机制分类、前因后果、边界、条件、原句位置、复核人、日期与意见');
     d.knowledgeStage='curated';d.status='可调用';d.review='本人复核';
    }else{d.knowledgeStage='candidate';d.status='草稿';d.review='文献提取';d.progress=b.decision==='return'?'退回修改':'待复核';}
    r.data=d;r.version++;r.updatedAt=new Date().toISOString();w.revisions.push({record_id:r.id,version:r.version,data:JSON.stringify(d),action:b.decision==='approve'?'本人复核入库':b.decision==='return'?'退回修改':'保存草稿',created_at:r.updatedAt});
   }else throw new Error('接口不存在');
   persist();send(res,200,{saved:true});
  }catch(e){workspace=before;throw e;}
 }catch(e){send(res,e.status||400,{error:e.message});}
 return true;
}
