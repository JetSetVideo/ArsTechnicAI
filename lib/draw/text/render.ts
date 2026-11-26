/**
 * Text layer renderer (lane `typesetter`) — the `TextRenderer` every module receives.
 * Draws the layer's own pixels only: visibility, opacity and blend are applied by the compositor.
 *
 * Paint order: balloon (fill, stroke; whisper dashed) → background box → shadow → glow (neon:
 * several shadowBlur passes) → outline stroke (under the fill, lineJoin round) → fill → underline /
 * strike-through. Shadow blur/offset are scaled by the context transform (canvas shadows ignore it).
 */
import type { Rect, TextLayer, TextStyle } from '../types';
import type { TextRenderer } from '../doc/composite';
import { fontShorthand } from './fonts';
import { graphemes, layoutText, type LaidLine } from './layout';
import { balloonGeometry, type BalloonGeometry } from './balloon';

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface FontMetricsLite { ascent: number; descent: number; xHeight: number }

export interface PlacedLine extends LaidLine {
  /** Absolute document coordinates of the line start and its alphabetic baseline. */
  absX: number;
  baseline: number;
}

export interface TextGeometry {
  lines: PlacedLine[];
  lineHeight: number;
  /** Tight box of the laid-out text block (document px). */
  block: Rect;
  background: Rect | null;
  balloon: BalloonGeometry | null;
  /** Everything drawn except glow/shadow spill: block ∪ background ∪ balloon, + outline widths. */
  bounds: Rect;
  metrics: FontMetricsLite;
}

function union(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}
const inflate = (r: Rect, d: number): Rect => ({ x: r.x - d, y: r.y - d, w: r.w + 2 * d, h: r.h + 2 * d });

/** Pure geometry from a measure function + font metrics (exported for hit-testing / carets). */
export function computeTextGeometry(layer: TextLayer, measure: (s: string) => number, metrics: FontMetricsLite): TextGeometry {
  const style = layer.style;
  const laid = layoutText(layer.text ?? '', style, layer.box.w, measure, layer.lang || 'en');
  const lineH = (style.lineHeight || 1.2) * style.size;
  const half = (lineH - (metrics.ascent + metrics.descent)) / 2;
  const lines: PlacedLine[] = laid.lines.map((l) => ({
    ...l,
    absX: layer.box.x + l.x,
    baseline: layer.box.y + l.y + half + metrics.ascent,
  }));
  let x0 = Infinity, x1 = -Infinity;
  for (const l of lines) {
    if (!l.text && lines.length > 1) continue;
    x0 = Math.min(x0, l.absX); x1 = Math.max(x1, l.absX + l.width);
  }
  if (!Number.isFinite(x0) || x1 - x0 < 1) {
    const minW = style.size * 0.5;
    const cx = style.align === 'center' ? layer.box.x + layer.box.w / 2 : style.align === 'right' ? layer.box.x + layer.box.w - minW / 2 : layer.box.x + minW / 2;
    x0 = cx - minW / 2; x1 = cx + minW / 2;
  }
  const block: Rect = { x: x0, y: layer.box.y, w: x1 - x0, h: Math.max(lineH, laid.height) };
  const background = style.background ? inflate(block, Math.max(0, style.background.padding)) : null;
  const balloon = layer.balloon && layer.balloon.shape !== 'none' ? balloonGeometry(block, layer.balloon) : null;
  let bounds = style.stroke ? inflate(block, Math.max(0, style.stroke.width)) : { ...block };
  if (background) bounds = union(bounds, background);
  if (balloon?.bounds) bounds = union(bounds, inflate(balloon.bounds, (layer.balloon?.strokeWidth ?? 0) / 2));
  return { lines, lineHeight: lineH, block, background, balloon, bounds, metrics };
}

function readMetrics(ctx: Ctx, style: TextStyle): FontMetricsLite {
  const m = ctx.measureText('ÉÇgjpqŒ|');
  const asc = m.fontBoundingBoxAscent ?? m.actualBoundingBoxAscent;
  const desc = m.fontBoundingBoxDescent ?? m.actualBoundingBoxDescent;
  const x = ctx.measureText('x').actualBoundingBoxAscent;
  return {
    ascent: Number.isFinite(asc) && asc > 0 ? asc : style.size * 0.8,
    descent: Number.isFinite(desc) && desc >= 0 ? desc : style.size * 0.2,
    xHeight: Number.isFinite(x) && x > 0 ? x : style.size * 0.5,
  };
}

function setupFont(ctx: Ctx, style: TextStyle, lang: string): void {
  ctx.font = fontShorthand(style);
  const c = ctx as Ctx & { letterSpacing?: string; fontKerning?: string; fontVariantCaps?: string; lang?: string };
  if ('letterSpacing' in c) c.letterSpacing = '0px';            // tracking is applied per grapheme below
  if ('fontKerning' in c) c.fontKerning = 'normal';
  if ('fontVariantCaps' in c) c.fontVariantCaps = style.transform === 'small-caps' ? 'small-caps' : 'normal';
  if ('lang' in c && lang) { try { c.lang = lang; } catch { /* older engines */ } }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.direction = 'ltr';
}

function roundRectPath(ctx: Ctx, r: Rect, radius: number): void {
  const rad = Math.max(0, Math.min(radius, r.w / 2, r.h / 2));
  ctx.beginPath();
  ctx.moveTo(r.x + rad, r.y);
  ctx.arcTo(r.x + r.w, r.y, r.x + r.w, r.y + r.h, rad);
  ctx.arcTo(r.x + r.w, r.y + r.h, r.x, r.y + r.h, rad);
  ctx.arcTo(r.x, r.y + r.h, r.x, r.y, rad);
  ctx.arcTo(r.x, r.y, r.x + r.w, r.y, rad);
  ctx.closePath();
}

/** Device-pixel scale of the current transform (canvas shadows are not transformed). */
function transformScale(ctx: Ctx): number {
  try {
    const t = ctx.getTransform();
    const s = Math.sqrt(Math.abs(t.a * t.d - t.b * t.c));
    return Number.isFinite(s) && s > 0 ? s : 1;
  } catch { return 1; }
}

function makeMeasure(ctx: Ctx): (s: string) => number {
  const cache = new Map<string, number>();
  return (s: string) => {
    let w = cache.get(s);
    if (w === undefined) { w = ctx.measureText(s).width; cache.set(s, w); }
    return w;
  };
}

type Op = 'fill' | 'stroke';

function drawLines(ctx: Ctx, g: TextGeometry, style: TextStyle, measure: (s: string) => number, op: Op): void {
  const ls = (style.letterSpacing || 0) * style.size;
  for (const line of g.lines) {
    if (!line.text) continue;
    const ws = line.wordSpacing ?? 0;
    if (!ls && !ws) {
      // whole run: keeps shaping (Arabic, Devanagari), ligatures and kerning
      if (op === 'fill') ctx.fillText(line.text, line.absX, line.baseline);
      else ctx.strokeText(line.text, line.absX, line.baseline);
      continue;
    }
    let prefix = '';
    let spaces = 0;
    const gs = graphemes(line.text);
    gs.forEach((ch, i) => {
      const x = line.absX + measure(prefix) + i * ls + spaces * ws;   // prefix measure keeps kerning
      if (ch.trim()) {
        if (op === 'fill') ctx.fillText(ch, x, line.baseline);
        else ctx.strokeText(ch, x, line.baseline);
      }
      prefix += ch;
      if (ch === ' ') spaces++;
    });
  }
  // underline / strike-through, positioned from the font metrics
  if (style.underline || style.strike) {
    const th = Math.max(1, style.size / 16);
    for (const line of g.lines) {
      if (!line.text) continue;
      const ys: number[] = [];
      if (style.underline) ys.push(line.baseline + Math.max(th, g.metrics.descent * 0.4));
      if (style.strike) ys.push(line.baseline - g.metrics.xHeight / 2 - th / 2);
      for (const y of ys) {
        if (op === 'fill') ctx.fillRect(line.absX, y, line.width, th);
        else ctx.strokeRect(line.absX, y, line.width, th);
      }
    }
  }
}

function clearShadow(ctx: Ctx): void {
  ctx.shadowColor = 'rgba(0,0,0,0)';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
}

export const renderTextLayer: TextRenderer = (ctx, layer) => {
  if (!layer || layer.kind !== 'text') return;
  const style = layer.style;
  ctx.save();
  try {
    setupFont(ctx, style, layer.lang);
    const measure = makeMeasure(ctx);
    const g = computeTextGeometry(layer, measure, readMetrics(ctx, style));
    const k = transformScale(ctx);
    clearShadow(ctx);

    // 1. balloon
    const b = layer.balloon;
    if (b && g.balloon?.d && typeof Path2D !== 'undefined') {
      const p = new Path2D(g.balloon.d);
      if (b.fill && b.fill !== 'transparent') { ctx.fillStyle = b.fill; ctx.fill(p); }
      if (b.strokeWidth > 0 && b.stroke) {
        ctx.strokeStyle = b.stroke;
        ctx.lineWidth = b.strokeWidth;
        ctx.lineJoin = b.shape === 'shout' ? 'miter' : 'round';
        ctx.miterLimit = 6;
        ctx.lineCap = 'round';
        ctx.setLineDash(b.shape === 'whisper' ? [b.strokeWidth * 3, b.strokeWidth * 2.5] : []);
        ctx.stroke(p);
        ctx.setLineDash([]);
      }
    }

    // 2. background box
    if (style.background && g.background) {
      ctx.fillStyle = style.background.color;
      roundRectPath(ctx, g.background, style.background.radius);
      ctx.fill();
    }

    const outline = style.stroke && style.stroke.width > 0 ? style.stroke : null;
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    ctx.lineCap = 'round';

    // 3. drop shadow (cast by the outline when there is one, else by the fill)
    if (style.shadow) {
      ctx.shadowColor = style.shadow.color;
      ctx.shadowBlur = Math.max(0, style.shadow.blur) * k;
      ctx.shadowOffsetX = style.shadow.dx * k;
      ctx.shadowOffsetY = style.shadow.dy * k;
      if (outline) {
        ctx.strokeStyle = outline.color; ctx.lineWidth = outline.width * 2;
        drawLines(ctx, g, style, measure, 'stroke');
      }
      ctx.fillStyle = outline ? outline.color : style.color;
      drawLines(ctx, g, style, measure, 'fill');
      clearShadow(ctx);
    }

    // 4. neon glow: stacked blurs, widest first, then a tight core
    if (style.glow && style.glow.blur > 0) {
      ctx.fillStyle = style.glow.color;
      ctx.shadowColor = style.glow.color;
      for (const f of [1, 0.6, 0.3, 0.12]) {
        ctx.shadowBlur = style.glow.blur * f * k;
        drawLines(ctx, g, style, measure, 'fill');
      }
      clearShadow(ctx);
    }

    // 5. outline under the fill (width = visible thickness outside the glyph)
    if (outline) {
      ctx.strokeStyle = outline.color;
      ctx.lineWidth = outline.width * 2;
      drawLines(ctx, g, style, measure, 'stroke');
    }

    // 6. fill (+ decorations)
    ctx.fillStyle = style.color;
    drawLines(ctx, g, style, measure, 'fill');
  } finally {
    ctx.restore();
  }
};

let measureCtx: Ctx | null = null;
function getMeasureCtx(): Ctx | null {
  if (measureCtx) return measureCtx;
  try {
    if (typeof document !== 'undefined') measureCtx = document.createElement('canvas').getContext('2d');
    else if (typeof OffscreenCanvas !== 'undefined') measureCtx = new OffscreenCanvas(1, 1).getContext('2d');
  } catch { measureCtx = null; }
  return measureCtx;
}

/** Geometry with a real canvas when one exists; server fallback: 0.55 em per grapheme. */
export function textGeometry(layer: TextLayer): TextGeometry {
  const ctx = getMeasureCtx();
  if (ctx) {
    ctx.save();
    try {
      setupFont(ctx, layer.style, layer.lang);
      return computeTextGeometry(layer, makeMeasure(ctx), readMetrics(ctx, layer.style));
    } finally { ctx.restore(); }
  }
  const s = layer.style.size;
  return computeTextGeometry(layer, (t) => graphemes(t).length * s * 0.55, { ascent: s * 0.8, descent: s * 0.2, xHeight: s * 0.5 });
}

/** Box that tightly fits the laid-out text (+ background, balloon and outline). */
export function measureTextLayer(layer: TextLayer): Rect {
  return textGeometry(layer).bounds;
}
