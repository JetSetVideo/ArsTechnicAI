// R14 lane CORE — Style DNA compiler (CB-02, BUG-2/3/4). Style DNA's params → ONE positive sentence + a separate
// negatives list. Compiled LIVE from the card's params by every consumer (decision, CONTRACT §4): nobody has to Run
// Style DNA, and an edited keyword changes the very next request. Numbers are words only when they differ from
// neutral; "Always avoid" NEVER enters the positive sentence. Pure; no catalog import (cycle).
import type { PipelineEdge, PipelineNode } from '@/types/pipeline';

export const STYLE_DNA_TYPE = 'style-dna';
export const STYLE_REFS_PORT = 'refs';

export interface CompiledStyle {
  /** "Style: watercolor, soft pastel, storybook ink lines, heavy film grain." ('' when nothing is set). */
  positive: string;
  /** "photo", "harsh shadows" — the negative channel (request `negative`), never positive text. */
  negatives: string[];
  /** Stable key of what is sent (freshness / version matching). */
  key: string;
}

const FILM_STOCKS: Record<string, string> = {
  'kodak-portra': 'Kodak Portra 400 film look', 'fuji-velvia': 'Fuji Velvia 50 film look', 'kodak-2383': 'Kodak 2383 print film look',
  'ilford-hp5': 'Ilford HP5 black-and-white film look', polaroid: 'Polaroid look', vhs: 'VHS look', '16mm': '16mm film grain look',
  imax: 'IMAX 70mm look',
};

const words = (id: string) => id.replace(/[-_]+/g, ' ').trim();

/** `tags` param (array or comma/newline text) → clean unique list. */
export function tagList(v: unknown): string[] {
  const raw = Array.isArray(v) ? v.map((x) => String(x ?? '')) : typeof v === 'string' ? v.split(/[,\n;]/) : [];
  const out: string[] = [];
  for (const t of raw) {
    const s = t.replace(/\s+/g, ' ').trim().replace(/\.$/, '');
    if (s && !out.some((o) => o.toLowerCase() === s.toLowerCase())) out.push(s);
  }
  return out;
}

const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/** Style DNA params → positive sentence + negatives. */
export function compileStyle(params: Record<string, unknown> | undefined): CompiledStyle {
  const p = params ?? {};
  const parts: string[] = [];
  const art = typeof p.artStyle === 'string' && p.artStyle.trim() ? words(p.artStyle) : '';
  if (art) parts.push(art);
  const stock = typeof p.filmStock === 'string' ? FILM_STOCKS[p.filmStock] : undefined;
  if (stock) parts.push(stock);
  parts.push(...tagList(p.keywords));
  const grain = num(p.grain, 0.2);
  if (grain >= 0.5) parts.push('heavy film grain'); else if (grain <= 0.05) parts.push('clean, grain-free');
  const contrast = num(p.contrast, 0.5);
  if (contrast >= 0.7) parts.push('high contrast'); else if (contrast <= 0.3) parts.push('low contrast');
  const sat = num(p.saturation, 0.5);
  if (sat >= 0.7) parts.push('rich saturated colour'); else if (sat <= 0.15) parts.push('desaturated, near monochrome'); else if (sat <= 0.3) parts.push('muted colour');
  const seen = new Set<string>();
  const uniq = parts.filter((x) => { const k = x.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
  const positive = uniq.length ? `Style: ${uniq.join(', ')}.` : '';
  const negatives = tagList(p.avoid);
  return { positive, negatives, key: JSON.stringify([positive, negatives]) };
}

/** A Style DNA card's compiled style (live from params; empty for other types). */
export function styleFromNode(node: Pick<PipelineNode, 'type' | 'params'> | undefined): CompiledStyle {
  if (!node || node.type !== STYLE_DNA_TYPE) return { positive: '', negatives: [], key: '[]' };
  return compileStyle(node.params);
}

/**
 * Pictures wired into a Style DNA's `refs` input (front version of each source; an Import gives every picture).
 * Read from the graph, so they reach consumers without a Style DNA run (BUG-6).
 */
export function styleRefsOf(styleId: string, nodes: PipelineNode[], edges: PipelineEdge[]): { url: string; nodeId: string; variantId: string; title: string }[] {
  const out: { url: string; nodeId: string; variantId: string; title: string }[] = [];
  for (const e of edges) {
    if (e.to !== styleId || e.toPort !== STYLE_REFS_PORT) continue;
    const src = nodes.find((n) => n.id === e.from);
    if (!src) continue;
    const all = src.type === 'import' || src.outputAll;
    const versions = all ? src.variants : [src.variants.find((v) => v.id === src.activeVariantId) ?? src.variants[0]].filter(Boolean);
    for (const v of versions) if (v?.image && !out.some((o) => o.url === v.image)) out.push({ url: v.image, nodeId: src.id, variantId: v.id, title: src.title });
  }
  return out;
}

/** Join negatives into the request's negative channel: "photo, harsh shadows" ('' when none). */
export const negativeText = (negatives: readonly string[]) => tagList([...negatives]).join(', ');
