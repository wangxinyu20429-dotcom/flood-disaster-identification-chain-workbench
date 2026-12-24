import assert from 'node:assert/strict';
import {extractStructuredPdfPages} from '../lib/extraction/pdf-layout.ts';
import {validateInput} from '../lib/extraction/engine.ts';

// 1. Distinguish empty input from scanned PDF
assert.throws(
 ()=>validateInput({title:'empty',materials:[{documentId:'d1',title:'Empty',kind:'literature',pages:[{id:'p1',label:'p1',text:''}]}]}),
 /尚未载入正文.*Zotero storage.*读取本地文件/,
);

// 2. Two-column layout ordering + word-gap space restoration + repeated running header removal
const makePage=(pageNum,bodyLeft,bodyRight)=>{
 const spans=[
  {str:`Journal Header ${pageNum}`,x0:50,yTop:20,x1:220,yBottom:30,fontSize:9},
  {str:'Full Title Across Both Columns',x0:60,yTop:80,x1:520,yBottom:96,fontSize:14},
  ...bodyLeft,
  ...bodyRight,
  {str:'Downloaded from https://example.com',x0:50,yTop:760,x1:280,yBottom:770,fontSize:8},
 ];
 return {pageWidth:600,pageHeight:800,spans};
};

const left=[
 {str:'Left',x0:50,yTop:120,x1:75,yBottom:132,fontSize:10},
 {str:'col',x0:82,yTop:120,x1:100,yBottom:132,fontSize:10},
 {str:'line1',x0:105,yTop:120,x1:135,yBottom:132,fontSize:10},
 {str:'Left col line2',x0:50,yTop:140,x1:140,yBottom:152,fontSize:10},
 {str:'Left col line3',x0:50,yTop:160,x1:140,yBottom:172,fontSize:10},
 {str:'Left col line4',x0:50,yTop:180,x1:140,yBottom:192,fontSize:10},
];
const right=[
 {str:'Right col line1',x0:320,yTop:120,x1:420,yBottom:132,fontSize:10},
 {str:'Right col line2',x0:320,yTop:140,x1:420,yBottom:152,fontSize:10},
 {str:'Right col line3',x0:320,yTop:160,x1:420,yBottom:172,fontSize:10},
 {str:'Right col line4',x0:320,yTop:180,x1:420,yBottom:192,fontSize:10},
];

const res=extractStructuredPdfPages([
 makePage(1,left,right),
 makePage(2,left,right),
 makePage(3,left,right),
 {pageWidth:600,pageHeight:800,spans:[{str:'Fig. 1',x0:200,yTop:300,x1:240,yBottom:312,fontSize:10}]},
]);

assert.equal(res.twoColumnPages,3);
assert.deepEqual(res.lowTextPages,[4]);
assert.equal(res.coverage,0.75);
assert.ok(!res.pages[0].text.includes('Journal Header'));
assert.ok(!res.pages[0].text.includes('Downloaded from'));
assert.ok(res.pages[0].text.includes('Left col line1'));
const leftIdx=res.pages[0].text.indexOf('Left col line4');
const rightIdx=res.pages[0].text.indexOf('Right col line1');
assert.ok(leftIdx>=0&&rightIdx>leftIdx,'left column must precede right column');

const narrow=makePage(1,left.slice(2).map(s=>({...s,x0:37.59,x1:289.23,fontSize:8})),right.map(s=>({...s,x0:306.59,x1:557.63,fontSize:8})));
const actual=extractStructuredPdfPages([narrow]);
assert.equal(actual.twoColumnPages,1);
assert(actual.pages[0].text.indexOf("Left col line4")<actual.pages[0].text.indexOf("Right col line1"));
console.log('PASS: PDF layout reconstruction, two-column ordering, space restoration, margin filtering, and empty vs scanned diagnostics.');
