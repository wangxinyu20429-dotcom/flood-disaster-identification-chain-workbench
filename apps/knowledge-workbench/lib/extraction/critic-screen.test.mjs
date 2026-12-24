import test from 'node:test';
import assert from 'node:assert/strict';
import { eligibility, screenRun } from './screen.ts';
import { comparePaper } from './paper.ts';
import { FINAL_VERSION, critique } from './critic.ts';
import { CONTRACT_VERSION, canAdopt, inputDigest, normalizeText, normalizedPages } from './engine.ts';
import { dedupeAgainstCatalog, linkEvidence } from './incremental.ts';

function makeAnchor(quote, pageId = 'p1', documentId = 'doc-a') {
  return {
    documentId,
    pageId,
    page: '1',
    pageHash: 'hash-' + pageId,
    quote,
    start: 0,
    end: quote.length,
    offsetBasis: 'normalized-utf16',
  };
}

function makeCandidate(overrides = {}) {
  const quote = overrides.quote ?? '当桥跨仅布置于主河槽并在滩地设置引路时，压缩断面抬高流速并导致桥头引路冲刷水毁。';
  const anchor = makeAnchor(quote, overrides.pageId ?? 'p1', overrides.documentId ?? 'doc-a');
  const conditions = overrides.conditions ?? [
    { id: 'c0', kind: '适用条件', logic: '且', text: '桥跨仅布置于主河槽并在滩地设置引路', zh: '主槽桥跨加滩地引路', evidence: anchor },
  ];
  return {
    id: overrides.id ?? 'cand-1',
    documentId: overrides.documentId ?? 'doc-a',
    title: overrides.title ?? '主槽桥跨压缩断面 → 桥头引路水毁',
    claim: overrides.claim ?? '当桥跨仅布置于主河槽并在滩地设置引路时，过水断面受压缩抬高流速，导致桥头引路冲刷水毁。',
    cause: overrides.cause ?? '桥跨压缩行洪断面',
    effect: overrides.effect ?? '桥头引路冲刷水毁',
    relation: overrides.relation ?? '触发',
    knowledgeClass: overrides.knowledgeClass ?? 'conditional_rule',
    polarity: overrides.polarity ?? '肯定',
    modality: overrides.modality ?? '可能性表述',
    conditions,
    unknowns: ['待核'],
    evidence: anchor,
    matchedRule: FINAL_VERSION,
    priorityScore: 80,
    status: '待审',
    eligibleForModelExport: false,
    paperReview: {
      version: FINAL_VERSION,
      key: overrides.key ?? 'narrow_bridge>velocity_increase>approach_road_damage',
      english: 'Bridge spanning only main channel exacerbates approach road scour.',
      route: overrides.route ?? '机制',
      reason: '原文直接因果表述',
      basis: overrides.basis ?? '原文因果表述',
      boundary: overrides.boundary ?? '仅限主槽桥跨加滩地引路布置',
      ...(overrides.paperReview || {}),
    },
  };
}

async function makeRun(candidates, pageText) {
  const doc = candidates[0]?.documentId ?? 'doc-a';
  const input = {
    title: 'test-run',
    materials: [{
      documentId: doc,
      title: 'Test Paper',
      kind: 'literature',
      sourceSha256: 'src-new',
      pages: [{ id: 'p1', label: '1', text: pageText }],
    }],
  };
  const pages = await normalizedPages(input);
  const p = pages[0];
  for (const c of candidates) {
    const nq = normalizeText(c.evidence.quote);
    const start = p.text.indexOf(nq);
    if (start >= 0) {
      c.evidence = { ...c.evidence, quote: nq, pageHash: p.hash, start, end: start + nq.length };
      for (const cond of c.conditions) {
        cond.evidence = c.evidence;
      }
    }
  }
  return {
    contract: CONTRACT_VERSION,
    id: 'run-new',
    engine: 'deepseek/deepseek-chat',
    createdAt: '2026-12-24T00:00:00.000Z',
    inputHash: await inputDigest(input),
    input,
    candidates,
    warnings: [FINAL_VERSION],
    statistics: { documents: 1, pages: 1, sentences: 2, candidates: candidates.length, eventObservations: 0, potentialKnowledge: candidates.length },
  };
}

test('FINAL_VERSION bumped to 2.3.0', () => {
  assert.equal(FINAL_VERSION, 'evidence-review/2.3.0');
});

test('screen eligibility allows macro agricultural damage while rejecting fine-grained agronomy and palynology', () => {
  assert.equal(eligibility(makeCandidate({
    cause: '河道洪水漫溢',
    effect: '农田受淹与农业受灾',
    claim: '当河道发生漫溢且缺乏阻挡设施时，洪水进入低洼农田并造成农业受灾。',
    quote: '当河道发生漫溢且缺乏阻挡设施时，洪水进入低洼农田并造成农业受灾。',
    conditions: [{ id: 'c0', kind: '适用条件', logic: '且', text: '缺乏阻挡设施', zh: '缺乏阻挡设施', evidence: makeAnchor('缺乏阻挡设施') }],
  })), '');

  assert.match(eligibility(makeCandidate({
    cause: '花期连阴雨',
    effect: '农作物授粉障碍减产',
    claim: '暴雨导致花期授粉障碍，进而造成农作物减产。',
    quote: '暴雨导致花期授粉障碍，进而造成农作物减产。',
  })), /非洪涝灾害链领域/);

  assert.match(eligibility(makeCandidate({
    cause: '土壤孔隙充水',
    effect: '作物根系缺氧',
    claim: '土壤孔隙充水导致作物根系缺氧。',
    quote: '土壤孔隙充水导致作物根系缺氧。',
  })), /非洪涝灾害链领域/);

  assert.match(eligibility(makeCandidate({
    cause: '洪水涨落',
    effect: '沉积层花粉浓度变化',
    claim: '洪水涨水层和退水层的孢粉与花粉浓度出现明显差异。',
    quote: '洪水涨水层和退水层的孢粉与花粉浓度出现明显差异。',
  })), /非洪涝灾害链领域/);

  assert.match(eligibility(makeCandidate({
    cause: '忽略上游水库调蓄',
    effect: '模拟误差偏大',
    claim: '另一方面可能是忽略了上游水库调蓄导致模拟误差。',
    quote: '另一方面可能是忽略了上游水库调蓄导致模拟误差。',
  })), /监测或模型方法/);

  assert.match(eligibility(makeCandidate({
    cause: '松散物源面积比 M',
    effect: '泥石流指标局限',
    claim: '物源面积比 M 未考虑厚度属于指标局限。',
    quote: '物源面积比 M 未考虑厚度。',
  })), /监测或模型方法/);
});

test('screen eligibility flags case metrics, truncated figures, OCR legends, bare symbols, and empty conditions', () => {
  assert.match(eligibility(makeCandidate({
    cause: '卢沟桥来水',
    effect: '下游堤防漫溢',
    claim: '卢沟桥断面洪峰流量达 4650 m³/s 导致下游堤防漫溢。',
    quote: '卢沟桥断面洪峰流量达 4650 m³/s 导致下游堤防漫溢。',
  })), /局地条件或数值/);

  assert.match(eligibility(makeCandidate({
    cause: '密云水库调蓄',
    effect: '下游洪峰削减',
    claim: '密云水库最大削峰率 82.9% 显著缓解下游淹没。',
    quote: '密云水库最大削峰率 82.9% 显著缓解下游淹没。',
  })), /局地条件或数值/);

  assert.match(eligibility(makeCandidate({
    quote: 'Urban runoff increases inundation depth rapidly due to Figure 2.',
    claim: '强降雨产生地表径流并在低洼路段形成积水淹没。',
  })), /图例或句尾截断/);

  assert.match(eligibility(makeCandidate({
    quote: '门头沟门头沟中昂时代广场 Max 3.00 2.00 道路漫溢积水。',
    claim: '沿河路段漫溢积水导致道路中断。',
  })), /图例或句尾截断/);

  assert.match(eligibility(makeCandidate({
    cause: '沟道坡度 J 增大',
    effect: '泥石流输移增强',
    claim: '在物源充足条件下，沟道坡度 J 增大导致泥石流输移增强。',
  })), /公式符号/);

  assert.match(eligibility(makeCandidate({
    conditions: [],
    knowledgeClass: 'mechanism',
  })), /缺少明确适用条件/);

  assert.match(eligibility(makeCandidate({
    conditions: [{ id: 'c0', kind: '适用条件', logic: '待核', text: '桥跨仅布置于主河槽', zh: '主槽桥跨', evidence: makeAnchor('桥跨仅布置于主河槽') }],
  })), /逻辑待核/);

  assert.match(eligibility(makeCandidate({
    claim: '这种降雨分布导致山洪快速起涨并淹没河谷。',
  })), /脱离上下文指代/);
});

test('universal mechanism stays eligible even when quote mentions sample percentage', () => {
  const c = makeCandidate({
    quote: '主槽桥跨与滩地引路压缩断面加剧桥头引路冲刷，样本中该类水毁占比达45%。',
    claim: '当桥跨仅布置于主河槽并在滩地设置引路时，压缩断面抬高流速并加剧桥头引路水毁。',
  });
  assert.equal(eligibility(c), '');
  assert.equal(canAdopt(c), true);
});

test('comparePaper matches legacy callable entries lacking paperReview without requiring identical boundary text', () => {
  const c = makeCandidate({ boundary: '新版自由文本边界描述' });
  const legacyCallable = {
    cause: '桥跨压缩行洪断面',
    effect: '桥头引路冲刷水毁',
    relation: '触发',
    polarity: '肯定',
    knowledgeClass: 'conditional_rule',
    status: '可调用',
    knowledgeStage: 'curated',
    conditions: [{ id: 'c0', logic: '且', zh: '主槽桥跨加滩地引路', text: '主槽桥跨加滩地引路' }],
    evidence: [{ quote: '不同论文中的另一句原话。' }],
  };
  assert.equal(comparePaper(c, legacyCallable), '合并证据');

  const diffCond = {
    ...legacyCallable,
    conditions: [{ id: 'c0', logic: '且', zh: '深桩基础全断面跨河桥', text: '深桩基础全断面跨河桥' }],
  };
  assert.equal(comparePaper(c, diffCond), '核对适用条件');
});

test('linkEvidence and dedupeAgainstCatalog tag semantically equivalent library matches as 疑似重复 while keeping them adoptable', async () => {
  const q1 = '当桥跨仅布置于主河槽并在滩地设置引路时，压缩断面抬高流速并导致桥头引路冲刷水毁。';
  const q2 = '前期土壤饱和叠加短历时强降雨时，产流系数激增并引发山洪快速起涨。';
  const c1 = makeCandidate({ id: 'dup-1', key: 'k1', quote: q1 });
  const c2 = makeCandidate({
    id: 'new-2',
    key: 'k2',
    title: '前期土壤饱和叠加短历时强降雨 → 山洪快速起涨',
    cause: '前期土壤饱和叠加短历时强降雨',
    effect: '山洪快速起涨',
    claim: '当前期降雨使土壤饱和且叠加短历时强降雨时，产流系数激增并引发山洪快速起涨。',
    quote: q2,
    conditions: [{ id: 'c0', kind: '适用条件', logic: '且', text: '前期降雨使土壤饱和', zh: '前期土壤饱和', evidence: makeAnchor(q2) }],
  });
  const run = await makeRun([c1, c2], `${q1} ${q2}`);
  const existing = [
    {
      id: 'lib-1',
      data: {
        title: '河道桥跨压缩断面 → 桥头路基冲毁',
        claim: '桥跨仅占主槽且滩地设引路压缩断面时，易引发桥头引路冲刷水毁。',
        relation: '触发',
        polarity: '肯定',
        knowledgeClass: 'conditional_rule',
        status: '可调用',
        knowledgeStage: 'ai_reviewed',
        conditions: [{ zh: '主槽桥跨加滩地引路' }],
      },
    },
    {
      id: 'lib-2',
      data: {
        title: '强降雨 → 地表径流增多',
        claim: '强降雨导致地表径流增加。',
        relation: '触发',
        polarity: '肯定',
        knowledgeClass: 'conditional_rule',
        status: '可调用',
        knowledgeStage: 'curated',
        conditions: [{ zh: '强降雨' }],
      },
    },
  ];

  linkEvidence(run, existing);
  const matched = await dedupeAgainstCatalog(run, existing, {
    apiKey: 'offline-test',
    model: 'mock',
    baseUrl: 'http://mock',
    fetchFn: async () => Response.json({
      choices: [{
        message: {
          content: JSON.stringify({
            duplicates: [
              { cand: 0, lib: 0, mode: '疑似重复' },
              { cand: 1, lib: 1, mode: '核对适用条件' },
            ],
          }),
        },
      }],
    }),
  });
  assert.equal(matched, 1);
  assert.equal(canAdopt(c1), true);
  assert.equal(c1.paperReview.related[0].action, '疑似重复');
  assert.equal(c1.paperReview.related[0].id, 'lib-1');
  assert.equal(canAdopt(c2), true);
  assert.equal(c2.paperReview.related[0].action, '核对适用条件');
});

test('critique demotes empty-condition mechanism and drops agronomy claims', async () => {
  const q1 = '在松散物源充足条件下，坡面崩塌导致泥石流启动。';
  const q2 = '暴雨导致作物根系缺氧进而减产。';
  const raw = await makeRun([
    makeCandidate({ id: 'r1', quote: q1, claim: q1, cause: '坡面崩塌', effect: '泥石流启动', conditions: [] }),
    makeCandidate({ id: 'r2', quote: q2, claim: q2, cause: '暴雨', effect: '作物根系缺氧减产', conditions: [] }),
  ], `${q1} ${q2}`);

  const reviewed = await critique(raw, {
    apiKey: 'offline-test',
    model: 'mock',
    baseUrl: 'http://mock',
    fetchFn: async (_, opts) => {
      const sys = JSON.parse(opts.body).messages[0].content;
      if (sys.includes('判等')) {
        return Response.json({ choices: [{ message: { content: JSON.stringify({ groups: [] }) } }] });
      }
      return Response.json({
        choices: [{
          message: {
            content: JSON.stringify({
              keep: [{
                refs: [1],
                route: '机制',
                cause: '坡面崩塌',
                effect: '泥石流启动',
                claim: '坡面崩塌导致泥石流启动。',
                english: 'Slope collapse triggers debris flow.',
                key: 'slope_collapse>debris_flow',
                relation: '触发',
                reason: '原文明确表述',
                boundary: '适用于松散物源充足山区',
                conditions: [],
              }],
            }),
          },
        }],
      });
    },
  });

  assert.equal(reviewed.candidates.length, 1);
  assert.equal(reviewed.candidates[0].paperReview.route, '待核');
  assert.equal(canAdopt(reviewed.candidates[0]), false);
});
