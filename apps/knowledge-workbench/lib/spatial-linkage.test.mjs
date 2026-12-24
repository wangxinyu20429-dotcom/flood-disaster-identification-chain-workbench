import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAutoEpisode, buildEventArrows } from './spatial-linkage.ts';

test('buildAutoEpisode derives chronological timeline steps and directional map arrows from existing case data', () => {
  const s = {
    eventId: 'evt1',
    version: 1,
    created: '2026-12-24T00:00:00.000Z',
    digest: 'a'.repeat(64),
    crs: 'EPSG:4326',
    pairs: [],
    counts: { sites: 3 },
    sites: [
      { id: 'P1', name: '密云水库', aliases: ['密云水库'], xy: [116.8886, 40.5133], precision: '参考坐标', district: '密云', elev: null, rail: 0, line5: 0, pond1km: 0, trackId: '' },
      { id: 'P2', name: '太师屯镇', aliases: ['太师屯', '葡萄园村'], xy: [117.07, 40.64], precision: '镇参考', district: '密云', elev: null, rail: 0, line5: 0, pond1km: 0, trackId: '' },
      { id: 'P3', name: '琉璃庙镇', aliases: ['琉璃庙'], xy: [116.6446, 40.627], precision: '镇参考', district: '怀柔', elev: null, rail: 0, line5: 0, pond1km: 0, trackId: '' },
    ],
  };
  const data = {
    title: '测试事件',
    country: '中国',
    date: '2025-07',
    summary: '',
    geoContext: '',
    geoUrl: '',
    geoDate: '',
    objects: [],
    events: [
      { id: 'e1', object: '', subject: '密云水库', time: '7月27日03时', state: '入库洪峰6550m³/s', sourceId: 's1', quote: '7月27日03时密云水库入库洪峰6550立方米/秒。' },
      { id: 'e2', object: '', subject: '琉璃庙镇', time: '7月26日22时', state: '道路中断', sourceId: 's2', quote: '7月26日22时琉璃庙镇出现强降雨导致道路中断。' },
      { id: 'e3', object: '', subject: '太师屯镇', time: '6时30分', state: '积水0.89米', sourceId: 's4', quote: '6时30分太师屯镇积水0.89米。' },
    ],
    links: [
      { from: '太师屯镇暴雨山洪', to: '密云水库入库激增', type: '导致', sourceId: 's3', quote: '太师屯镇暴雨山洪导致密云水库入库激增。', reportedTime: '7月28日08时' },
    ],
  };

  const ep = buildAutoEpisode(s, undefined, data, undefined, '测试事件');
  assert.ok(ep, 'should build episode');
  assert.equal(ep.steps.length, 4);
  // Ordered chronologically: 7月26日 -> 7月27日 -> 7月28日, undated clock-only "6时30分" sorts AFTER full dates!
  assert.equal(ep.steps[0].site, 'P3');
  assert.equal(ep.steps[1].site, 'P1');
  assert.equal(ep.steps[2].time, '7月28日08时');
  assert.equal(ep.steps[3].time, '6时30分');
  assert.ok(ep.paths && ep.paths.length >= 1, 'should include directional paths');

  const arrows = buildEventArrows(ep, undefined, s);
  assert.ok(arrows.collection.features.length >= 2, `Expected >=2 arrows, got ${arrows.collection.features.length}`);
  assert.ok(arrows.collection.features.length <= 12, 'arrows must stay concise and non-spaghetti');
  assert.ok(arrows.legend.some(l => l.group === '跨地点链路'));
});
