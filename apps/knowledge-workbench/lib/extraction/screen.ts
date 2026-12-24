import {comparePaper} from "./paper.ts";
import {canAdopt,type Candidate,type ExtractionRun} from "./engine.ts";

// An outcome must name an affected process/function. A flood word in the
// cause, a fitted coefficient, or an affirmative statement is not enough.
const transfer=/冲刷|淘刷|径流|产流|汇流|坡脚|失稳|冲毁|抗剪|出槽|水位|出流|淹|积水|壅|溃|冲蚀|滞水|堤防|渗漏|行洪|泄洪|漫溢|洪峰|汇水|泥石流|滑坡|物源|堵河|堵塞|洪量|滞涝|堆积|灾链|坍塌|决口|漫顶|垮塌|塌陷|排水|退水|泄流|倒灌|洪水起涨|防洪能力|起涨|水深|入渗|孔压|内涝|侧蚀|管涌/;
const service=/中断|断电|停电|停运|被困|伤亡|受困|断供|断网|失联|交通受阻|通行|无法进入|退服|避险|转移|失效|隔离|受阻|疏散|预警|冲毁|停产|暂停|停摆|不可达|阻断|救援|封堵|预报|断路|通信|逃生|瘫痪|受损|水毁|抢修|撤离|供电|供水|可达性|恢复生产|恢复|农业受灾|农田受淹|农作物受灾|作物受灾|农业受损|农田淹没/;
const evident=/导致|引起|造成|因此|使得|进而|以致|由此|不利于|减弱|加剧|降低|升高|增大|加快|延迟|抑制|impa(ir|ct)|cause|because|led to|lead(s|ing)? to|result|increas|reduc|trigger|accelerat|prevent|block|induc|amplif|disrupt|isolate|due to|hinder|delay|suppress/i;
const analytical=/模拟误差|误差原因|精度提高|反演|信号|像元|数据空白|偏离观测|模型偏差|模拟偏差|算法|测量误差|预测效率|拟合效果|数据集|图像分割|识别准确|检测精度|忽略了.{0,10}调蓄|乘积公式|权重设定|指标局限|未考虑.{0,6}厚度/;
const offTopicDomain=/(?:授粉|花粉(?:浓度|组合|谱)|孢粉|沉积层|根系(?:缺氧|呼吸|腐烂)|种子(?:水分|发芽|活力|品质)|秋收|结实率|千粒重|花期)/;
const caseClaimRe=/(?:本次|该次|本案例|本研究区|本站|(?:19|20)\d{2}\s*年|“?2[35]·7”?|“?7[·.\-/]2[07]”?|“?8[·.\-/](?:1|20)”?|[\d.]+\s*(?:%|人|分钟|公里|km|小时|米|m³\/s|m3\/s|立方米\/秒|立方米每秒|mm\/h|年一遇)|[一-龥]{2,}(?:村|站点|县境内)|郑州|河南|海河|密云|拒马河|潮白河|蓟运河|绕阳河|辽河|曙四联|盘锦|葫芦岛|卢沟桥|三家店|大石河|小清河|北运河|清水河|安达木河|门头沟|张明甲站|北京|河北|东北)/i;
const bareFormulaRe=/(?:\bGI\b|(?:坡度|系数|面积比|指标|权重)\s*[JMF]\b|(?:^|[，,；;（(])\s*[JMF]\s*(?:越大|越小|增大|减小|升高|降低|与|和|及|[）)，,]))/;
const badQuoteRe=/(?:^(?:表|图|Table|Fig\.?)\s*\d+|(?:\b(?:to|due to|see|in|from|and)\s+(?:Fig\.?|Figure|Table)\s*\d+\.?$|(?:见|如|详见)[图表]\s*\d+[。.]?$)|\b(?:Max|Min)\s+\d+\.\d+\s+\d+\.\d+|([\u4e00-\u9fff]{3,5})\1)/i;
const contextDependentRe=/^(?:这种|该种|这类|上述|此类)/;
export function eligibility(c:Candidate){
 const r=c.paperReview;if(!r)return "";
 const end=c.effect,source=c.evidence.quote,text=`${c.cause} ${c.effect} ${c.claim}`;
 if(offTopicDomain.test(text))return "非洪涝灾害链领域";
 if((analytical.test(end)||analytical.test(c.claim))&&!service.test(end))return "监测或模型方法";
 if(!transfer.test(end)&&!service.test(end))return "缺少具体灾害或服务后果";
 if(!canAdopt(c))return "";
 if(badQuoteRe.test(source))return "主证据混入图例或句尾截断";
 if(contextDependentRe.test(c.claim))return "脱离上下文指代";
 if(bareFormulaRe.test(text))return "含未展开公式符号";
 if(c.claim.replace(/[\s，。；：、]/g,"").length<10)return "表述过短或过于宽泛";
 if(r.route==="机制"&&(!c.conditions.length||c.conditions.some(x=>x.logic==="待核")))return "缺少明确适用条件或逻辑待核";
 if(/模拟计算|模拟工况|模拟结果|simulat(ed|ion) (results|shows)|model reconstruction|historical motifs|the model identified/i.test(source))return "模拟或模型推演";
 if(caseClaimRe.test(text))return "局地条件或数值";
 if(c.knowledgeClass==="exception"&&!/(?:并非|不会|不一定|仍然|不能|避免|未能|阻止|防止|不明显|受限|未必|未受|not|without|prevent|avoid|despite|however|although)/i.test(source+c.claim))return "例外证据待核";
 if(![c.evidence,...c.context||[]].some(a=>evident.test(a.quote))&&c.knowledgeClass!=="exception")return "缺少直接传导表述";
 return "";
}
export function screenRun(run:ExtractionRun){
 const out:Candidate[]=[];let off=0,folded=0;
 for(const c of run.candidates){
  const reason=eligibility(c);
  if(reason&&c.paperReview){
   c.paperReview={...c.paperReview,route:"待核",reason:reason+"。"+c.paperReview.reason};
   c.polarity="证据不足";c.knowledgeClass="association";c.priorityScore=Math.min(c.priorityScore,34);off++;
  }
  const match=canAdopt(c)&&out.find(x=>canAdopt(x)&&["合并证据","同源重复"].includes(comparePaper(c,x)));
  if(match&&match.paperReview){
   const same=match.documentId===c.documentId;
   const doc=run.input.materials.find(d=>d.documentId===c.documentId);
   if(same||doc?.sourceRecordId){
    const field=same?"context":"support";
    const list=[...match[field]||[],c.evidence,...c.context||[],...c.conditions.map(x=>x.evidence)];
    if(list.length+(match.context||[]).length+(match.support||[]).length<54){
     match[field]=Array.from(new Map(list.filter(a=>a.pageHash!==match.evidence.pageHash||a.start!==match.evidence.start||a.documentId!==match.documentId).map(a=>[a.documentId+"/"+a.pageId+"/"+a.start,a])).values());
     folded++;continue;
    }
   }
  }
  out.push(c);
 }
 run.candidates=out;run.statistics.candidates=out.length;run.statistics.potentialKnowledge=out.filter(canAdopt).length;
 run.warnings.push("传导与适用范围复查 · "+off+" 条转到待核，"+folded+" 条合并证据。");
 return run;
}
