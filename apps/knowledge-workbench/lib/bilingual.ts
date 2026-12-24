import type {Entry,KnowledgeData} from "./domain";
import {contextual,isCallableKnowledge,isReviewKnowledge} from "./knowledge-workflow.ts";

// First label in each language is canonical. The two ends of a rule are indexed separately.
export const VOCAB_VERSION="flood-zh-en/1";
const terms=[
 ["heavy_rain","暴雨|强降雨|强降水|特大暴雨","heavy rainfall|heavy rain|torrential rain|extreme rainfall|intense rainfall|rainstorm|torrential rainfall"],
 ["rain","降雨|降水","rainfall|precipitation|rain"],
 ["runoff","地表径流|径流","surface runoff|runoff"],
 ["fluvial","河流洪水|河洪","river flooding|riverine flooding|fluvial flooding"],
 ["flood","洪水|洪涝|水淹|淹没","flooding|flood|floods|inundation"],
 ["urban","城市内涝|城区内涝|内涝|城市积水","urban flooding|urban waterlogging|pluvial flooding|waterlogging"],
 ["flash","山洪|突发洪水","flash flood|flash floods|flash flooding"],
 ["river_rise","河水上涨|河流水位上升|水位上涨","rising water levels|rising river levels|water levels rise|river levels rise"],
 ["overflow","河道漫溢|河水漫溢|河流漫溢","river overflow|river overtopping|rivers overflow"],
 ["breach","堤防溃决|堤防决口|河堤决口|溃堤","levee breach|levee failure|dike breach|embankment breach"],
 ["dam","溃坝|大坝溃决|水坝溃决","dam failure|dam breach|dam collapse"],
 ["slide","滑坡|山体滑坡","landslide|landslides"],
 ["debris","泥石流","debris flow|debris flows"],
 ["road_water","道路积水|道路受淹|道路淹没|路面积水|道路被淹|道路被淹没","road flooding|road inundation|flooded roads|flooded road|roads are flooded|inundation of roads|flooding of roads"],
 ["road_closed","道路封闭|道路中断|道路断行|道路关闭|道路阻断|道路受阻","road closures|road closure|road blockage|roads were closed|road disruption|blocked roads|closure of roads"],
 ["traffic","交通中断|交通受阻|交通瘫痪","traffic disruption|traffic disruptions|transport disruption|traffic interruption|traffic was disrupted"],
 ["bridge","桥梁损坏|桥梁受损","bridge damage|damage to bridges"],
 ["tunnel","隧道进水|隧道被淹|隧道积水","tunnel flooding|tunnel inundation|flooding of tunnels"],
 ["subway","地铁停运|地铁服务中断","subway shutdown|metro shutdown|disruption of metro services|metro service disruption"],
 ["power","供电中断|外部供电中断|外电中断|停电|断电|电力中断|电力供应中断|电力故障|电网故障|失去供电","power outage|power outages|power outages occur|loss of power|power failure|power failures|electricity outage|electricity supply disruption|power supply interruption|interruption of power supply|power loss|grid failure|power disruption|loss of electricity|power cut|power cuts"],
 ["power_water","电网受淹|电力网络被淹","inundation of the power network|power network flooding"],
 ["substation","变电站受淹|变电站进水|变电站被淹","substation flooding|flooding of substations|substation inundation|flooded substations"],
 ["backup_failed","备用电源失效|备用电源故障|备用发电机失效|备用电源不可用|备用电源失灵","backup power fails|backup power is unavailable|backup generators fail|backup generator fails|backup power failure|failure of backup power|backup power is lost|backup power is not available"],
 ["backup_absent","无备用电源|没有备用电源|缺少备用电源","no backup power is available|there is no backup power|without backup power|backup power is absent"],
 ["backup_ok","备用电源可用|备用电源正常|备用发电机正常运行","backup power is available|backup generators are available|backup generators work|backup power is operational"],
 ["pump_off","泵站停运|泵站停止运行|泵站会停止运行|泵站无法运行|泵站停机|水泵停运|排水泵站停运|泵站运行中断","pumping station shutdown|pump shutdown|pumping stations stop operating|pumps stop working|shutdown of pumping stations|pumping stations shut down|pumping stations stopped operating"],
 ["pump_failure","泵站故障|泵站失效|水泵故障|水泵失效","pumping station failure|pump station failure|pump failure|pumping stations fail|pump stations fail|pumps fail|failure of pumping stations|pump failures|pumping station failures|failure of pumps"],
 ["pump_repair","泵站维修|水泵维修","pump repairs|pump repair|repairs to pumps"],
 ["pump_water","泵房进水|泵站被淹|泵站进水","pump station flooding|pumping station flooding|flooding of pumping stations"],
 ["drain","排水能力下降|排水能力降低|排水不畅","reduced drainage capacity|loss of drainage capacity|insufficient drainage capacity|drainage capacity decreases"],
 ["drain_fail","排水系统失效|排水失效|排水中断","drainage failure|drainage system failure|failure of drainage systems"],
 ["supply","供水中断|停水|断水","water supply disruption|water supply interruptions|water supply interruption|loss of water supply|disruption of water supply|water outages"],
 ["waste","污水处理厂|污水厂","wastewater treatment plant|wastewater treatment plants"],
 ["communication","通信中断|通讯中断","communication disruption|communication failure|loss of communication"],
 ["service","服务中断|服务损失","service disruption|service disruptions|service interruption|service loss|loss of service"],
 ["hospital","医院|医疗设施","hospital|hospitals|healthcare facilities"],
 ["rescue","救援延误|应急响应延迟","delayed emergency response|delays in emergency response|rescue delays"],
 ["backup","备用电源|备用发电机","backup power|backup generator|backup generators"],
 ["electric","供电|电力供应","power supply|electricity supply|electric power"],
 ["pumps","泵站|排水泵站","pumping station|pump station|pumping stations|pump stations"],
 ["roads","道路|公路","roads|road|highway|highways"],
 ["depth","水深|积水深度|淹没深度","water depth|flood depth|inundation depth"],
 ["level","水位","water level|water levels"],
 ["access","可达性|通达性","accessibility|physical accessibility"],
 ["crew","提前调派人员|提前部署维修人员","crews are deployed in advance"],
 ["cascade","级联失效|连锁失效","cascading failure|cascading failures"],
 ["dependency","基础设施依赖|相互依赖","infrastructure dependency|interdependency|interdependencies"]
].map(([id,zh,en])=>({id,zh:zh.split("|")[0],en:en.split("|")[0],aliases:(zh+"|"+en).split("|")}));
export function possibleColumnMix(text:string){
 return /\b[a-z]{3,}[.]\s+(?:[a-z]{4,}\b)(?![.])/u.test(text)&&/\b(?:which|whereas|whose|because|that)\b/i.test(text)&&!/\b(?:approx|ref|fig|eq|e\.g|et al|i\.e)\./i.test(text);
}
const norm=(v:string)=>(v||"").normalize("NFKC").toLowerCase().replace(/[-‐‑–\s]+/g," ").trim();
const aliases=new Map(terms.flatMap(t=>t.aliases.map(a=>[norm(a),t] as const)));
const pattern=new RegExp([...aliases.keys()].sort((a,b)=>b.length-a.length).map(a=>/^[a-z]/.test(a)?"\\b"+a+"\\b":a).join("|"),"gu");
export function concepts(text:string){
 const hits=new Map<string,{id:string;zh:string;en:string}>();
 for(const m of norm(text).matchAll(pattern)){
  const {id,zh,en}=aliases.get(m[0])!;hits.set(id,{id,zh,en});
 }
 return [...hits.values()];
}
type Fields={title?:string;claim?:string;cause?:string;effect?:string;conditions?:{text:string;kind:string;zh?:string}[];englishCause?:string;englishEffect?:string;englishClaim?:string};
export function bilingualIndex(d:Fields){
 const cause=concepts([d.cause,d.englishCause].join(" ")),effect=concepts([d.effect,d.englishEffect].join(" "));
 const conditions=(d.conditions||[]).map(c=>({kind:c.kind,concepts:concepts([c.text,c.zh].join(" "))}));
 return {version:VOCAB_VERSION,cause,effect,conditions,terms:concepts([d.title,d.claim,d.englishClaim,d.cause,d.englishCause,d.effect,d.englishEffect,...(d.conditions||[]).map(c=>[c.text,c.zh].join(" "))].join(" "))};
}
export function matchesKnowledge(d:Fields,q:string){
 if(!q.trim())return true;
 if(norm(JSON.stringify(d)).includes(norm(q)))return true;
 const tokens=norm(q).match(pattern)||[];
 const ids=new Set(bilingualIndex(d).terms.map(t=>t.id));
 return tokens.length>0&&!norm(q).replace(pattern,"").replace(/[\s,，→]+/g,"")&&tokens.every(a=>ids.has(aliases.get(a)!.id));
}
export const needsZh=(v:string)=>!!v&&/[a-z]{3,}/i.test(v)&&!/[\u4e00-\u9fff]/.test(v);
export function gloss(v:string):string{
 if(v&&/\s[且或]\s/.test(v)){
  const parts=v.split(/\s([且或])\s/).map(s=>gloss(s));
  return parts.every(Boolean)?parts.join(""):"";
 }
 if(!needsZh(v))return v||"";
 const key=norm(v).replace(/^(?:the |a |an )/,"").replace(/[.,;]$/,"");
 const precise:Record<string,string>={"pumping station failure":"泵站故障","pump failure":"水泵故障","pumping stations fail":"泵站失效","pump repairs":"水泵维修","backup generators fail":"备用发电机失效","backup generator fails":"备用发电机失效","no backup power is available":"无可用备用电源","backup power is unavailable":"备用电源不可用","unless crews are deployed in advance":"除非提前调派人员","road inundation":"道路受淹","power outages occur":"发生供电中断","pluvial flooding":"降雨型洪涝","rainfall":"降雨","precipitation":"降水"};
 if(Object.hasOwn(precise,key))return precise[key];
 const exact=aliases.get(key);
 if(exact)return exact.zh;
 const threshold=key.match(/^(?:the )?(water depth|flood depth|inundation depth|water level|rainfall) (exceeds?|is above|is below|is greater than|is less than|is at least|>=|>|<|<=) (\d+(?:\.\d+)?)\s*(mm|cm|m|mm\/h)$/);
 if(threshold)return aliases.get(threshold[1])!.zh+(/below|less/.test(threshold[2])?"低于":threshold[2]==="is at least"?"至少为":/^[<>]/.test(threshold[2])?threshold[2]:"超过")+threshold[3]+" "+threshold[4];
 return "";
}
export function chineseSummary(d:Fields&{polarity?:string;modality?:string;relation?:string;knowledgeClass?:string;matchedRule?:string}){
 const a=gloss(d.cause||""),b=gloss(d.effect||"");
 const terms=bilingualIndex(d).terms.map(t=>t.zh);
 const suffix=d.polarity==="证据不足"?"（证据不足）":d.polarity==="否定或不成立"?"（否定表述）":d.modality==="可能性表述"?"（可能）":"";
 const topic=a&&b?a+" → "+b:terms.slice(0,3).join("、");
 const title=needsZh((d.title||"").split("·").at(-1)!)||needsZh(d.claim||"")&&/[a-z]{3}/i.test(d.title||"")?(topic||"英文候选，待翻译")+suffix:d.title||topic;
 if(!needsZh(d.claim||""))return {title,claim:d.claim||"",partial:false};
 const safe=a&&b&&["mechanism","conditional_rule"].includes(d.knowledgeClass||"")&&d.polarity==="肯定";
 const verb=d.relation==="放大"?"加剧":d.relation==="触发"?"导致":d.matchedRule==="en-delay"&&/\bdelay/i.test(d.claim||"")?"延误":"";
 const cond=d.conditions||[];
 const translated=cond.map(c=>c.zh||gloss(c.text));
 const grouped=new Map<string,string>();
 for(const [i,c] of cond.entries()){
  const prev=grouped.get(c.kind)||"";
  grouped.set(c.kind,prev+(prev?((c as {logic?:string}).logic==="或"?"或":"且"):"")+translated[i]);
 }
 const necessity=grouped.get("必要条件"),scope=grouped.get("适用条件"),exception=grouped.get("例外条件");
 const maybe=d.modality==="可能性表述"?"可能":"";
 const complete=translated.every(Boolean)&&cond.every(c=>(c as {logic?:string}).logic!=="待核");
 const premise=complete?(scope?"当"+scope+"时，":"")+(necessity?"必要前提为"+necessity+"。":""):cond.length?"适用条件待译核。":"";
 const ending=complete&&exception?"例外情形为“"+exception+"”。":"";
 if(safe&&d.matchedRule==="if-then"&&complete&&scope&&!necessity)return {title,claim:"当"+scope+"时，"+maybe+b+"。"+ending,partial:false};
 if(safe&&verb&&complete)return {title,claim:premise+a+maybe+verb+b+"。"+ending,partial:false};
 if(a&&b&&verb&&d.polarity==="否定或不成立"&&/\b(?:did|does|do) not (?:cause|lead|trigger)/i.test(d.claim||"")&&!cond.length)return {title,claim:a+"未"+verb+b+"。",partial:false};
 return {title,claim:(topic?"涉及"+topic:"英文表述")+suffix+"，完整语义待译核。",partial:true};
}

const generic=new Set(["rain","roads","pumps","electric","backup","level","depth","hospital","access","cascade","dependency","waste"]);
function side(text:string,manual?:string){
 const ids=concepts([text,manual].join(" ")).filter(t=>!generic.has(t.id)).map(t=>t.id);
 return {ids,labels:[text,manual||""].map(norm).filter(x=>x.length>1)};
}
// Directional endpoint synonyms for review retrieval only. No new causal edges.
const endpointGroups=[
 /物源与水动力|松散物源|物源补给|松散堆积物|loose sediment|sediment supply and runoff/i,
 /泥石流发生|发生泥石流|引发泥石流|debris flow initiation|onset of debris flow/i,
 /地表硬化|不透水面增加|surface (?:sealing|hardening)|impervious surface expansion/i,
 /汇流加快|汇流时间缩短|缩短汇流时间|faster (?:surface )?runoff|shorter (?:concentration|convergence) time/i,
 /侵占行洪通道|行洪通道被占|阻塞行洪通道|floodway encroachment|blocked flood channels?/i,
 /泄洪受限|泄洪效率降低|漫溢风险|行洪能力下降|reduced (?:flood )?conveyance|flood overflow/i,
 /堤防实际高程因沉降降低|堤顶高程下降|堤顶沉降|levee crest (?:settlement|lowering)/i,
 /防洪能力减弱|防洪标准降低|防洪能力下降|reduced flood protection/i,
 /海潮顶托|潮水顶托|tidal backwater/i,
 /下泄减慢|下泄受阻|水位抬升|slower discharge|rising river stage/i,
 /沉降形成低洼区|沉降漏斗|subsidence (?:depression|basin)/i,
 /洪水滞留|积水滞留|prolonged ponding|trapped floodwaters/i,
 /浸泡穿堤管线|穿堤管[线道].{0,8}(?:浸泡|受浸)|submerged levee (?:pipes|penetrations)/i,
 /接合面渗漏|接合部渗水|渗漏破坏|seepage failure|interface leakage/i,
 /强降雨导致土壤增湿|土壤含水量增加|土壤增湿|rainfall.induced wetting|increased soil moisture/i,
 /抗剪强度降低|边坡失稳|坡体失稳|slope (?:failure|instability)|reduced shear strength/i,
 /崩滑物质进入沟道|崩滑物源|滑坡堆积物|landslide (?:debris|deposits)/i,
 /泥石流获得额外物源|泥石流物源补给|debris flow material supply/i,
 /刮蚀沟岸|铲刮沟岸|沟岸冲刷|bank scour/i,
 /卷入物源|沿程放大|debris.flow bulking|sediment entrainment/i,
 /多沟.{0,12}汇聚|多链条汇聚|converging (?:gully )?outflows/i,
 /灾害影响.{0,3}放大|影响范围扩大|amplified (?:disaster )?impacts/i,
 /山洪挟带固体物质增加|山洪固相含量增加|increased sediment supply/i,
 /转为泥石流|转化为泥石流|transition to (?:a )?debris flow/i,
 /关键(?:道路)?接入点失效|关键路段中断|critical (?:road )?access (?:point )?failure/i,
 /被隔离|地理隔离|失去对外通达性|geographic isolation|isolated communit(?:y|ies)/i,
 /电力或通信服务中断|停电|供电中断|电力中断|通信中断|power (?:outage|failure)|communications? failure/i,
 /生产与服务.{0,2}暂停|生产中断|停产|停业|服务暂停|production (?:suspension|shutdown)|business interruption/i,
 /传播极快|山洪快速传播|rapid (?:flash flood|debris.flow) propagation/i,
 /撤离窗口缩短|避险时间不足|撤离时间不足|insufficient evacuation time/i,
];
const endpoints=(text:string)=>endpointGroups.flatMap((p,i)=>p.test(norm(text))?[i]:[]);
export function indexCallable(entries:Entry[],forReview=false){
 return entries.filter(e=>e.type==="knowledge"&&!e.deletedAt&&!e.data.demo&&(forReview?isReviewKnowledge:isCallableKnowledge)(e.data as KnowledgeData)).map(e=>{
  const d=e.data as KnowledgeData;
  return {id:e.id,version:e.version,data:d,up:side(d.cause,d.englishCause),down:side(d.effect,d.englishEffect),
   hints:d.knowledgeStage==="ai_reviewed"?[endpoints(d.cause),endpoints(d.effect)]:undefined};
 });
}
export function retrieveLinks(rules:ReturnType<typeof indexCallable>,finding:{kind:string;from:string;to:string}){
 if(finding.kind!=="link")return [];
 const score=(s:ReturnType<typeof side>,value:string,ids:string[])=>s.labels.includes(norm(value))?2:s.ids.length>0&&s.ids.every(t=>ids.includes(t))?1:0;
 const up=side(finding.from).ids,down=side(finding.to).ids;
 const from=endpoints(finding.from),to=endpoints(finding.to);
 return rules.flatMap(r=>{
  if(contextual(r.data))return [];
  const match=(sideIndex:0|1,s:typeof r.up,value:string,ids:string[],tags:number[])=>{
   const exact=score(s,value,ids),hint=r.hints?.[sideIndex];
   if(exact===2||!hint?.length)return exact;
   return hint.every(t=>tags.includes(t))?1:0;
  };
  const a=match(0,r.up,finding.from,up,from),b=match(1,r.down,finding.to,down,to);
  if(!a||!b||norm(finding.from)===norm(finding.to))return [];
  return [{...r,score:a+b}];
 }).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id));
}

// Contextual retrieval is deliberately separate from directional inference.
// Topic matches suggest questions, never evidence for a positive link.
const topics=[
 /医疗|医院|急救|healthcare|hospital|clinic/i,
 /学校|教育|学生|school|education/i,
 /移动通信|基站|通信覆盖|通信中断|cell tower|mobile network|telecom|mobile coverage/i,
 /道路|路段|公路|road|highway/i,
 /用电|停电|供电|电力|失电|electricity|power supply|power outage|power failure/i,
 /发电厂|电厂|电网|变电站|power plant|substation|power grid/i,
 /服务可及|实际获取|服务获取|可达性|无法获得|服务中断|access to|accessibility|service disruption/i,
 /山洪|flash flood/i,/滑坡|崩塌|landslide/i,/泥石流|debris flow/i,
 /受灾人员|受伤|伤亡|人员被困|人员避险|casualt|fatalit|evacuat|injur|trapped/i,
 /预测误差|预测偏差|误差传播|预测不确定|预测链|forecast error|prediction error|propagat.{0,8}uncertainty/i,
 /敏感性|模型参数|后验概率|sensitivity|posterior probability/i,
 /新闻|媒体报道|灾情报道|news|media report/i,
 /社会经济|经济障碍|socio.economic|affordability/i,
 /洪水|内涝|洪涝|flood|waterlogging/i,
 /排水|泵站|drainage|pump station/i,
 /桥梁|桥墩|bridge/i,/溃口|堤防|levee|breach/i,
];
export function retrieveForReview(rules:ReturnType<typeof indexCallable>,f:{kind:string;from:string;to:string;quote?:string;process?:{inputs:string[];outputs:string[]}},src?:{sourceType?:string;title?:string;kind?:string}){
 const direct=retrieveLinks(rules,f);
 if(f.kind!=="link")return direct;
 const text=norm([f.from,f.to,f.quote,...f.process?.inputs||[],...f.process?.outputs||[]].join(" "));
 const source=[src?.sourceType,src?.kind,src?.title].join(" ");
 const hits=topics.map(t=>t.test(text));
 const aux=rules.flatMap(r=>{
  const d=r.data;if(!contextual(d))return [];
  const names=norm([d.title,d.cause,d.effect].join(" "));
  const tags=topics.map(t=>t.test(names));
  const exact=[d.cause,d.effect,d.englishCause,d.englishEffect].some(s=>s&&norm(s).length>=4&&text.includes(norm(s)));
  const overlap=tags.filter((tag,i)=>tag&&hits[i]).length;
  let score=overlap+Number(exact)*2;
  if(d.knowledgeClass==="quality_limit"){
   if(tags[13])score=hits[13]||topics[13].test(source)?3:0;
   else if(tags[11])score=hits[11]||/级联预测|多步推理|预测节点|multi.step prediction/i.test(text)?3:0;
   else if(tags[12])score=hits[12]&&(hits[9]||hits[7])?3:0;
  }
  if(d.knowledgeClass==="model_assumption"){
   // Require the affected service, not merely proximity to any power asset.
   if(/居民用电|人口聚居/.test(names)&&!/(居民|用户|家庭|村民|住户|社区|小区|村庄|人口|household|resident|community|electricity|population)/i.test(text))return [];
   if(/电网内部|发电厂/.test(names)&&!/(发电厂|电厂|电网|power plant|power grid)/i.test(text))return [];
   if(/教育服务/.test(names)&&!/(学生|入学|就学|上学|停课|到校|教育|复课|education|student|school access)/i.test(text))return [];
   if(/空间覆盖/.test(names)&&!/(覆盖|信号|失联|通信中断|coverage|signal|telecom failure)/i.test(text))return [];
   const target=tags.findIndex(Boolean);
   if((tags[1]||tags[2])&&(tags[4]||tags[5])){
    if(!(tags[1]&&hits[1]||tags[2]&&hits[2])||!(hits[4]||hits[5]))return [];
   }else if(target>=0&&!hits[target]&&!exact)return [];
  }
  if(d.knowledgeClass==="exception"&&tags[14]&&!(hits[6]||hits[14]||/无法就医|就医困难|无法入学|denied access/i.test(text)))return [];
  if(d.knowledgeClass==="condition_check"&&tags[9]&&!(hits[7]||hits[8]||hits[9]))return [];
  if(d.knowledgeClass==="condition_check"&&tags[10]&&!hits[10])return [];
  if(!score&&names.length>3){
   // Novel topics may have no dictionary entry. Require a specific keyword from the title.
   const phrase=names.match(/[a-z]{5,}|[\u4e00-\u9fff]{4,}/gi)||[];
   if(phrase.some(t=>t.length<=16&&text.includes(t))&&!tags.some(Boolean))score=1;
  }
  if(!score)return [];
  return [{...r,score}];
 }).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id));
 return direct.concat(aux);
}
