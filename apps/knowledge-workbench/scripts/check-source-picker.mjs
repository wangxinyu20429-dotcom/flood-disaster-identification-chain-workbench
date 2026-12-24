import assert from "node:assert/strict";
import {emptyFilters,filterChoices,indexSources} from "../lib/extraction/source-choices.ts";
const source=(id,data)=>({id,type:"source",data:{title:id,sourceType:"研究论文",...data}});
const sample=[
 source("paper",{title:"High-resolution mapping",authors:"张三、王四",year:"2023",doi:"10.1234/example",
   registration:{zoteroKey:"PAPER123",pdfAttachmentKeys:["ABCD2345"]},eventIds:["zhengzhou720","other"]}),
 source("report",{sourceType:"官方调查报告",eventIds:["zhengzhou720"],year:"2021-07",localFiles:[{name:"report.pdf",path:"report.pdf"}]}),
 source("shared",{eventScope:"shared",localFiles:[{name:"supplementary.pdf",path:"supplementary.pdf"}]}),
 source("pending",{sourceType:"研究整理文档"}),
 {...source("archived",{}),deletedAt:"yesterday"}
];
const {items}=indexSources(sample,[],[{id:"other",type:"case",data:{title:"案例二",country:"示例"}}]);
const matches=opts=>filterChoices(items,{...emptyFilters,...opts}).map(x=>x.entry.id);
assert.equal(items.length,4);
assert.deepEqual(matches({query:"郑州720 王四 2023",file:"zotero"}),["paper"]);
assert.deepEqual(matches({query:"10.1234/EXAMPLE"}),["paper"]);
assert.deepEqual(matches({query:"paper123"}),["paper"]);
assert.deepEqual(matches({scope:"event",eventId:"other"}),["paper"]);
assert.deepEqual(matches({scope:"event",eventId:"zhengzhou720",year:"2021"}),["report"]);
assert.deepEqual(matches({scope:"shared",file:"none"}),["shared"]);
assert.deepEqual(matches({scope:"unassigned"}),["pending"]);
assert.deepEqual(matches({file:"linked"}),["paper","report"]);
assert.equal(items.find(i=>i.entry.id==="report").group,"report");
console.log("PASS grouped source search, event scope, attachments, archived items and year filters");
