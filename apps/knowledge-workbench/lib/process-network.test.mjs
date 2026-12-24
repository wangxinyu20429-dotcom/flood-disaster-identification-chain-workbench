import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildNetworks, integrateRecords, isRootHazardLabel, reviewedRecords, unifyIntoMasterChain } from './process-network.ts';
import { canonical } from './chain-context.ts';
import { onGraph } from './edge-audit.ts';

test('canonical unifies synonymous extreme-rainstorm root hazard labels', () => {
  for (const label of ['极端暴雨', '罕见持续强降水', '破纪录极端降雨', '严重暴雨', '极端降雨', '强降雨', '短时强降水', 'extreme rainstorm']) {
    assert.equal(canonical(label, 'zhengzhou720'), '极端暴雨', label);
    assert.equal(isRootHazardLabel(canonical(label, 'zhengzhou720')), true);
  }
  assert.equal(canonical('郑州等地特大暴雨', 'zhengzhou720'), '郑州极端暴雨');
  assert.equal(isRootHazardLabel('郑州极端暴雨'), true);
  assert.equal(isRootHazardLabel('五龙口停车场严重积水'), false);
});

test('integrateRecords + buildNetworks + unifyIntoMasterChain collapses fragmented raw chains into one root tree', () => {
  const mk = (from, to, quote, sourceId) => ({
    index: Math.random(),
    left: [from],
    right: [to],
    kind: '历史候选',
    link: { from, to, type: '导致', quote, sourceId, page: '1' },
  });
  const rows = integrateRecords([
    mk('极端暴雨', '京广快速路北隧道淹水', '极端暴雨导致京广快速路北隧道淹水。', 's1'),
    mk('罕见持续强降水', '郑州市区严重内涝', '罕见持续强降水造成郑州市区严重内涝。', 's2'),
    mk('破纪录极端降雨', '五龙口停车场严重积水', '破纪录极端降雨导致五龙口停车场严重积水。', 's3'),
    mk('阜外医院附近基站断电', '院区通信中断', '阜外医院附近基站断电导致院区通信中断。', 's4'),
  ], 'zhengzhou720');

  const unified = unifyIntoMasterChain(rows, '极端暴雨');
  const groups = buildNetworks(unified);
  assert.equal(groups.length, 1, `Expected 1 unified network, got ${groups.length}`);
  assert.ok(groups[0].nodes.some(n => n.name === '极端暴雨'));
  assert.ok(groups[0].arcs.some(a => a.kind === '同场总链归属'));
});

test('real Zhengzhou reviewedNetwork collapses into 1 unified master chain rooted at 郑州极端暴雨', () => {
  const bakPath = 'C:/Users/86158/.gemini/antigravity/brain/13ebb4b0-7411-4ab3-abd5-76a21e426af9/scratch/backup_pre_refactor_20261224/workspace_live.json';
  if (!fs.existsSync(bakPath)) return;
  const ws = JSON.parse(fs.readFileSync(bakPath, 'utf8'));
  const rn = ws.records.find(r => r.id === '6cee6f09-9d2e-500b-af59-b19654bb7650').data.reviewedNetwork;
  const rows = reviewedRecords(rn).filter(r => onGraph(rn.relations[r.index - 1]));

  const beforeGroups = buildNetworks(rows);
  const afterGroups = buildNetworks(unifyIntoMasterChain(rows, '郑州极端暴雨'));

  console.log(`ZZ COMPONENTS: before=${beforeGroups.length} -> after=${afterGroups.length}`);
  assert.ok(beforeGroups.length > 5, `Expected fragmented baseline, got ${beforeGroups.length}`);
  assert.equal(afterGroups.length, 1);
  // Confirm every mentioned branch is now in the single master chain!
  const names = new Set(afterGroups[0].nodes.map(n => n.name));
  for (const needle of ['郑州极端暴雨', '米河镇一度对外失联', '阜外医院获得应急网络保障', '铁路信息调度中心手机无信号', '贾鲁河衔接段壅水顶托', '五龙口明沟带状堆土未清', '5号线运营区间积水漫轨', '山丘区阻水壅水及水位抬升']) {
    assert.ok(names.has(needle), `Missing node in master chain: ${needle}`);
  }
});

test('Haihe 25·7 rainfall synonyms collapse directly into trunk without dashed rain-to-rain edges, and inventory rows drop', () => {
  const mk = (from, to, quote, sourceId) => ({
    index: Math.random(),
    left: [from],
    right: [to],
    kind: '历史候选',
    link: { from, to, type: '导致', quote, sourceId, page: '1' },
  });
  const rows = integrateRecords([
    mk('极端暴雨', '洪涝灾害', '极端暴雨引发洪涝灾害。', 's1'),
    mk('降雨', '多地通信中断', '降雨导致多地通信中断。', 's2'),
    mk('暴雨', '山洪', '暴雨引发山洪。', 's3'),
    mk('连续多日的暴雨', '山洪', '连续多日的暴雨引发山洪。', 's4'),
    mk('本轮强降雨过程', '白河洪峰超历史', '本轮强降雨过程造成白河洪峰超历史。', 's5'),
    mk('近期强降雨', '北京密云多条道路受损阻断', '近期强降雨导致北京密云多条道路受损阻断。', 's6'),
    mk('Miyun Reservoir', '开闸泄洪', 'Miyun Reservoir released water.', 's7'),
    mk('密云水库', '下游水位上涨', '密云水库泄洪导致下游水位上涨。', 's8'),
    mk('NASA_IMERG说明', '网页已保存', 'NASA_IMERG说明,网页已保存', 's9'),
  ], '283b867a-b67a-4dfe-b938-d59ca4f8815e');

  const unified = unifyIntoMasterChain(rows, '极端暴雨');
  const groups = buildNetworks(unified);
  assert.equal(groups.length, 1);
  const g = groups[0];
  const nodeNames = new Set(g.nodes.map(n => n.name));
  // Pure rainfall synonyms MUST NOT appear as separate dangling nodes
  for (const dup of ['降雨', '暴雨', '连续多日的暴雨', '本轮强降雨过程', '近期强降雨', 'Miyun Reservoir', '网页已保存', 'NASA_IMERG说明']) {
    assert.ok(!nodeNames.has(dup), `Expected merged/dropped node: ${dup}`);
  }
  assert.ok(nodeNames.has('极端暴雨'));
  assert.ok(nodeNames.has('密云水库'));
  // Zero dashed edges targeting rainfall synonyms
  const rainDashed = g.arcs.filter(a => a.kind === '同场总链归属' && /暴雨|降雨|降水/.test(g.nodes.find(n => n.id === a.to)?.name || ''));
  assert.equal(rainDashed.length, 0, `Unexpected dashed rain edges: ${JSON.stringify(rainDashed)}`);
  // Both 山洪 quotes merged onto one arc
  const shanHongEdges = g.arcs.filter(a => g.nodes.find(n => n.id === a.to)?.name === '山洪');
  assert.equal(shanHongEdges.length, 1);
  assert.ok((shanHongEdges[0].refs[0].support?.length || 0) >= 1, 'Expected merged duplicate quote in support');
});
