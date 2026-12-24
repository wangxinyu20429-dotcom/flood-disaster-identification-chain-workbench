import type {CaseData} from "./domain";
import type {Finding, ChainSource, ChainObject} from "./event-chain";

export const EVENT_POLICY="event-evidence/4.0";
export const categories={main:"关键过程",observation:"监测与统计",context:"背景资料",support:"已有节点补证",review:"待核线索"} as const;
type Bucket=keyof typeof categories;
type Source=Pick<ChainSource,"file"|"kind"|"multi">;
type Point={name:string;state:string;time:string;quote:string;file:string};
const compact=(s:string="")=>s.normalize("NFKC").replace(/\s/g,"").toLowerCase();
const indexFile=/资料清单|文献目录|数据与可得性|数据目录|数据总目录|产品目录|来源索引|资料索引|来源清单|文件清单|下载清单|数据清单|未保存原件|数据缺口|定位索引|证据索引|readme\b/i;
const derivative=/复盘与首轮识链|城市灾害链机制分析|研究笔记|识链工作报告|提炼记录/;
const uncertain=/模拟情景|模拟结果|模型预测|数值模拟|可能|假设|预计|推测|若发生|尚未证实|未发生|并未|未造成|没有导致|无法确定|未发现|无证据|疑似|\b(?:modelled|modeled|simulat\w*|scenario|hypothetical|could|would|might|may|if|no evidence|not|never)\b/i;
const change=/停航|冲断|退行|制动|瘫痪|关闭|损坏|抢修|截断|被冲|冲入|漫过|受淹|超限|涌入|脱轨|停业|封路|转院|倒塌|垮塌|坍塌|冲毁|冲倒|断行|限行|受限|停运|停驶|停电|断电|断水|停水|停诊|停产|停止|进水|积水|内涝|倒灌|被淹|淹没|漫溢|漫坝|溃|洪峰|管涌|退水|恢复|回落|退服|受损|损坏|中断|被困|迫停|失电|致死|爆炸|疏散|抢通|撤离|封闭|关闭|启动|响应|解除|超警|超汛限|抢险|故障|瘫痪|下泄|泄洪|预警|转移|阻断|受阻|放行|拦截|塌方|冲刷|山洪|滑坡|泥石流|受淹|取消|禁止|失联|强降雨|暴雨|降水|降雨|雨强|水位|流量|雨量|水深|inundat|rainfall|flood|collapse|shut|disrupt|overflow|outage|clos|fail|evacuat|breach|blocked|suspend|restor|water level/i;
const metric=/死亡|伤亡|失踪|伤者|受灾.{0,10}人|流离失所|万人|共\d+个|累计|降雨量|雨量|雨强|降水量|雨强|毫米|\d\s*mm\b|统计|比例|总计|死亡人数|损失.{0,10}元|casualt|fatalit|deaths|displaced/i;
const noEntity=/^(.{0,5}合计|区域总计|未注明|不详|未知|该地|该区域|暴雨|洪水|积水|降雨|涝水|洪灾|强降雨|内涝|全省|全市|基站|通信基站|通信光缆|乘客|雨水|列车|灾区|rainfall|flooding|unknown)$|导致|引起|引发|造成|触发|倒塌|倒灌|漫坝|冲毁|被淹|爆炸事故|停电|停运|失电|迫停|伤亡|死亡|受灾|响应|累计|险情|预警|指挥部|委员会|人民政府|乘客$|[，。；]|[0-9]+(?:万)?(?:处|座|个|条)|\b(?:caused|reported|resulted|triggered|blocked|flooded|rainstorm)\b/i;
export function physical(name:string){
 return !!name.trim()&&name.length<=80&&!noEntity.test(name.trim())&&!/(暴雨|强降水|降雨|降水量|积水|内涝|水位|流量|致灾因子|洪灾|涝水|洪水|淹没|受损|进水|中断|断行|断电|强对流单体|降水|灾害)$/.test(name);
}
export function alias(name:string,eventId:string){
 const n=name.normalize("NFKC").trim().replace(/([一-龥])\s+(?=[一-龥])/g,"$1");
 if(eventId==="1ec10845-7f9f-4de2-afac-e65582da4193"||eventId==="huludao2024"){
  return n.replace(/^66千伏朱家线$/,"66kV朱家线").replace(/^66千伏兴红线$/,"66kV兴红线")
  .replace(/^10千伏大屯线$/,"10kV大屯线").replace(/^10千伏小德营子线路$/,"10kV小德营子线")
  .replace(/^宫山咀水库[—\-]建昌净水厂输水管(?:线)?$/,"宫山咀水库—建昌净水厂唯一输水管线")
  .replace(/^建昌县?黑山科乡杨树底下村$/,"杨树底下村")
  .replace(/^建昌县?黑山科乡小台子村$/,"小台子村")
  .replace(/^建昌县?大屯镇唐王谷村$/,"唐王谷村")
  .replace(/^建昌县?雷家店乡大松木沟村$/,"大松木沟村")
  .replace(/^绥中县?葛家乡广裕店村$/,"广裕店村");
 }
 if(eventId!=="zhengzhou720")return n;
 // 仅处理本场可确认的别名，绝不把车站与线路、临时围挡与挡水围墙合并。
 return n.replace(/^贾峪河常庄水库$/,"常庄水库").replace(/^郑州国家级气象观测站$/,"郑州国家气象站")
 .replace(/^郑州市主城区$/,"郑州主城区").replace(/^郑州市$/,"郑州")
 .replace(/^地铁5号线$/,"郑州地铁5号线").replace(/^(?:郑州)?地铁5号线(\d+次列车)$/,"$1")
 .replace(/^五龙口停车场临时围挡$/,"五龙口多处临时围挡").replace(/^五龙口停车场出入场线洞口上方挡水围墙$/,"出入场线洞口上方挡水围墙");
}
function outside(p:Point,eventId:string){
 return eventId==="zhengzhou720"&&(/^(河南省?|全省.*|新乡市?|四棵树乡|沙颍河漯河以下.*|太[（(]原[）)]焦.*|鲁山县|鹤壁市?)$/.test(p.name)||/河南省_灾后供电交通恢复/.test(p.file)||/^(全省|河南全省)/.test(p.quote.trim()));
}
function timeIn(t:string,q:string){
 if(!t)return true;
 const form=(s:string)=>compact(s).replace(/[-—–~至]/g,"-").replace(/(\d{1,2})时(\d{1,2})分/g,"$1:$2");
 return form(q).includes(form(t));
}
export function classify(p:Point,eventId:string):[Bucket,string]{
 const {name,state,time,quote,file}=p;
 if(indexFile.test(file)||/用于展示|数据来源|^参考文献|专题点位$|数据可得性/.test(quote))return ["context","目录、题名或资料说明"];
 if(outside(p,eventId))return ["context","省域汇总或其他地区，需单独确认关联"];
 if(derivative.test(file))return ["review","二次整理，需回到一手材料"];
 if(uncertain.test(quote)||uncertain.test(state))return ["review","假设、模拟、否定或不确定表述"];
 if(!quote||!name||!state)return ["review","缺少对象、状态或证据"];
 if(/death\s*\||displaced\s*\||\|\s*China\s*\|/i.test(quote))return ["observation","简报统计，报告日期不等于发生时间"];
 if(metric.test(state)&&!/管涌|洪峰|水位回落|最高水位|失电|停电|断电|倒塌|冲毁|迫停|疏散中断|漫坝|溃决/.test(state))return ["observation","指标或影响统计，按时间窗和范围解读"];
 if(!change.test(state))return ["review","没有明确的对象状态变化"];
 if(!time||/目前|去年|此前|随后|截至|截止|期间|时间|日内|相继|中下旬|^\d+小时|^7[.·]20暴雨/.test(time))return ["review","发生时间未锚定，保留相对时间或统计时点"];
 if(!timeIn(time,quote))return ["review","摘录未完整包含该时间，需核对上下文"];
 const shortName=eventId==="zhengzhou720"&&/^(郑州市主城区|郑州大学第一附属医院河医院区)$/.test(name)?name.replace(/^郑州市|^郑州大学第一附属医院/,""):name;
 if(!compact(quote).includes(compact(shortName)))return ["review","摘录未明确指向该对象"];
 if(!physical(name)&&!/指挥部|政府|乘客/.test(name))return ["review","对象为泛称、汇总或过程，需定位"];
 return ["main","原文有对象、时间和过程线索"];
}

export function gateFinding(f:Finding,src:Source,eventId:string):Finding{
 if(f.kind==="check")return f;
 const check=(reason:string):Finding=>({...f,kind:"check",reason});
 if(src.multi||src.kind==="notes"||derivative.test(src.file)||indexFile.test(src.file))return check("多事件、研究记录或资料目录，需回查原始证据");
 const p={name:f.from,state:f.to,time:f.time,quote:f.quote,file:src.file};
 if(outside(p,eventId))return check("范围超出本场事件");
 if(uncertain.test(f.quote)||uncertain.test(f.to)||/未(?:导致|引发|出现|进水|停运|停电)|否认|并非|预报|仿真|预测|拟采取|计划于|可能性/.test(f.quote))return check("模拟、否定或不确定表述");
 const q=compact(f.quote),a=compact(f.from),b=compact(f.to);
 if(!q||!a||!b)return check("缺少主体或证据");
 // CSV values are parsed from separate columns. Do not require the joined text in a single field.
 if(/\.csv$/i.test(src.file)&&f.kind==="state"){
  if(!q.includes(a)||!q.replace(/[,"]/g,"").includes(b.replace(/[,"]/g,"")))return check("表格字段需核对");
  if(!f.time||!timeIn(f.time,f.quote))return check("表格时间需核对");
  return f;
 }
 if(f.kind==="link"&&f.process){
  if(f.process.context?.uncertain)return check("条件、风险或假设不等于已发生因果");
  const {inputs,outputs}=f.process;
  const valid=(xs:string[])=>Array.isArray(xs)&&xs.length>0&&xs.length<=8&&xs.every(x=>typeof x==="string"&&compact(x)&&x.length<=120);
  if(!valid(inputs)||!valid(outputs)||inputs.join("、")!==f.from||outputs.join("、")!==f.to)return check("关系组成不完整");
  const all=[...inputs,...outputs].map(compact);
  if(new Set(all).size!==all.length||all.some(x=>!q.includes(x)))return check("端点重复或未在引文中定位");
  if(all.some(x=>outside({...p,name:x},eventId)))return check("组合含其他地区");
  const cue=compact(f.cue),reverse=/by$|^due|from$/.test(cue);
  if(!cue||q.split(cue).length!==2)return check("同句多个关系词或引用不明，需分段核对");
  const [left,right]=q.split(cue);
  // All members must have separate spans in the same governed clause. No Cartesian expansion.
  function spans(xs:string[],part:string){
   let end=0;
   for(const x of xs.map(compact)){
    const i=part.indexOf(x,end);
    if(i<0||end&& !/^(?:[、，,和与及]|以及|还有|并且|同时|and|both|also|aswellas)+$/.test(part.slice(end,i)))return false;
    end=i+x.length;
   }
   return true;
  }
  if(!spans(reverse?outputs:inputs,left)||!spans(reverse?inputs:outputs,right))return check("多项关系的方向、并列范围或位置待核");
  if(all.some(x=>/引发|导致|造成|致使|触发|ledto|resultedin/.test(x))||/分别|各自|respectively|either|或者|或是|\bor\b/i.test(f.quote))return check("分项对应、替代或连续因果需拆开核实");
  // Reuse single-relation scope, modality, time, cue and direction checks.
  if(/[。！？；;!?]/.test(q.slice(0,-1))||/(?:未|没有|并非|不曾|不会|并不|未能|难以|否认|并未|不可|不可能|未必|并非由|未直接|不一定|并没有)(?:引发|构成|造成|导致|加剧|发生|触发|致使|产生)/.test(q))return check("否定或跨句的关系范围待核");
  const first=gateFinding({...f,process:undefined,from:inputs[0],to:outputs[0]},src,eventId);
  return first.kind==="link"?f:check(first.reason);
 }
 if(!q.includes(a)||!q.includes(b)||a===b)return check("起点、对象或状态无法在原句逐字定位");
 if(!timeIn(f.time,f.quote))return check("时间需原句支持");
 if(f.kind==="link"){
  if(/尚未|未能|并非|没有|未及时|不能|未引发|不一定|并不|未见|难以确定|为避免|为防止|可能|风险|[?？]|\b(?:without|failed to|potential|likely|if|scenario|risk|not|no|didn.t)\b/i.test(f.quote))return check("含否定、预防目的或风险表述");
  if(/由于|因而/.test(f.to)&&f.to.length>50)return check("需拆分多阶段关系");
  const cue=compact(f.cue);
  if(!/^(引发|造成|致使|导致|加重|抬高|阻碍|增大|加大|放大|降低|加速|阻断|触发|诱发|冲毁|冲倒|引起|使得|加剧|造成了|导致了|引发了|淹没|灌入|冲垮|促使|迫使|prompted|forced|caused|ledto|triggered|causedby|dueto|resultedin|resultedfrom|blocked|exacerbated)$/.test(cue))return check("关系词需明确，不能以共现或先后代替因果");
  const [left,right]=/by$|^due|from$/.test(cue)?[b,a]:[a,b];
  const ci=q.indexOf(cue,q.indexOf(left)+left.length),ri=q.indexOf(right,ci+cue.length);
  if(ci<0||ri<0||left===right||/[。；;!?！？]/.test(q.slice(q.indexOf(left)+left.length,ri)))return check("因果方向或关系词位置待核对");
 }else{
  const [bucket,reason]=classify(p,eventId);
  if(bucket==="context"||bucket==="review")return check(reason);
 }
 return f;
}
export function normalizeBatch(eventId:string,docs:Source[],findings:Finding[],objects:ChainObject[]){
 const results=findings.map(f=>gateFinding(f,docs[f.source],eventId));
 const kept=new Map<string,ChainObject>();
 for(const o of objects){
  if(!physical(o.name))continue;
  const matches=results.filter(f=>f.kind!=="check"&&[f.from,f.to].some(v=>compact(v).includes(compact(o.name)))&&compact(f.quote).includes(compact(o.name)));
  if(!matches.length)continue;
  const key=alias(o.name,eventId);
  if(!kept.has(key))kept.set(key,{...o,location:o.location&&matches.some(f=>compact(f.quote).includes(compact(o.location)))?o.location:""});
 }
 return {findings:results,objects:[...kept.values()]};
}
type SourceAudit={
 base:string[]; bucket:Exclude<Bucket,"review">; checkedAt:string;
 reason:string; time:string; state:string; name:string; origin:string; targets:string[];
 refs:{sourceId:string;file:string;locator:string;quote:string;sha256:string}[];
};
type Row=CaseData["events"][number]&{sourceAudit?:SourceAudit;sourceSha256?:string;subject?:string;eventRun?:string;sourceFile?:string;originalQuote?:string};
const dateKey=(t:string="")=>{
 const date=t.match(/(?:(?:\d{4})[-/年])?(\d{1,2})[-/月](\d{1,2})(?:日|\s|，|$)/);
 const day=date?.[2]||t.match(/(\d{1,2})日/)?.[1];
 const hm=t.match(/(\d{1,2})(?:[:：](\d{2})|时(?:(\d{1,2})分)?)/);
 return {day,month:date?.[1],clock:hm?+hm[1]*60+Number(hm[2]||hm[3]||0):null};
};
export function organize(d:CaseData,eventId:string){
 const names=new Map(d.objects.map(o=>[o.id,o.name]));
 const date=dateKey(d.date||"");
 const grouped=new Map<string,CaseData["objects"]>();
 const objectReason=new Map<string,string>();
 const states=new Set(d.events.map(e=>e.object));
 const linkOnly=new Set(d.links.flatMap(l=>[l.from,l.to]).filter(id=>!states.has(id)));
 const rows=d.events.map((raw:Row,i)=>{
  const a=raw.sourceAudit;
  // 原始提取不变。修改了对象、时间、状态或证据后，旧核对意见不能继续改变分组。
  const binding=[raw.id,raw.object,raw.time,raw.state,raw.quote,raw.sourceId,raw.sourceSha256];
  const audit=a&&Array.isArray(a.base)&&a.base.length===binding.length&&binding.every((v,j)=>a.base[j]===v)
   &&Object.hasOwn(categories,a.bucket)&&Array.isArray(a.refs)&&a.refs.length&&a.refs.every(x=>x?.quote&&x.file&&x.locator)
   &&Array.isArray(a.targets)&&a.targets.every(id=>d.events.some(v=>v.id===id))&&a.name&&a.state&&a.time?a:undefined;
  const rawName=raw.subject||names.get(raw.object)||"";
  const e=audit?{...raw,time:audit.time,state:audit.state}:raw;
  const name=audit?.name||rawName,file=e.sourceFile||"",quote=e.originalQuote||e.quote;
  const p={name,state:e.state,time:e.time,quote,file};
  const [bucket,reason]=audit?[audit.bucket,audit.reason] as const:a?["review","原记录或补证对象有变动，需重新核对"] as const:e.eventRun?classify(p,eventId):["main" as const,"原有记录，保留时间精度"];
  const relative=(e.time||"").match(/^([A-Za-z]+\d+)后/);
  const parent=relative&&d.events.find(x=>x.id===relative[1]);
  const t=dateKey(parent?parent.time:e.time);
  const day=t.day||(e.time||"").match(/^\d{4}-\d{2}-(\d{2})/)?.[1]||(!e.eventRun&&t.clock!==null?date.day:undefined);
  const month=t.month||(eventId==="zhengzhou720"?7:!t.day?date.month:undefined);
  const year=Number(e.time.match(/^(\d{4})[-/年]/)?.[1]||d.date?.match(/^(\d{4})/)?.[1]||0);
  const order=day&&month?((year*12+Number(month))*32+Number(day))*1500+(t.clock??1440):Infinity;
  return {raw,rawName,audit,e,name,bucket,reason,order,i,extra:[] as Row[]};
 });
 for(const o of d.objects){
  const name=alias(o.name,eventId),attached=rows.filter(r=>r.e.object===o.id);
  let why="";
  if(linkOnly.has(o.id)&&d.links.some(l=>(l.from===o.id||l.to===o.id)&&"eventRun" in l))why="仅作关系端点";
  else if(attached.length&&attached.every(r=>r.bucket==="context"))why="背景或异地";
  else if(/部分高速|主城区居民小区|市政道路、|几处较大|^早期人防工程$|^米河镇$/.test(name))why="区域或设施集合";
  else if(!physical(o.name)||/省域|城市区域|居民区$/.test(o.type)&&/^(郑州|郑州市|郑州主城区|河南|新乡)$/.test(name)||/^(郑州|郑州城区|郑州主城区|郑州市区|河南郑州等地|山丘区4市)$/.test(name))why="区域、过程、主体或集合";
  else if(attached.length&&attached.every(r=>derivative.test(r.e.sourceFile||""))&&!grouped.has(name))why="仅见于二次整理";
  if(why){objectReason.set(o.id,why);continue}
  const group=grouped.get(name)||[];
  if(group.length)objectReason.set(o.id,"同名或别名");
  group.push(o);grouped.set(name,group);
 }
 const unique=new Map<string,typeof rows[number]>();
 for(const r of rows){
  const {e,name}=r;
  // 同一城市站时段和雨量只并列展示来源，保留站名差异，禁止相加。
  const interval=compact(e.time).match(/^(?:2021-07-20|(?:7月)?20日)(\d{1,2})(?:时|:00)?[-—至](\d{1,2})(?:时|:00)$/);
  const mm=[...(e.state||"").matchAll(/(\d+(?:\.\d+)?)\s*(?:毫米|mm)/ig)];
  const similar=eventId==="zhengzhou720"&&r.bucket==="observation"&&interval&&+interval[2]===+interval[1]+1&&mm.length===1&&/^(郑州市?|郑州本站|郑州国家气象站|郑州气象观测站)$/.test(name)&&/雨|降水/.test(e.state);
  const key=r.audit?e.id:similar?"hour:"+interval![1]+":"+mm[0][1]:JSON.stringify([r.bucket,alias(name,eventId),compact(e.time),compact(e.state)]);
  const previous=unique.get(key);
  if(previous&&e.eventRun&&e.time)previous.extra.push(e);
  else unique.set(previous?e.id:key,r);
 }
 return {rows,groups:[...grouped.values()],objectReason,points:[...unique.values()].sort((a,b)=>a.order-b.order||a.i-b.i)};
}
