import assert from 'node:assert/strict';
import {
 ZOTERO_EVENT_COLLECTION,
 ZOTERO_SHARED_COLLECTION,
 classifyZoteroPaths,
 planZoteroSourceSync,
} from '../lib/zotero-collections.ts';

const cases=[
 {
  id:'case-257',
  type:'case',
  version:1,
  createdAt:'2026-12-21T00:00:00Z',
  updatedAt:'2026-12-21T00:00:00Z',
  deletedAt:null,
  data:{title:'海河“25·7”区域性大洪水（含密云“7·28”）',country:'中国',date:'2025-07',summary:'',geoContext:'',geoUrl:'',geoDate:'',objects:[],events:[],links:[]},
 },
 {
  id:'case-237',
  type:'case',
  version:1,
  createdAt:'2026-12-21T00:00:00Z',
  updatedAt:'2026-12-21T00:00:00Z',
  deletedAt:null,
  data:{title:'海河“23·7”流域性特大洪水（拒马河过程）',country:'中国',date:'2023-07',summary:'',geoContext:'',geoUrl:'',geoDate:'',objects:[],events:[],links:[]},
 },
 {
  id:'case-rao',
  type:'case',
  version:1,
  createdAt:'2026-12-21T00:00:00Z',
  updatedAt:'2026-12-21T00:00:00Z',
  deletedAt:null,
  data:{title:'绕阳河下游—辽河汇流区2022年曙四联段溃口洪水',country:'中国',date:'2022-08',summary:'',geoContext:'',geoUrl:'',geoDate:'',objects:[],events:[],links:[]},
 },
 {
  id:'case-hu',
  type:'case',
  version:1,
  createdAt:'2026-12-21T00:00:00Z',
  updatedAt:'2026-12-21T00:00:00Z',
  deletedAt:null,
  data:{title:'葫芦岛市2024年“8·20”洪涝',country:'中国',date:'2024-08',summary:'',geoContext:'',geoUrl:'',geoDate:'',objects:[],events:[],links:[]},
 },
];

// 1. Classify event vs shared vs unrelated
const cZZ=classifyZoteroPaths([['极端洪涝项目',ZOTERO_EVENT_COLLECTION,'郑州“7·20”特大暴雨洪涝']],cases);
assert.equal(cZZ?.eventScope,'event');
assert.deepEqual(cZZ?.eventIds,['zhengzhou720']);

const c237=classifyZoteroPaths([[ZOTERO_EVENT_COLLECTION,'海河“23·7”流域性特大洪水（拒马河过程）']],cases);
assert.equal(c237?.eventScope,'event');
assert.deepEqual(c237?.eventIds,['case-237']);

const cShared=classifyZoteroPaths([['极端洪涝项目',ZOTERO_SHARED_COLLECTION,'复杂网络']],cases);
assert.equal(cShared?.eventScope,'shared');
assert.deepEqual(cShared?.eventIds,[]);

// Priority: if an item sits in BOTH 事件集文献 and 跨事件通用资料文献, treat as event
const cBoth=classifyZoteroPaths([[ZOTERO_SHARED_COLLECTION],[ZOTERO_EVENT_COLLECTION,'葫芦岛市2024年“8·20”洪涝']],cases);
assert.equal(cBoth?.eventScope,'event');
assert.deepEqual(cBoth?.eventIds,['case-hu']);

// Flat 「事件集文献」 folder (no study-area subfolders): infer eventIds from title/abstract/tags
const cFlat=classifyZoteroPaths([['极端洪涝项目','识链',ZOTERO_EVENT_COLLECTION]],cases,'海河“23·7”流域性特大洪水 拒马河上游');
assert.equal(cFlat?.eventScope,'event');
assert.deepEqual(cFlat?.eventIds,['case-237']);

const cFlatHuludao=classifyZoteroPaths([[ZOTERO_EVENT_COLLECTION]],cases,'2024年8月18日~21日葫芦岛市一次特强暴雨天气');
assert.equal(cFlatHuludao?.eventScope,'event');
assert.deepEqual(cFlatHuludao?.eventIds,['case-hu']);

// Regression: "海河23·7 2023" must NOT falsely match zhengzhou720
const cNoZZ=classifyZoteroPaths([[ZOTERO_EVENT_COLLECTION]],cases,'Characterization of hantai gully july 2023 extreme rainstorm 海河23·7 2023');
assert.deepEqual(cNoZZ?.eventIds,['case-237']);

assert.equal(classifyZoteroPaths([['寒区水力计算']],cases),null);

// 2. Plan sync: create new, update existing by DOI, skip unrelated
const existing=[
 {
  id:'src-existing',
  type:'source',
  version:2,
  createdAt:'2026-12-01T00:00:00Z',
  updatedAt:'2026-12-01T00:00:00Z',
  deletedAt:null,
  data:{
   title:'Impacts of land subsidence on flood inundation',
   sourceType:'研究论文',
   authors:'Tang et al.',
   year:'2026',
   url:'',
   doi:'10.13203/j.whugis20240063',
   notes:'',
   files:[],
   category:'knowledge',
   eventScope:'shared',
   eventIds:[],
   caseIds:[],
   localFiles:[],
  },
 },
];

const plan=planZoteroSourceSync([
 {
  zoteroKey:'JV2MZ3ZE',
  title:'Impacts of land subsidence on flood inundation',
  doi:'https://doi.org/10.13203/j.whugis20240063',
  collectionPaths:[[ZOTERO_EVENT_COLLECTION,'绕阳河下游—辽河汇流区2022年曙四联段溃口洪水']],
  attachments:[{key:'K6VKLTXA',filename:'Tang2026.pdf',size:55110625}],
 },
 {
  zoteroKey:'NEW257AA',
  title:'SWOT-based water surface elevation observations improve flood modeling of the 25·7 Miyun reservoir basin extreme rainfall event',
  doi:'10.1038/s44304-026-00176-w',
  year:'2026',
  collectionPaths:[[ZOTERO_EVENT_COLLECTION,'海河“25·7”区域性大洪水（含密云“7·28”）']],
  attachments:[{key:'ATT257AA',filename:'swot.pdf',size:1385547}],
 },
 {
  zoteroKey:'UNREL123',
  title:'Unrelated paper',
  collectionPaths:[['寒区水文学讲义']],
 },
],existing,cases,'2026-12-21T08:00:00Z');

assert.equal(plan.toUpdate.length,1);
assert.equal(plan.toUpdate[0].id,'src-existing');
assert.equal(plan.toUpdate[0].data.eventScope,'event');
assert.deepEqual(plan.toUpdate[0].data.eventIds,['case-rao']);
assert.equal(plan.toUpdate[0].data.localFiles?.[0].path,'K6VKLTXA/Tang2026.pdf');

assert.equal(plan.toCreate.length,1);
assert.equal(plan.toCreate[0].id,'zotero-new257aa');
assert.deepEqual(plan.toCreate[0].data.eventIds,['case-257']);
assert.equal(plan.toCreate[0].data.registration?.zoteroKey,'NEW257AA');

assert.equal(plan.skipped.length,1);
assert.equal(plan.skipped[0].zoteroKey,'UNREL123');

// 3. Batch duplicate DOI protection: two Zotero items sharing the same DOI in one sync batch must emit only ONE update (preferring PDF item)
const dupBatch=planZoteroSourceSync([
 {
  zoteroKey:'VKFF6TLB',
  title:'English metadata duplicate without PDF',
  doi:'10.13203/j.whugis20240063',
  collectionPaths:[[ZOTERO_EVENT_COLLECTION,'绕阳河下游—辽河汇流区2022年曙四联段溃口洪水']],
  attachments:[],
 },
 {
  zoteroKey:'JV2MZ3ZE',
  title:'Impacts of land subsidence on flood inundation',
  doi:'10.13203/j.whugis20240063',
  collectionPaths:[[ZOTERO_EVENT_COLLECTION,'绕阳河下游—辽河汇流区2022年曙四联段溃口洪水']],
  attachments:[{key:'K6VKLTXA',filename:'Tang2026.pdf',size:55110625}],
 },
],existing,cases,'2026-12-21T09:00:00Z');
assert.equal(dupBatch.toUpdate.length,1);
assert.equal(dupBatch.toUpdate[0].zoteroKey,'JV2MZ3ZE');
assert.equal(dupBatch.toUpdate[0].data.localFiles?.[0].path,'K6VKLTXA/Tang2026.pdf');

console.log('PASS: Zotero collection classification, 5-study-area mapping, priority, dedup, and attachment sync.');
