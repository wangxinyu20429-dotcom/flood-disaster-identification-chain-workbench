import assert from 'node:assert/strict';
import {
 CASE_ROOT,
 DEVICE_ROOT,
 LIBRARY_DIR,
 localRefFromRecordedPath,
 resolveDevicePathCandidates,
} from '../lib/device-paths.ts';
import {planLocalLibrarySync} from '../lib/local-library-sync.ts';

// 1. 资料库/郑州720 path candidates resolve both new and legacy folder layouts
const cands=resolveDevicePathCandidates(DEVICE_ROOT,CASE_ROOT,'01_调查报告与新闻/report.md');
assert.deepEqual(cands,[
 ['资料库','郑州720','01_调查报告与新闻','report.md'],
 ['郑州720','01_调查报告与新闻','report.md'],
]);

const zzNewRef=localRefFromRecordedPath('E:\\大数据文件夹\\极端洪涝重大项目数据\\识链工作台\\资料库\\郑州720\\01_调查报告与新闻\\report.md');
assert.equal(zzNewRef?.rootId,CASE_ROOT);
assert.equal(zzNewRef?.path,'01_调查报告与新闻/report.md');

const raoyangRef=localRefFromRecordedPath('E:\\大数据文件夹\\极端洪涝重大项目数据\\识链工作台\\资料库\\绕阳河下游—辽河汇流区2022年曙四联段溃口洪水\\report.pdf');
assert.equal(raoyangRef?.rootId,DEVICE_ROOT);
assert.equal(raoyangRef?.path,`${LIBRARY_DIR}/绕阳河下游—辽河汇流区2022年曙四联段溃口洪水/report.pdf`);

// 2. planLocalLibrarySync registers new event files and avoids duplicating static 郑州720 catalogue items
const cases=[
 {
  id:'case-rao',
  type:'case',
  version:1,
  createdAt:'2026-12-21T00:00:00Z',
  updatedAt:'2026-12-21T00:00:00Z',
  deletedAt:null,
  data:{title:'绕阳河下游—辽河汇流区2022年曙四联段溃口洪水',country:'中国',date:'2022-08',summary:'',geoContext:'',geoUrl:'',geoDate:'',objects:[],events:[],links:[]},
 },
];

const plan=planLocalLibrarySync([
 {
  folderName:'绕阳河下游—辽河汇流区2022年曙四联段溃口洪水',
  path:'资料库/绕阳河下游—辽河汇流区2022年曙四联段溃口洪水/溃口抢险救援应急指挥协同.pdf',
  name:'溃口抢险救援应急指挥协同.pdf',
  size:1912914,
  lastModified:100,
 },
 {
  folderName:'郑州720',
  path:'资料库/郑州720/README.md',
  name:'README.md',
  size:1234,
  lastModified:100,
 },
 {
  folderName:'未知事件目录',
  path:'资料库/未知事件目录/file.pdf',
  name:'file.pdf',
  size:500,
  lastModified:100,
 },
], [], cases, '2026-12-21T11:30:00Z');

assert.equal(plan.toCreate.length,1);
assert.deepEqual(plan.toCreate[0].eventIds,['case-rao']);
assert.equal(plan.toCreate[0].data.localFiles?.[0].path,'资料库/绕阳河下游—辽河汇流区2022年曙四联段溃口洪水/溃口抢险救援应急指挥协同.pdf');
assert.equal(plan.skipped.length,2);

// 3. Event-scoped dedup, sidecar ignoring, generic-name scoping, Sentinel scene grouping, and folder category inference
const cases2=[
 ...cases,
 {
  id:'case-hld',
  type:'case',
  version:1,
  createdAt:'2026-12-23T00:00:00Z',
  updatedAt:'2026-12-23T00:00:00Z',
  deletedAt:null,
  data:{title:'葫芦岛市2024年“8·20”洪涝',country:'中国',date:'2024-08',summary:'',geoContext:'',geoUrl:'',geoDate:'',objects:[],events:[],links:[]},
 },
];
const plan2=planLocalLibrarySync([
 {folderName:'绕阳河下游—辽河汇流区2022年曙四联段溃口洪水',path:'资料库/绕阳河下游—辽河汇流区2022年曙四联段溃口洪水/00_目录与说明/来源清单.csv',name:'来源清单.csv',size:100,lastModified:1},
 {folderName:'葫芦岛市2024年“8·20”洪涝',path:'资料库/葫芦岛市2024年“8·20”洪涝/00_目录与说明/来源清单.csv',name:'来源清单.csv',size:200,lastModified:1},
 {folderName:'葫芦岛市2024年“8·20”洪涝',path:'资料库/葫芦岛市2024年“8·20”洪涝/01_调查报告与新闻/S02_应急救援.html',name:'S02_应急救援.html',size:300,lastModified:1},
 {folderName:'葫芦岛市2024年“8·20”洪涝',path:'资料库/葫芦岛市2024年“8·20”洪涝/01_调查报告与新闻/S02_应急救援.md',name:'S02_应急救援.md',size:120,lastModified:1},
 {folderName:'葫芦岛市2024年“8·20”洪涝',path:'资料库/葫芦岛市2024年“8·20”洪涝/02_降雨气象与水文/ERA5背景/说明.md',name:'说明.md',size:50,lastModified:1},
 {folderName:'葫芦岛市2024年“8·20”洪涝',path:'资料库/葫芦岛市2024年“8·20”洪涝/03_积水与遥感/Sentinel2_L2A_时相裁剪/S2A_50TQK_20240816_0_L2A/green.tif',name:'green.tif',size:500,lastModified:1},
 {folderName:'葫芦岛市2024年“8·20”洪涝',path:'资料库/葫芦岛市2024年“8·20”洪涝/03_积水与遥感/Sentinel2_L2A_时相裁剪/S2A_50TQK_20240816_0_L2A/nir.tif',name:'nir.tif',size:500,lastModified:1},
 {folderName:'葫芦岛市2024年“8·20”洪涝',path:'资料库/葫芦岛市2024年“8·20”洪涝/03_积水与遥感/Sentinel1_多时相原始DN30m/S1A_TEST/vv.tif.aux.xml',name:'vv.tif.aux.xml',size:10,lastModified:1},
 {folderName:'葫芦岛市2024年“8·20”洪涝',path:'资料库/葫芦岛市2024年“8·20”洪涝/08_ArcGISPro工程与图层索引/test.gdb/a00000001.gdbtable',name:'a00000001.gdbtable',size:10,lastModified:1},
], [], cases2, '2026-12-23T07:00:00Z');

assert.equal(plan2.toCreate.length,5,'each distinct entry created without cross-event collision or sidecars');
assert.equal(new Set(plan2.toCreate.map(x=>x.id)).size,5,'every created entry must have a unique id');
const s02=plan2.toCreate.find(x=>x.data.title==='S02_应急救援');
assert.equal(s02?.data.category,'event');
assert.equal(s02?.data.localFiles?.length,2,'html and md merged cleanly');
const s2=plan2.toCreate.find(x=>x.data.title==='S2A_50TQK_20240816_0_L2A');
assert.equal(s2?.data.category,'geography');
assert.equal(s2?.data.localFiles?.length,2,'sentinel scene bands merged into one scene entry');
const eraReadme=plan2.toCreate.find(x=>x.data.title==='ERA5背景 · 说明');
assert.ok(eraReadme,'generic filename scoped by parent directory');

console.log('PASS: 资料库/<事件名称> path candidates, new local-library sync planner, and catalogue dedup.');
