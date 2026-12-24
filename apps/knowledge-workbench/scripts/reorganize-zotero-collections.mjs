#!/usr/bin/env node
/**
 * Reorganize Zotero collections under 「极端洪涝项目」 into:
 *   - 事件集文献/
 *       ├── 郑州“7·20”特大暴雨洪涝
 *       ├── 海河“25·7”区域性大洪水（含密云“7·28”）
 *       ├── 海河“23·7”流域性特大洪水（拒马河过程）
 *       ├── 绕阳河下游—辽河汇流区2022年曙四联段溃口洪水
 *       ├── 葫芦岛市2024年“8·20”洪涝
 *       └── 其他洪涝事件
 *   - 跨事件通用资料文献
 *
 * Uses official Zotero Web API v3 ONLY (never touches zotero.sqlite).
 * Requires env: ZOTERO_USER_ID and write-enabled ZOTERO_API_KEY.
 * Dry-run by default; pass --yes to execute writes.
 */

const API = 'https://api.zotero.org';
const ROOT_PROJECT = '极端洪涝项目';
const EVENT_ROOT = '事件集文献';
const SHARED_ROOT = '跨事件通用资料文献';
const EVENT_SUBS = [
  '郑州“7·20”特大暴雨洪涝',
  '海河“25·7”区域性大洪水（含密云“7·28”）',
  '海河“23·7”流域性特大洪水（拒马河过程）',
  '绕阳河下游—辽河汇流区2022年曙四联段溃口洪水',
  '葫芦岛市2024年“8·20”洪涝',
  '其他洪涝事件',
];

const YES = process.argv.includes('--yes');
const USER_ID = (process.env.ZOTERO_USER_ID || '').trim();
const API_KEY = (process.env.ZOTERO_API_KEY || '').trim();

if (!USER_ID || !/^\d+$/.test(USER_ID) || !API_KEY) {
  console.error('请先设置环境变量 ZOTERO_USER_ID（如 12953302）与具备读写权限的 ZOTERO_API_KEY，然后再运行本脚本。');
  process.exit(2);
}

async function zcall(rel, {method = 'GET', body, version} = {}) {
  const headers = {'Zotero-API-Version': '3', 'Zotero-API-Key': API_KEY, Accept: 'application/json'};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (version !== undefined) headers['If-Unmodified-Since-Version'] = String(version);
  const resp = await fetch(`${API}/users/${USER_ID}${rel}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await resp.text();
  if (!resp.ok) throw new Error(`Zotero Web API ${method} ${rel} HTTP ${resp.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

async function getAll(rel) {
  const out = [];
  let start = 0;
  while (true) {
    const sep = rel.includes('?') ? '&' : '?';
    const batch = await zcall(`${rel}${sep}limit=100&start=${start}`);
    if (!Array.isArray(batch) || !batch.length) break;
    out.push(...batch);
    if (batch.length < 100) break;
    start += batch.length;
  }
  return out;
}

function classifyTitle(text) {
  if (/郑州|zhengzhou|henan deluge|7[·.]20|21[·.]7/i.test(text)) return '郑州“7·20”特大暴雨洪涝';
  if (/密云|25[·.]7|7[·.]28|miyun|2025 beijing flood|july 2025 rainstorm in beijing/i.test(text)) return '海河“25·7”区域性大洪水（含密云“7·28”）';
  if (/拒马河|23[·.]7|juma|zhuozhou|涿州|hantai gully|july 2023 extreme rainstorm|haihe river.{0,5}23/i.test(text)) return '海河“23·7”流域性特大洪水（拒马河过程）';
  if (/绕阳河|曙四联|raoyang|shusilian|盘锦/i.test(text)) return '绕阳河下游—辽河汇流区2022年曙四联段溃口洪水';
  if (/葫芦岛|8[·.]20|huludao|建昌|绥中/i.test(text)) return '葫芦岛市2024年“8·20”洪涝';
  if (/sikkim|guatemala|harvey|katrina|memorial day|tax day|bangkok|western european|meilong|dadu river|2012.*beijing/i.test(text)) return '其他洪涝事件';
  return null;
}

const cols = await getAll('/collections');
const findCol = (name, parent = false) => cols.find(c => c.data?.name === name && (c.data?.parentCollection || false) === parent);
const projectCol = findCol(ROOT_PROJECT, false);
const parentKey = projectCol ? projectCol.key : false;
console.log(`目标上级分类：${projectCol ? `${ROOT_PROJECT} (${projectCol.key})` : '我的文库根目录'}`);

async function ensureCol(name, parent) {
  const hit = findCol(name, parent);
  if (hit) {
    console.log(`  [已存在] ${name} (${hit.key})`);
    return hit.key;
  }
  if (!YES) {
    console.log(`  [计划创建] ${name} (parent=${parent || 'ROOT'})`);
    return `PLAN:${name}`;
  }
  const created = await zcall('/collections', {method: 'POST', body: [{name, parentCollection: parent || false}]});
  const key = created?.successful?.[0]?.key;
  if (!key) throw new Error(`创建分类失败：${name} -> ${JSON.stringify(created)}`);
  console.log(`  [已创建] ${name} (${key})`);
  return key;
}

const eventRootKey = await ensureCol(EVENT_ROOT, parentKey);
const sharedRootKey = await ensureCol(SHARED_ROOT, parentKey);
const subKeys = {};
for (const sub of EVENT_SUBS) subKeys[sub] = await ensureCol(sub, eventRootKey);

// Inspect existing project items under projectCol subtree
const subTreeKeys = new Set();
if (projectCol) {
  const addChildren = pk => {
    subTreeKeys.add(pk);
    for (const c of cols) if (c.data?.parentCollection === pk && !subTreeKeys.has(c.key)) addChildren(c.key);
  };
  addChildren(projectCol.key);
}

const topItems = await getAll('/items/top');
const candidates = topItems.filter(it =>
  it?.data?.itemType !== 'attachment' &&
  it?.data?.itemType !== 'note' &&
  ((it.data?.collections || []).some(k => subTreeKeys.has(k)) || classifyTitle(`${it.data?.title || ''} ${it.data?.abstractNote || ''}`))
);

let movedEvent = 0, movedShared = 0, unchanged = 0;
for (const it of candidates) {
  const d = it.data || {};
  const text = `${d.title || ''} ${d.abstractNote || ''}`;
  const matchedEvent = classifyTitle(text);
  const targetKey = matchedEvent ? subKeys[matchedEvent] : sharedRootKey;
  const curCols = Array.isArray(d.collections) ? d.collections : [];
  if (curCols.includes(targetKey)) {
    unchanged++;
    continue;
  }
  if (matchedEvent) movedEvent++; else movedShared++;
  if (!YES) {
    console.log(`  [计划归类] ${it.key} -> ${matchedEvent ? `${EVENT_ROOT}/${matchedEvent}` : SHARED_ROOT} | ${String(d.title || '').slice(0, 60)}`);
  } else {
    d.collections = [...new Set([...curCols, targetKey])];
    await zcall(`/items/${it.key}`, {method: 'PUT', body: d, version: it.version});
    console.log(`  [已归类] ${it.key} -> ${matchedEvent ? `${EVENT_ROOT}/${matchedEvent}` : SHARED_ROOT}`);
  }
}

console.log(`汇总：待归入「${EVENT_ROOT}」=${movedEvent}，待归入「${SHARED_ROOT}」=${movedShared}，已在目标分类=${unchanged}，模式=${YES ? '已写入执行' : '预演（加 --yes 执行）'}`);
