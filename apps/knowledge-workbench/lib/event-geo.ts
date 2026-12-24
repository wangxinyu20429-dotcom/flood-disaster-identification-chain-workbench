import type {Spatial,Site} from "./spatial.ts";

// GeoJSON longitude/latitude in degrees. Never infer a flow path from these points.
export function metres([a,b]:number[],[c,d]:number[]){
 const k=Math.PI/180;
 const h=Math.sin((d-b)*k/2)**2+Math.cos(b*k)*Math.cos(d*k)*Math.sin((c-a)*k/2)**2;
 return Math.round(12742017.6*Math.asin(Math.sqrt(Math.min(1,h))));
}
export async function pointProfile(eventId:string,text:string):Promise<Spatial>{
 if(!eventId||text.length>5000000)throw Error("请提供本事件的点位文件，限 500 万字符。");
 const raw=JSON.parse(text);
 if(raw.eventId&&raw.eventId!==eventId)throw Error("点位文件与当前事件不符");
 if(raw.crs&&!/4326|CRS84/i.test(String(raw.crs?.properties?.name)))throw Error("请先导出 WGS84 经纬度");
 if(raw.type!=="FeatureCollection"||!Array.isArray(raw.features)||!raw.features.length||raw.features.length>500)throw Error("请提供含 1–500 个重点位置的 GeoJSON FeatureCollection");
 const token=(s:unknown)=>typeof s==="string"?s.trim().replace(/[\r\n]/g," ").slice(0,80):"";
 const sites:Site[]=raw.features.map((f:any,i:number)=>{
  const p=f?.properties||{},xy=f?.geometry?.coordinates,name=token(p.name||p.名称);
  if(f?.geometry?.type!=="Point"||!name||!Array.isArray(xy)||!xy.slice(0,2).every(Number.isFinite)||xy.length<2||Math.abs(xy[0])>180||Math.abs(xy[1])>90)throw Error("第 "+(i+1)+" 个要素缺少有效经纬度或 name 名称");
  const aliases=(Array.isArray(p.aliases)?p.aliases:[]).map(token).filter(Boolean).slice(0,12);
  return {id:"P"+(i+1),name,xy:xy.slice(0,2),aliases,district:token(p.district),precision:token(p.precision)||"精度未提供",observed:token(p.date),elev:Number.isFinite(p.elev)?p.elev:null,trackId:"",rail:0,line5:0,pond1km:0};
 });
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text))),v=>v.toString(16).padStart(2,"0")).join("");
 return {eventId,version:1,crs:"EPSG:4326",digest,created:new Date().toISOString(),sites,pairs:[],counts:{sites:sites.length}};
}
export function geoKey(owner:string,event:string){return "chain-points-v1:"+JSON.stringify([owner,event])}
