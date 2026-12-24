import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {DatabaseSync} from 'node:sqlite';
import {publicEntries} from './apps/knowledge-workbench/lib/public-snapshot';

export const OWNER_ID='standalone-research-owner';

function loadLegacySeed(){
 const p=new URL('./migration-seed.json',import.meta.url);
 if(!fs.existsSync(p))return null;
 try{
  const parsed=JSON.parse(fs.readFileSync(p,'utf8'));
  return parsed&&typeof parsed.tokenHash==='string'&&parsed.ciphertext?parsed:null;
 }catch{
  return null;
 }
}

const legacySeed=loadLegacySeed();
const isRailway=Boolean(process.env.RAILWAY_ENVIRONMENT_ID||process.env.RAILWAY_PROJECT_ID||process.env.RAILWAY_SERVICE_ID);
const envToken=(process.env.WORKBENCH_ACCESS_TOKEN||'').trim();

function resolveDataDir(){
 const explicit=(process.env.WORKBENCH_DATA_DIR||'').trim();
 if(explicit)return path.resolve(explicit);
 const railwayVol=(process.env.RAILWAY_VOLUME_MOUNT_PATH||'').trim();
 if(railwayVol)return path.resolve(railwayVol);
 if(isRailway){
  throw Error('研究数据卷未挂载：请在 Railway 挂载持久化数据卷（建议挂载路径 /data，自动提供 RAILWAY_VOLUME_MOUNT_PATH），或显式设置 WORKBENCH_DATA_DIR。');
 }
 return path.resolve('.replica-data');
}

function resolveAuthConfig():{mode:'env-token'|'legacy-seed';tokenHash:string;userName:string}{
 const envName=(process.env.WORKBENCH_USER_NAME||'').trim();
 if(envToken){
  if(isRailway&&envToken.length<8){
   throw Error('访问码过短：公网部署的 WORKBENCH_ACCESS_TOKEN 至少需要 8 位字符（建议 16 位以上随机字符串）。');
  }
  const tokenHash=crypto.createHash('sha256').update(envToken).digest('hex');
  return {mode:'env-token',tokenHash,userName:envName||'研究者'};
 }
 if(legacySeed){
  return {mode:'legacy-seed',tokenHash:legacySeed.tokenHash,userName:envName||'Xinyu Wang'};
 }
 throw Error('未配置工作台访问码：请在 Railway Variables（或 .env）中设置 WORKBENCH_ACCESS_TOKEN（建议至少 16 位随机字符）。');
}

const authConfig=resolveAuthConfig();
const directory=resolveDataDir();
fs.mkdirSync(directory,{recursive:true});

export const DATA_DIR=directory;
export const AUTH_MODE=authConfig.mode;
export const DISPLAY_USER_NAME=authConfig.userName;
export const IS_CLOUD=isRailway;

const sqlite=new DatabaseSync(path.join(directory,'workbench.sqlite'));
sqlite.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
sqlite.exec(`
 CREATE TABLE IF NOT EXISTS records(owner TEXT,id TEXT,type TEXT,data TEXT,version INTEGER,created_at TEXT,updated_at TEXT,deleted_at TEXT,PRIMARY KEY(owner,id));
 CREATE TABLE IF NOT EXISTS revisions(owner TEXT,record_id TEXT,version INTEGER,data TEXT,action TEXT,created_at TEXT,PRIMARY KEY(owner,record_id,version));
 CREATE TABLE IF NOT EXISTS attachments(owner TEXT,id TEXT,name TEXT,mime TEXT,size INTEGER,key TEXT,created_at TEXT,PRIMARY KEY(owner,id));
 CREATE TABLE IF NOT EXISTS public_snapshot(id TEXT PRIMARY KEY,data TEXT,published_at TEXT);
 CREATE TABLE IF NOT EXISTS knowledge_extraction_runs(owner TEXT,id TEXT,data TEXT,created_at TEXT,PRIMARY KEY(owner,id));
 CREATE TABLE IF NOT EXISTS corpus_reading_documents(owner TEXT,id TEXT,source_hash TEXT,data TEXT,updated_at TEXT,PRIMARY KEY(owner,id));
 CREATE TABLE IF NOT EXISTS migration_state(id TEXT PRIMARY KEY,data TEXT);
 CREATE TABLE IF NOT EXISTS workbench_sessions(token_hash TEXT PRIMARY KEY,auth_fingerprint TEXT,created_at TEXT,expires_at TEXT);
`);

// Prune expired or superseded sessions on boot
sqlite.prepare('DELETE FROM workbench_sessions WHERE auth_fingerprint<>? OR expires_at<=?').run(authConfig.tokenHash,new Date().toISOString());

const owner=OWNER_ID;
class Statement{
 constructor(public sql:string,public values:any[]=[]){ }
 bind(...values:any[]){return new Statement(this.sql,values.map(x=>x===undefined?null:x));}
 async all(){return {results:sqlite.prepare(this.sql).all(...this.values),success:true};}
 async first(){return sqlite.prepare(this.sql).get(...this.values)||null;}
 async run(){return {success:true,meta:sqlite.prepare(this.sql).run(...this.values)};}
}
const db={prepare:(sql:string)=>new Statement(sql),async batch(statements:Statement[]){sqlite.exec('BEGIN IMMEDIATE');try{const results=statements.map(s=>({success:true,meta:sqlite.prepare(s.sql).run(...s.values)}));sqlite.exec('COMMIT');return results;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
const bucket={
 async put(key:string,stream:any){const data=await new Response(stream).arrayBuffer();const dest=path.join(directory,'attachments',crypto.createHash('sha256').update(key).digest('hex'));fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,Buffer.from(data));},
 async get(key:string){const dest=path.join(directory,'attachments',crypto.createHash('sha256').update(key).digest('hex'));if(!fs.existsSync(dest))return null;const bytes=fs.readFileSync(dest);return {body:bytes,arrayBuffer:async()=>bytes};},
 async delete(key:string){const dest=path.join(directory,'attachments',crypto.createHash('sha256').update(key).digest('hex'));if(fs.existsSync(dest))fs.unlinkSync(dest);},
};
export const env={DB:db,BUCKET:bucket,SITE_OWNER_EMAIL:'researcher@local'};

function sha256Hex(s:string){return crypto.createHash('sha256').update(s).digest('hex');}
function safeHexEqual(a:string,b:string){
 if(a.length!==b.length||!/^[a-f0-9]+$/i.test(a)||!/^[a-f0-9]+$/i.test(b))return false;
 return crypto.timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));
}

function bearerOf(request:Request){
 const h=request.headers.get('authorization')||'';
 return h.startsWith('Bearer ')?h.slice(7).trim():'';
}
function cookieTokenOf(request:Request){
 return request.headers.get('cookie')?.split(';').map(x=>x.trim()).find(x=>x.startsWith('flood_session='))?.slice(14)||'';
}

export function validToken(token:string){
 if(!token||typeof token!=='string')return false;
 return safeHexEqual(sha256Hex(token),authConfig.tokenHash);
}

const SESSION_TTL_MS=7*24*60*60*1000;
export function createSession(){
 const raw=crypto.randomBytes(32).toString('base64url');
 const now=new Date(),exp=new Date(now.getTime()+SESSION_TTL_MS);
 sqlite.prepare('INSERT INTO workbench_sessions(token_hash,auth_fingerprint,created_at,expires_at) VALUES(?,?,?,?)').run(sha256Hex(raw),authConfig.tokenHash,now.toISOString(),exp.toISOString());
 return {token:raw,maxAge:Math.floor(SESSION_TTL_MS/1000)};
}

function validSessionCookie(raw:string){
 if(!raw)return false;
 const hash=sha256Hex(raw);
 const row:any=sqlite.prepare('SELECT auth_fingerprint,expires_at FROM workbench_sessions WHERE token_hash=?').get(hash);
 if(!row)return false;
 if(row.expires_at<=new Date().toISOString()||!safeHexEqual(String(row.auth_fingerprint||''),authConfig.tokenHash)){
  sqlite.prepare('DELETE FROM workbench_sessions WHERE token_hash=?').run(hash);
  return false;
 }
 return true;
}

export function revokeSession(request:Request){
 const raw=cookieTokenOf(request);
 if(raw)sqlite.prepare('DELETE FROM workbench_sessions WHERE token_hash=?').run(sha256Hex(raw));
}

// Per-IP login failure rate limiter (10 failures / 15 min window)
const LOGIN_WINDOW_MS=15*60*1000;
const LOGIN_MAX_FAILS=10;
const loginFails=new Map<string,number[]>();
export function checkLoginRate(ip:string){
 const now=Date.now(),cutoff=now-LOGIN_WINDOW_MS;
 if(loginFails.size>5000){
  for(const [k,arr] of loginFails){const kept=arr.filter(t=>t>cutoff);if(!kept.length)loginFails.delete(k);else loginFails.set(k,kept);}
 }
 const list=(loginFails.get(ip)||[]).filter(t=>t>cutoff);
 if(list.length>=LOGIN_MAX_FAILS){
  const retryAfter=Math.max(1,Math.ceil((list[0]+LOGIN_WINDOW_MS-now)/1000));
  return {blocked:true,retryAfter};
 }
 return {blocked:false,retryAfter:0};
}
export function recordLoginFailure(ip:string){
 const now=Date.now(),cutoff=now-LOGIN_WINDOW_MS;
 const list=(loginFails.get(ip)||[]).filter(t=>t>cutoff);
 list.push(now);
 loginFails.set(ip,list);
}
export function clearLoginFailures(ip:string){loginFails.delete(ip);}

async function importPack(pack:any,stateId:string){
 const statements:Statement[]=[];
 for(const r of pack.records||[])statements.push(db.prepare('INSERT OR IGNORE INTO records VALUES(?,?,?,?,?,?,?,?)').bind(owner,r.id,r.type,JSON.stringify(r.data),r.version,r.createdAt,r.updatedAt,r.deletedAt||null));
 for(const r of pack.revisions||[])statements.push(db.prepare('INSERT OR IGNORE INTO revisions VALUES(?,?,?,?,?,?)').bind(owner,r.record_id,r.version,typeof r.data==='string'?r.data:JSON.stringify(r.data),r.action,r.created_at));
 for(const r of pack.extractionRuns||[])statements.push(db.prepare('INSERT OR IGNORE INTO knowledge_extraction_runs VALUES(?,?,?,?)').bind(owner,r.id,JSON.stringify(r),r.createdAt));
 for(const r of pack.corpusReading||[])statements.push(db.prepare('INSERT OR IGNORE INTO corpus_reading_documents VALUES(?,?,?,?,?)').bind(owner,r.documentId,r.sourceHash,JSON.stringify(r),r.updatedAt||new Date().toISOString()));
 for(const f of pack.files||[]){const key=owner+'/'+f.id;const content=pack.attachmentContent?.find((x:any)=>x.attachmentId===f.id);if(!content)throw Error('完整备份缺少附件：'+f.name);await bucket.put(key,Buffer.from(content.base64,'base64'));statements.push(db.prepare('INSERT OR IGNORE INTO attachments VALUES(?,?,?,?,?,?,?)').bind(owner,f.id,f.name,f.mime,f.size,key,f.createdAt||f.created_at||new Date().toISOString()));}
 statements.push(db.prepare("INSERT OR IGNORE INTO public_snapshot VALUES('published',?,?)").bind(JSON.stringify(publicEntries(pack.records||[])),new Date().toISOString()));
 statements.push(db.prepare('INSERT OR IGNORE INTO migration_state VALUES(?,?)').bind(stateId,JSON.stringify({records:(pack.records||[]).length,revisions:(pack.revisions||[]).length,documents:(pack.corpusReading||[]).length,runs:(pack.extractionRuns||[]).length,files:(pack.files||[]).length,initializedAt:new Date().toISOString()})));
 await db.batch(statements);
}

// Auto-initialize empty workspace schema state on fresh independent deployments
export function ensureFreshWorkspace(){
 const hasLegacy=sqlite.prepare("SELECT id FROM migration_state WHERE id='full-replica-v1'").get();
 const hasFresh=sqlite.prepare("SELECT id FROM migration_state WHERE id='workspace-init-v1'").get();
 if(hasLegacy||hasFresh)return;
 if(authConfig.mode==='env-token'){
  const json=path.join(directory,'review-workspace.json');
  if(!fs.existsSync(json)){
   // Fresh independent deployment defaults to strictly private (empty public snapshot).
   sqlite.prepare("INSERT OR IGNORE INTO public_snapshot VALUES('published','[]',NULL)").run();
   sqlite.prepare("INSERT OR IGNORE INTO migration_state VALUES('workspace-init-v1',?)").run(JSON.stringify({mode:'clean-empty',initializedAt:new Date().toISOString()}));
  }
 }
}
ensureFreshWorkspace();

export async function initialize(token?:string){
 if(sqlite.prepare("SELECT id FROM migration_state WHERE id='full-replica-v1'").get())return;
 if(authConfig.mode==='env-token'){
  if(sqlite.prepare("SELECT id FROM migration_state WHERE id='workspace-init-v1'").get())return;
  const json=path.join(directory,'review-workspace.json');
  if(fs.existsSync(json)){
   const pack=JSON.parse(fs.readFileSync(json,'utf8'));
   await importPack(pack,'workspace-init-v1');
   return;
  }
  sqlite.prepare("INSERT OR IGNORE INTO public_snapshot VALUES('published','[]',NULL)").run();
  sqlite.prepare("INSERT OR IGNORE INTO migration_state VALUES('workspace-init-v1',?)").run(JSON.stringify({mode:'clean-empty',initializedAt:new Date().toISOString()}));
  return;
 }
 // Legacy owner seed compatibility mode
 if(!token||!validToken(token))throw Error('访问码不正确');
 if(!legacySeed)throw Error('缺少迁移种子文件');
 const json=path.join(directory,'review-workspace.json');
 let pack:any;
 if(fs.existsSync(json)){
  pack=JSON.parse(fs.readFileSync(json,'utf8'));
 }else{
  const key=legacySeed.keyVersion===2?crypto.createHash('sha256').update('flood-private-seed-v2:'+token).digest():Buffer.from(legacySeed.tokenHash,'hex');
  const dec=crypto.createDecipheriv('aes-256-gcm',key,Buffer.from(legacySeed.iv,'hex'));
  dec.setAuthTag(Buffer.from(legacySeed.tag,'hex'));
  pack=JSON.parse(gunzipSync(Buffer.concat([dec.update(Buffer.from(legacySeed.ciphertext,'base64')),dec.final()])).toString());
 }
 await importPack(pack,'full-replica-v1');
}

export function isAuthenticated(request:Request){
 const bearer=bearerOf(request);
 if(bearer&&validToken(bearer))return true;
 return validSessionCookie(cookieTokenOf(request));
}

export async function contextAuth(request:Request,write=false){
 if(!isAuthenticated(request))throw Error('401|请通过研究者管理入口进入');
 if(write){
  const origin=request.headers.get('origin');
  if(origin){
   const originHost=new URL(origin).host;
   const reqHost=request.headers.get('x-forwarded-host')||new URL(request.url).host;
   if(originHost!==reqHost)throw Error('403|请求来源不匹配');
  }
 }
 // For already-initialized DBs this is an immediate no-op; for fresh env-token deployments it ensures clean state.
 await initialize(bearerOf(request)||undefined);
 return {owner,db,bucket};
}

export function sessionInfo(request:Request){
 const manage=isAuthenticated(request);
 return {manage,userName:DISPLAY_USER_NAME,authMode:AUTH_MODE,cloud:IS_CLOUD};
}
