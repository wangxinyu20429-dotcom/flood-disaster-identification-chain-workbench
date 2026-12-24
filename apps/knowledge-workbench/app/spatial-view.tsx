"use client";
import {useEffect,useRef,useState} from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type {Spatial,Episode} from "../lib/spatial";
import {validProfile,pairOf,facts} from "../lib/spatial";
import {useLocalFiles} from "./local-files";
import "./spatial.css";
import {validateMapPack,type MapPack,type MapPlace} from '../lib/spatial-pack';
import type {Study} from '../lib/spatial';
import {bindingForStep,buildAutoEpisode,buildEventArrows,featuresForBinding,geometryBounds,preferredStep} from '../lib/spatial-linkage';
import type {CaseData} from '../lib/domain';
import type {ChainRun} from '../lib/event-chain';
import type {StepMapBinding} from '../lib/spatial-pack';
import {layoutPlaceLabels} from '../lib/spatial-labels';
import {
 addGlobalBaseLayers,
 fallbackCameraForEvent,
 GLOBAL_DEM_ATTRIBUTION,
 GLOBAL_DEM_HILLSHADE_ID,
 GLOBAL_DEM_RELIEF_ID,
 GLOBAL_DEM_SOURCE_ID,
 GLOBAL_TOPO_ATTRIBUTION,
 GLOBAL_TOPO_LAYER_ID,
 GLOBAL_TOPO_SOURCE_ID,
} from '../lib/global-dem';

type Pack=MapPack;
const layers:[string,string,string,string][]=[
 ["terrain","地形","#a9bfa3","raster"],["population","人口","#d77735","raster"],
 ["zhengzhou_counties_4547","区县","#8e9e9b","line"],["zhengzhou_water","水面","#8cc9e3","fill"],
 ["osm_facility_areas_2026","设施范围","#cba89b","fill"],["local_image_envelopes","影像外框","#a37b4c","line"],
 ["osm_roads_2026","道路","#abb7b5","line"],["zhengzhou_rivers","河网","#6ab0cf","line"],["zhengzhou_major_rivers","主要河流","#3686c3","line"],
 ["bridge_segments","桥梁及高架","#8959a4","line"],["metro","其他及未命名地铁线","#7b899b","line"],["line5","地铁5号线","#b64189","line"],
 ["traffic_unique_place_refs","通报位置","#975bb9","circle"],["zhengzhou_stations","水文站","#186a6e","circle"],["era5_grid_references","气象格点","#988748","circle"],
 ["important_facilities","设施","#cc5363","circle"],["pond","积水","#0789cd","circle"],["collapse","塌方","#da742a","circle"]];
const startOn=["important_facilities","pond","terrain","zhengzhou_counties_4547","zhengzhou_water","osm_roads_2026","zhengzhou_rivers","zhengzhou_major_rivers","metro","line5"];
const localRef=(name:string)=>({rootId:"zhengzhou720",rootName:"郑州720",name,path:"09_空间识链/"+name,size:0,lastModified:0});
export async function readProfile(read:ReturnType<typeof useLocalFiles>["read"]){
 const s=JSON.parse(await (await read(localRef("summary.json"))).text());
 if(!validProfile(s,"zhengzhou720"))throw Error("图层摘要格式或事件不符");
 return s as Spatial;
}
export const validatePack=validateMapPack;
type Props={s:Spatial;episode?:Episode;site:string;onSite:(id:string)=>void;step:number;onStep:(i:number)=>void;open:(id:string)=>void;wide?:boolean;embedded?:Pack;mapFile?:Study['map'];eventTitle?:string;eventLocation?:string;caseData?:CaseData;run?:ChainRun};
export function SpatialView({s,site,onSite,episode,step,onStep,open,wide,embedded,mapFile,eventTitle,eventLocation,caseData,run}:Props){
 const general=s.crs==="EPSG:4326";
 const local=useLocalFiles();
 const [pack,setPack]=useState<Pack|undefined>(embedded),[msg,setMsg]=useState(""),[error,setError]=useState(""),[pick,setPick]=useState(""),[on,setOn]=useState(startOn);
 const mapLayers=pack?.styles||layers;
 useEffect(()=>{if(pack?.styles)setOn(pack.styles.map(x=>x[0]).filter(k=>!pack.disabledByDefault?.includes(k)))},[pack]);
 const [pickedPlace,setPickedPlace]=useState<MapPlace>(),[showPlaces,setShowPlaces]=useState(true),[showArrows,setShowArrows]=useState(true);
 const [showGlobalDem,setShowGlobalDem]=useState(true),[showGlobalTopo,setShowGlobalTopo]=useState(true);
 const [selectedPlaces,setSelectedPlaces]=useState<string[]>([]),[selectedSites,setSelectedSites]=useState<string[]>([]),[selectionNote,setSelectionNote]=useState('');
 const effectiveEpisode=episode?.steps.length?episode:(general&&(s.sites.length||pack?.places?.length)?buildAutoEpisode(s,pack,caseData,run,eventTitle):episode);
 const usesLocalStep=!episode?.steps.length&&!!effectiveEpisode?.steps.length;
 const [localStep,setLocalStep]=useState(-1);
 const activeStep=usesLocalStep?localStep:step;
 const selectStep=(i:number)=>{
  if(usesLocalStep){
   setLocalStep(i);
   const st=effectiveEpisode?.steps[i];
   if(st?.site)onSite(st.site);else if(i<0)onSite("");
  }else onStep(i);
 };
 const orderedPlaces=[...pack?.places||[]].sort((a,b)=>(a.order??100)-(b.order??100));
 const arrowData=buildEventArrows(effectiveEpisode,pack,s);
 const interaction=useRef({episode:effectiveEpisode,step:activeStep,onStep:selectStep});interaction.current={episode:effectiveEpisode,step:activeStep,onStep:selectStep};
 const selection=useRef<{features:import('geojson').Feature[];places:string[];sites:string[];camera:import('geojson').Feature[]}>({features:[],places:[],sites:[],camera:[]});
 const mapMode=useRef('core'),showPlaceLabels=useRef(showPlaces);showPlaceLabels.current=showPlaces;
 const showArrowLines=useRef(showArrows);showArrowLines.current=showArrows;
 const showDemRef=useRef(showGlobalDem);showDemRef.current=showGlobalDem;
 const showTopoRef=useRef(showGlobalTopo);showTopoRef.current=showGlobalTopo;
 const fallbackCam=fallbackCameraForEvent(eventTitle||episode?.focus||"",eventLocation||"");
 const box=useRef<HTMLDivElement>(null),map=useRef<maplibregl.Map|null>(null),cb=useRef(onSite);
 const layoutLabels=useRef<()=>void>(()=>{});
 cb.current=onSite;
 const active=s.sites.find(v=>v.id===site||selectedSites.includes(v.id)),cur=activeStep>=0?effectiveEpisode?.steps[activeStep]:undefined;
 const [other,setOther]=useState("S05");
 const compare=general?(s.sites.find(x=>x.id===other&&x.id!==site)?.id||s.sites.find(x=>x.id!==site)?.id||""):other===site?(site==="S04"?"S05":"S04"):other;
 const pair=pairOf(s,site,compare);
 const second=s.sites.find(v=>v.id===compare);
 async function load(file?:File){
  try{
   setMsg("正在校验图层…");
   const result=await validatePack(file||await local.read(mapFile?.file||localRef("layers.json")),s,mapFile?.sha256||s.digest);
   setPack(result);setMsg("");
  }catch(e){setMsg((e as Error).message)}
 }
 const root=local.roots[0]?.handle;
 useEffect(()=>{
  if(embedded||general&&!mapFile||!s.sites.length)return;
  setPack(undefined);
  if(!root)return;
  let live=true;
  void (root as any).queryPermission({mode:"read"}).then(async (x:string)=>{
   if(!live||x!=="granted")return;
   const data=await validatePack(await local.read(mapFile?.file||localRef("layers.json")),s,mapFile?.sha256||s.digest);
   if(live){setPack(data);setMsg("")}
  }).catch((e:Error)=>{if(live)setMsg(e.message)});
  return ()=>{live=false};
 },[root,embedded,s.digest,mapFile?.sha256,mapFile?.file.path]);
 const initialSite=useRef(site);initialSite.current=site;
 const district=episode?.context.match(/([\u4e00-\u9fa5]{2,4}[区市县])仅作行政区参考/)?.[1];
 const zone=useRef(district);zone.current=district;
 const enabled=useRef(on);enabled.current=on;
 function fitFeatures(features:import('geojson').Feature[]){const b=geometryBounds(features);if(!b)return;if(b[0][0]===b[1][0]&&b[0][1]===b[1][1])map.current?.easeTo({center:b[0],zoom:general?11.2:13,duration:300});else map.current?.fitBounds(b,{padding:60,maxZoom:general?11.5:13.5,duration:300})}
 function paintSelection(){
  const m=map.current;if(!m)return;
  const source=m.getSource('selected-locations') as maplibregl.GeoJSONSource|undefined;source?.setData({type:'FeatureCollection',features:selection.current.features});
  box.current?.querySelectorAll<HTMLElement>('[data-map-place]').forEach(el=>{const yes=selection.current.places.includes(el.dataset.mapPlace!);el.classList.toggle('isLinked',yes);el.querySelector('button')?.setAttribute('aria-pressed',String(yes))});
  box.current?.querySelectorAll<HTMLElement>('.geoPin[data-place]').forEach(el=>el.classList.toggle('isLinked',selection.current.sites.includes(el.dataset.place!)));
  requestAnimationFrame(()=>layoutLabels.current());
 }
 function showSelection(features:import('geojson').Feature[],placeIds:string[],siteIds:string[],camera=features){selection.current={features,places:placeIds,sites:siteIds,camera};setSelectedPlaces(placeIds);setSelectedSites(siteIds);paintSelection();fitFeatures(camera)}
 function focusBinding(b:StepMapBinding){
  if(!pack)return;mapMode.current='step';const fs=featuresForBinding(b,pack,s);
  const sites=fs.filter(f=>f.properties?.siteId),points=fs.filter(f=>f.properties?.locationId&&f.geometry?.type==='Point'),objects=fs.filter(f=>f.properties?.locationId);
  showSelection(fs,b.placeIds,b.siteIds,sites.length?sites:points.length?points:objects.length?objects:fs);
  setPickedPlace(old=>pack.places?.find(p=>p.id===old?.id&&b.placeIds.includes(p.id))||pack.places?.find(p=>b.placeIds.includes(p.id)));
  setSelectionNote(b.relation+' · '+b.note);setPick('');
 }
 function chooseSite(id:string){const e=interaction.current.episode,index=e?.steps.findIndex(t=>bindingForStep(t,pack)?.siteIds.includes(id))??-1;if(general&&index>=0){interaction.current.onStep(index);const b=bindingForStep(e!.steps[index],pack);if(b)focusBinding(b)}else cb.current(id)}
 function locate(id:string){
  const v=s.sites.find(x=>x.id===id);
  if(v)map.current?.easeTo({center:v.xy,zoom:13,duration:360});
  else if(general){
   const place=pack?.places?.find(p=>p.id===mapMode.current);
   if(place){map.current?.easeTo({center:place.xy,zoom:13.5,duration:300});return}
   if(mapMode.current==='core'&&pack?.focusBounds){map.current?.fitBounds(pack.focusBounds,{padding:40,maxZoom:13,duration:0});return}
   if(pack?.bounds){map.current?.fitBounds(pack.bounds,{padding:40,maxZoom:13,duration:0});return}
   if(!s.sites.length){map.current?.easeTo({center:fallbackCam.center,zoom:fallbackCam.zoom,duration:260});return}
   const bounds=new maplibregl.LngLatBounds();
   s.sites.forEach(x=>bounds.extend(x.xy));
   map.current?.fitBounds(bounds,{padding:48,maxZoom:13,duration:0});
  }
  else if(zone.current&&pack){
   const area=pack.collection.features.find(f=>f.properties?.layerKey==="zhengzhou_counties_4547"&&f.properties.name===zone.current);
   if(area&&area.geometry.type==="Polygon"){
    const bounds=new maplibregl.LngLatBounds();
    for(const pt of area.geometry.coordinates[0])bounds.extend([pt[0],pt[1]]);
    if(!bounds.isEmpty()){map.current?.fitBounds(bounds,{padding:30,duration:260});return}
   }
   map.current?.fitBounds([[112.75,34.2],[114.23,35]],{padding:24,duration:300})
  }
  else if(episode?.context&&!id)map.current?.fitBounds([[112.75,34.2],[114.23,35]],{padding:24,duration:300});
  else map.current?.fitBounds([[113.49,34.63],[113.72,34.84]],{padding:32,duration:300});
 }
 useEffect(()=>{
  if(!box.current)return;
  const dom=box.current;
  let m:maplibregl.Map;
  try{
   m=new maplibregl.Map({container:dom,style:{version:8,sources:{},layers:[{id:"paper",type:"background",paint:{"background-color":"#edf3f1"}}]},center:general?(s.sites[0]?.xy||fallbackCam.center):[113.625,34.773],zoom:general?(s.sites.length?11.7:fallbackCam.zoom):11.7,attributionControl:false,renderWorldCopies:false,dragRotate:false});
  }catch{setError("当前浏览器不能启动 WebGL 地图，可在下方核对地点和过程。");return}
  map.current=m;
  const observer=new ResizeObserver(()=>m.resize());observer.observe(dom);
  m.addControl(new maplibregl.NavigationControl({showCompass:false}),"top-right");
  m.addControl(new maplibregl.ScaleControl({unit:"metric"}));
  m.on("error",e=>{
   const sid=(e as {sourceId?:string}).sourceId;
   if(sid===GLOBAL_DEM_SOURCE_ID||sid===GLOBAL_TOPO_SOURCE_ID)return;
   setError((e.error?.message||"").slice(0,160));
  });
  m.on("load",()=>{
   addGlobalBaseLayers(m,{showDem:showDemRef.current,showTopo:showTopoRef.current});
   if(pack){
    m.addSource("case",{type:"geojson",data:pack.collection,tolerance:.3});
    for(const [key,,color,type] of mapLayers){
     const layout={visibility:enabled.current.includes(key)?"visible" as const:"none" as const};
     if(type==="raster"){
      const a=pack.rasters[key];if(!a?.url?.startsWith("data:image/png;base64,"))continue;
      m.addSource(key,{type:"image",url:a.url,coordinates:a.coordinates as [[number,number],[number,number],[number,number],[number,number]]});
      m.addLayer({id:key,type:"raster",source:key,layout,paint:{"raster-opacity":key==="terrain"?.88:.78}});
      continue;
     }
     const common={id:key,source:"case",layout,filter:["==",["get","layerKey"],key] as maplibregl.FilterSpecification};
     if(type==="circle")m.addLayer({...common,type,paint:{"circle-color":color,"circle-radius":["interpolate",["linear"],["zoom"],8,2.5,14,6],"circle-stroke-color":"white","circle-stroke-width":1}});
     else if(type==="line"){
      const isRoad=key==="roads";
      const lineWidth:maplibregl.ExpressionSpecification|number=isRoad?["match",["get","fclass"],"motorway",2.0,"trunk",1.7,"primary",1.4,"secondary",1.1,"tertiary",0.8,0.75]:key==="line5"||key==='event-left-levee'?3:key==="bridges"?2.2:key==="osm_roads_2026"?.9:key==="zhengzhou_major_rivers"||key==="main-rivers"?2.5:key==="city"?1.8:key==="counties"?1.15:key==="railways"?1.4:1.3;
      const paint:maplibregl.LineLayerSpecification['paint']={"line-color":color,"line-width":lineWidth,"line-opacity":key==="rivers"?.78:.88};
      if(key==="railways")paint["line-dasharray"]=[3,2];
      m.addLayer({...common,type,paint});
     }
     else m.addLayer({...common,type:"fill",paint:{"fill-color":color,"fill-opacity":key==='study'?.28:key==='basins'?.18:key==='hard-hit'?.2:key.startsWith('event-')||key.startsWith('flood-')?.32:.74}});
     if(type==='fill'&&key==='study'){
      m.addLayer({...common,id:key+'-casing',type:'line',paint:{'line-color':'#ffffff','line-width':5.5,'line-opacity':0.9}});
      m.addLayer({...common,id:key+'-outline',type:'line',paint:{'line-color':color,'line-width':3.4,'line-opacity':0.98,'line-dasharray':[5,2]}});
     }
    }
    m.on("click",e=>{
     const arrowHit=m.queryRenderedFeatures(e.point).find(x=>x.source==="event-arrows");
     if(arrowHit){const p=arrowHit.properties;setPick([p.group,p.join,p.label||[p.fromLabel,p.toLabel].filter(Boolean).join(" → "),"（文献记载过程顺序，不替代水力流向实测）"].filter(Boolean).join(" · "));return}
     const f=m.queryRenderedFeatures(e.point).find(x=>x.source==="case"&&x.properties.layerKey!=="reference_sites");
     if(!f){setPick("");return}
     const p=f.properties;
     setPick([mapLayers.find(v=>v[0]===p.layerKey)?.[1],p.kind,p.name||p.osm_id||p.point_id,p.snapshot_bjt||p.snapshot||p.report_bjt,p.elev!=null?"DSM "+p.elev+" m":"",p.coord_note||p.position_note||p.dataNote,p.precision,p.page].filter(Boolean).join(" · "));
    });
   }
   for(const label of pack?.labels||[]){const el=document.createElement('span');el.textContent=label.text;el.style.cssText='font:600 12px system-ui;color:#315c69;text-shadow:0 0 3px white,0 0 3px white;pointer-events:none';new maplibregl.Marker({element:el}).setLngLat(label.xy).addTo(m)}
   if(!m.hasImage('flow-arrow')){
    const sz=24,cv=document.createElement('canvas');cv.width=sz;cv.height=sz;
    const ctx=cv.getContext('2d');
    if(ctx){
     ctx.fillStyle='#ffffff';
     ctx.beginPath();ctx.moveTo(4,3);ctx.lineTo(21,12);ctx.lineTo(4,21);ctx.lineTo(8.5,12);ctx.closePath();ctx.fill();
     m.addImage('flow-arrow',ctx.getImageData(0,0,sz,sz),{sdf:true});
    }
   }
   const initArrows=buildEventArrows(interaction.current.episode,pack,s).collection;
   const arrowVis=showArrowLines.current?'visible' as const:'none' as const;
   m.addSource('event-arrows',{type:'geojson',data:initArrows});
   m.addLayer({id:'event-arrows-casing',source:'event-arrows',type:'line',layout:{visibility:arrowVis,'line-cap':'round','line-join':'round'},paint:{'line-color':'#ffffff','line-width':5.8,'line-opacity':0.92}});
   m.addLayer({id:'event-arrows-line',source:'event-arrows',type:'line',filter:['!=',['get','isSeq'],1],layout:{visibility:arrowVis,'line-cap':'round','line-join':'round'},paint:{'line-color':['get','color'],'line-width':3.4,'line-opacity':1.0}});
   m.addLayer({id:'event-arrows-seq',source:'event-arrows',type:'line',filter:['==',['get','isSeq'],1],layout:{visibility:arrowVis,'line-cap':'round','line-join':'round'},paint:{'line-color':['get','color'],'line-width':3.0,'line-opacity':0.96,'line-dasharray':[4,2.5]}});
   m.addLayer({id:'event-arrows-head',source:'event-arrows',type:'symbol',layout:{visibility:arrowVis,'symbol-placement':'line','symbol-spacing':105,'icon-image':'flow-arrow','icon-size':0.96,'icon-rotation-alignment':'map','icon-allow-overlap':true,'icon-ignore-placement':true},paint:{'icon-color':['get','color'],'icon-halo-color':'#ffffff','icon-halo-width':2.0,'icon-opacity':1.0}});
   m.addSource('selected-locations',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
   m.addLayer({id:'selected-areas',source:'selected-locations',type:'fill',filter:['==',['geometry-type'],'Polygon'],paint:{'fill-color':'#e8a539','fill-opacity':.17}});
   m.addLayer({id:'selected-lines',source:'selected-locations',type:'line',filter:['in',['geometry-type'],['literal',['LineString','Polygon']]],paint:{'line-color':'#d07a16','line-width':4,'line-dasharray':[3,2]}});
   m.addLayer({id:'selected-points',source:'selected-locations',type:'circle',filter:['==',['geometry-type'],'Point'],paint:{'circle-radius':9,'circle-color':'#e3a42c','circle-stroke-color':'white','circle-stroke-width':2}});
   for(const p of pack?.places||[]){
    const root=document.createElement('div');root.className='eventGeoAnchor';root.dataset.mapPlace=p.id;root.style.display=showPlaceLabels.current?'':'none';root.style.setProperty('--place-color',p.color||'#146b7d');
    const [dx,dy]=p.labelOffset||[0,-28],svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),line=document.createElementNS('http://www.w3.org/2000/svg','line');svg.setAttribute('class','eventGeoLeader');line.setAttribute('x1','0');line.setAttribute('y1','0');line.setAttribute('x2',String(dx));line.setAttribute('y2',String(dy));svg.appendChild(line);root.appendChild(svg);
    const dot=document.createElement('i');dot.className='eventGeoDot';root.appendChild(dot);
    const label=document.createElement('button');label.className='eventGeoName';label.textContent=p.shortName||p.name;label.title=p.name+' · '+p.precision;label.setAttribute('aria-label','定位：'+(p.shortName||p.name));label.style.left=dx+'px';label.style.top=dy+'px';label.onclick=e=>{e.stopPropagation();choosePlace(p)};root.appendChild(label);
    new maplibregl.Marker({element:root,anchor:'center'}).setLngLat(p.xy).addTo(m);
   }
   for(const v of s.sites){
    // Skip duplicate .geoPin if pack.places already renders a marker at the same spot/name.
    const dup=(pack?.places||[]).some(p=>p.name===v.name||p.shortName===v.name||Math.hypot(p.xy[0]-v.xy[0],p.xy[1]-v.xy[1])<0.0005);
    if(dup)continue;
    const tag=document.createElement("button");tag.className="geoPin";tag.dataset.place=v.id;
    tag.textContent=v.name.replace("郑州国家基本","").replace("地铁5号线受困区间","5号线受困区间");
    tag.onclick=e=>{e.stopPropagation();chooseSite(v.id)};
    new maplibregl.Marker({element:tag,anchor:"bottom"}).setLngLat(v.xy).addTo(m);
   }
   layoutLabels.current=()=>{
    const labels=(pack?.places||[]).flatMap(p=>{const el=dom.querySelector<HTMLElement>('[data-map-place="'+p.id+'"]'),button=el?.querySelector<HTMLButtonElement>('button');if(!button)return [];const pt=m.project(p.xy);return [{id:p.id,x:pt.x,y:pt.y,width:button.offsetWidth,height:button.offsetHeight,offset:p.labelOffset||[0,-28] as [number,number],active:selection.current.places.includes(p.id)}]});
    const dotBoxes=labels.map(p=>({left:p.x-10,top:p.y-10,right:p.x+10,bottom:p.y+10}));
    const positions=layoutPlaceLabels(labels,dom.clientWidth,dom.clientHeight,dotBoxes);
    for(const [id,[x,y]] of positions){const el=dom.querySelector<HTMLElement>('[data-map-place="'+id+'"]'),button=el?.querySelector<HTMLButtonElement>('button'),line=el?.querySelector('line');if(button){button.style.left=x+'px';button.style.top=y+'px'}line?.setAttribute('x2',String(x));line?.setAttribute('y2',String(y))}
   };
   m.on('moveend',()=>layoutLabels.current());m.on('resize',()=>layoutLabels.current());requestAnimationFrame(()=>layoutLabels.current());
   if(!general&&["S04","S05"].includes(initialSite.current))m.fitBounds([s.sites[3].xy,s.sites[4].xy],{padding:65,duration:0});else locate(initialSite.current);
   dom.dataset.ready="yes";paintSelection();if(selection.current.camera.length)fitFeatures(selection.current.camera);
  });
  return ()=>{observer.disconnect();delete dom.dataset.ready;layoutLabels.current=()=>{};m.remove();map.current=null};
 },[pack,s.digest]);
 useEffect(()=>{
  const b=bindingForStep(cur,pack);
  if(general&&cur&&pack?.stepBindings){
   if(b)focusBinding(b);else{mapMode.current='step';showSelection([],[],[]);setPickedPlace(undefined);setSelectionNote('本条原文暂无已核对的地图对应，已清除上一条高亮。');setPick('')}
  }else if(general&&cur&&cur.site){
   const stObj=s.sites.find(x=>x.id===cur.site);
   if(stObj){
    const matchedPlace=pack?.places?.find(p=>p.name===stObj.name||p.shortName===stObj.name||Math.hypot(p.xy[0]-stObj.xy[0],p.xy[1]-stObj.xy[1])<0.002);
    const feat:import('geojson').Feature={type:'Feature',geometry:{type:'Point',coordinates:stObj.xy},properties:{siteId:stObj.id,name:stObj.name}};
    mapMode.current='step';
    showSelection([feat],matchedPlace?[matchedPlace.id]:[],[stObj.id]);
    setPickedPlace(matchedPlace);
    setSelectionNote(`已定位至「${stObj.name}」· ${cur.time||'时刻未列'}`);
    setPick('');
   }
  }else if(general&&activeStep<0&&mapMode.current==='step'){mapMode.current='core';showSelection([],[],[]);setPickedPlace(undefined);setSelectionNote('请选择右侧过程，地图会按原文关联地点、河段或范围。');locate(site)}else{locate(site);setPick('')}
 },[site,activeStep,district,effectiveEpisode?.focus,cur?.quote,pack]);
 useEffect(()=>{box.current?.querySelectorAll<HTMLElement>('.eventGeoAnchor').forEach(el=>{el.style.display=showPlaces?'':'none'})},[showPlaces]);
 useEffect(()=>{const m=map.current;if(!m||!box.current?.dataset.ready)return;
  const vis=showArrows?'visible':'none';
  for(const id of ['event-arrows-casing','event-arrows-line','event-arrows-seq','event-arrows-head'])if(m.getLayer(id))m.setLayoutProperty(id,'visibility',vis);
 },[showArrows]);
 useEffect(()=>{const m=map.current;if(!m||!box.current?.dataset.ready)return;
  const src=m.getSource('event-arrows') as maplibregl.GeoJSONSource|undefined;
  src?.setData(buildEventArrows(effectiveEpisode,pack,s).collection);
 },[effectiveEpisode,pack,s.digest]);
 useEffect(()=>{const m=map.current;if(!m||!box.current?.dataset.ready)return;
  const vis=showGlobalDem?'visible':'none';
  for(const id of [GLOBAL_DEM_RELIEF_ID,GLOBAL_DEM_HILLSHADE_ID])if(m.getLayer(id))m.setLayoutProperty(id,'visibility',vis);
 },[showGlobalDem]);
 useEffect(()=>{const m=map.current;if(!m||!box.current?.dataset.ready)return;
  if(m.getLayer(GLOBAL_TOPO_LAYER_ID))m.setLayoutProperty(GLOBAL_TOPO_LAYER_ID,'visibility',showGlobalTopo?'visible':'none');
 },[showGlobalTopo]);
 useEffect(()=>{const m=map.current;if(!m||!box.current?.dataset.ready)return;
  for(const [k] of mapLayers)for(const id of [k,k+'-casing',k+'-outline'])if(m.getLayer(id))m.setLayoutProperty(id,"visibility",on.includes(k)?"visible":"none");
 },[on]);

 function choosePlace(p:MapPlace){
  const i=preferredStep(interaction.current.episode,pack,p.id,interaction.current.step);setPickedPlace(p);
  if(i>=0){interaction.current.onStep(i);const b=bindingForStep(interaction.current.episode?.steps[i],pack);if(b)focusBinding(b)}
  else{mapMode.current=p.id;interaction.current.onStep(-1);showSelection([{type:'Feature',geometry:p.geometry||{type:'Point',coordinates:p.xy},properties:{locationId:p.id,name:p.name}}],[p.id],[]);setSelectionNote('空间参照 · 此地点没有对应的独立过程记录，不将它插入时间顺序。');setPick(p.name+' · '+p.kind)}
 }
 return <section className="panel geoBox">
  <div className="sectionHead"><div><h3>{pack?.title||episode?.focus||eventTitle||"事件空间地图"}</h3>
  <small>{pack?"本地图层已校验 · "+Object.keys(pack.counts).length+" 组矢量 · "+Object.keys(pack.rasters).length+" 组栅格预览":s.sites.length?s.sites.length+" 个位置参考 · 全球地形与路网底图":"全球地形与路网底图（本事件待接入已核验点位与本地图层包）"}　{new Date(s.created).toLocaleDateString()}</small></div>
  {general?<div className="buttonRow">{pack?.focusBounds&&<button className="btn" onClick={()=>{mapMode.current='core';onSite('');locate('')}}>事件核心区</button>}<button className="btn" onClick={()=>{mapMode.current='full';onSite("");locate("")}}>{pack?'完整研究区':s.sites.length?'全部点位':'回到研究区'}</button></div>:<div className="buttonRow"><button className="btn" onClick={()=>{onSite("");map.current?.fitBounds([[113.49,34.63],[113.72,34.84]],{padding:32,duration:300})}}>主城区</button>
  <button className="btn" onClick={()=>map.current?.fitBounds([s.sites[3].xy,s.sites[4].xy],{padding:75})}>五龙口至受困区间</button></div>}</div>
  {(!general||mapFile)&&!pack&&s.sites.length>0&&<div className="geoNotice">{mapFile?'连接「识链工作台」目录，自动读取本事件的GIS图层包：'+mapFile.file.path:'连接「识链工作台」或「郑州720」目录，可自动读取 09_空间识链 下的本地文件。'}
   <button className="linkButton" onClick={()=>void local.connect()}>连接工作目录</button>
   {root&&<button className="linkButton" onClick={()=>void load()}>读取图层</button>}
   <label className="linkButton">选择 layers.json<input hidden type="file" accept=".json" onChange={e=>{if(e.target.files?.[0])void load(e.target.files[0])}}/></label>
   <div>{msg||local.error}</div></div>}
  {error&&<p role="alert">{error}</p>}
  {!wide&&effectiveEpisode?.paths&&<div className="geoPaths">
   {effectiveEpisode.paths.map(p=><div key={p.title}><b>{p.title}</b>{p.indices.map((n,i)=><span key={n}>
    {!!i&&<small className={p.joins[i-1]==="时序"?"geoOrder":""}>{p.joins[i-1]} ›</small>}
    <button aria-pressed={activeStep===n} onClick={()=>selectStep(n)}>{effectiveEpisode.steps[n].label}</button>
   </span>)}</div>)}
   {general?<small>“时序”仅表示先后；地图指示箭头表示文献记载的过程顺序/链路方向，不替代水力流向实测。</small>:<small>“时序”仅表示先后。洞口进水至运营区间漫轨的具体路径与传播时间待核。</small>}
  </div>}
  <div className={"geoColumns"+(wide?" wide":"")}>
   <div>
    <div className="geoStage" data-active={site} data-linked-places={selectedPlaces.join(',')} data-linked-sites={selectedSites.join(',')} data-arrows={showArrows&&arrowData.legend.length?'on':'off'} data-global-dem={showGlobalDem?'on':'off'} data-global-topo={showGlobalTopo?'on':'off'}><div ref={box} className="geoMap"/>{pick&&<button className="geoInfo" onClick={()=>setPick("")}>{pick}　×</button>}</div>
    <div className="geoArrowBar"><label><input type="checkbox" checked={showGlobalTopo} onChange={e=>setShowGlobalTopo(e.target.checked)}/>高程设色、等高线与路网 (OpenTopoMap)</label><label><input type="checkbox" checked={showGlobalDem} onChange={e=>setShowGlobalDem(e.target.checked)}/>全球地形晕渲 (ArcGIS)</label>{!!arrowData.legend.length&&<><label><input type="checkbox" checked={showArrows} onChange={e=>setShowArrows(e.target.checked)}/>事件过程指示箭头</label><div className="geoArrowLegend">{arrowData.legend.map(item=><span key={item.group}><i style={{background:item.color}}/>{item.group}（{item.count}）</span>)}</div></>}</div>
    {selectionNote&&<p className="geoSelectionNote" role="status">{selectionNote}</p>}{!!pack?.places?.length&&<p className="compactMeta">细引线连接名称和地理锚点，橙色高亮对应当前过程；带箭头弧线示意文献记载的过程顺序/链路方向，不代表实测水流路径。</p>}<small>{pack?.attribution||<>© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap 贡献者</a> · 近期路网与设施 · Copernicus DSM · WorldPop 2021</>} · {GLOBAL_DEM_ATTRIBUTION}{showGlobalTopo?` · ${GLOBAL_TOPO_ATTRIBUTION}`:''}</small>
    {pack&&<details className="geoLayers" open={wide}><summary>图层选择 · 已开 {on.length} 层</summary>
    <div>{mapLayers.map(([k,label,color])=><label key={k}><input type="checkbox" checked={on.includes(k)} onChange={()=>setOn(on.includes(k)?on.filter(x=>x!==k):[...on,k])}/><i style={{background:color}}/>{label} {pack.counts[k]||""}</label>)}</div>
    <small>{pack.notes||'积水与塌方来自 7 月 23 日快照。影像外框仅表示覆盖范围，近期设施未核定 2021 年状态。人口为年度栅格预览。'}</small></details>}
    {!!pack?.places?.length&&<section className="geoReadout" aria-label="灾害对象空间定位"><div className="sectionHead"><b>灾害对象位置 · {pack.places.length} 项</b><label><input type="checkbox" checked={showPlaces} onChange={e=>setShowPlaces(e.target.checked)}/>地点名称</label></div><p>地点按作用分组，不表示发生先后。点击右侧过程查看对应位置；区域标签不是设备坐标。</p>{[...new Set(orderedPlaces.map(p=>p.group||'位置参照'))].map(group=><div className="geoPlaceGroup" key={group}><strong>{group}</strong><div className="buttonRow">{orderedPlaces.filter(p=>(p.group||'位置参照')===group).map(p=><button className="btn small" key={p.id} aria-pressed={selectedPlaces.includes(p.id)} onClick={()=>choosePlace(p)}>{p.shortName||p.name}</button>)}</div></div>)}{pickedPlace&&<div className="geoEvidence"><strong>{pickedPlace.name} · {pickedPlace.kind}</strong><p>{pickedPlace.note}</p><p>{pickedPlace.precision}</p><small>{pickedPlace.method} · {pickedPlace.page}</small>{pickedPlace.sourceId&&<p><button className="linkButton" onClick={()=>open(pickedPlace.sourceId)}>查看原文定位依据</button></p>}</div>}{!!pack.unlocated?.length&&<details><summary>仍待精确定位 · {pack.unlocated.length} 类</summary>{pack.unlocated.map(p=><p key={p.name}><strong>{p.name}</strong>：{p.reason}</p>)}</details>}</section>}
    {!!s.sites.length&&<div className="geoPair"><label>位置 <select value={active?.id||site} onChange={e=>chooseSite(e.target.value)}><option value="">选择参考点</option>{s.sites.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
    {active&&<label>对照 <select value={compare} onChange={e=>setOther(e.target.value)}>{s.sites.filter(x=>x.id!==site).map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</select></label>}</div>}
    {active&&<div className="geoReadout"><b>{facts(active)}</b>
     {pair&&second&&<><p>参考点直线距离 {(pair.meters/1000).toFixed(2)} km　·　两点地表高程 {active.elev??"缺测"} / {second.elev??"缺测"} m</p>
     {general?<p>点位直线距离不代表灾时传播路径或设施依赖。</p>:<p>最近轨道段按共享顶点{pair.sharedTrackComponent?"落在同一连通分量":"未检出连通"}。{second.name}为{second.precision}。地面高差与参考点距离不能用于计算隧道水速。</p>}</>}
    </div>}
   </div>
   {effectiveEpisode&&!!effectiveEpisode.steps.length?<div className="geoTime"><div className="sectionHead"><b>重点过程 · {effectiveEpisode.steps.length} 步</b><small>点击过程，地图联动对应对象</small></div>
   <input aria-label="过程时间轴" type="range" min="0" max={effectiveEpisode.steps.length-1} value={Math.max(0,activeStep)} onChange={e=>selectStep(+e.target.value)}/>
   <div className="geoList">{effectiveEpisode.steps.map((t,i)=><button key={i} aria-pressed={activeStep===i} data-lane={t.lane} ref={el=>{if(el&&activeStep===i&&el.parentElement){const p=el.parentElement;p.scrollTop=el.offsetTop-p.clientHeight/2}}} onClick={()=>selectStep(i)}><time>{t.time||"时刻未列"}</time><span>{t.label}</span></button>)}</div>
   {activeStep<0||!cur?<div className="geoReadout">请选择过程。单独查看桥梁、汇流口等空间参照，不会将它们插入时间顺序。</div>:<div className="geoEvidence"><strong>{cur.lane} · {cur.origin||"模型"} · {cur.page}</strong>
    <p>{cur.note}</p><p>{selectionNote||'未登记本条过程的明确地图对应。'}</p>
    <blockquote>{cur.quote}</blockquote>
    {(cur.sourceId||effectiveEpisode.sourceId)?<button className="linkButton" onClick={()=>open(cur.sourceId||effectiveEpisode.sourceId)}>{cur.file||effectiveEpisode.file} ↗</button>:cur.file||effectiveEpisode.file}
    <details><summary>空间判据与运行记录</summary><p style={{whiteSpace:"pre-line"}}>{effectiveEpisode.context}</p>{effectiveEpisode.engine} · {effectiveEpisode.date}<br/>{effectiveEpisode.runId}<br/>{cur.hash||effectiveEpisode.hash}</details>
   </div>}
    {effectiveEpisode.outcome&&<details className="geoOutcome"><summary>调查报告中的事故后果 · {effectiveEpisode.outcome.page}</summary><p>{effectiveEpisode.outcome.quote}</p></details>}
   </div>:<div className="geoReadout"><b>{s.sites.length?"参考地点":"全球地形与路网底图"}</b>{s.sites.length?<>{s.sites.map(v=><p key={v.id}><button className="linkButton" onClick={()=>onSite(v.id)}>{v.name}</button> · {v.precision}</p>)}选择地点查看空间条件。</>:<p>本事件尚未登记已核验的站点/村镇坐标或本地 GIS 图层包，当前默认显示高程设色、等高线与路网底图（OpenTopoMap + ArcGIS World Hillshade）。导入已核验的 GeoJSON 点位或连接本地图层包后，将叠加灾害点位与事件指示箭头。</p>}</div>}
  </div>
 </section>
}
