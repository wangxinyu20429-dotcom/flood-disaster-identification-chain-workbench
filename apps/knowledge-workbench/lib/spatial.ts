import {metres} from "./event-geo.ts";
import type {Finding} from "./event-chain";
export type Site={aliases?:string[];observed?:string;id:string;name:string;xy:[number,number];precision:string;district:string;elev:number|null;rail:number;line5:number;pond1km:number;trackId:string};
export type Pair={a:string;b:string;meters:number;sharedTrackComponent:boolean};
export type Spatial={eventId:string;version:number;created:string;digest:string;crs:string;sites:Site[];pairs:Pair[];counts:Record<string,number>};
export type Step={file?:string;sourceId?:string;hash?:string;origin?:string;relations?:number[];time:string;label:string;site:string;page:string;quote:string;lane:string;note?:string};
export type Episode={paths?:{title:string;indices:number[];joins:string[]}[];outcome?:{quote:string;page:string};focus?:string;steps:Step[];sourceId:string;file:string;hash:string;engine:string;date:string;digest:string;runId:string;context:string};
export type Study={profile:Spatial;episode?:Episode;map?:{file:import('./domain').LocalFileRef;sha256:string}};
export const placePattern:Record<string,RegExp>={S01:/郑州(?:国家基本)?气象站|郑州站.{0,12}降水/,S02:/常庄水库|Changzhuang Reservoir/i,S03:/郭家咀|Guojiazui/i,S04:/五龙口|停车场.{0,8}(围墙|洞口)|出入场线|Wulongkou/i,S05:/沙口路|海滩寺|04502|受困区间|运营区间积水|车内水深|指令退行|退至更低|司机制动/,S06:/京广(?:快速路)?北隧道|京广快速路隧道|Jingguang/i};
export function locate(text:string,s:Spatial){
 return s.sites.filter(x=>[x.name,...x.aliases||[]].some(n=>n&&text.toLowerCase().includes(n.toLowerCase()))||s.crs==="EPSG:4547"&&s.eventId==="zhengzhou720"&&placePattern[x.id]?.test(text));
}

// A model may omit verbs between two clock times. Split a documented operating
// sequence only when both anchor actions and their intervening text are present.
export function completeSteps(steps:Step[],pages:{label:string;text:string}[]){
 const rows=steps.map(x=>({...x}));
 const flat=(s:string)=>s.replace(/\s/g,"");
 for(const p of pages){
  const t=flat(p.text);
  const match=t.match(/水淹过轨面后[^。；]{0,240}失电迫停[^。；]{0,130}车内[^。；]{0,30}险情/);
  if(!match||/如果|假设|模拟|并未|未曾|可能|未发生|未失电|未制动|没有失电|没有退行|未退行/.test(match[0]))continue;
  const start=rows.findIndex(x=>x.page===p.label&&/淹过轨面/.test(x.label));
  if(start<0)continue;
  const end=rows.findIndex((x,i)=>i>start&&x.page===p.label&&/失电迫停/.test(x.label));
  if(end<0)continue;
  const sentence=match[0];
  const labels=[/司机按照规定[①-⑳]?制动停车/,/指令列车退行/,/约[\d.]+米后列车失电迫停/,/列车所在位置标高比退行前所在位置标高低约[\d.]+厘米/,/增加了车内水深/,/加重了车内被困乘客险情/];
  const actions=labels.map(x=>sentence.match(x)?.[0]).filter((x):x is string=>!!x);
  if(actions.length!==labels.length||actions.some((x,i)=>i&&sentence.indexOf(x)<=sentence.indexOf(actions[i-1])))continue;
  const existing=rows.slice(start+1).filter(x=>x.page===p.label&&sentence.includes(flat(x.label)));
  if(!existing.some(x=>x===rows[end]))continue;
  for(const r of existing)rows.splice(rows.indexOf(r),1);
  rows.splice(start+1,0,...actions.map((label,i)=>{
   const original=existing.find(x=>flat(x.label)===label);
   return {label,quote:sentence,site:"",time:"",page:p.label,lane:i===5?"人员影响":"运行与处置",origin:original?"模型":"原文补查",note:i===3?"位置标高差不能直接当作车内水深的增量。":""};
  }));
 }
 return rows;
}
export function focusPages(pages:{label:string;text:string}[],focus:string){
 const clean=pages.map(p=>({label:p.label,text:p.text.replace(/\s+/g," ").trim()}));
 const keyword=focus.replace(/\s/g,"");
 if(!keyword)return [];
 const hits=clean.map((p,i)=>({i,t:p.text.replace(/\s/g,"")})).filter(x=>x.t.includes(keyword));
 const score=(s:string)=>((s.match(/\d{1,2}[:：]\d\d/g)||[]).length*4+(s.match(/进水|冲倒|中断|故障|停车|淹没|入流|退行|被困/g)||[]).length);
 const hit=hits.sort((a,b)=>score(b.t)-score(a.t))[0];
 if(!hit)return [];
 const chunk=clean.slice(hit.i,hit.i+3).map(p=>{
  const text=p.text.replace(/(?<=[\u4e00-\u9fff0-9])\s+(?=[\u4e00-\u9fff0-9])/g,"");
  const from=Math.max(0,text.indexOf(keyword)-900);
  return {...p,text:text.slice(from,from+4600)};
 });
 // Keep a traceable dual locator when a sentence straddles consecutive PDF pages.
 const merged=[];
 for(let i=1;i<chunk.length;i++){
  const last=chunk[i-1],next=chunk[i];
  const n=Number(last.label.match(/^PDF第(\d+)页$/)?.[1]);
  if(!n||next.label!=="PDF第"+(n+1)+"页"||clean[hit.i+i-1].text.length>4600)continue;
  const prefix=last.text.split(/[。！？]/).at(-1)?.trim();
  const suffix=next.text.replace(/^\s*\d{1,3}\s+/,"").split("。")[0];
  if(prefix&&suffix&&prefix.length+suffix.length<350)merged.push({label:last.label+"–"+next.label,text:prefix+suffix});
 }
 return [...chunk,...merged];
}

export function pairOf(s:Spatial,a:string,b:string){
 if(s.crs==="EPSG:4326"){
  const x=s.sites.find(v=>v.id===a),y=s.sites.find(v=>v.id===b);
  if(x&&y&&x!==y)return {a,b,meters:metres(x.xy,y.xy),sharedTrackComponent:false};
 }
 return s.pairs.find(v=>(v.a===a&&v.b===b)||(v.b===a&&v.a===b));
}
export function facts(v:Site){
 if(v.aliases)return [v.id+" "+v.name,v.aliases.length?"同一地点别名 "+v.aliases.join("、"):"",v.district,v.precision,v.observed||"点位采集日期未提供",v.elev==null?"":"参考高程 "+v.elev+" m"].filter(Boolean).join(" · ");
 return v.id+" "+v.name+"（"+(v.district||"区县未定")+"，"+v.precision+"），30米DSM参考点地表高程 "+(v.elev==null?"缺测":v.elev+" m")+"，距近期地铁线约 "+v.rail+" m，1 km内7月23日积水快照 "+v.pond1km+" 处";
}
// Only summaries for named places leave the device. Never send coordinates, network geometry or rasters.
export function spatialContext(s:Spatial|undefined,event:string,text:string){
 if(!s||s.eventId!==event||s.version!==1)return "";
 const matches=locate(text,s),ids=new Set(matches.map(x=>x.id));
 if(!matches.length)return "";
 if(s.crs==="EPSG:4326"){
  const rows=matches.slice(0,7).flatMap((x,i)=>matches.slice(i+1,7).map(y=>x.id+" 与 "+y.id+" 直线约 "+metres(x.xy,y.xy)+" m"));
  const ambiguity=matches.some(x=>matches.some(y=>x!==y&&[x.name,...x.aliases||[]].some(a=>[y.name,...y.aliases||[]].includes(a)&&text.includes(a))));
  return ["GIS约束 v1 · WGS84 · "+s.digest.slice(0,12),"实际命中 "+matches.length+" 个位置。"+(ambiguity?"存在同名歧义。":"未发现同名歧义。"),...matches.slice(0,15).map(facts),...rows,
  "点位采集时间不代表事件时间。距离和高差不证明灾时水力连通、因果或服务依赖。"].join("\n");
 }
 const rows=s.pairs.filter(p=>ids.has(p.a)&&ids.has(p.b)).map(p=>
   p.a+" 与 "+p.b+" 参考点直线约 "+p.meters+" m，最近两段近期地铁按共顶点"+(p.sharedTrackComponent?"同一连通分量":"未检出连通")+"。");
 return ["GIS约束 v1 · "+s.crs+" · "+s.digest.slice(0,12),...matches.map(facts),...rows,
 "仅供空间消歧。不得把邻近、区县包含、近期轨道拓扑、地表高差或灾后积水反推当时水流、功能依赖或伤亡。没有连通证据不等于不连通。不得把区间中点当作列车位置。保留原文明示入流；未证实的传播路径和时差标待核。仅用原文作引文。"].join("\n");
}
export function spatialGuard(f:Finding,s:Spatial):Finding{
 if(f.kind!=="link")return f;
 const a=locate(f.from,s),b=locate(f.to,s);
 const cross=a.some(x=>b.some(y=>y.id!==x.id));
 const spatialOnly=/相距|邻近|相邻|地势较低|直线距离|空间重叠|附近.{0,6}推测|nearest|proximity/i.test(f.cue);
 const uncertain=cross&&(!/导致|致使|造成|引发|冲毁|冲倒|灌入|涌入|流入|淹没|迫使|加剧|阻断|caused|due to|led to/i.test(f.quote)||/推断|估计|假设|未证实/.test(f.quote));
 if(spatialOnly||uncertain)return {...f,kind:"check",reason:"GIS 核查未取得跨地点的明确作用依据，需核实实际连接"};
 return f;
}
export function validProfile(s:Spatial,id:string){
 if(s?.crs==="EPSG:4326")return s.eventId===id&&s.version===1&&/^[a-f0-9]{64}$/.test(s.digest)&&Array.isArray(s.sites)&&s.sites.length>0&&s.sites.length<=500&&s.sites.every((x,i)=>x?.id==="P"+(i+1)&&typeof x.name==="string"&&x.name.trim()&&Array.isArray(x.aliases)&&x.aliases.every(a=>typeof a==="string")&&Array.isArray(x.xy)&&x.xy.length===2&&x.xy.every(Number.isFinite)&&Math.abs(x.xy[0])<=180&&Math.abs(x.xy[1])<=90);
 return !!s&&id==="zhengzhou720"&&s.version===1&&s.eventId===id&&s.crs==="EPSG:4547"&&/^[a-f0-9]{64}$/.test(s.digest)&&Array.isArray(s.sites)&&s.sites.length===6&&s.sites.every((v,i)=>v.id==="S0"+(i+1)&&typeof v.name==="string"&&v.xy?.length===2&&v.xy.every(Number.isFinite))&&s.pairs?.length===15&&s.pairs.every(p=>Number.isFinite(p.meters)&&p.meters>=0&&typeof p.sharedTrackComponent==="boolean");
}
