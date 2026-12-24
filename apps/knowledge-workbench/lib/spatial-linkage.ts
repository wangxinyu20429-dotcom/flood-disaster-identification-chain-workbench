import type {Step,Episode,Spatial} from './spatial';
import type {MapPack,StepMapBinding} from './spatial-pack';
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
   const color=ARROW_COLORS[pathIdx%ARROW_COLORS.length];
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
      features.push({type:'Feature',geometry:{type:'LineString',coordinates:curvedSegment(prev.xy,xy,bendSign*0.13)},properties:{group:p.title,join,fromLabel:prev.label,toLabel:step.label,label:`${prev.label} → ${step.label}`,color,stepFrom:prev.idx,stepTo:idx,pathIdx}});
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
