import assert from 'node:assert/strict';
import {
  DEVICE_ROOT,
  CASE_ROOT,
  CASE_NAME,
  ZOTERO_ROOT,
  ZOTERO_NAME,
  resolveDevicePath,
  fileIdentity,
  localRefFromRecordedPath,
} from '../lib/device-paths.ts';
import {sourceFiles, preferReadableFiles} from '../lib/evidence.ts';

// 1. Zotero Windows path parsing
const zRef = localRefFromRecordedPath('D:\\Zotero数据库\\storage\\wnf95fik\\Li et al. - 2023.pdf');
assert.deepEqual(zRef, {
  rootId: ZOTERO_ROOT,
  rootName: ZOTERO_NAME,
  path: 'WNF95FIK/Li et al. - 2023.pdf',
  name: 'Li et al. - 2023.pdf',
  size: 0,
  lastModified: 0,
});

// 2. Workbench 识链工作台 path parsing
const wbRef = localRefFromRecordedPath('E:\\大数据文件夹\\极端洪涝重大项目数据\\识链工作台\\文献\\paper.pdf');
assert.deepEqual(wbRef, {
  rootId: DEVICE_ROOT,
  rootName: '识链工作台',
  path: '文献/paper.pdf',
  name: 'paper.pdf',
  size: 0,
  lastModified: 0,
});

// 3. Legacy 郑州720 path parsing (both inside and outside 识链工作台)
const zzSub = localRefFromRecordedPath('E:/大数据文件夹/极端洪涝重大项目数据/识链工作台/郑州720/01_调查报告与新闻/report.md');
assert.deepEqual(zzSub, {
  rootId: CASE_ROOT,
  rootName: CASE_NAME,
  path: '01_调查报告与新闻/report.md',
  name: 'report.md',
  size: 0,
  lastModified: 0,
});
const zzRoot = localRefFromRecordedPath('E:/郑州720/notes.txt');
assert.deepEqual(zzRoot, {
  rootId: CASE_ROOT,
  rootName: CASE_NAME,
  path: 'notes.txt',
  name: 'notes.txt',
  size: 0,
  lastModified: 0,
});

// 4. Reject unsafe paths
assert.equal(localRefFromRecordedPath('D:\\Zotero数据库\\storage\\WNF95FIK\\../secret.pdf'), null);
assert.equal(localRefFromRecordedPath('https://example.com/storage/WNF95FIK/a.pdf'), null);

// 5. resolveDevicePath & fileIdentity
assert.deepEqual(resolveDevicePath(ZOTERO_ROOT, ZOTERO_ROOT, 'WNF95FIK/a.pdf'), ['WNF95FIK', 'a.pdf']);
assert.throws(() => resolveDevicePath(DEVICE_ROOT, ZOTERO_ROOT, 'WNF95FIK/a.pdf'));
assert.deepEqual(fileIdentity(ZOTERO_ROOT, ['WNF95FIK', 'a.pdf']), {
  rootId: ZOTERO_ROOT,
  rootName: ZOTERO_NAME,
  path: 'WNF95FIK/a.pdf',
});

// 6. sourceFiles merges localFiles + corpusReading.localPaths and prefers non-zero size
const row = {
  id: 'm1',
  title: 'Test',
  eventIds: [],
  shared: true,
  unassigned: false,
  sources: [
    {
      id: 's1',
      data: {
        title: 'Test',
        localFiles: [
          {rootId: ZOTERO_ROOT, rootName: ZOTERO_NAME, path: 'WNF95FIK/paper.pdf', name: 'paper.pdf', size: 12345, lastModified: 999},
        ],
      },
    },
  ],
  documents: [
    {
      documentId: 'doc1',
      localPaths: [
        'D:\\Zotero数据库\\storage\\WNF95FIK\\paper.pdf',
        'E:\\大数据文件夹\\极端洪涝重大项目数据\\识链工作台\\文献\\paper.pdf',
      ],
    },
  ],
  files: [],
};
const merged = sourceFiles(row);
assert.equal(merged.length, 2);
const zMerged = merged.find(x => x.rootId === ZOTERO_ROOT);
assert.equal(zMerged.size, 12345);
assert.ok(merged.some(x => x.rootId === DEVICE_ROOT && x.path === '文献/paper.pdf'));

// 7. preferReadableFiles deduplicates identical copies and prefers connected Zotero storage
const dupRowFiles = [
  {rootId: DEVICE_ROOT, rootName: '识链工作台', path: '文献/paper.pdf', name: 'paper.pdf', size: 2903024, lastModified: 1},
  {rootId: ZOTERO_ROOT, rootName: ZOTERO_NAME, path: 'U68B7G35/paper.pdf', name: 'paper.pdf', size: 2903024, lastModified: 2},
  {rootId: CASE_ROOT, rootName: CASE_NAME, path: '06_论文/别名.pdf', name: '别名.pdf', size: 2903024, lastModified: 3},
];
const chosenBoth = preferReadableFiles(dupRowFiles, {zotero: true, workbench: true});
assert.equal(chosenBoth.length, 1);
assert.equal(chosenBoth[0].rootId, ZOTERO_ROOT);

const chosenWbOnly = preferReadableFiles(dupRowFiles, {zotero: false, workbench: true});
assert.equal(chosenWbOnly.length, 1);
assert.equal(chosenWbOnly[0].rootId, DEVICE_ROOT);

// 8. preferReadableFiles keeps genuinely distinct versions (different sizes / formats)
const distinctFiles = [
  {rootId: ZOTERO_ROOT, rootName: ZOTERO_NAME, path: 'KEY1/scan.pdf', name: 'scan.pdf', size: 12000000, lastModified: 1},
  {rootId: DEVICE_ROOT, rootName: '识链工作台', path: '文献/ocr.pdf', name: 'ocr.pdf', size: 4500000, lastModified: 2},
  {rootId: DEVICE_ROOT, rootName: '识链工作台', path: '文献/notes.md', name: 'notes.md', size: 1200, lastModified: 3},
];
assert.equal(preferReadableFiles(distinctFiles, {zotero: true, workbench: true}).length, 3);

console.log('PASS Zotero & workbench dual-folder path resolution and sourceFiles merging');
