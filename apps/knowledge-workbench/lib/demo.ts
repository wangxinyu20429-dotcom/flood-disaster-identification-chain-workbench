import {emptyData,type Kind} from "./domain";
export function demoEntries(){const sourceId=crypto.randomUUID(),ruleId=crypto.randomUUID(),caseId=crypto.randomUUID();return [
 {id:sourceId,type:"source" as Kind,data:{...emptyData("source"),title:"教学材料：A站—B泵站虚构情境",sourceType:"演示材料",authors:"系统教学示例",notes:"虚构材料，用于体验录入与关联；不是真实论文、专家意见或灾害事实。",demo:true}},
 {id:ruleId,type:"knowledge" as Kind,data:{...emptyData("knowledge"),title:"外部供电中断可能影响泵站运行",claim:"虚构情境中，B泵站依赖A站；如果没有可用备用电源，A站停供可能使B泵站停机。",cause:"A站停止供电",effect:"B泵站停机",relation:"功能依赖",topics:"电力、排水",scope:"仅用于教学情境，不构成可直接调用的专业结论。",conditions:[{id:crypto.randomUUID(),text:"B泵站实际由A站供电",kind:"必要条件"},{id:crypto.randomUUID(),text:"B泵站备用电源可用",kind:"例外条件"}],evidence:[{id:crypto.randomUUID(),sourceId,quote:"教学假设：B泵站的外部供电来自A站。备用电源状态尚未提供。",page:"教学情境",stance:"支持"}],demo:true}},
 {id:caseId,type:"case" as Kind,data:{...emptyData("case"),title:"教学案例：A站与B泵站",country:"虚构地区",summary:"演示如何区分供电依赖、共同受淹和未知的备用电源条件。不能据此推断真实洪水。",geoContext:"两设施相距较近，但距离不能证明供电关系。",objects:[{id:"A",name:"A变电站",type:"电力设施",location:"虚构对象，未定位"},{id:"B",name:"B泵站",type:"排水设施",location:"虚构对象，未定位"}],demo:true}},
 ];}
