import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {sourceCategory,validLocalPath} from "../lib/source-categories.ts";
const cat=JSON.parse(readFileSync(new URL("../lib/zhengzhou-catalogue.json",import.meta.url),"utf8"));
assert.equal(sourceCategory({sourceType:"研究论文"}),"uncategorized","Do not infer research role from publication type");
assert.equal(sourceCategory({category:"event"}),"event");
for(const bad of ["../private.txt","a/../../secret","E:/other/file","/secret","a//b","a/./b","a\\..\\b"])assert.equal(validLocalPath(bad),false,bad);
assert.equal(validLocalPath("01_调查报告与新闻/国务院_郑州720调查报告.pdf"),true);
assert.equal(new Set(cat.files.map(x=>x.path)).size,cat.files.length);
assert.ok(cat.files.every(x=>validLocalPath(x.path)&&x.size>=0));
assert.ok(cat.files.filter(x=>x.directory).every(x=>x.format==="GDB"));
assert.ok(cat.files.filter(x=>/EMS模拟|Chen2025|WorldPop/.test(x.path)).every(x=>x.reserve));
const base="http://127.0.0.1:5173",cookie=(await fetch(base+"/signin-with-chatgpt?return_to=/",{redirect:"manual"})).headers.get("set-cookie").split(";")[0];
async function call(data,expected=200){const response=await fetch(base+"/api/workspace",{method:"POST",headers:{cookie,Origin:base,"Content-Type":"application/json"},body:JSON.stringify({type:"source",data})});const r=await response.json();assert.equal(response.status,expected,JSON.stringify(r));return r;}
const ref=cat.files.find(x=>x.path==="README.md");assert.ok(ref);
const data={title:"本地分类索引测试",sourceType:"数据说明",authors:"",year:"",url:"",doi:"",notes:"Local test only",files:[],category:"identification",caseIds:[],localFiles:[{rootId:cat.rootId,rootName:cat.rootName,path:ref.path,name:ref.name,size:ref.size,lastModified:ref.lastModified}]};
await call({...data,category:"imaginary"},400);
await call({...data,localFiles:[{...data.localFiles[0],path:"../outside.md"}]},400);
await call({...data,caseIds:["missing-case-id"]},400);
const created=await call(data);
try{const all=await (await fetch(base+"/api/workspace",{headers:{cookie}})).json();const saved=all.records.find(x=>x.id===created.id);assert.equal(saved.data.category,"identification");assert.equal(saved.data.localFiles[0].path,"README.md");assert.equal(saved.data.files.length,0);const lines=(await (await fetch(base+"/api/backup",{headers:{cookie}})).text()).trim().split("\n").map(JSON.parse);assert.equal(lines[0].records.find(x=>x.id===created.id).data.localFiles[0].rootId,cat.rootId);assert.equal(lines.at(-1).fileCount,lines[0].files.length);
}finally{await fetch(base+"/api/workspace",{method:"PATCH",headers:{cookie,Origin:base,"Content-Type":"application/json"},body:JSON.stringify({id:created.id,version:1})});}
console.log(`PASS: role-based categories, legacy preservation, local path boundary, case ownership, local index persistence/backup; ${cat.files.length} catalogue entries validated.`);
