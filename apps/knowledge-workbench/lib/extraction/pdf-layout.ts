/**
 * Geometric PDF text-layer reconstruction inspired by iHeadWater/mylibrary.
 * Handles two-column academic layouts, word-gap space restoration, repeated
 * running headers/footers, and scanned-page text-coverage diagnostics.
 */

export type PdfSpan = {
 str: string;
 x0: number;
 yTop: number;
 x1: number;
 yBottom: number;
 fontSize: number;
 hasEOL?: boolean;
};

export type VisualLine = {
 text: string;
 x0: number;
 yTop: number;
 x1: number;
 yBottom: number;
 fontSize: number;
};

export const MIN_READABLE_CHARS = 40;
const SPACE_GAP_FACTOR = 0.25;
const SPACE_GAP_MIN = 2.0;
const MIN_GUTTER_WIDTH = 4.0;
const MIN_COLUMN_SHARE = 0.72;
const MAX_CROSSING_SHARE = 0.15;
const MARGIN_BAND = 0.10;
const REPEAT_PAGE_SHARE = 0.40;

const CJK_RE = /[\u2e80-\u9fff]/;
const DOWNLOAD_STAMP_RE = /(?:downloaded from|http:\/\/|https:\/\/|doi:\s*10\.|copyright\s*©|all rights reserved|accepted manuscript|preprint submitted to)/i;

function isCjk(ch: string){
 return CJK_RE.test(ch);
}

function joinLineSpans(spans: PdfSpan[]): string{
 const sorted = [...spans].sort((a, b) => a.x0 - b.x0);
 const parts: string[] = [];
 let prevX1: number | null = null;
 let prevSize = 0;

 for(const span of sorted){
  const text = span.str.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, " ");
  if(!text) continue;
  if(!text.trim()){
   if(parts.length && !parts[parts.length - 1].endsWith(" ")) parts.push(" ");
   prevX1 = span.x1;
   prevSize = span.fontSize || prevSize;
   continue;
  }
  if(parts.length && prevX1 !== null){
   const lastPart = parts[parts.length - 1];
   const prevCh = lastPart.slice(-1);
   const nextCh = text.trimStart().slice(0, 1);
   if(!lastPart.endsWith(" ") && !(isCjk(prevCh) && isCjk(nextCh))){
    const gap = span.x0 - prevX1;
    const threshold = Math.max(SPACE_GAP_MIN, SPACE_GAP_FACTOR * (span.fontSize || prevSize || 10));
    if(gap > threshold) parts.push(" ");
   }
  }
  parts.push(text);
  prevX1 = span.x1;
  prevSize = span.fontSize || prevSize;
 }
 return parts.join("").replace(/\s+/g, " ").trim();
}

export function buildVisualLines(spans: PdfSpan[]): VisualLine[]{
 // PDF.js emits synthetic spaces spanning the gutter. A space must never
 // bridge two columns. Within a line, joinLineSpans recovers word gaps.
 const usable = spans.filter(s=>s.str.trim() || (s.x1>s.x0 && s.x1-s.x0 < s.fontSize*.65));
 if(!usable.length) return [];
 const sorted = [...usable].sort((a, b) => a.yTop - b.yTop || a.x0 - b.x0);
 const rows: PdfSpan[][] = [];

 for(const span of sorted){
  const current = rows[rows.length - 1];
  if(!current){
   rows.push([span]);
   continue;
  }
  const refY = current.reduce((acc, s) => acc + s.yTop, 0) / current.length;
  const refH = Math.max(6, current[0].fontSize || 10);
  if(Math.abs(span.yTop - refY) <= refH * 0.45){
   current.push(span);
  }else{
   rows.push([span]);
  }
 }

 // If two columns share exact y coordinates, split row at wide horizontal gap before forming lines
 const lines: VisualLine[] = [];
 for(const row of rows){
  const byX = [...row].sort((a, b) => a.x0 - b.x0);
  const segments: PdfSpan[][] = [[byX[0]]];
  for(let i = 1; i < byX.length; i++){
   const prev = byX[i - 1];
   const cur = byX[i];
   const avgSize = Math.max(6, prev.fontSize || cur.fontSize || 10);
   if(cur.x0 - prev.x1 > avgSize * 0.88){
    segments.push([cur]);
   }else{
    segments[segments.length - 1].push(cur);
   }
  }
  for(const seg of segments){
   const text = joinLineSpans(seg);
   if(!text) continue;
   lines.push({
    text,
    x0: Math.min(...seg.map((s) => s.x0)),
    yTop: Math.min(...seg.map((s) => s.yTop)),
    x1: Math.max(...seg.map((s) => s.x1)),
    yBottom: Math.max(...seg.map((s) => s.yBottom)),
    fontSize: seg.reduce((m, s) => Math.max(m, s.fontSize || 10), 0),
   });
  }
 }
 return lines;
}

export function detectTwoColumnGutter(lines: VisualLine[], pageWidth: number): number | null{
 if(pageWidth <= 0 || lines.length < 8) return null;
 // Vote by paired long body lines, not by the number of short figure labels.
 // A common band of whitespace must persist over multiple baselines.
 const body=lines.filter(l=>l.x1-l.x0>pageWidth*.21 && l.text.length>=10);
 let bestBand=0, split=0;
 for(let x=pageWidth*.39;x<pageWidth*.61;x+=1){
  const left=body.filter(l=>l.x1<=x-2 && l.x1>x-pageWidth*.12);
  const right=body.filter(l=>l.x0>=x+2 && l.x0<x+pageWidth*.12);
  if(Math.min(left.length,right.length)<4)continue;
  const crossings=body.filter(l=>l.x0<x && l.x1>x).length;
  const overlap=Math.min(...[left,right].map(col=>Math.max(...col.map(l=>l.yBottom))))-
    Math.max(...[left,right].map(col=>Math.min(...col.map(l=>l.yTop))));
  const score=Math.min(left.length,right.length)-crossings*.45-Math.abs(x-pageWidth*.5)/pageWidth;
  if(overlap>pageWidth*.09 && score>bestBand && score>=3){bestBand=score;split=x}
 }
 if(split)return split;
 // Do not round the right column's start upward or the left column's end
 // downward: that can exclude every body line when comparing to raw coordinates.
 const sortedLefts = [...new Set(lines.map((l) => Math.floor(l.x0)))].sort((a, b) => a - b);
 const sortedRights = [...new Set(lines.map((l) => Math.ceil(l.x1)))].sort((a, b) => a - b);
 const candidates: {gutter: number; start: number; end: number}[] = [];

 for(const end of sortedLefts){
  if(end < pageWidth * 0.25 || end > pageWidth * 0.78) continue;
  const startCandidates = sortedRights.filter((r) => r <= end - MIN_GUTTER_WIDTH);
  if(!startCandidates.length) continue;
  const start = startCandidates[startCandidates.length - 1];
  const gutter = (start + end) / 2;
  if(gutter < pageWidth * 0.25 || gutter > pageWidth * 0.75) continue;
  candidates.push({gutter, start, end});
 }

 const required = lines.length * MIN_COLUMN_SHARE;
 let best: {gutter: number; score: number} | null = null;

 for(const c of candidates){
  const left = lines.filter((l) => l.x1 <= c.start);
  const right = lines.filter((l) => l.x0 >= c.end);
  if(left.length < 4 || right.length < 4) continue;
  if(left.length + right.length < required) continue;

  const leftTop = Math.min(...left.map((l) => l.yTop));
  const leftBottom = Math.max(...left.map((l) => l.yBottom));
  const rightTop = Math.min(...right.map((l) => l.yTop));
  const rightBottom = Math.max(...right.map((l) => l.yBottom));
  const coreTop = Math.max(leftTop, rightTop);
  const coreBottom = Math.min(leftBottom, rightBottom);
  const coreHeight = coreBottom - coreTop;
  if(coreHeight <= 0) continue;

  const straddling = lines.filter((l) => !(l.x1 <= c.start || l.x0 >= c.end));
  const crossedHeight = straddling
   .filter((l) => l.yBottom > coreTop && l.yTop < coreBottom)
   .reduce((acc, l) => acc + Math.max(0, Math.min(l.yBottom, coreBottom) - Math.max(l.yTop, coreTop)), 0);
  if(crossedHeight > coreHeight * MAX_CROSSING_SHARE) continue;

  const score = left.length + right.length;
  if(!best || score > best.score) best = {gutter: c.gutter, score};
 }
 return best ? best.gutter : null;
}

export function orderLines(lines: VisualLine[], pageWidth: number): VisualLine[]{
 const gutter = detectTwoColumnGutter(lines, pageWidth);
 if(gutter === null){
  return [...lines].sort((a, b) => a.yTop - b.yTop || a.x0 - b.x0);
 }
 const left: VisualLine[] = [];
 const right: VisualLine[] = [];
 const full: VisualLine[] = [];
 for(const l of lines){
  if(l.x1 <= gutter + 2) left.push(l);
  else if(l.x0 >= gutter - 2) right.push(l);
  else full.push(l);
 }
 const colTop = Math.min(...left.map((l) => l.yTop), ...right.map((l) => l.yTop));
 const colBottom = Math.max(...left.map((l) => l.yBottom), ...right.map((l) => l.yBottom));
 const topSpan = full.filter((l) => l.yBottom <= colTop + 4).sort((a, b) => a.yTop - b.yTop || a.x0 - b.x0);
 const bottomSpan = full.filter((l) => l.yTop >= colBottom - 4).sort((a, b) => a.yTop - b.yTop || a.x0 - b.x0);
 const midSpan = full.filter((l) => l.yBottom > colTop + 4 && l.yTop < colBottom - 4);
 const leftOrdered = [...left, ...midSpan.filter((l) => l.x0 < gutter)].sort((a, b) => a.yTop - b.yTop || a.x0 - b.x0);
 const rightOrdered = [...right, ...midSpan.filter((l) => l.x0 >= gutter)].sort((a, b) => a.yTop - b.yTop || a.x0 - b.x0);
 return [...topSpan, ...leftOrdered, ...rightOrdered, ...bottomSpan];
}

function normalizeMargin(text: string): string{
 return text.replace(/\d+/g, "#").replace(/\s+/g, " ").trim().toLowerCase();
}

export function extractStructuredPdfPages(
 rawPages: {pageWidth: number; pageHeight: number; spans: PdfSpan[]}[],
): {pages: {text: string; readableChars: number}[]; lowTextPages: number[]; coverage: number; twoColumnPages: number}{
 const pageLines = rawPages.map((p) => ({
  pageHeight: p.pageHeight || 800,
  pageWidth: p.pageWidth || 600,
  lines: buildVisualLines(p.spans),
 }));

 const marginCounts = new Map<string, number>();
 if(pageLines.length >= 3){
  for(const p of pageLines){
   const seen = new Set<string>();
   for(const l of p.lines){
    if(l.yTop <= p.pageHeight * MARGIN_BAND || l.yBottom >= p.pageHeight * (1 - MARGIN_BAND)){
     const norm = normalizeMargin(l.text);
     if(norm && norm.length <= 120) seen.add(norm);
    }
   }
   for(const k of seen) marginCounts.set(k, (marginCounts.get(k) || 0) + 1);
  }
 }
 const minRepeats = Math.max(3, Math.ceil(pageLines.length * REPEAT_PAGE_SHARE));
 const repeatedMargins = new Set([...marginCounts.entries()].filter(([, n]) => n >= minRepeats).map(([k]) => k));

 let twoColumnPages = 0;
 const lowTextPages: number[] = [];
 const pages = pageLines.map((p, idx) => {
  const filtered = p.lines.filter((l) => {
   const inMargin = l.yTop <= p.pageHeight * MARGIN_BAND || l.yBottom >= p.pageHeight * (1 - MARGIN_BAND);
   if(inMargin && repeatedMargins.has(normalizeMargin(l.text))) return false;
   if(inMargin && DOWNLOAD_STAMP_RE.test(l.text) && l.text.length < 180) return false;
   return true;
  });
  if(detectTwoColumnGutter(filtered, p.pageWidth) !== null) twoColumnPages++;
  const ordered = orderLines(filtered, p.pageWidth);
  const text = ordered.map((l) => l.text).join("\n");
  const readableChars = text.replace(/\s+/g, "").length;
  if(readableChars < MIN_READABLE_CHARS) lowTextPages.push(idx + 1);
  return {text, readableChars};
 });

 const readablePageCount = pages.length - lowTextPages.length;
 const coverage = pages.length ? readablePageCount / pages.length : 0;
 return {pages, lowTextPages, coverage, twoColumnPages};
}
