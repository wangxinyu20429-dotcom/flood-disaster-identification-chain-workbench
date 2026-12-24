import type {Spatial} from './spatial';
export type MapStyle=[string,string,string,'raster'|'line'|'fill'|'circle'];
export type MapPlace={id:string;name:string;shortName?:string;group?:string;order?:number;labelOffset?:[number,number];color?:string;xy:[number,number];kind:string;note:string;aliases?:string[];precision:string;method:string;sourceId:string;file:string;page:string;hash:string;geometry?:import('geojson').Geometry};
export type StepMapBinding={hash:string;sourceId?:string;page:string;label:string;quote:string;placeIds:string[];siteIds:string[];relation:string;note:string;features?:{layerKey:string;name?:string}[];primaryFor?:string[]};
export type MapArrow={from:[number,number];to:[number,number];label?:string;group?:string;join?:string;color?:string};
export type MapPack=Spatial&{rasters:Record<string,{url:string;coordinates:[number,number][]}>;collection:import('geojson').FeatureCollection;styles?:MapStyle[];bounds?:[[number,number],[number,number]];focusBounds?:[[number,number],[number,number]];places?:MapPlace[];stepBindings?:StepMapBinding[];arrows?:MapArrow[];unlocated?:{name:string;reason:string}[];disabledByDefault?:string[];labels?:{text:string;xy:[number,number]}[];title?:string;notes?:string;attribution?:string};
export async function validateMapPack(file:Pick<File,'arrayBuffer'>,profile:Spatial,expectedHash=profile.digest){
 const buf=await file.arrayBuffer();
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buf)),x=>x.toString(16).padStart(2,'0')).join('');
 if(hash!==expectedHash)throw Error('图层与登记的文件校验值不一致，请重新导出并登记');
 const data=JSON.parse(new TextDecoder().decode(buf)) as MapPack;
 if(data.eventId!==profile.eventId||data.version!==1||!data.collection?.features?.length||JSON.stringify(data.sites)!==JSON.stringify(profile.sites)||JSON.stringify(data.pairs)!==JSON.stringify(profile.pairs))throw Error('事件或空间分析字段不匹配');
 if(!data.rasters||typeof data.rasters!=='object')throw Error('缺少栅格预览清单');
 const xy=(p:unknown)=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90;
 if(data.styles&&(!Array.isArray(data.styles)||data.styles.length>40||new Set(data.styles.map(x=>x[0])).size!==data.styles.length||data.styles.some(x=>!Array.isArray(x)||x.length!==4||!/^[-a-z0-9_]+$/i.test(x[0])||typeof x[1]!=='string'||!/^#[a-f0-9]{6}$/i.test(x[2])||!['raster','line','fill','circle'].includes(x[3]))))throw Error('地图图层样式无效');
 if(data.bounds&&(!Array.isArray(data.bounds)||data.bounds.length!==2||!data.bounds.every(xy)||data.bounds[0][0]>=data.bounds[1][0]||data.bounds[0][1]>=data.bounds[1][1]))throw Error('地图范围无效');
 if(data.labels&&(!Array.isArray(data.labels)||data.labels.length>100||data.labels.some(x=>typeof x.text!=='string'||x.text.length>120||!xy(x.xy))))throw Error('地图标注无效');
 if(data.focusBounds&&(!Array.isArray(data.focusBounds)||data.focusBounds.length!==2||!data.focusBounds.every(xy)||data.focusBounds[0][0]>=data.focusBounds[1][0]||data.focusBounds[0][1]>=data.focusBounds[1][1]))throw Error('核心区范围无效');
 if(data.places&&(!Array.isArray(data.places)||data.places.length>100||new Set(data.places.map(p=>p.id)).size!==data.places.length||data.places.some(p=>!/^[-a-z0-9_]+$/i.test(p.id)||!xy(p.xy)||['name','kind','note','precision','method','sourceId','file','page','hash'].some(k=>typeof p[k as keyof MapPlace]!=='string'))))throw Error('事件位置参照无效');
 for(const p of data.places||[])if(p.labelOffset&&(!Array.isArray(p.labelOffset)||p.labelOffset.length!==2||p.labelOffset.some(n=>!Number.isFinite(n)||Math.abs(n)>300))||p.color&&!/^#[a-f0-9]{6}$/i.test(p.color)||p.order!==undefined&&!Number.isFinite(p.order)||p.shortName!==undefined&&typeof p.shortName!=='string'||p.group!==undefined&&typeof p.group!=='string')throw Error('位置名称或标签样式无效');
 if(data.stepBindings){
  if(!Array.isArray(data.stepBindings)||data.stepBindings.length>500)throw Error('过程定位对应表无效');
  const keys=new Set<string>();
  for(const b of data.stepBindings){
   if(!b||!b.hash||!/^[a-f0-9]{64}$/i.test(b.hash)||['page','label','quote','relation','note'].some(k=>typeof b[k as keyof StepMapBinding]!=='string'||!b[k as keyof StepMapBinding])||!Array.isArray(b.placeIds)||!Array.isArray(b.siteIds)||b.placeIds.some(id=>!data.places?.some(p=>p.id===id))||b.siteIds.some(id=>!data.sites.some(p=>p.id===id))||b.features?.some(f=>!data.styles?.some(s=>s[0]===f.layerKey)||f.name!==undefined&&typeof f.name!=='string')||b.primaryFor?.some(id=>!b.placeIds.includes(id)))throw Error('过程定位来源或引用对象无效');
   const k=JSON.stringify([b.hash,b.page,b.label,b.quote]);if(keys.has(k))throw Error('过程定位证据重复');keys.add(k);
  }
 }
 if(data.disabledByDefault&&(!Array.isArray(data.disabledByDefault)||data.disabledByDefault.some(k=>!data.styles?.some(s=>s[0]===k))))throw Error('默认关闭图层无效');
 if(data.arrows&&(!Array.isArray(data.arrows)||data.arrows.length>200||data.arrows.some(a=>!a||!xy(a.from)||!xy(a.to)||a.color!==undefined&&!/^#[a-f0-9]{6}$/i.test(a.color)||['label','group','join'].some(k=>a[k as keyof MapArrow]!==undefined&&typeof a[k as keyof MapArrow]!=='string'))))throw Error('过程指示箭头无效');
 if(data.unlocated&&(!Array.isArray(data.unlocated)||data.unlocated.length>100||data.unlocated.some(p=>typeof p.name!=='string'||typeof p.reason!=='string')))throw Error('待定位对象说明无效');
 for(const r of Object.values(data.rasters))if(!r.url?.startsWith('data:image/png;base64,')||!Array.isArray(r.coordinates)||r.coordinates.length!==4||!r.coordinates.every(xy))throw Error('栅格必须是本地PNG预览和有效经纬度');
 return data;
}
