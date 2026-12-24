const NAMED_ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  mdash: '—',
  ndash: '–',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  middot: '·',
  times: '×',
  copy: '©',
  ensp: ' ',
  emsp: ' ',
  thinsp: ' ',
  ldquo2: '“',
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (whole, body: string) => {
    if (body.startsWith('#x') || body.startsWith('#X')) {
      const code = Number.parseInt(body.slice(2), 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    if (body.startsWith('#')) {
      const code = Number.parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? whole;
  });
}

function stripTagsToLines(html: string): string {
  const withBreaks = html
    .replace(/<\/?(?:p|div|section|article|main|aside|li|ul|ol|tr|td|th|h[1-6]|br|hr|blockquote|pre|figcaption|figure|dt|dd|table|thead|tbody)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  const decoded = decodeEntities(withBreaks);
  const lines: string[] = [];
  for (const rawLine of decoded.split(/\r?\n/)) {
    const line = rawLine.replace(/[ \t\f\v\u00a0]+/g, ' ').trim();
    if (!line) continue;
    if (lines[lines.length - 1] === line) continue;
    lines.push(line);
  }
  return lines.join('\n').trim();
}

export function extractHtmlText(raw: string): string {
  if (!raw) return '';
  // Prefer body content if present so <title>/meta tags don't duplicate scripts/head CSS.
  const bodyMatch = raw.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  const titleMatch = raw.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const titleText = titleMatch ? stripTagsToLines(titleMatch[1]).replace(/\s+/g, ' ') : '';
  const base = (bodyMatch ? bodyMatch[1] : raw)
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template|iframe|select)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  const withoutChrome = base.replace(/<(nav|header|footer|aside)\b[^>]*>[\s\S]*?<\/\1>/gi, '\n');
  const lean = stripTagsToLines(withoutChrome);
  const bodyText = lean.length >= 200 ? lean : stripTagsToLines(base);
  if (titleText && !bodyText.startsWith(titleText.slice(0, Math.min(12, titleText.length)))) {
    return `${titleText}\n${bodyText}`.trim();
  }
  return bodyText;
}

export function decodeTextBytes(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('gb18030').decode(bytes);
  }
}
