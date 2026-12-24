import {canAdopt,type Candidate,type Material} from './engine.ts';
export function selectCandidates(selected:string[],scope:Candidate[],all:Candidate[]){
 const eligible=new Set(all.filter(canAdopt).map(c=>c.id));
 return [...new Set([...selected,...scope.filter(canAdopt).map(c=>c.id)])].filter(id=>eligible.has(id));
}
export async function submitCandidateBatches(ids:string[],submit:(batch:string[])=>Promise<{created:string[];skipped:string[]}>,onCompleted:(batch:string[],done:number)=>void){
 const unique=[...new Set(ids)];let created=0,skipped=0;
 for(let start=0;start<unique.length;start+=20){const batch=unique.slice(start,start+20),result=await submit(batch);created+=result.created.length;skipped+=result.skipped.length;onCompleted(batch,Math.min(start+batch.length,unique.length));}
 return {created,skipped};
}

export function planMaterialBatches(materials:Material[],mode:'rules'|'deepseek'):Material[][]{
 const maxDocs=mode==='deepseek'?3:20;
 const maxPages=mode==='deepseek'?10:400;
 const maxChars=mode==='deepseek'?42000:500000;
 const chunks:Material[]=[];
 for(const m of materials){
  const readablePages=m.pages.filter(p=>p.text.trim().length>0);
  const totalChars=readablePages.reduce((n,p)=>n+p.text.length,0);
  if(totalChars<10)continue;
  if(readablePages.length<=maxPages&&totalChars<=maxChars){
   chunks.push({...m,pages:readablePages});
   continue;
  }
  let cur:typeof readablePages=[],curChars=0,part=1;
  const flush=()=>{
   if(!cur.length)return;
   chunks.push({...m,documentId:`${m.documentId}#p${part}`,title:m.title,pages:cur});
   part++;cur=[];curChars=0;
  };
  for(const p of readablePages){
   if(cur.length&&(cur.length>=maxPages||curChars+p.text.length>maxChars))flush();
   cur.push(p);curChars+=p.text.length;
  }
  flush();
 }
 const batches:Material[][]=[];
 let curBatch:Material[]=[],bPages=0,bChars=0;
 for(const c of chunks){
  const cChars=c.pages.reduce((n,p)=>n+p.text.length,0);
  if(curBatch.length&&(curBatch.length>=maxDocs||bPages+c.pages.length>maxPages||bChars+cChars>maxChars||curBatch.some(x=>x.documentId.split('#')[0]===c.documentId.split('#')[0]))){
   batches.push(curBatch);curBatch=[];bPages=0;bChars=0;
  }
  curBatch.push(c);bPages+=c.pages.length;bChars+=cChars;
 }
 if(curBatch.length)batches.push(curBatch);
 return batches;
}
