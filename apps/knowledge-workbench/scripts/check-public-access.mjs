import assert from "node:assert/strict";
import {publicEntries} from "../lib/public-snapshot.ts";
const example={id:"record",type:"source",data:{title:"Example",files:["private-attachment"],localFiles:[{path:"private/file"}]},deletedAt:null,version:1};
assert.deepEqual(publicEntries([example])[0].data.files,[]);
assert.deepEqual(publicEntries([example])[0].data.localFiles,[]);
assert.equal(example.data.files.length,1,"Public redaction must not mutate the private original");
assert.equal(publicEntries([{...example,data:{...example.data,demo:true}}]).length,0);
assert.equal(publicEntries([{...example,deletedAt:"archived"}]).length,0);
const origin="http://127.0.0.1:5173";
const html=await(await fetch(origin)).text();assert.ok(html.includes("公开只读"),"Anonymous entry page must render public mode");
let response=await fetch(origin+"/api/public/workspace");assert.equal(response.status,200);
for(const path of ["/api/workspace","/api/files?id=private","/api/backup"]){assert.equal((await fetch(origin+path)).status,401,path);}
assert.equal((await fetch(origin+"/api/public/workspace",{method:"POST",headers:{"Content-Type":"application/json",Origin:origin},body:"{}"})).status,401);
const cookie=(await fetch(origin+"/signin-with-chatgpt?return_to=/",{redirect:"manual"})).headers.get("set-cookie").split(";")[0];
const headers={cookie,Origin:origin,"Content-Type":"application/json"};
async function send(path,data,method="POST"){const r=await fetch(origin+path,{method,headers,body:JSON.stringify(data)}),j=await r.json();assert.equal(r.status,200,JSON.stringify(j));return j;}
const data={title:"本地公开视图隔离检查",sourceType:"数据说明",authors:"",year:"",url:"",doi:"",notes:"Local test only",files:[],localFiles:[{rootId:"zhengzhou720",rootName:"郑州720",path:"README.md",name:"README.md",size:1,lastModified:1}],category:"identification"};
const created=await send("/api/workspace",{type:"source",data});
try{
 await send("/api/public/workspace",{});
 const first=await(await fetch(origin+"/api/public/workspace")).json();const r=first.records.find(x=>x.id===created.id);assert.ok(r);assert.deepEqual(r.data.localFiles,[]);assert.deepEqual(first.files,[]);assert.ok(!first.records.some(x=>x.data.demo));
 await send("/api/workspace",{type:"source",id:created.id,version:1,data:{...data,title:"未发布修改"}});
 const second=await(await fetch(origin+"/api/public/workspace")).json();assert.equal(second.records.find(x=>x.id===created.id).data.title,data.title,"Unpublished edits must not leak into public snapshot");
 const publicHtml=await(await fetch(origin+"/?view=public",{headers:{cookie}})).text();assert.ok(publicHtml.includes("公开只读"));
 console.log("PASS: anonymous browsing, public read API, owner-only publication, private API rejection, attachment/local-path redaction, demo/archive exclusion and snapshot isolation.");
}finally{
 await send("/api/workspace",{id:created.id,version:2},"PATCH");await send("/api/public/workspace",{});
}
