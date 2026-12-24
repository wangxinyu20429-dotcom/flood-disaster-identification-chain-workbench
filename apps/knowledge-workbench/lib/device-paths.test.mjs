import test from 'node:test';
import assert from 'node:assert/strict';
import {DEVICE_ROOT,CASE_ROOT,resolveDevicePath,fileIdentity} from './device-paths.ts';
test('原目录、新父目录和任意其他文件夹',()=>{
 assert.deepEqual(resolveDevicePath(CASE_ROOT,CASE_ROOT,'新闻/报告.pdf'),['新闻','报告.pdf']);
 assert.deepEqual(resolveDevicePath(DEVICE_ROOT,CASE_ROOT,'新闻/报告.pdf'),['郑州720','新闻','报告.pdf']);
 for(const path of [['郑州720','新闻','报告.pdf'],['补全资料','文献.pdf'],['文献.pdf']]){
  const f=fileIdentity(DEVICE_ROOT,path,'自选目录');
  assert.deepEqual(resolveDevicePath(DEVICE_ROOT,f.rootId,f.path),path);
  assert.equal(f.rootName,path[0]==='郑州720'?'郑州720':'自选目录');
 }
});
test('拒绝目录越界、绝对路径及未登记的文件根',()=>{
 for(const p of ['../x','a/../../x','E:/x','/x','a//x','file:part'])assert.throws(()=>resolveDevicePath(DEVICE_ROOT,DEVICE_ROOT,p));
 assert.throws(()=>resolveDevicePath(DEVICE_ROOT,'fake','report.pdf'));
});
