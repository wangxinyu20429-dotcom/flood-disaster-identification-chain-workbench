import type {Finding} from "./event-chain";
export type Effect="触发"|"加剧"|"阻断"|"防护响应"|"待辨别";
export type FactorContext={scope:string;condition:string;logic:"明确共同作用"|"必要条件"|"有条件"|"组合待核"|"未说明";effect:Effect;uncertain:boolean};
const negative=/未导致|未引发|未能证明|反事实|尚未证实|不代表|并未|没有导致|未出现|未发生|假如|可能|若|模拟|假设|预计|风险|威胁|险些|预案规定|并非|未造成|不意味着|尚无证据|\b(?:if|unless|would|simulated|may|can|might|risk|could|without|no evidence|not)\b/i;
export function factorContext(quote:string,cue:string,count:number,scope?:unknown,condition?:unknown):FactorContext{
 const literal=(s:unknown,len:number)=>typeof s==="string"&&s.length<=len&&quote.includes(s)?s:"";
 const place=literal(scope,48),given=literal(condition,100);
 const uncertain=negative.test(quote);
 const explicit=quote.match(/(?:仅当|只有|在[^，。；]{2,32}(?:情况下|作用下|条件下)|当[^，。；]{2,32}时|(?:only when|provided that) [^,.;]{3,55})[^，。；]{0,18}/i)?.[0]||"";
 const joint=/(?:共同|叠加|协同|联合)(?:作用|影响|导致|造成|引发|加剧|致使)|\b(?:jointly|together|combined effect)\b/i.test(quote);
 const logic=/只有.+才|仅当.+才|\bonly (?:if|when)\b/i.test(quote)?"必要条件":count>1&&joint?"明确共同作用":given||explicit?"有条件":count>1?"组合待核":"未说明";
 const effect=uncertain?"待辨别":/加剧|加重|加大|放大|加速|抬高|exacerbat|amplif/i.test(cue)?"加剧":/阻断|阻碍|阻塞|blocked/i.test(cue)?"阻断":/主动停|组织转移|应急抢|调度.*救援/.test(quote)?"防护响应":/引发|触发|导致|造成|使得|引起|诱发|致使|trigger|caus|resulted in|led to/i.test(cue)?"触发":"待辨别";
 return {scope:place,condition:given||explicit,logic,effect,uncertain};
}
// Exact phrases only. A local asset or service state is never inferred from a city name.
const equivalents=[
 ["极端暴雨","极端强降雨","特大暴雨","罕见持续强降水","罕见持续强降雨","破纪录极端降雨","严重暴雨","极端降雨","短时强降水","强降雨","强降水","大雨","extreme rainstorm","extreme rainfall","heavy rainfall","heavy rainstorm","intense rainstorms"],
 ["城市内涝","严重城市内涝","urban inundation","urban waterlogging"],
 ["地铁5号线","地铁五号线","地铁 5 号线","metro line 5","subway line 5"],
 ["道路断行","道路通行中断","road closure"],
 ["供电中断","电力供应中断","power outage","power supply interruption"],
 ["基站退服","通信基站退服","base station outage"],
 ["溢洪道堵塞","溢洪道被堵塞","溢洪道被侵占堵塞","spillway blockage"]
];
export function canonical(label:string,event:string){
 const clean=label.normalize("NFKC").trim().replace(/\s+/g," ").replace(/(?<=[一-龥]) (?=[一-龥])/g,"");
 const same=(a:string)=>a.toLowerCase()===clean.toLowerCase();
 const sets=event==="zhengzhou720"?[
  ["郑州市区严重内涝","郑州市区出现严重内涝","郑州城区严重内涝","郑州严重城市内涝及人员伤亡","severe urban flooding in zhengzhou"],
  ["郑州极端暴雨","郑州等地特大暴雨","“7.20” extreme rainstorm","7.20 extreme rainstorm"],
  ["郑州地铁5号线","郑州地铁五号线","地铁5号线","地铁五号线","metro line 5","subway line 5","Zhengzhou Metro Line 5","Zhengzhou subway line 5"],
  ["五龙口停车场挡水围墙被冲毁","五龙口停车场挡水围墙被冲倒","五龙口洞口挡水围墙被冲倒"],
  ["郭家咀水库漫坝","郭家咀水库发生漫坝","郭家咀水库漫坝重大险情"],
  ["京广快速路北隧道","京广北隧道","郑州京广快速路北隧道"],
  ["常庄水库","贾峪河常庄水库","Changzhuang Reservoir"],
  ["五龙口停车场及周边区域严重积水","郑州地铁5号线五龙口停车场及其周边区域严重积水","五龙口停车场严重积水"],
  ["王宗店村洪峰水位抬高近2米","抬高王宗店村洪峰水位近2米"],
  ["郑州国家气象站","郑州国家级气象观测站"]
 ]:[];
 return [...sets,...equivalents].find(set=>set.some(same))?.[0]||clean;
}
