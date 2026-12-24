import type {LocalFileRef} from './domain.ts';
import {validLocalPath} from './source-categories.ts';
export const DEVICE_ROOT='flood-workbench',CASE_ROOT='zhengzhou720',ZOTERO_ROOT='zotero-storage';
export const DEVICE_NAME='识链工作台',CASE_NAME='郑州720',ZOTERO_NAME='Zotero storage',LIBRARY_DIR='资料库';
export function resolveDevicePath(mounted:string,rootId:string,path:string){
 if(!validLocalPath(path)||/[:\x00-\x1f]/.test(path))throw Error('文件相对路径无效');
 const parts=path.replaceAll('\\','/').split('/');
 if(rootId===ZOTERO_ROOT){
  if(mounted===ZOTERO_ROOT)return parts;
  throw Error('请先在「存储与连接」连接 Zotero storage 目录');
 }
 if(mounted===CASE_ROOT&&rootId===CASE_ROOT)return parts;
 if(mounted===DEVICE_ROOT&&rootId===CASE_ROOT)return [CASE_NAME,...parts];
 if(mounted===DEVICE_ROOT&&rootId===DEVICE_ROOT)return parts;
 throw Error('请连接登记这份资料时使用的本地工作目录');
}
export function resolveDevicePathCandidates(mounted:string,rootId:string,path:string,rootName?:string):string[][]{
 const primary=resolveDevicePath(mounted,rootId,path);
 const out:string[][]=[];
 const push=(arr:string[])=>{
  const k=arr.join('/');
  if(!out.some(x=>x.join('/')===k))out.push(arr);
 };
 if(mounted===DEVICE_ROOT&&rootId===CASE_ROOT){
  if(rootName===LIBRARY_DIR)push(path.replaceAll('\\','/').split('/'));
  push([LIBRARY_DIR,...primary]);
  push(primary);
  return out;
 }
 if(mounted===DEVICE_ROOT&&rootId===DEVICE_ROOT){
  if(rootName===LIBRARY_DIR&&primary[0]===LIBRARY_DIR&&primary.length>1)push(primary.slice(1));
  push(primary);
  if(primary[0]!==LIBRARY_DIR)push([LIBRARY_DIR,...primary]);
  return out;
 }
 push(primary);
 return out;
}
export function fileIdentity(mounted:string,parts:string[],name=DEVICE_NAME){
 if(mounted===ZOTERO_ROOT)return {rootId:ZOTERO_ROOT,rootName:ZOTERO_NAME,path:parts.join('/')};
 if(mounted===DEVICE_ROOT&&parts[0]===CASE_NAME&&parts.length>1)
  return {rootId:CASE_ROOT,rootName:CASE_NAME,path:parts.slice(1).join('/')};
 return {rootId:mounted,rootName:mounted===DEVICE_ROOT?name:CASE_NAME,path:parts.join('/')};
}
export function localRefFromRecordedPath(rawPath:string):LocalFileRef|null{
 if(!rawPath||typeof rawPath!=='string'||/^https?:\/\//i.test(rawPath.trim()))return null;
 const norm=rawPath.replaceAll('\\','/').trim();
 const zMatch=norm.match(/\/storage\/([A-Z0-9]{8})\/(.+)$/i);
 if(zMatch){
  const rel=`${zMatch[1].toUpperCase()}/${zMatch[2]}`;
  if(validLocalPath(rel))return {rootId:ZOTERO_ROOT,rootName:ZOTERO_NAME,path:rel,name:zMatch[2].split('/').pop()||rel,size:0,lastModified:0};
 }
 const wbRel=norm.split(`/${DEVICE_NAME}/`)[1];
 if(wbRel&&validLocalPath(wbRel)){
  if(wbRel.startsWith(`${LIBRARY_DIR}/${CASE_NAME}/`)){
   const sub=wbRel.slice(LIBRARY_DIR.length+1+CASE_NAME.length+1);
   if(validLocalPath(sub))return {rootId:CASE_ROOT,rootName:CASE_NAME,path:sub,name:sub.split('/').pop()||sub,size:0,lastModified:0};
  }
  if(wbRel.startsWith(`${CASE_NAME}/`)){
   const sub=wbRel.slice(CASE_NAME.length+1);
   if(validLocalPath(sub))return {rootId:CASE_ROOT,rootName:CASE_NAME,path:sub,name:sub.split('/').pop()||sub,size:0,lastModified:0};
  }
  return {rootId:DEVICE_ROOT,rootName:DEVICE_NAME,path:wbRel,name:wbRel.split('/').pop()||wbRel,size:0,lastModified:0};
 }
 const caseRel=norm.split(`/${CASE_NAME}/`)[1];
 if(caseRel&&validLocalPath(caseRel)){
  return {rootId:CASE_ROOT,rootName:CASE_NAME,path:caseRel,name:caseRel.split('/').pop()||caseRel,size:0,lastModified:0};
 }
 return null;
}
