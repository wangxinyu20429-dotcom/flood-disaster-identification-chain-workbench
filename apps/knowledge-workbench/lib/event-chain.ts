import {alias,physical,gateFinding} from "./event-quality.ts";
import type {CaseData} from "./domain";
import type {TextPage} from "./extraction/engine";
import type {FloodEvent} from "./event-library";
export const CHAIN_ENGINE="event-rules/1.1";
export type ChainSource={sourceType?:string;relationsOnly?:boolean;title:string;sourceId:string;file:string;hash:string;multi:boolean;kind:string;pages:TextPage[];warnings:string[];eventId:string};
export type LineKind="link"|"state"|"check";
export type Process={context?:import("./chain-context").FactorContext;via?:"continuation";inputs:string[];outputs:string[];inputsZh?:string[];outputsZh?:string[];logic:"joint"|"parallel"|"unknown"};
export type Finding={process?:Process;id:string;kind:LineKind;from:string;to:string;fromZh?:string;toZh?:string;cueZh?:string;time:string;reason:string;quote:string;page:string;offset:number;offsetBasis?:"normalized-utf16"|"raw-utf16";source:number;cue:string};
export type ChainObject={name:string;type:string;location:string};
export type ChainRun={reviewedNetwork?:import("./process-network").ReviewedNetwork;episode?:import("./spatial").Episode;id:string;eventId:string;eventTitle:string;date:string;engine:string;geo:string;inputs:(Omit<ChainSource,"pages">&{pageCount:number})[];results:Finding[];warnings:string[];objects?:ChainObject[];summary?:string;policy?:string};
const flood=/降水|降雨|雨量|暴雨|大雨|积水|供电|停水|淹|水位|洪|河水|倒灌|进水|径流|内涝|堤|溃|水库|山体|滑坡|泥石流|断电|停电|中断|停运|隧道|地铁|塌方|漫溢|泵站|排水|rain|flood|inundat|water level|landslide|submerged|overflow|outage|dam failure|power failure|power loss|electricity|power supply|pumping station|pump station|pump failure|levee breach|road closure|drainage|service disruption/i;
const state=/中断|停[运水电驶产]驶?|断[水电流行]|淹没|被淹|倒灌|进水|失效|损毁|严重积水|关闭|受阻|瘫痪|坍塌|塌陷|溃决|决口|封闭|失联|超警|漫顶|冲毁|停用|blocked|disrupted|closed|inundated|shut down|submerged|collapsed|failed|\d\s*(?:mm|毫米|立方米每秒)/i;
const neg=/并非|没有|未曾|未能|未再|未发现|并未|无证据|未[被受造导发引淹进停出断中超]|不致|无明显|暂无|未见|未有|尚未|未造成|未能证实|\b(?:no|not|never|without|didn't|cannot|neither|couldn’t|failed to|didn’t|doesn’t|wasn’t|weren’t)\b|不[会是能]|否认|排除/i;
const uncertain=/如果|一旦|若|可能|或将|预计|假设|模拟|模型|推测|推断|预报|预测|风险|预警|防止|为避免|疑似|尚不清|是否|[?？]|\b(?:may|could|would|might|can|if|risk|scenario|model|simulat\w*|possible|expected|forecast|potential|likely|uncertain)\b/i;
const stamp=/(?:\d{4}年)?(?:\d{1,2}月)?\d{1,2}日(?:\s*(?:凌晨|上午|下午|晚上)?\d{1,2}(?:时(?:\d{1,2}分)?|[:：]\d{2}))?|\d{4}[-/]\d{1,2}[-/]\d{1,2}(?:\s+\d\d?:\d\d)?|\d{1,2}时(?:\d{1,2}分)?|\b\d{1,2}:\d\d\b/;
const clean=(x:string)=>x.trim().replace(/^[，,：:\s]+|[，,。！？；;.\s]+$/g,"");
const cues=/引发|引起|造成|导致|诱发|致使|使得|加剧|触发|\b(?:was |were )?(?:caused by|triggered by|due to|resulted from|led to|leads? to|caused|causes?|triggered|triggers?|resulted in|results? in|exacerbated)\b/gi;
function pairs(sentence:string){
 const short=sentence.replace(/\s+/g," ").replace(/([一-龥])\s+(?=[一-龥])/g,"$1");
 const matches=[...short.matchAll(cues)];
 const out:{from:string;to:string;cue:string}[]=[];
 for(const [n,m] of matches.entries()){
  const left=short.slice(n?matches[n-1].index!+matches[n-1][0].length:0,m.index).replace(/[,，]?(?:从而|进而|因此|继而|并|从而又|又)?\s*$/,"");
  const right=short.slice(m.index!+m[0].length,matches[n+1]?.index);
  const a=clean(left.split(/[，,：:]/).at(-1)!).replace(/^.*(?:是一场因|是由|由于|受到了)|^因(?=.{2})/,"").replace(/(?:已经|已|直接|进一步|进而|从而)$/,"").trim();
  const b=clean(right.split(/[,，]/)[0]).replace(/^(?:了|的)/,"").replace(/(?:进而|从而|继而|并)$/,"").trim();
  const reverse=/by|due to|from/i.test(m[0]);
  if(/^(?:of|for)\s/i.test(b)||/\b(?:root|primary|the|main|major|possible|potential)$/i.test(a))continue;
  if(!/^\d+$/.test(a)&&a.length>=2&&b.length>=2&&a.length<=110&&b.length<=130&&flood.test(a+b))
   out.push({from:reverse?b:a,to:reverse?a:b,cue:m[0]});
 }
 const influence=short.match(/(?:^|[，,：:])\s*(?:受|由于)([^，,]{2,50}?)(?:影响)?[，,]\s*([^，,。]{2,85})/);
 if(!matches.length&&influence&&state.test(influence[2])&&flood.test(influence[1]))out.push({from:clean(influence[1]),to:clean(influence[2]),cue:"影响"});
 return out;
}

function csvRows(text:string){
 const rows:{fields:string[];raw:string;offset:number}[]=[];
 let fields:string[]=[],value="",quoted=false,start=0;
 for(let i=0;i<=text.length;i++){
  const c=text[i];
  if(c==='"'){
   if(quoted&&text[i+1]==='"'){value+='"';i++}else quoted=!quoted;
  }else if(!quoted&&(c===","||c==="\n"||i===text.length)){
   fields.push(value.trim());value="";
   if(c!==","){
    const raw=text.slice(start,i).replace(/\r$/,"");
    if(raw.trim())rows.push({fields,raw,offset:start});
    start=i+1;fields=[];
   }
  }else value+=c;
 }
 if(quoted)throw Error("CSV 引号未闭合，请检查原表");
 return rows;
}

export function identify(event:FloodEvent,geo:string,docs:ChainSource[]):ChainRun{
 if(!docs.length||docs.some(d=>d.eventId!==event.id))throw Error("请选择同一场事件的资料");
 const run:ChainRun={id:crypto.randomUUID(),eventId:event.id,eventTitle:event.title,engine:CHAIN_ENGINE,date:new Date().toISOString(),geo,
 inputs:docs.map(({pages,...meta})=>({...meta,pageCount:pages.length})),results:[],warnings:[]};
 const seen=new Set<string>();
 for(const [source,doc] of docs.entries()){
  if(seen.has(doc.hash)){run.warnings.push(doc.title+" 与已选原件内容相同，已跳过重复扫描。");continue}
  seen.add(doc.hash);
  let total=0;
  const context=doc.multi?"多事件材料，需定位本场事件":doc.kind==="paper"?"论文陈述，需核对事件与研究情景":doc.kind==="notes"?"研究记录，需核对原始证据":"";
  const record=(item:Omit<Finding,"id"|"source">)=>{
   if(++total>250)return;
   run.results.push({...item,source,id:crypto.randomUUID()});
  };
  for(const p of doc.pages){
   if(/\.csv$/i.test(doc.file)){
    const [header,...lines]=csvRows(p.text);
    const col=(re:RegExp)=>header?.fields.findIndex(x=>re.test(x))??-1;
    const o=col(/^(对象|站名|站点|地点|名称|station|object|location)$/i),t=col(/时间|日期|time|date/i),s=col(/^(状态|变化|事件描述|state|description)$/i);
    const indicator=col(/^(指标|要素|metric)$/i),v=col(/^(值|数值|value)$/i),u=col(/^(单位|unit)$/i);
    if(o<0||(s<0&&(indicator<0||v<0))){run.warnings.push(doc.title+" 缺少对象及状态列，或指标和值列。本次未解读这张表。");continue}
    for(const [n,r] of lines.entries()){
     const f=r.fields;
     const to=s>=0?f[s]:f[indicator]&&f[v]?f[indicator]+" "+f[v]+(f[u]||""):"";
     if(f.length!==header.fields.length||!f[o]||!to||r.raw.length>1500)continue;
     const why=context||(neg.test(to)||uncertain.test(r.raw)?"表格含否定或不确定表述":"");
     record({kind:why?"check":"state",from:f[o],to,time:f[t]||"",reason:why||"表格记录，仅供核对观测或状态",cue:"记录",quote:r.raw,page:"CSV 第 "+(n+2)+" 条（含表头）",offset:r.offset});
    }
    continue;
   }
   // PDF 行由版面决定。等长替换，定位及引用仍回到原页文字。
   const isPdf=/\.pdf$/i.test(doc.file);
   const pageText=isPdf?p.text.replace(/^.*(?:\.{4,}|…{2,}).*$/gm,row=>" ".repeat(row.length)).replace(/([^\n])\n(?=[^\n])/g,"$1 "):p.text;
   for(const m of pageText.matchAll(/[^。！？!?；;\n]+(?:[。！？!?；;]+|$|(?=\n))/gu)){
    const line=m[0];
    if(/^\s*(?:#|!\[|\[.*\]\(|https?:|参考文献)/i.test(line))continue;
    for(const sentence of line.matchAll(/(?:[^.]+|\.(?!\s|$))+(?:\.(?=\s|$)|$)/gu)){
     const fragment=sentence[0].trim();
     const offset=m.index!+sentence.index!+sentence[0].indexOf(fragment);
     const quote=p.text.slice(offset,offset+fragment.length);
     const normalized=fragment.replace(/([一-龥])\s+(?=[一-龥])/g,"$1");
     if(quote.length<5||quote.length>1200||/\.{4,}|…{2,}/.test(quote)||!flood.test(normalized))continue;
     const times=[...quote.matchAll(new RegExp(stamp,"g"))];
     const base={quote,page:p.label,offset,time:times.length===1?times[0][0]:""};
     const why=neg.test(normalized)?"含否定或证据不足表述":uncertain.test(normalized)?"含预测、假设或不确定表述":context||(isPdf&&!/[。！？!?；;.]$/.test(fragment)?"页末语句可能不完整":"");
     const links=pairs(normalized);
     for(const pair of links){
      const reason=why||(/加之|叠加|共同作用|多种因素|共同影响|多重因素|再加上|combined effect|combination of/i.test(normalized)?"多因素共同作用，需核对完整前因":/^(?:这|该|其|属|的|this|it\b|which)/i.test(pair.from)?"指代或前因待核":"");
      record({...base,...pair,kind:reason?"check":"link",reason:reason||"原句含明确关系词，方向与对象待核"});
     }
     if(!links.length&&state.test(normalized))record({...base,kind:why?"check":"state",from:"",to:normalized,cue:"状态",reason:why||"状态线索，未推定前因"});
     if(links.length&&!why&&!/加之|叠加|共同作用|多种因素|共同影响|多重因素/.test(normalized)){
      for(const clause of normalized.split(/[,，]/).map(clean)){
       if(state.test(clause)&&!links.some(pair=>clause.includes(pair.cue)||pair.from.includes(clause)||pair.to.includes(clause)))
        record({...base,kind:"state",from:"",to:clause,cue:"状态",reason:"同句其他状态，未推定前因"});
      }
     }
    }
   }
  }
  if(!total)run.warnings.push(doc.title+" 未匹配到可用线索。");
  if(total>250)run.warnings.push(doc.title+" 共匹配 "+total+" 条，仅显示前 250 条。");
 }
 return run;
}
export function caseDraft(event:FloodEvent,current:CaseData|undefined,run:ChainRun,ids:string[]){
 if(run.eventId!==event.id||current?.catalogueKey&&current.catalogueKey!==event.id)throw Error("识链记录与当前事件不一致");
 const d:CaseData=current?structuredClone(current):{title:event.title,country:event.country,date:event.date,summary:event.summary,catalogueKey:event.local?event.id:undefined,geoContext:"",geoUrl:"",geoDate:"",objects:[],events:[],links:[]};
 const old=d.links.length+d.events.length;
 const llm=run.engine.startsWith("deepseek");
 const selected=new Set(ids);
 const node=(name:string)=>{
  if(llm){
   if(!physical(name))return "";
   const same=d.objects.find(o=>alias(o.name,event.id)===alias(name,event.id));
   if(same)return same.id;
  }
  const spec=run.objects?.find(o=>o.name===name);
  if(spec){
   const existing=d.objects.find(x=>x.name===name);
   if(existing){
    if(existing.type==="待核对象或过程"&&spec.type)existing.type=spec.type;
    if(!existing.location&&spec.location)existing.location=spec.location;
    return existing.id;
   }
   const id=crypto.randomUUID();
   d.objects.push({id,name,type:spec.type||"待核对象或过程",location:spec.location||""});
   return id;
  }
  const found=d.objects.find(x=>x.name===name&&(x.type==="待核对象或过程"&&!x.location||!!run.objects?.length));
  if(found)return found.id;
  const id=crypto.randomUUID();d.objects.push({id,name,type:"待核对象或过程",location:""});return id;
 };
 for(const x of run.results.filter(x=>selected.has(x.id)&&x.kind!=="check")){
  const src=run.inputs[x.source],sourceId=src.sourceId;
  if(llm&&gateFinding(x,src,event.id).kind==="check")continue;
  const quote="【"+src.title+" · "+x.page+"】"+x.quote;
  const trace={eventRun:run.id,policy:run.policy,engine:run.engine,sourceSha256:src.hash,sourceFile:src.file,originalQuote:x.quote,reportedTime:x.time,page:x.page,offset:x.offset,offsetBasis:x.offsetBasis,createdAt:run.date};
  if(llm&&x.kind==="link"){
   // Link endpoints are process text, not physical assets. Preserve legacy id-based endpoints.
   const label=(s:string)=>d.objects.find(o=>o.id===s)?.name||s;
   const dispFrom=x.fromZh||x.from,dispTo=x.toZh||x.to,dispCue=x.cueZh||x.cue;
   const dispProcess=x.process?{...x.process,...(x.process.inputsZh?.length===x.process.inputs.length?{inputs:x.process.inputsZh}:{}),...(x.process.outputsZh?.length===x.process.outputs.length?{outputs:x.process.outputsZh}:{})}:undefined;
   if(d.links.some(l=>l.sourceId===sourceId&&l.quote===quote&&label(l.from)===dispFrom&&label(l.to)===dispTo))continue;
   d.links.push({...(dispProcess?{process:dispProcess,cue:dispCue}:{}),from:dispFrom,to:dispTo,type:"候选关系 · "+dispCue+"（待核）",sourceId,quote,...trace});
  }else if(x.kind==="link"){
   if(d.links.some(l=>l.sourceId===sourceId&&l.quote===quote&&d.objects.some(o=>o.id===l.from&&o.name===x.from)&&d.objects.some(o=>o.id===l.to&&o.name===x.to)))continue;
   d.links.push({from:node(x.from),to:node(x.to),type:"候选关系 · "+x.cue+"（待核）",sourceId,quote,...trace});
  }else{
   if(d.events.some(e=>e.sourceId===sourceId&&e.quote===quote&&e.state===x.to&&e.time===x.time&&(!e.object||alias(d.objects.find(o=>o.id===e.object)?.name||"",event.id)===alias(x.from,event.id))))continue;
   d.events.push({id:crypto.randomUUID(),object:x.from?node(x.from):"",...(llm?{subject:x.from}:{}),time:x.time,state:x.to,sourceId,quote,...trace});
  }
 }
 if(!d.summary?.trim()&&run.summary?.trim()&&(!llm||run.policy))d.summary=run.summary.trim();
 if(old===d.links.length+d.events.length)throw Error("未增加记录。请检查是否已收录这些原句。");
 if(JSON.stringify(d).length>(d.reviewedNetwork?400000:200000))throw Error("事件档案超过存储上限，请减少勾选或单独导出结果。");
 return d;
}
