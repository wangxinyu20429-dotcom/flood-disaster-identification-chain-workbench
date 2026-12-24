/** Local, key-free scan of every available text document. No semantic-reading claim. */
import fs from 'node:fs/promises';
import path from 'node:path';
import {extractKnowledge} from '../apps/knowledge-workbench/lib/extraction/engine.ts';
const flag=process.argv.indexOf('--corpus');if(flag<0||!process.argv[flag+1])throw new Error('Use --corpus <private corpus directory>');
const root=path.resolve(process.argv[flag+1]),manifest=JSON.parse(await fs.readFile(path.join(root,'manifest.json'),'utf8'));await fs.mkdir(path.join(root,'rules'),{recursive:true});const stats=[];
for(const d of manifest.documents){
 if(!['.pdf','.md','.html','.txt','.doc'].includes(d.extension))continue;
 try{
  const extracted=JSON.parse(await fs.readFile(path.join(root,'documents',d.documentId+'.json'),'utf8'));
  const kind=d.origin==='Zotero'||d.extension==='.pdf'&&!/调查报告|目录|格式说明/.test(d.title)?'literature':/新华|人民|交警|广播/.test(d.title)?'news':/README|说明|目录/.test(d.title)?'data_note':'event_report';
  const material={documentId:d.documentId,title:d.title,kind,sourceSha256:d.sha256,pages:extracted.pages.map(p=>({id:p.id,label:p.label,text:p.text}))};
  const run=await extractKnowledge({title:'全源规则扫描：'+d.title.slice(0,250),materials:[material]});
  await fs.writeFile(path.join(root,'rules',d.documentId+'.json'),JSON.stringify(run));stats.push({documentId:d.documentId,pages:material.pages.length,characters:material.pages.reduce((n,p)=>n+p.text.length,0),candidates:run.candidates.length,kind});
 }catch(e){stats.push({documentId:d.documentId,error:e.message});}
}
await fs.writeFile(path.join(root,'rules_stats.json'),JSON.stringify(stats,null,2));console.log(JSON.stringify({documents:stats.length,failed:stats.filter(r=>r.error).length,candidates:stats.reduce((n,r)=>n+(r.candidates||0),0),note:'规则候选数，不是专家已审知识数。'}));
if(stats.some(r=>r.error))process.exitCode=1;
