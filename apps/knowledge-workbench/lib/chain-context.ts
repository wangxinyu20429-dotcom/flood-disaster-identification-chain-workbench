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
 ["极端暴雨","极端强降雨","特大暴雨","罕见持续强降水","罕见持续强降雨","破纪录极端降雨","严重暴雨","极端降雨","极端强降水","短时强降水","短时强降雨","强降雨","强降水","暴雨","降雨","降水","大雨","持续强降雨","持续降雨","持续降水","连续降雨","连日强降雨","连日暴雨","连续多日的暴雨","连续多日暴雨","本轮强降雨过程","本轮强降雨","本轮暴雨","本轮降雨","本次降水过程","本次暴雨过程","本次强降雨","本次降雨","本场暴雨","本场强降雨","这场强降雨","这场暴雨","近期强降雨","近期暴雨","罕见强降雨","强降雨过程","暴雨过程","降雨过程","降水过程","本地强降雨","本地的降水","流域内强降雨","流域内持续降雨","华北地区强降雨过程","上游暴雨","极端暴雨天气","extreme rainstorm","extreme rainfall","heavy rainfall","heavy rainstorm","intense rainstorms","rainfall","rainstorm","heavy rain","persistent rainfall","continuous rainfall","extreme precipitation"],
 ["城市内涝","严重城市内涝","urban inundation","urban waterlogging"],
 ["地铁5号线","地铁五号线","地铁 5 号线","metro line 5","subway line 5"],
 ["道路断行","道路通行中断","road closure"],
 ["供电中断","电力供应中断","power outage","power supply interruption"],
 ["基站退服","通信基站退服","base station outage"],
 ["溢洪道堵塞","溢洪道被堵塞","溢洪道被侵占堵塞","spillway blockage"],
 ["密云水库","Miyun Reservoir","miyun reservoir"],
 ["潮白河","Chaobai River","chaobai river"],
 ["清水河","Qingshui River","qingshui river"],
 ["滦河","Luan River","luan river"],
 ["潘家口水库","Panjiakou Reservoir","panjiakou reservoir"],
 ["大黑汀水库","Daheiting Reservoir","daheiting reservoir"],
 ["涿州市","Zhuozhou City","Zhuozhou"],
 ["门头沟区","Mentougou District","Mentougou"],
 ["昌平区","Changping District","Changping"],
 ["房山区","Fangshan District","Fangshan"],
 ["东淀蓄滞洪区","Dongdian storage and stagnation flood zone","Dongdian flood detention area","Dongdian"],
 ["小清河分洪区","Xiaoqing River flood diversion area","Xiaoqinghe flood diversion area"],
 ["兰沟洼蓄滞洪区","Langouwa stagnant flood storage area","Langouwa flood detention area","Langouwa"],
 ["拒马河","Juma River"],
 ["张坊","Zhangfang"],
 ["大清河","Daqing River","Daqinghe River"],
 ["永定河","Yongding River"],
 ["霸州","Bazhou"]
];
const genericRainRe=/^(?:本轮|本次|本场|这次|这场|此次|近期|当前|前期|连续多日的?|连日|持续性的?|持续|破纪录的?|罕见的?|特大|极端|极强|严重|短时|局地|上游|本地的?|流域内|华北地区|“?\d+[·.\-]\d+”?)?(?:破纪录的?|罕见的?|特大|极端|极强|严重|短时|持续|强|大)?(?:暴雨|强?降雨|强?降水)(?:天气|过程)?$|^(?:record-breaking|extreme|heavy|intense|severe|persistent|continuous)?\s*(?:rainstorm|rainfall|precipitation|rainstorms|heavy rain)$/i;
export function isGenericRainSynonym(label:string){
 const clean=label.normalize("NFKC").trim().replace(/\s+/g," ").replace(/(?<=[一-龥]) (?=[一-龥])/g,"");
 if(!clean||clean.length>20||/[，,。；;、\d](?![·.\-]\d+”?)/.test(clean.replace(/“?\d+[·.\-]\d+”?/g,"")))return false;
 if(/(?:站|村|镇|县|河|湖|库|区|市|中心|阶段|第\s*\d|毫米|mm|m³|重现期|年一遇|洪峰|山洪|滑坡|水位|落区|移动|释放|蓄滞)/i.test(clean))return false;
 return equivalents[0].some(a=>a.toLowerCase()===clean.toLowerCase())||genericRainRe.test(clean);
}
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
 const hit=[...sets,...equivalents].find(set=>set.some(same))?.[0];
 if(hit)return hit;
 if(isGenericRainSynonym(clean))return event==="zhengzhou720"?"郑州极端暴雨":"极端暴雨";
 return clean;
}
