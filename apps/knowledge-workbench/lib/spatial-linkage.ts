import type {Step,Episode,Spatial} from './spatial';
import type {MapPack,StepMapBinding} from './spatial-pack';
import type {CaseData} from './domain';
import type {ChainRun} from './event-chain';
const norm=(s:string)=>s.normalize('NFKC').replace(/\s/g,'');
/** Binding is to evidence identity, never to an ordinal or a guessed keyword. */
export function bindingForStep(step:Step|undefined,pack:MapPack|undefined){
 if(!step?.hash||!pack?.stepBindings)return undefined;
 const found=pack.stepBindings.filter(b=>b.hash===step.hash&&b.page===step.page&&norm(b.label)===norm(step.label)&&norm(b.quote)===norm(step.quote)&&(!b.sourceId||b.sourceId===step.sourceId));
 return found.length===1?found[0]:undefined;
}
export function stepsForPlace(episode:Episode|undefined,pack:MapPack|undefined,id:string){
 return episode?.steps.flatMap((s,i)=>bindingForStep(s,pack)?.placeIds.includes(id)?[i]:[])||[];
}
export function preferredStep(episode:Episode|undefined,pack:MapPack|undefined,id:string,current:number){
 const indices=stepsForPlace(episode,pack,id);
 if(indices.includes(current))return current;
 return indices.find(i=>bindingForStep(episode!.steps[i],pack)?.primaryFor?.includes(id))??indices[0]??-1;
}
export function featuresForBinding(binding:StepMapBinding,pack:MapPack,s:Spatial):import('geojson').Feature[]{
 const out:import('geojson').Feature[]=[];
 for(const id of binding.placeIds){const p=pack.places?.find(p=>p.id===id);if(p)out.push({type:'Feature',geometry:p.geometry||{type:'Point',coordinates:p.xy},properties:{locationId:id,name:p.shortName||p.name}})}
 for(const id of binding.siteIds){const p=s.sites.find(p=>p.id===id);if(p)out.push({type:'Feature',geometry:{type:'Point',coordinates:p.xy},properties:{siteId:id,name:p.name}})}
 for(const ref of binding.features||[])out.push(...pack.collection.features.filter(f=>f.properties?.layerKey===ref.layerKey&&(!ref.name||f.properties.name===ref.name)));
 return out;
}
export const ARROW_COLORS=['#c92a2a','#0b7285','#7048e8','#d9480f','#2b8a3e','#1c7ed6'];
export type ArrowLegendItem={group:string;color:string;count:number};
function anchorForStep(step:Step|undefined,pack:MapPack|undefined,s:Spatial):[number,number]|undefined{
 if(!step)return undefined;
 const b=bindingForStep(step,pack);
 if(b){
  const pid=b.primaryFor?.[0]||b.placeIds[0];
  const place=pid?pack?.places?.find(p=>p.id===pid):undefined;
  if(place)return place.xy;
  const sid=b.siteIds[0];
  const site=sid?s.sites.find(x=>x.id===sid):undefined;
  if(site)return site.xy;
 }
 if(step.site){const site=s.sites.find(x=>x.id===step.site);if(site)return site.xy}
 return undefined;
}
function curvedSegment(from:[number,number],to:[number,number],bend=0.14):[number,number][]{
 const dx=to[0]-from[0],dy=to[1]-from[1],len=Math.hypot(dx,dy);
 if(len===0)return [from,to];
 const nx=-dy/len,ny=dx/len,offset=len*bend;
 const cx=(from[0]+to[0])/2+nx*offset,cy=(from[1]+to[1])/2+ny*offset;
 const pts:[number,number][]=[],segs=18;
 for(let i=0;i<=segs;i++){
  const t=i/segs,mt=1-t;
  pts.push([mt*mt*from[0]+2*mt*t*cx+t*t*to[0],mt*mt*from[1]+2*mt*t*cy+t*t*to[1]]);
 }
 return pts;
}
/** Build directional event-sequence arrow features from verified episode paths and optional explicit pack arrows. */
export function buildEventArrows(episode:Episode|undefined,pack:MapPack|undefined,s:Spatial):{collection:import('geojson').FeatureCollection<import('geojson').LineString>;legend:ArrowLegendItem[]}{
 const features:import('geojson').Feature<import('geojson').LineString>[]=[];
 const counts=new Map<string,{color:string;count:number}>();
 const bump=(group:string,color:string)=>{const cur=counts.get(group);if(cur)cur.count++;else counts.set(group,{color,count:1})};
 if(pack?.arrows?.length){
  pack.arrows.forEach((a,idx)=>{
   const len=Math.hypot(a.to[0]-a.from[0],a.to[1]-a.from[1]);
   if(len<0.0008)return;
   const group=a.group||'事件过程示意',color=a.color||ARROW_COLORS[idx%ARROW_COLORS.length];
   features.push({type:'Feature',geometry:{type:'LineString',coordinates:curvedSegment(a.from,a.to,0.12)},properties:{group,join:a.join||'',label:a.label||'',color,stepFrom:-1,stepTo:-1,pathIdx:idx}});
   bump(group,color);
  });
 }
 if(episode?.paths?.length){
  episode.paths.forEach((p,pathIdx)=>{
   const isLink=p.title==='跨地点链路';
   const color=isLink?'#b91c1c':(p.title==='关键时序主干'?'#d61f69':ARROW_COLORS[pathIdx%ARROW_COLORS.length]);
   const bendSign=pathIdx%2===0?1:-1;
   let prev:{idx:number;xy:[number,number];label:string}|undefined;
   for(let i=0;i<p.indices.length;i++){
    const idx=p.indices[i],step=episode.steps[idx];
    const xy=anchorForStep(step,pack,s);
    if(!step||!xy)continue;
    if(prev){
     const len=Math.hypot(xy[0]-prev.xy[0],xy[1]-prev.xy[1]);
     if(len>=0.0008){
      const join=p.joins?.[i-1]||'过程顺序';
      features.push({type:'Feature',geometry:{type:'LineString',coordinates:curvedSegment(prev.xy,xy,bendSign*(isLink?0.12:0.09))},properties:{group:p.title,join,fromLabel:prev.label,toLabel:step.label,label:`${prev.label} → ${step.label}`,color,stepFrom:prev.idx,stepTo:idx,pathIdx,isSeq:isLink?0:1}});
      bump(p.title,color);
     }
    }
    prev={idx,xy,label:step.label};
   }
  });
 }
 return {collection:{type:'FeatureCollection',features},legend:[...counts.entries()].map(([group,v])=>({group,color:v.color,count:v.count}))};
}
export function geometryBounds(features:import('geojson').Feature[]):[[number,number],[number,number]]|undefined{
 const points:number[][]=[];
 function coords(v:unknown){if(!Array.isArray(v))return;if(v.length>=2&&typeof v[0]==='number'&&typeof v[1]==='number'){if(Number.isFinite(v[0])&&Number.isFinite(v[1]))points.push(v)}else v.forEach(coords)}
 function geom(g:import('geojson').Geometry|null){if(!g)return;if(g.type==='GeometryCollection')g.geometries.forEach(geom);else coords(g.coordinates)}
 features.forEach(f=>geom(f.geometry));if(!points.length)return;
 return [[Math.min(...points.map(p=>p[0])),Math.min(...points.map(p=>p[1]))],[Math.max(...points.map(p=>p[0])),Math.max(...points.map(p=>p[1]))]];
}

type AnchorItem={id:string;isSite:boolean;name:string;aliases:string[];xy:[number,number]};
function parseTimeSortKey(t:string):number{
 const s=(t||'').normalize('NFKC').trim();
 if(!s)return Number.MAX_SAFE_INTEGER;
 const full=s.match(/(20\d{2})[-/年](\d{1,2})[-/月](\d{1,2})日?(?:[^\d]{0,4}(\d{1,2})[:：时](\d{1,2})?)?/);
 if(full)return (+full[1]*1e8)+(+full[2]*1e6)+(+full[3]*1e4)+((+(full[4]??12))*100)+(+(full[5]??0));
 const md=s.match(/(\d{1,2})[-/月](\d{1,2})日?(?:[^\d]{0,4}(\d{1,2})[:：时](\d{1,2})?)?/);
 if(md)return (2025*1e8)+(+md[1]*1e6)+(+md[2]*1e4)+((+(md[3]??12))*100)+(+(md[4]??0));
 const dOnly=s.match(/(\d{1,2})日(?:[^\d]{0,4}(\d{1,2})[:：时](\d{1,2})?)?/);
 if(dOnly)return (2025*1e8)+(7*1e6)+(+dOnly[1]*1e4)+((+(dOnly[2]??12))*100)+(+(dOnly[3]??0));
 // Undated clock-only times (e.g. "6时30分") must sort AFTER full dates, never before July 26!
 const hm=s.match(/(\d{1,2})[:：时](\d{1,2})/);
 if(hm)return (2099*1e8)+(1*1e6)+(1*1e4)+(+hm[1]*100)+(+hm[2]);
 return Number.MAX_SAFE_INTEGER-1;
}
function laneOf(text:string):string{
 if(/救援|抢修|抢通|转移|疏散|调度|泄洪|开启|启动|恢复|响应|停运|避险/.test(text))return '运行与处置';
 if(/遇难|死亡|失联|被困|伤亡|群众|人员|老人|受灾/.test(text))return '人员影响';
 if(/水库|河道|洪峰|水位|漫溢|溃口|来水|泄流|淹没|水毁|桥梁|道路|堤|管涌|积水/.test(text))return '水流与工程';
 return '降雨与灾情';
}
function collectAnchors(s:Spatial,pack?:MapPack):AnchorItem[]{
 const out:AnchorItem[]=[];
 const seen=new Set<string>();
 for(const p of pack?.places||[]){
  const names=[p.name,p.shortName||'',...(p.aliases||[])].filter(n=>n&&n.trim().length>=2);
  if(!names.length)continue;
  out.push({id:p.id,isSite:false,name:p.shortName||p.name,aliases:names,xy:p.xy});
  seen.add(norm(p.name));
 }
 for(const site of s.sites){
  const names=[site.name,...(site.aliases||[])].filter(n=>n&&n.trim().length>=2);
  if(!names.length||seen.has(norm(site.name)))continue;
  out.push({id:site.id,isSite:true,name:site.name,aliases:names,xy:site.xy});
 }
 return out;
}
function matchAnchors(text:string,anchors:AnchorItem[]):AnchorItem[]{
 const hay=norm(text);
 if(!hay)return [];
 const hits:Array<{a:AnchorItem;pos:number;len:number}>=[];
 for(const a of anchors){
  let bestPos=Infinity,bestLen=0;
  for(const alias of a.aliases){
   const needle=norm(alias);
   if(needle.length<2)continue;
   const idx=hay.indexOf(needle);
   if(idx>=0&&(needle.length>bestLen||(needle.length===bestLen&&idx<bestPos))){bestPos=idx;bestLen=needle.length;}
  }
  if(bestLen>0)hits.push({a,pos:bestPos,len:bestLen});
 }
 return hits.sort((x,y)=>x.pos-y.pos||y.len-x.len).map(x=>x.a);
}
function siteIdForAnchor(a:AnchorItem,s:Spatial):string{
 if(a.isSite)return a.id;
 const byCoord=s.sites.find(x=>Math.hypot(x.xy[0]-a.xy[0],x.xy[1]-a.xy[1])<0.002);
 if(byCoord)return byCoord.id;
 const byName=s.sites.find(x=>norm(x.name)===norm(a.name)||a.aliases.some(al=>norm(x.name)===norm(al)));
 return byName?.id||'';
}
/** Automatically derive map timeline steps and directional event paths from existing run or archived case records. */
export function buildAutoEpisode(s:Spatial,pack:MapPack|undefined,data?:CaseData,run?:ChainRun,title=""):Episode|undefined{
 const anchors=collectAnchors(s,pack);
 if(!anchors.length)return undefined;
 const rawSteps:(Step&{sortKey:number;anchorId:string;isLink?:boolean;fromAnchor?:string;toAnchor?:string})[]=[];
 const seen=new Set<string>();
 const add=(entry:{time:string;label:string;quote:string;page:string;sourceId?:string;file?:string;hash?:string;origin?:string;fromText?:string;toText?:string})=>{
  const full=[entry.fromText||'',entry.toText||'',entry.label,entry.quote].join(' ');
  const hitList=matchAnchors(full,anchors);
  if(!hitList.length)return;
  const fromHits=entry.fromText?matchAnchors(entry.fromText,anchors):[];
  const toHits=entry.toText?matchAnchors(entry.toText,anchors):[];
  const primary=(toHits[0]||fromHits[0]||hitList[0]);
  const cleanLabel=entry.label.replace(/\s+/g,' ').trim().slice(0,56);
  if(cleanLabel.length<4)return;
  const dedupKey=JSON.stringify([primary.id,entry.time,cleanLabel.slice(0,22)]);
  if(seen.has(dedupKey))return;
  seen.add(dedupKey);
  const cross=fromHits[0]&&toHits[0]&&fromHits[0].id!==toHits[0].id;
  rawSteps.push({
   time:(entry.time||'').trim().slice(0,32),
   label:cleanLabel,
   site:siteIdForAnchor(primary,s),
   page:entry.page||'',
   quote:entry.quote||cleanLabel,
   lane:laneOf(cleanLabel+' '+(entry.quote||'')),
   sourceId:entry.sourceId||'',
   file:entry.file||'',
   hash:entry.hash||'',
   origin:entry.origin||'自动匹配',
   note:`自动定位至「${primary.name}」${cross?`（链路跨地点：${fromHits[0].name} → ${toHits[0].name}）`:''}`,
   sortKey:parseTimeSortKey(entry.time),
   anchorId:primary.id,
   ...(cross?{isLink:true,fromAnchor:fromHits[0].id,toAnchor:toHits[0].id}:{}),
  });
 };

 const objMap=new Map((data?.objects||[]).map(o=>[o.id,o.name]));
 if(run?.results?.length){
  for(const r of run.results){
   if(r.kind==='check')continue;
   const src=run.inputs[r.source];
   const lbl=r.kind==='link'?`${r.fromZh||r.from} → ${r.toZh||r.to}`:[r.fromZh||r.from,r.toZh||r.to].filter(Boolean).join('：');
   add({time:r.time,label:lbl,quote:r.quote,page:r.page,sourceId:src?.sourceId,file:src?.file,hash:src?.hash,origin:run.engine,fromText:r.fromZh||r.from,toText:r.toZh||r.to});
  }
 }else if(data?.reviewedNetwork?.relations?.length){
  for(const rel of data.reviewedNetwork.relations){
   if(rel.decision==='明确否定'||rel.decision==='移出主图')continue;
   const ref=rel.refs?.[0],src=ref?data.reviewedNetwork.sources[ref[0]]:undefined;
   const f=rel.inputs.join('、'),t=rel.outputs.join('、');
   add({time:rel.time,label:`${f} → ${t}`,quote:ref?.[2]||rel.original||'',page:ref?.[1]||'',sourceId:src?.sourceId,file:src?.file,hash:src?.hash,origin:data.reviewedNetwork.engine,fromText:f,toText:t});
  }
 }else if(data){
  for(const l of data.links||[]){
   const f=objMap.get(l.from)||l.from,t=objMap.get(l.to)||l.to;
   add({time:(l as any).reportedTime||'',label:`${f} → ${t}`,quote:(l as any).originalQuote||l.quote||'',page:(l as any).page||'',sourceId:l.sourceId,file:(l as any).sourceFile||'',hash:(l as any).sourceSha256||'',origin:(l as any).engine||'档案关系',fromText:f,toText:t});
  }
  for(const e of data.events||[]){
   const nm=objMap.get(e.object)||(e as any).subject||'';
   add({time:e.time||'',label:[nm,e.state].filter(Boolean).join('：'),quote:(e as any).originalQuote||e.quote||'',page:(e as any).page||'',sourceId:e.sourceId,file:(e as any).sourceFile||'',hash:(e as any).sourceSha256||'',origin:(e as any).engine||'档案事件',fromText:nm,toText:e.state});
  }
 }

 if(!rawSteps.length)return undefined;
 // Ensure broad geographic coverage: pick up to 3 best steps per anchor (dated first), capped at 24 steps.
 rawSteps.sort((a,b)=>a.sortKey-b.sortKey||Number(!!b.isLink)-Number(!!a.isLink));
 const byAnchor=new Map<string,number>();
 const picked=rawSteps.filter(st=>{
  const c=byAnchor.get(st.anchorId)||0;
  if(c>=3)return false;
  byAnchor.set(st.anchorId,c+1);
  return true;
 }).slice(0,24);

 // Keep map arrows crisp and non-spaghetti:
 // 1. Always show deduplicated explicit cross-site causal links (A -> B).
 // 2. Only when few cross-site links exist, draw a concise, non-repeating backbone (max 6 edges, no ping-pong).
 const seenPair=new Set<string>();
 const extraArrows:{from:string;to:string;label:string}[]=[];
 for(const st of picked){
  if(st.isLink&&st.fromAnchor&&st.toAnchor){
   const k=st.fromAnchor+'->'+st.toAnchor;
   if(!seenPair.has(k)){seenPair.add(k);extraArrows.push({from:st.fromAnchor,to:st.toAnchor,label:st.label});}
  }
 }
 const paths:NonNullable<Episode['paths']>=[];
 const steps:Step[]=picked.map(({sortKey:_s,anchorId:_a,isLink:_i,fromAnchor:_f,toAnchor:_t,...rest})=>rest);
 // First emit explicit cross-site causal link arrows (each pair deduplicated)
 for(const ea of extraArrows.slice(0,10)){
  const a=anchors.find(x=>x.id===ea.from),b=anchors.find(x=>x.id===ea.to);
  if(!a||!b)continue;
  const sa=siteIdForAnchor(a,s),sb=siteIdForAnchor(b,s);
  if(!sa||!sb||sa===sb)continue;
  let ia=steps.findIndex(x=>x.site===sa),ib=steps.findIndex(x=>x.site===sb);
  const srcStep=picked.find(p=>p.isLink&&p.fromAnchor===ea.from&&p.toAnchor===ea.to);
  if(ia<0&&srcStep){ia=steps.length;steps.push({time:srcStep.time,label:ea.label.split('→')[0]?.trim()||a.name,site:sa,page:srcStep.page,quote:srcStep.quote,lane:'降雨与灾情',sourceId:srcStep.sourceId,file:srcStep.file,hash:srcStep.hash,origin:srcStep.origin,note:`链路起点「${a.name}」`});}
  if(ib<0&&srcStep){ib=steps.length;steps.push({time:srcStep.time,label:ea.label.split('→')[1]?.trim()||b.name,site:sb,page:srcStep.page,quote:srcStep.quote,lane:'水流与工程',sourceId:srcStep.sourceId,file:srcStep.file,hash:srcStep.hash,origin:srcStep.origin,note:`链路终点「${b.name}」`});}
  if(ia>=0&&ib>=0&&ia!==ib){
   paths.push({title:'跨地点链路',indices:[ia,ib],joins:['链路指向']});
  }
 }
 // Only draw a short chronological backbone when explicit cross-site links are fewer than 3 (avoids 18-arrow bird's nest!).
 if(paths.length<3){
  const visited=new Set<string>(),seqIndices:number[]=[],seqJoins:string[]=[];
  picked.forEach((st,i)=>{
   if(!st.site||visited.has(st.anchorId)||seqIndices.length>=6)return;
   // Only chain dated events so undated entries don't jump randomly across counties.
   if(st.sortKey>=2099*1e8&&seqIndices.length>=2)return;
   visited.add(st.anchorId);
   seqIndices.push(i);
   if(seqIndices.length>1)seqJoins.push(st.time?'时序':'过程顺序');
  });
  if(seqIndices.length>=2)paths.push({title:'关键时序主干',indices:seqIndices,joins:seqJoins});
 }
 return {
  focus:(title||'事件过程').slice(0,40),
  steps,
  paths:paths.length?paths:undefined,
  sourceId:steps[0].sourceId||'',
  file:steps[0].file||'',
  hash:steps[0].hash||'',
  engine:run?.engine||data?.reviewedNetwork?.engine||'auto-spatial-link/1.0',
  date:run?.date||new Date().toISOString(),
  digest:s.digest,
  runId:run?.id||data?.reviewedNetwork?.runId||'',
  context:'自动从已识链记录匹配核验地点生成；箭头表示记录的过程顺序或跨地点链路，不替代水力流向实测。',
 };
}
