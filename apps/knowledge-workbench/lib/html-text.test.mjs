import assert from 'node:assert/strict';
import { extractHtmlText, decodeTextBytes } from './html-text.ts';
import { preferReadableFiles } from './evidence.ts';

const sample = `<!doctype html><html><head><title>密云“25·7”暴雨通报</title><style>body{color:red}</style></head>
<body>
<nav>首页 要闻 机构</nav>
<article>
<h1>密云区强降雨复盘</h1>
<p>受持续强降雨影响，潮白河流域水位快速上涨&nbsp;多条山区道路发生水毁中断。</p>
<p>抢险队伍&ldquo;先通后畅&rdquo;，累计转移安置群众 1.2 万人&#xff0c;恢复供电&#x2014;通信。</p>
<p>太师屯镇葡萄园村受山洪顶托影响严重，部分路段积水超过 1 米，当地紧急调派冲锋舟和无人机空投救援物资，保障养老中心与周边群众的基本生活需求并加快清淤消杀恢复重建工作。经多部门联合排查，目前主要道路断点已陆续抢通，供电、通信和供水设施同步完成临时保供与永久性修复论证，周边山区同步开展次生滑坡和河道阻水隐患滚动排查，防止降雨回波造成二次致灾。</p>
</article>
<script>window.__secret = "SHOULD_NOT_APPEAR";</script>
<footer>版权所有 京ICP备123456号</footer>
</body></html>`;

const text = extractHtmlText(sample);
assert.ok(text.includes('密云“25·7”暴雨通报'), 'preserves title');
assert.ok(text.includes('潮白河流域水位快速上涨 多条山区道路发生水毁中断。'), 'decodes nbsp and preserves paragraph');
assert.ok(text.includes('“先通后畅”'), 'decodes named quotes');
assert.ok(text.includes('，恢复供电—通信。'), 'decodes numeric decimal & hex entities');
assert.ok(!text.includes('SHOULD_NOT_APPEAR'), 'strips script tags');
assert.ok(!text.includes('color:red'), 'strips style tags');
assert.ok(!text.includes('首页 要闻 机构'), 'strips nav chrome when main content is ample');
assert.ok(!text.includes('京ICP备'), 'strips footer chrome');

// Fallback keeps header when removing chrome leaves < 200 chars.
const shortHeader = `<html><body><header><p>密云“25·7”汛情简报：暴雨导致 2 条道路中断。</p></header></body></html>`;
assert.ok(extractHtmlText(shortHeader).includes('暴雨导致 2 条道路中断'));

// UTF-8 decode works.
const utf8 = new TextEncoder().encode('海河“25·7”区域性大洪水').buffer;
assert.equal(decodeTextBytes(utf8), '海河“25·7”区域性大洪水');

// preferReadableFiles keeps .html and .htm alongside .pdf without collapsing different extensions.
const picked = preferReadableFiles([
  { rootId: 'flood-workbench', rootName: '识链工作台', path: 'a.html', name: 'a.html', size: 1000, lastModified: 1 },
  { rootId: 'flood-workbench', rootName: '识链工作台', path: 'b.htm', name: 'b.htm', size: 900, lastModified: 1 },
  { rootId: 'zotero-storage', rootName: 'Zotero storage', path: 'KEY12345/c.pdf', name: 'c.pdf', size: 2000, lastModified: 1 },
], { zotero: true, workbench: true });
assert.equal(picked.length, 3);

console.log('html-text tests passed');
