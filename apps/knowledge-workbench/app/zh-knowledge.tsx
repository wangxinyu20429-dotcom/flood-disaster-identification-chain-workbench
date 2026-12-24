"use client";
import {useEffect,useState} from "react";
import {possibleColumnMix,bilingualIndex,chineseSummary,concepts,gloss,needsZh} from "../lib/bilingual";
import type {Candidate} from "../lib/extraction/engine";
import type {KnowledgeData} from "../lib/domain";

type Translator={translate:(v:string)=>Promise<string>};
const opts={sourceLanguage:"en",targetLanguage:"zh"};
let translator:Translator|undefined,creating:Promise<Translator>|undefined;
let status:Promise<string>|undefined;
function available(){
 const api=(globalThis as any).Translator;
 if(!api)return Promise.resolve("unavailable");
 if(!status)status=Promise.race<string>([api.availability(opts),new Promise<string>(r=>setTimeout(()=>r("unavailable"),3000))]).catch(()=>"unavailable");
 return status;
}
const cache=new Map<string,Promise<string>>();
const eventName="workbench-translation-ready";
async function ready(request=false){
 if(translator)return translator;
 const api=(globalThis as any).Translator;
 if(!api)return;
 if(!request&&await available()!=="available")return;
 if(!creating)creating=api.create(opts);
 try{translator=await creating;return translator}finally{creating=undefined}
}
async function renderZh(v:string){
 if(!needsZh(v))return v;
 const term=gloss(v);
 if(term)return term;
 const local=await ready();
 if(!local)return "";
 if(!cache.has(v)){
  if(cache.size>=2000)cache.delete(cache.keys().next().value!);
  cache.set(v,local.translate(v).then(t=>{
   const numbers=(s:string)=>s.normalize("NFKC").match(/\d+(?:\.\d+)?/g)?.join("|")||"";
   return /[一-龥]/.test(t)&&numbers(t)===numbers(v)?t:"";
  }).catch(()=>{cache.delete(v);return ""}));
 }
 return cache.get(v)!;
}
// Only the selected candidate fields are translated, never the paper or its evidence.
export async function translatedDrafts(candidates:Candidate[]){
 const out:Record<string,unknown>={};
 try{
  if(!translator)return out;
  for(const c of candidates){
   if(!needsZh(c.claim))continue;
   const [claim,cause,effect,...conditions]=await Promise.race([Promise.all([c.claim,c.cause,c.effect,...c.conditions.map(x=>x.text)].map(renderZh)),new Promise<string[]>(r=>setTimeout(()=>r([]),1500))]);
   if(claim)out[c.id]={claim,cause,effect,conditions};
  }
 }catch{/* Missing language packs leave the original intact. */}
 return out;
}
export function TranslationControl(){
 const [state,set]=useState("");
 useEffect(()=>{const api=(globalThis as any).Translator;
  if(!api){set("unavailable");return}
  available().then(set);
 },[]);
 return <div className="quietNote" style={{margin:"12px 0",fontSize:"14px"}}>中文优先 · 证据保留原文。中文释义和机器翻译均需核对。
 {state==="available"||translator?" 已启用浏览器本机英译中。":state==="unavailable"?" 此浏览器未提供本机翻译，未覆盖的英文显示中文主题和待译提示。":state&&<button type="button" className="btn small" disabled={state==="busy"} onClick={async()=>{set("busy");try{
  if(!await ready(true))throw Error();window.dispatchEvent(new Event(eventName));set("available");
 }catch{set("failed")}}}>{state==="busy"?"正在加载本机语言包…":state==="failed"?"重试本机英译中":"启用本机英译中（首次需下载语言包）"}</button>}</div>;
}
export function Zh({value,fallback,original=false}:{value?:string;fallback?:string;original?:boolean}){
 const text=value||"";
 const [result,set]=useState({text:"",zh:""});
 useEffect(()=>{
  if(!needsZh(text)||gloss(text))return;
  let live=true;
  const refresh=()=>{void renderZh(text).then(zh=>{if(live)set({text,zh})}).catch(()=>{})};
  window.addEventListener(eventName,refresh);refresh();
  return ()=>{live=false;window.removeEventListener(eventName,refresh)};
 },[text]);
 if(!needsZh(text))return <>{gloss(text)||text}</>;
 const term=gloss(text),zh=term||(result.text===text?result.zh:"");
 const hint=concepts(text).map(t=>t.zh).slice(0,4).join("、");
 return <span title={text} style={{overflowWrap:"anywhere"}}>{zh||fallback||(hint?hint+"（待译核）":"待译核")}
 {zh&&!term&&<small> · 机译</small>}{(original||!zh&&!fallback)&&<small style={{display:"block"}} lang="en">{text}</small>}</span>;
}
export function CandidateZh({d,title=false}:{d:any;title?:boolean}){
 if(possibleColumnMix(d.claim||""))return <>{title?"原句阅读顺序待核对":"疑似双栏文字交错。请在左栏定位原页，核对后重新提炼。此处暂不将原摘录译作机制。"}</>;
 const summary=chineseSummary(d);
 if(title){
  const value=(d.title||"").split("·").at(-1)?.trim();
  if(!needsZh(value))return <>{summary.title||d.title}</>;
  if(d.cause&&d.effect&&gloss(d.cause)&&gloss(d.effect))return <>{summary.title}</>;
  return <Zh value={value} fallback={summary.title}/>;
 }
 return <Zh value={d.claim} fallback={summary.claim} original={needsZh(d.claim)&&!d.evidence}/>;
}
export function TermPairs({d}:{d:KnowledgeData}){
 const hits=bilingualIndex(d).terms;
 return hits.length?<div className="inlineTags" aria-label="中英检索词">{hits.map(t=><span key={t.id} className="pill" style={{whiteSpace:"normal"}}>{t.zh} · {t.en}</span>)}</div>:null;
}

export function TranslateDraft({d,change}:{d:KnowledgeData;change:(next:(latest:KnowledgeData)=>KnowledgeData)=>void}){
 const [msg,set]=useState("");
 if(![d.title,d.claim,d.cause,d.effect,...d.conditions.map(c=>c.text)].some(needsZh))return null;
 return <div className="wide"><button type="button" className="btn small" disabled={msg==="翻译中…"} onClick={async()=>{
  set("翻译中…");
  try{
   const source=[d.title,d.claim,d.cause,d.effect,...d.conditions.map(x=>x.text)];
   if(source.some(x=>needsZh(x)&&!gloss(x)))await ready(true);
   const [title,claim,cause,effect,...conditions]=await Promise.all(source.map(renderZh));
   change(latest=>{
    const out={...latest};
    for(const [i,k] of (["title","claim","cause","effect"] as const).entries()){
     const v=[title,claim,cause,effect][i];
     if(needsZh(latest[k])&&latest[k]===d[k]&&v){
      if(k==="cause")out.englishCause ||= latest[k];
      if(k==="effect")out.englishEffect ||= latest[k];
      if(k==="claim")out.englishClaim ||= latest[k];
      out[k]=v;
     }
    }
    out.conditions=latest.conditions.map(c=>{
     const i=d.conditions.findIndex(x=>x.id===c.id&&x.text===c.text);
     return i>=0&&!c.zh&&needsZh(c.text)&&conditions[i]?{...c,zh:conditions[i]}:c;
    });return out;
   });
   set("请核对中文表述和条件。未能翻译的字段保留原文，保存后生效。");
  }catch{set("本机翻译不可用，请对照原句填写中文。")}
 }}>填入中文草稿</button> {msg||"保留英文原句与原始条件。首次使用可能需要浏览器语言包。"}</div>;
}
