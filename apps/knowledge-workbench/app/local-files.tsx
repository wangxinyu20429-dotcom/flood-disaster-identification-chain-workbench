"use client";
import {createContext,useContext,useEffect,useState,type ReactNode} from "react";
import {FolderOpen,Link2,FileText,X,Unplug,BookOpen} from "lucide-react";
import type {LocalFileRef} from "../lib/domain";
import {formatBytes,validLocalPath} from "../lib/source-categories";
import {DEVICE_ROOT,CASE_ROOT,CASE_NAME,ZOTERO_ROOT,ZOTERO_NAME,LIBRARY_DIR,resolveDevicePath,resolveDevicePathCandidates,fileIdentity} from '../lib/device-paths';
export const ZHENGZHOU_ROOT=CASE_ROOT;
export const WORKBENCH_PATH="<你的资料库根目录>/识链工作台";
export const ZOTERO_STORAGE_PATH="<你的Zotero目录>/storage";
type Root={id:string;name:string;handle:FileSystemDirectoryHandle};
type Context={
 roots:Root[];
 zoteroRoot:Root|null;
 error:string;
 supported:boolean;
 connect:()=>Promise<void>;
 disconnect:()=>Promise<void>;
 connectZotero:()=>Promise<void>;
 disconnectZotero:()=>Promise<void>;
 choose:()=>Promise<LocalFileRef|undefined>;
 chooseZotero:()=>Promise<LocalFileRef|undefined>;
 resolveZoteroKey:(key:string)=>Promise<LocalFileRef>;
 read:(ref:LocalFileRef)=>Promise<File>;
};
const LocalContext=createContext<Context|null>(null);
const DB_NAME="flood-chain-device-folders";
async function database(){return new Promise<IDBDatabase>((resolve,reject)=>{const request=indexedDB.open(DB_NAME,1);request.onupgradeneeded=()=>request.result.createObjectStore("roots");request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});}
async function deviceRecord(owner:string,mode:"read"|"put"|"remove",value?:Root,slot=DEVICE_ROOT){const db=await database();try{return await new Promise<Root|undefined>((resolve,reject)=>{const tx=db.transaction("roots",mode==="read"?"readonly":"readwrite"),s=tx.objectStore("roots"),key=`${owner}:${slot}`,r=mode==="read"?s.get(key):mode==="put"?s.put(value,key):s.delete(key);let result:Root|undefined;r.onsuccess=()=>{result=r.result as Root|undefined;};tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error);});}finally{db.close();}}
async function readAccess(handle:FileSystemDirectoryHandle){const h=handle as any;if(await h.queryPermission({mode:"read"})!=="granted"&&await h.requestPermission({mode:"read"})!=="granted")throw new Error("需要允许读取所选文件夹，才能调用本地原文件。");}
async function resolveStorageBase(handle:FileSystemDirectoryHandle):Promise<FileSystemDirectoryHandle>{
 if(handle.name.toLowerCase()==="storage")return handle;
 try{return await handle.getDirectoryHandle("storage");}catch{return handle;}
}
export function LocalFilesProvider({owner,children,enabled=true}:{owner:string;children:ReactNode;enabled?:boolean}){
 const [roots,setRoots]=useState<Root[]>([]),[zoteroRoot,setZoteroRoot]=useState<Root|null>(null),[error,setError]=useState(""),[supported,setSupported]=useState(false);
 useEffect(()=>{
  if(!enabled){setRoots([]);setZoteroRoot(null);return;}
  setSupported("showDirectoryPicker" in window);
  void Promise.all([
   deviceRecord(owner,"read").then(r=>r||deviceRecord(owner,"read",undefined,CASE_ROOT)),
   deviceRecord(owner,"read",undefined,ZOTERO_ROOT),
  ]).then(([wb,zt])=>{
   setRoots(wb?[wb]:[]);
   setZoteroRoot(zt||null);
  }).catch(()=>setError("此浏览器不能保存文件夹连接，请使用Chrome或Edge，并允许本站使用本地存储。"));
 },[owner,enabled]);
 async function connect(){setError("");try{if(!enabled)throw new Error("公开页不连接研究者的本地文件");if(!("showDirectoryPicker" in window))throw new Error("此浏览器不支持文件夹连接，请在Chrome或Edge中打开独立网站页面。");const handle:FileSystemDirectoryHandle=await (window as any).showDirectoryPicker({id:"flood-workbench",mode:"read"});
 const root={id:handle.name===CASE_NAME?CASE_ROOT:DEVICE_ROOT,name:handle.name,handle};
 await deviceRecord(owner,'put',root);
 setRoots([root]);
 }catch(e){if((e as Error).name!=="AbortError")setError((e as Error).message);}}
 async function disconnect(){await deviceRecord(owner,"remove");await deviceRecord(owner,"remove",undefined,CASE_ROOT);setRoots([]);setError("");}
 async function connectZotero(){setError("");try{if(!enabled)throw new Error("公开页不连接研究者的本地文件");if(!("showDirectoryPicker" in window))throw new Error("此浏览器不支持文件夹连接，请在Chrome或Edge中打开独立网站页面。");const handle:FileSystemDirectoryHandle=await (window as any).showDirectoryPicker({id:"zotero-storage",mode:"read"});
 const root={id:ZOTERO_ROOT,name:handle.name,handle};
 await deviceRecord(owner,'put',root,ZOTERO_ROOT);
 setZoteroRoot(root);
 }catch(e){if((e as Error).name!=="AbortError")setError((e as Error).message);}}
 async function disconnectZotero(){await deviceRecord(owner,"remove",undefined,ZOTERO_ROOT);setZoteroRoot(null);setError("");}
 async function choose(){if(!enabled)throw new Error("公开页不能关联本地原文件");const root=roots[0];if(!root)throw new Error("请先选择本地工作目录，再关联具体文件。");await readAccess(root.handle);let handles:FileSystemFileHandle[];try{handles=await (window as any).showOpenFilePicker({multiple:false,startIn:root.handle});}catch(e){if((e as Error).name==="AbortError")return;throw e;}const handle=handles[0],parts=await root.handle.resolve(handle);if(!parts?.length||!validLocalPath(parts.join("/")))throw new Error("只能关联已授权工作目录内的文件。");const f=await handle.getFile();return {...fileIdentity(root.id,parts,root.name),name:f.name,size:f.size,lastModified:f.lastModified};}
 async function chooseZotero(){if(!enabled)throw new Error("公开页不能关联本地原文件");if(!zoteroRoot)throw new Error("请先在「存储与连接」选择 Zotero storage 目录。");await readAccess(zoteroRoot.handle);const base=await resolveStorageBase(zoteroRoot.handle);let handles:FileSystemFileHandle[];try{handles=await (window as any).showOpenFilePicker({multiple:false,startIn:base});}catch(e){if((e as Error).name==="AbortError")return;throw e;}const handle=handles[0],parts=await base.resolve(handle);if(!parts?.length||!validLocalPath(parts.join("/")))throw new Error("只能关联已授权 Zotero storage 目录内的文件。");const f=await handle.getFile();return {...fileIdentity(ZOTERO_ROOT,parts,ZOTERO_NAME),name:f.name,size:f.size,lastModified:f.lastModified};}
 async function resolveZoteroKey(rawKey:string){
  if(!enabled)throw new Error("公开页不能读取研究者的本地文件");
  const key=rawKey.trim().toUpperCase();
  if(!/^[A-Z0-9]{8}$/.test(key))throw new Error("Zotero 格子号应为 8 位字母或数字（如 WNF95FIK）");
  if(!zoteroRoot)throw new Error("请先连接 Zotero storage 目录（如 <你的Zotero目录>/storage）");
  await readAccess(zoteroRoot.handle);
  const base=await resolveStorageBase(zoteroRoot.handle);
  let dir:FileSystemDirectoryHandle;
  try{dir=await base.getDirectoryHandle(key);}catch{throw new Error(`Zotero storage 中未找到格子 ${key}`);}
  const files:File[]=[];
  for await(const entry of (dir as any).values()){
   if(entry.kind==="file"&&!entry.name.startsWith("."))files.push(await entry.getFile());
  }
  const mains=files.filter(f=>/\.pdf$/i.test(f.name)&&!/(supplement(ary)?|补充材料|supporting information)/i.test(f.name));
  if(mains.length>1)throw Error("这个附件目录有多个 PDF，请明确选择原件");
  const picked=mains[0]||files.find(f=>/\.(md|txt)$/i.test(f.name));
  if(!picked)throw new Error(`Zotero 格子 ${key} 中没有可用文件`);
  return {...fileIdentity(ZOTERO_ROOT,[key,picked.name],ZOTERO_NAME),name:picked.name,size:picked.size,lastModified:picked.lastModified};
 }
 async function read(ref:LocalFileRef){
  if(!enabled)throw new Error("公开页不能读取研究者的本地文件");
  if(!validLocalPath(ref.path))throw new Error("文件相对路径无效");
  if(ref.rootId===ZOTERO_ROOT){
   if(!zoteroRoot)throw Error('请先在「存储与连接」授权连接 Zotero storage 目录。');
   await readAccess(zoteroRoot.handle);
   const base=await resolveStorageBase(zoteroRoot.handle);
   const parts=resolveDevicePath(ZOTERO_ROOT,ref.rootId,ref.path);
   let folder=base;for(const p of parts.slice(0,-1))folder=await folder.getDirectoryHandle(p);
   const handle=await folder.getFileHandle(parts.at(-1)!);
   return handle.getFile();
  }
  const root=roots[0];if(!root)throw Error('请先在资料库首页选择本地工作目录。');
  if(ref.rootId===DEVICE_ROOT&&ref.rootName!==root.name&&root.name!==LIBRARY_DIR){
   // Allow custom root folder names across different researchers' computers by trying relative candidates first.
  }
  const candidates=resolveDevicePathCandidates(root.id,ref.rootId,ref.path,root.name);
  await readAccess(root.handle);
  let lastErr:unknown;
  for(const parts of candidates){
   try{
    let folder=root.handle;for(const p of parts.slice(0,-1))folder=await folder.getDirectoryHandle(p);const handle=await folder.getFileHandle(parts.at(-1)!);return await handle.getFile();
   }catch(e){lastErr=e;}
  }
  throw lastErr;
 }
 return <LocalContext.Provider value={{roots,zoteroRoot,error,supported,connect,disconnect,connectZotero,disconnectZotero,choose,chooseZotero,resolveZoteroKey,read}}>{children}</LocalContext.Provider>;
}
export function useLocalFiles(){const x=useContext(LocalContext);if(!x)throw new Error("Local files context missing");return x;}
function DeviceBrowser({root,baseSubdir=false}:{root:Root;baseSubdir?:boolean}){
 useEffect(()=>{setParts(null);setList([]);setError('')},[root]);
 const [list,setList]=useState<{name:string;dir:boolean;file?:LocalFileRef}[]>([]),[parts,setParts]=useState<string[]|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function browse(path:string[]){
  setBusy(true);setError('');
  try{
   await readAccess(root.handle);
   let folder=baseSubdir?await resolveStorageBase(root.handle):root.handle;
   for(const part of path)folder=await folder.getDirectoryHandle(part);
   const found:typeof list=[];
   for await(const entry of (folder as any).values()){
    if(entry.name.startsWith('.')||!validLocalPath(entry.name))continue;
    if(entry.kind==='directory')found.push({name:entry.name,dir:true});
    else{
     const f=await entry.getFile();
     found.push({name:f.name,dir:false,file:{...fileIdentity(root.id,[...path,f.name],root.name),name:f.name,size:f.size,lastModified:f.lastModified}});
    }
   }
   setList(found.sort((a,b)=>Number(b.dir)-Number(a.dir)||a.name.localeCompare(b.name,'zh-CN')));
   setParts(path);
  }catch(e){setError('目录不可用，请重新选择工作目录。'+(e as Error).message)}
  finally{setBusy(false)}
 }
 return <><button className="btn small" disabled={busy} onClick={()=>parts?setParts(null):void browse([])}>{busy?'正在读取…':parts?'收起目录':'浏览本机文件'}</button>
 {error&&<p role="alert">{error}</p>}
 {parts&&<section style={{flexBasis:'100%',minWidth:0}}>
 <div className="buttonRow"><strong>{[root.name,...parts].join(' / ')}</strong>
 {!!parts.length&&<button disabled={busy} className="btn small" onClick={()=>void browse(parts.slice(0,-1))}>上一级</button>}
 <button disabled={busy} className="btn small" onClick={()=>void browse(parts)}>刷新文件</button></div>
 <div style={{maxHeight:350,overflow:'auto'}}>{!list.length&&<p>文件夹为空</p>}{list.map(f=><div className="fileRow" key={f.name}>{f.dir?<button disabled={busy} className="linkButton" onClick={()=>void browse([...parts,f.name])}><FolderOpen size={15}/> {f.name}</button>:<><span style={{overflowWrap:'anywhere'}}>{f.name}</span><LocalFileButton file={f.file!} label="打开原文"/></>}</div>)}</div>
 </section>}</>;
}
function LocalLibraryFolderSync({root}:{root:Root}){
 const [busy,setBusy]=useState(""),[msg,setMsg]=useState(""),[err,setErr]=useState("");
 async function scanAndSync(){
  setBusy("正在扫描「资料库」文件夹…");setErr("");setMsg("");
  try{
   await readAccess(root.handle);
   let libHandle=root.handle;
   if(root.name!==LIBRARY_DIR){
    try{libHandle=await root.handle.getDirectoryHandle(LIBRARY_DIR);}
    catch{throw new Error(`当前目录「${root.name}」下未找到「${LIBRARY_DIR}」文件夹`);}
   }
   const scanned:{folderName:string;path:string;name:string;size:number;lastModified:number}[]=[];
   const walk=async(dir:FileSystemDirectoryHandle,folderName:string,prefix:string[],depth:number)=>{
    if(depth>6)return;
    for await(const entry of (dir as any).values()){
     if(entry.name.startsWith('.')||!validLocalPath(entry.name))continue;
     if(entry.kind==='directory'){
      if(entry.name.toLowerCase().endsWith('.gdb'))continue;
      await walk(entry,folderName,[...prefix,entry.name],depth+1);
     }else{
      if(/\.(?:xml|ovr|tfw|cpg|prj|shx|dbf|sbn|sbx|aux|tmp|bak)$/i.test(entry.name)||/^获取失败\.txt$/i.test(entry.name))continue;
      const f=await entry.getFile();
      const rel=[LIBRARY_DIR,folderName,...prefix,f.name].join('/');
      scanned.push({folderName,path:rel,name:f.name,size:f.size,lastModified:f.lastModified});
     }
    }
   };
   for await(const entry of (libHandle as any).values()){
    if(entry.kind==='directory'&&!entry.name.startsWith('.')&&validLocalPath(entry.name)){
     await walk(entry,entry.name,[],1);
    }
   }
   setBusy(`正在同步 ${scanned.length} 份文件索引…`);
   const resp=await fetch("/api/local-library",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({files:scanned})});
   const j=await resp.json() as any;
   if(!resp.ok)throw new Error(j?.error||`HTTP ${resp.status}`);
   setMsg(`「${LIBRARY_DIR}」扫描完成（共 ${scanned.length} 个文件）：新建 ${j.created} 条，更新 ${j.updated} 条，跳过 ${j.skipped} 条。刷新页面查看最新资料。`);
  }catch(e){setErr((e as Error).message);}
  finally{setBusy("");}
 }
 return <div style={{marginTop:8}}>
  <button type="button" className="btn small" disabled={!!busy} onClick={()=>void scanAndSync()}>{busy||`扫描同步「${LIBRARY_DIR}」事件文件夹`}</button>
  {msg&&<p className="tiny" style={{color:'var(--teal)',marginTop:6}}>{msg}</p>}
  {err&&<div className="banner error" role="alert" style={{marginTop:6}}>{err}</div>}
 </div>;
}
function ZoteroCollectionSync(){
 const [status,setStatus]=useState<{configured:boolean;eventCollection:string;sharedCollection:string}|null>(null);
 const [busy,setBusy]=useState(""),[msg,setMsg]=useState(""),[err,setErr]=useState("");
 useEffect(()=>{
  let live=true;
  fetch("/api/zotero").then(r=>r.ok?r.json() as Promise<any>:null).then((j:any)=>{
   if(live&&j?.eventCollection)setStatus(j);
  }).catch(()=>{});
  return()=>{live=false};
 },[]);
 async function runSync(body:any,label:string){
  setBusy(label);setErr("");setMsg("");
  try{
   const resp=await fetch("/api/zotero",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
   const j=await resp.json() as any;
   if(!resp.ok)throw new Error(j?.error||`HTTP ${resp.status}`);
   setMsg(`同步完成：新建 ${j.created} 条，更新 ${j.updated} 条，跳过 ${j.skipped} 条（事件集 ${j.eventItems} 条 / 跨事件通用 ${j.sharedItems} 条）。刷新页面查看最新资料。`);
  }catch(e){setErr((e as Error).message);}
  finally{setBusy("");}
 }
 async function onFile(e:any){
  const f=e.target.files?.[0];e.target.value="";if(!f)return;
  try{
   const parsed=JSON.parse(await f.text());
   const items=Array.isArray(parsed)?parsed:parsed.items;
   if(!Array.isArray(items))throw new Error("清单格式应包含 items 数组（可用 scripts/sync-zotero.mjs 从本机 Zotero 导出）");
   await runSync({action:"sync-payload",items},"正在同步清单…");
  }catch(ex){setErr((ex as Error).message);}
 }
 return <div style={{marginTop:10}}>
  <p className="tiny">分类映射：<code>{status?.eventCollection||"事件集文献"}</code>（及其研究区子文件夹）→ 对应洪涝事件；<code>{status?.sharedCollection||"跨事件通用资料文献"}</code> → 跨事件通用资料。按 Zotero 键与 DOI 自动去重。</p>
  <div className="buttonRow" style={{flexWrap:'wrap'}}>
   <label className="btn small" style={{cursor:busy?'not-allowed':'pointer'}}>{busy||"导入 Zotero 分类清单 JSON"}<input type="file" accept=".json,application/json" hidden disabled={!!busy} onChange={e=>void onFile(e)}/></label>
   {status?.configured&&<button type="button" className="btn small primary" disabled={!!busy} onClick={()=>void runSync({action:"sync-webapi"},"正在从 Zotero 云端同步…")}>{busy||"从 Zotero 云端同步"}</button>}
  </div>
  {msg&&<p className="tiny" style={{color:'var(--teal)',marginTop:6}}>{msg}</p>}
  {err&&<div className="banner error" role="alert" style={{marginTop:6}}>{err}</div>}
 </div>;
}
export function LocalConnectionPanel({compact=false}:{compact?:boolean}){
 const local=useLocalFiles(),root=local.roots[0],mounted=!!root,zRoot=local.zoteroRoot,zMounted=!!zRoot;
 return <section className={'localConnection '+(compact?'compact':'')}>
 <div><FolderOpen size={24}/><div><h3>钥匙孔 1 · 本地工作目录</h3><code style={{overflowWrap:'anywhere'}}>{root?'当前目录　'+root.name:'推荐目录　'+WORKBENCH_PATH}</code></div><span className={'localState '+(mounted?'connected':'')}>{mounted?'本浏览器已登记':'本浏览器尚未连接'}</span></div>
 <p>可选择任意文件夹，包括空目录。建议选择“识链工作台”，其下 <code>资料库/&lt;事件名称&gt;/</code> 存放各事件本地资料（兼容旧 <code>郑州720</code> 路径）。仅在本机读取，不上传文件夹。</p>
 <div className="buttonRow" style={{flexWrap:'wrap'}}><button className="btn primary" onClick={()=>void local.connect()}><Link2 size={16}/>{mounted?'切换工作目录':'选择工作目录'}</button>
 {root&&<><button className="btn" onClick={()=>void local.disconnect()}><Unplug size={15}/>断开工作目录</button><DeviceBrowser key={root.id+root.name} root={root}/></>}</div>
 {root&&<LocalLibraryFolderSync root={root}/>}
 <hr style={{border:0,borderTop:'1px solid var(--line)',margin:'14px 0'}}/>
 <div><BookOpen size={24}/><div><h3>钥匙孔 2 · Zotero 文献库目录（storage）</h3><code style={{overflowWrap:'anywhere'}}>{zRoot?'当前目录　'+zRoot.name:'推荐目录　'+ZOTERO_STORAGE_PATH}</code></div><span className={'localState '+(zMounted?'connected':'')}>{zMounted?'Zotero 已连接':'尚未连接 Zotero'}</span></div>
 <p>授权一次 Zotero 的 <code>storage</code> 文件夹后，工作台可直接按论文的 Zotero 格子号读取 PDF（不需把论文再复制到工作目录）。</p>
 <div className="buttonRow" style={{flexWrap:'wrap'}}><button className="btn primary" onClick={()=>void local.connectZotero()}><Link2 size={16}/>{zMounted?'切换 Zotero 目录':'连接 Zotero storage'}</button>
 {zRoot&&<><button className="btn" onClick={()=>void local.disconnectZotero()}><Unplug size={15}/>断开 Zotero 连接</button><DeviceBrowser key={'zt-'+zRoot.name} root={zRoot} baseSubdir/></>}</div>
 <ZoteroCollectionSync/>
 {local.error&&<div className="banner error" role="alert">{local.error}</div>}</section>;
}
export function LocalFileEditor({value,onChange}:{value:LocalFileRef[];onChange:(v:LocalFileRef[])=>void}){
 const local=useLocalFiles(),[error,setError]=useState(""),[slotKey,setSlotKey]=useState(""),[busy,setBusy]=useState(false);
 const append=(f?:LocalFileRef)=>{if(f&&!value.some(x=>x.rootId===f.rootId&&x.path===f.path))onChange([...value,f]);};
 return <div className="wide">
  <div className="subhead"><h3>本地原文件索引</h3><div className="buttonRow">
   <button type="button" className="btn small" onClick={async()=>{setError("");try{append(await local.choose());}catch(e){setError((e as Error).message);}}}><Link2 size={15}/>关联工作目录文件</button>
   <button type="button" className="btn small" onClick={async()=>{setError("");try{append(await local.chooseZotero());}catch(e){setError((e as Error).message);}}}><BookOpen size={15}/>关联 Zotero 文件</button>
  </div></div>
  <div className="buttonRow" style={{margin:'8px 0'}}>
   <input value={slotKey} onChange={e=>setSlotKey(e.target.value)} placeholder="或输入 8 位 Zotero 格子号（如 WNF95FIK）" style={{maxWidth:320}}/>
   <button type="button" className="btn small" disabled={busy||!slotKey.trim()} onClick={async()=>{setError("");setBusy(true);try{append(await local.resolveZoteroKey(slotKey));setSlotKey("");}catch(e){setError((e as Error).message);}finally{setBusy(false);}}}>{busy?"定位中…":"按格子号自动关联 PDF"}</button>
  </div>
  <p className="tiny">保存条目时，仅文件名、相对路径或 Zotero 格子号写入云端目录，原文件内容不上传。需先在“存储与连接”连接对应目录。</p>
  {value.map(f=><div className="fileRow" key={f.rootId+':'+f.path}><FileText size={18}/><span>{f.name}<small>{f.rootName} / {f.path}{f.size>0?` · ${formatBytes(f.size)}`:""}</small></span><button type="button" className="iconBtn" aria-label={`取消关联${f.name}`} onClick={()=>onChange(value.filter(x=>!(x.rootId===f.rootId&&x.path===f.path)))}><X size={16}/></button></div>)}
  {error&&<div className="banner error">{error}</div>}
 </div>;
}
export function LocalFileButton({file,label="读取本地文件",onUse}:{file:LocalFileRef;label?:string;onUse?:()=>void}){
 const local=useLocalFiles(),[error,setError]=useState(""),[busy,setBusy]=useState(false),[preview,setPreview]=useState<{text:string;changed:boolean}|null>(null);
 async function open(){setError("");setBusy(true);try{const f=await local.read(file),changed=file.size>0&&(f.size!==file.size||(file.lastModified>0&&f.lastModified!==file.lastModified));if(/\.(md|txt|csv|json|geojson|xml|html|ym[l]?|log)$/i.test(f.name)){const bytes=new Uint8Array(await f.slice(0,500000).arrayBuffer());let text:string;try{text=new TextDecoder("utf-8",{fatal:true}).decode(bytes);}catch{text=new TextDecoder("gb18030").decode(bytes);}setPreview({text:text+(f.size>500000?"\n\n[仅预览前500KB，完整内容请下载或在本地软件打开]":""),changed});}else{const type=/\.pdf$/i.test(f.name)?"application/pdf":/\.(png|jpg|jpeg|webp)$/i.test(f.name)?`image/${/\.png$/i.test(f.name)?"png":/\.webp$/i.test(f.name)?"webp":"jpeg"}`:"application/octet-stream";const url=URL.createObjectURL(new Blob([f],{type})),a=document.createElement("a");a.href=url;if(type==="application/octet-stream")a.download=f.name;else{a.target="_blank";a.rel="noopener noreferrer";}a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);if(changed)setError("本地文件已变化；此次读取的是现有版本，请更新目录后再作为证据使用。");}onUse?.();}catch(e){setError((e as Error).name==="NotFoundError"?"未找到原文件，可能已移动或重命名；请重新关联。":(e as Error).message);}finally{setBusy(false);}}
 return <><button className="btn small" type="button" disabled={busy} onClick={()=>void open()}>{busy?"读取中…":label}</button>{error&&<p className="localError" role="alert">{error}</p>}{preview&&<div className="shade" onClick={()=>setPreview(null)}><section className="modal large" role="dialog" aria-modal="true" aria-label={`本地预览 ${file.name}`} onClick={e=>e.stopPropagation()}><div className="modalHead"><div><h2>{file.name}</h2><small>本地读取，未上传正文</small></div><button className="iconBtn" aria-label="关闭本地预览" onClick={()=>setPreview(null)}><X/></button></div><div className="modalBody">{preview.changed&&<div className="banner amber">本地文件已变化，当前内容可能不同于目录快照。</div>}<pre className="localTextPreview">{preview.text}</pre></div></section></div>}</>;
}
export function LocalFileList({files}:{files:LocalFileRef[]}){return <>{files.length?files.map(f=><div className="fileRow localFileRow" key={f.rootId+':'+f.path}><FileText size={18}/><span>{f.name}<small>{f.rootName} / {f.path}{f.size>0?` · ${formatBytes(f.size)}`:""}</small></span><LocalFileButton file={f}/></div>):<p className="muted">尚未关联本地原文件。</p>}</>;}
