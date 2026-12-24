import type {Material,TextPage} from "./engine";
import {extractStructuredPdfPages,type PdfSpan} from "./pdf-layout";
import {decodeTextBytes,extractHtmlText} from "../html-text";
type PdfAPI={GlobalWorkerOptions:{workerSrc:string};getDocument:(args:unknown)=>{promise:Promise<any>;destroy:()=>Promise<void>}};
export type FileImportResult={materials:Material[];warnings:string[]};
export async function materialFromFileWithReport(file:File):Promise<FileImportResult>{
 if(file.size>40*1024*1024)throw new Error("单个文件最多40MB，请拆分章节");
 const id=crypto.randomUUID(),title=file.name.replace(/\.[^.]+$/,"");
 if(/\.pdf$/i.test(file.name)){
  const modulePath=new URL("/vendor/pdfjs/build/pdf.mjs",window.location.origin).href;
  const pdf=await import(/* @vite-ignore */modulePath) as PdfAPI;
  pdf.GlobalWorkerOptions.workerSrc="/vendor/pdfjs/build/pdf.worker.min.mjs";
  const task=pdf.getDocument({data:new Uint8Array(await file.arrayBuffer()),cMapUrl:"/vendor/pdfjs/cmaps/",cMapPacked:true,standardFontDataUrl:"/vendor/pdfjs/standard_fonts/",isEvalSupported:false,useWasm:false});const doc=await task.promise;
  try{
   if(doc.numPages>250)throw new Error("单个PDF超过250页，请按章节拆分");
   const rawPages:{pageWidth:number;pageHeight:number;spans:PdfSpan[]}[]=[];
   for(let n=1;n<=doc.numPages;n++){
    const page=await doc.getPage(n),viewport=page.getViewport({scale:1}),content=await page.getTextContent();
    const spans:PdfSpan[]=[];
    for(const item of content.items as any[]){
     if(typeof item?.str!=="string")continue;
     const tr=Array.isArray(item.transform)?item.transform:[1,0,0,10,0,0];
     const fontSize=Math.max(6,Math.hypot(tr[2]||0,tr[3]||0)||item.height||10);
     const x0=Number(tr[4]||0),width=Math.max(0,Number(item.width||0));
     const yTop=viewport.height-Number(tr[5]||0)-fontSize;
     spans.push({str:item.str,x0,yTop,x1:x0+width,yBottom:yTop+fontSize,fontSize,hasEOL:item.hasEOL});
    }
    rawPages.push({pageWidth:viewport.width,pageHeight:viewport.height,spans});
   }
   const structured=extractStructuredPdfPages(rawPages);
   const totalReadable=structured.pages.reduce((n,p)=>n+p.readableChars,0);
   if(totalReadable<20)throw new Error("此PDF没有嵌入式可读文字层（属于纯图片扫描件），请先用 OCR 工具转为带文字层的 PDF 或 TXT 后再读取。");
   const pages:TextPage[]=structured.pages.map((p,i)=>({id:`p${i+1}`,label:`PDF第${i+1}页`,text:p.text}));
   const warnings:string[]=[];
   if(structured.twoColumnPages>0)warnings.push(`已按双栏版面自动还原阅读顺序（${structured.twoColumnPages}页）并去除重复页眉页脚`);
   if(structured.lowTextPages.length>0){
    const preview=structured.lowTextPages.slice(0,8).join("、")+(structured.lowTextPages.length>8?"等":"");
    warnings.push(`共${pages.length}页，其中第${preview}页文字极少（可能是插图页或扫描页），已保留其余可用页面（可读率 ${Math.round(structured.coverage*100)}%）`);
   }
   return {materials:[{documentId:id,title,kind:"literature",pages}],warnings};
  }finally{await task.destroy();}
 }
 const text=decodeTextBytes(await file.arrayBuffer());
 if(/\.json$/i.test(file.name)){const data=JSON.parse(text);if(data.materials)return {materials:data.materials,warnings:[]};if(data.input?.materials)return {materials:data.input.materials,warnings:[]};if(data.documentId&&data.pages)return {materials:[data],warnings:[]};throw new Error("JSON应为包含materials的提炼输入，或导出的运行JSON");}
 if(/\.html?$/i.test(file.name)){const clean=extractHtmlText(text);if(clean.length<20)throw new Error("网页快照没有可读正文文字");return {materials:[{documentId:id,title,kind:"literature",pages:[{id:"html",label:"网页正文（页码待补）",text:clean}]}],warnings:[]};}
 if(!/\.(md|txt)$/i.test(file.name))throw new Error("请选择PDF、Markdown、TXT、HTML或模型输入JSON");
 return {materials:[{documentId:id,title,kind:"literature",pages:[{id:"text",label:"导入文本（页码待补）",text}]}],warnings:[]};
}
export async function materialFromFile(file:File):Promise<Material[]>{
 return (await materialFromFileWithReport(file)).materials;
}
