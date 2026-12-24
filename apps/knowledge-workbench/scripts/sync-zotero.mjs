#!/usr/bin/env node
/**
 * Read local Zotero Desktop API (read-only http://127.0.0.1:23119/api)
 * and export a JSON payload of items inside 「事件集文献」 and 「跨事件通用资料文献」
 * ready to upload in the workbench UI or POST to /api/zotero.
 */
import fs from 'node:fs';
import path from 'node:path';

const BASE = (process.env.ZOTERO_LOCAL_API || 'http://127.0.0.1:23119/api').replace(/\/+$/, '');
const EVENT_COL = '事件集文献';
const SHARED_COL = '跨事件通用资料文献';
const outFile = process.argv[2] || path.resolve('zotero-sync-payload.json');

async function getAll(rel) {
  const out = [];
  let start = 0;
  while (true) {
    const sep = rel.includes('?') ? '&' : '?';
    const r = await fetch(`${BASE}${rel}${sep}limit=100&start=${start}`);
    if (!r.ok) throw new Error(`Zotero Local API HTTP ${r.status} for ${rel}`);
    const batch = await r.json();
    if (!Array.isArray(batch) || !batch.length) break;
    out.push(...batch);
    if (batch.length < 100) break;
    start += batch.length;
  }
  return out;
}

const cols = await getAll('/users/0/collections');
const colMap = new Map(cols.map(c => [c.key, c]));
const pathOf = key => {
  const p = [], seen = new Set();
  let cur = colMap.get(key);
  while (cur && !seen.has(cur.key)) {
    seen.add(cur.key);
    p.unshift(String(cur.data?.name || ''));
    cur = cur.data?.parentCollection ? colMap.get(cur.data.parentCollection) : null;
  }
  return p;
};

const targetCols = cols.filter(c => {
  const p = pathOf(c.key);
  return p.includes(EVENT_COL) || p.includes(SHARED_COL);
});

if (!targetCols.length) {
  console.log(`未在本地 Zotero 找到「${EVENT_COL}」或「${SHARED_COL}」文件夹。请先运行 reorganize-zotero-collections.mjs 或在 Zotero 中建立分类文件夹。`);
  process.exit(0);
}

const itemMap = new Map();
for (const c of targetCols) {
  const items = await getAll(`/users/0/collections/${c.key}/items/top`);
  for (const it of items) {
    if (it?.data?.itemType === 'attachment' || it?.data?.itemType === 'note') continue;
    itemMap.set(it.key, it);
  }
}

const payloadItems = [];
for (const it of itemMap.values()) {
  const d = it.data || {};
  const children = await getAll(`/users/0/items/${it.key}/children`);
  const attachments = children
    .filter(ch => ch?.data?.itemType === 'attachment' && ch?.data?.filename)
    .map(ch => ({key: ch.key, filename: ch.data.filename, contentType: ch.data.contentType || ''}));
  const authors = (Array.isArray(d.creators) ? d.creators : [])
    .map(c => c.name || [c.lastName, c.firstName].filter(Boolean).join(' '))
    .filter(Boolean)
    .join(', ');
  payloadItems.push({
    zoteroKey: it.key,
    title: String(d.title || ''),
    itemType: String(d.itemType || 'journalArticle'),
    authors,
    year: String(d.date || '').match(/\d{4}/)?.[0] || '',
    url: String(d.url || ''),
    doi: String(d.DOI || ''),
    abstract: String(d.abstractNote || ''),
    tags: (Array.isArray(d.tags) ? d.tags : []).map(t => String(t?.tag || '')).filter(Boolean),
    collectionPaths: (Array.isArray(d.collections) ? d.collections : []).map(pathOf).filter(p => p.length),
    attachments,
  });
}

const payload = {
  action: 'sync-payload',
  generatedAt: new Date().toISOString(),
  eventCollection: EVENT_COL,
  sharedCollection: SHARED_COL,
  items: payloadItems,
};
fs.writeFileSync(outFile, JSON.stringify(payload, null, 2), 'utf8');
console.log(`已导出 ${payloadItems.length} 条分类文献至 ${outFile}（覆盖 ${targetCols.length} 个 Zotero 文件夹）。`);
