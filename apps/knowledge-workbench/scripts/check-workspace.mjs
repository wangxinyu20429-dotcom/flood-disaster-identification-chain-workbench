import assert from "node:assert/strict";
import {applicability} from "../lib/domain.ts";
const base="http://127.0.0.1:5173";
const login=await fetch(base+"/signin-with-chatgpt?return_to=/",{redirect:"manual"});
const cookie=login.headers.get("set-cookie")?.split(";")[0];assert.ok(cookie,"Local sign-in must issue a test cookie");
async function req(path,body,method="POST",expected=200){const response=await fetch(base+path,{method:body?method:"GET",headers:{cookie,...(body?{"Content-Type":"application/json",Origin:base}:{} )},body:body?JSON.stringify(body):undefined});const data=await response.json();assert.equal(response.status,expected,JSON.stringify(data));return data;}
const created=[];
try{
 assert.equal((await fetch(base+"/api/workspace")).status,401);
 const s={title:"自动测试资料（本地）",sourceType:"官方报告",authors:"本地测试",year:"2026",url:"https://example.org/",doi:"",notes:"仅供本地测试",files:[]};
 const form=new FormData();form.set("file",new File(["测试附件：原文依据"],"local-evidence.md",{type:"text/markdown"}));
 const fr=await fetch(base+"/api/files",{method:"POST",headers:{cookie,Origin:base},body:form});assert.equal(fr.status,200);const f=await fr.json();s.files=[f.id];
 const a=await req("/api/workspace",{type:"source",data:s});created.push(a.id);
 const k={title:"本地测试条件知识",claim:"教学条件",cause:"A",effect:"B",relation:"功能依赖",topics:"测试",scope:"本地测试",conditions:[{id:"necessary",text:"实际依赖存在",kind:"必要条件"},{id:"exception",text:"有可用备用",kind:"例外条件"}],evidence:[{id:"e",sourceId:a.id,quote:"本地测试摘录",page:"1",stance:"支持"}],progress:"已整理",review:"本人复核",status:"可调用"};
 const b=await req("/api/workspace",{type:"knowledge",data:k});created.push(b.id);
 await req("/api/workspace",{id:b.id,version:1,type:"knowledge",data:{...k,scope:"修改后的边界"}});
 await req("/api/workspace",{id:b.id,version:1,type:"knowledge",data:k},"POST",409);
 const hist=await req("/api/workspace?history="+b.id);assert.equal(hist.length,2);assert.equal(hist[1].data.scope,"本地测试");
 const c=await req("/api/workspace",{type:"case",data:{title:"本地测试洪涝案例",country:"虚构",date:"",summary:"测试",geoContext:"未知",geoUrl:"",geoDate:"",objects:[],events:[],links:[]}});created.push(c.id);
 const trial={title:"测试条件试用",caseId:c.id,knowledgeId:b.id,ruleVersion:1,knowledgeSnapshot:k,geoContext:"未知",geoUrl:"",geoDate:"",checks:k.conditions.map(x=>({id:x.id,status:"未知",note:"",sourceId:""})),result:"信息不足或冲突",interpretation:"测试",factEvidence:[]};
 await req("/api/workspace",{type:"trial",data:trial},"POST",409);
 trial.ruleVersion=2;trial.knowledgeSnapshot={...k,scope:"修改后的边界"};
 await req("/api/workspace",{type:"trial",data:{...trial,result:"明确支持"}},"POST",400);
 const t=await req("/api/workspace",{type:"trial",data:trial});created.push(t.id);
 assert.match(applicability(k,trial.checks),/信息不足/);
 assert.match(applicability(k,[{id:"necessary",status:"支持"},{id:"exception",status:"反驳"}]),/条件相容/);
 assert.match(applicability(k,[{id:"necessary",status:"反驳"}]),/不满足/);
 assert.match(applicability(k,[{id:"necessary",status:"支持"},{id:"exception",status:"支持"}]),/例外条件/);
 const download=await fetch(base+"/api/files?id="+f.id,{headers:{cookie}});assert.equal(await download.text(),"测试附件：原文依据");
 assert.equal((await fetch(base+"/api/files?id="+f.id)).status,401);
 assert.equal((await fetch(base+"/api/workspace",{method:"POST",headers:{cookie,Origin:"https://other.example","Content-Type":"application/json"},body:JSON.stringify({type:"source",data:s})})).status,403);
 const backup=await (await fetch(base+"/api/backup",{headers:{cookie}})).text();const lines=backup.trim().split("\n").map(JSON.parse);assert.equal(lines.at(-1).complete,true);assert.equal(lines.at(-1).fileCount,lines[0].files.length);assert.ok(lines.some(x=>x.attachmentId===f.id));
 const sourceBackup=lines[0].records.find(x=>x.id===a.id),newId=crypto.randomUUID();
 const restored=await req("/api/workspace",{action:"restore",format:"flood-chain-kb/v1",records:[{...sourceBackup,id:newId,data:{...s,title:"本地备份恢复测试"}}],revisions:lines[0].revisions.filter(x=>x.record_id===a.id).map(x=>({...x,record_id:newId}))});assert.equal(restored.imported,1);created.push(newId);
 const second=await req("/api/workspace",{action:"restore",format:"flood-chain-kb/v1",records:[{...sourceBackup,id:newId}],revisions:[]});assert.equal(second.skipped,1);
 const immutable=await req("/api/workspace");assert.equal(immutable.records.find(x=>x.id===t.id).data.ruleVersion,2);
 console.log("PASS: authentication, attachment upload/download, CRUD, version conflict/history, rule snapshot, unknown/exception logic, evidence guards, CSRF, complete backup and merge restore.");
}finally{
 const all=await req("/api/workspace");for(const id of created){const e=all.records.find(x=>x.id===id);if(e&&!e.deletedAt)await req("/api/workspace",{id,version:e.version},"PATCH");}
}
