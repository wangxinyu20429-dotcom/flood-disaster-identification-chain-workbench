export type WorkPage='overview'|'source'|'extraction'|'review'|'knowledge'|'case'|'trial'|'settings';
export function sectionFor(page:WorkPage){
 if(['extraction','review','knowledge'].includes(page))return 'knowledge';
 if(['case','trial'].includes(page))return 'case';
 return page;
}
export const primarySections=[
 {id:'overview',name:'工作总览',description:'进展与待办'},
 {id:'source',name:'资料库',description:'原文与阅读解读'},
 {id:'knowledge',name:'知识库',description:'提炼、审阅与入库'},
 {id:'case',name:'事件识链',description:'对象、时间线与链路'},
] as const;
