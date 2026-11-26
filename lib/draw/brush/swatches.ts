/**
 * Brush swatches — sample S-curve stroke per preset, as PNG data URLs (brush library thumbnails).
 * Browser only (needs `document`). Also exports `drawStroke`, the helper the selftest uses.
 */
import type { BrushParams, Dab, Rect, StrokeInput } from '../types';
import { createStrokePlanner } from './planner';
import { createBrushRenderer, type BrushRendererOpts } from './rasterize';
import { BRUSH_PRESETS, cloneBrush } from './presets';

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Pen samples along an S-curve inside a w×h box; pressure ramps 0.15 → 1 → 0.15. */
export function sCurvePoints(w: number, h: number, n = 64, margin = 0.1): StrokeInput[] {
  return Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1);
    return {
      x: w * (margin + (1 - 2 * margin) * t),
      y: h * (0.5 - 0.28 * Math.sin(t * Math.PI * 2)),
      pressure: 0.15 + 0.85 * Math.sin(t * Math.PI),
      tiltX: 0, tiltY: 0, t: i * 8, pointerType: 'pen' as const,
    };
  });
}

/** Plan + rasterise one stroke onto ctx. Returns the dabs and the union of dirty rects. */
export function drawStroke(ctx: Ctx2D, params: BrushParams, pts: StrokeInput[], o: { seed?: number; color?: string } & Partial<BrushRendererOpts> = {}): { dabs: Dab[]; dirty: Rect | null } {
  const planner = createStrokePlanner(params, { seed: o.seed ?? 1, color: o.color ?? '#000000' });
  const renderer = createBrushRenderer(ctx, params, { alphaLock: o.alphaLock ?? false, clip: o.clip ?? null, sampleUnder: o.sampleUnder });
  const dabs: Dab[] = [];
  let dirty: Rect | null = null;
  const add = (r: Rect | null) => {
    if (!r) return;
    if (!dirty) { dirty = { ...r }; return; }
    const x0 = Math.min(dirty.x, r.x), y0 = Math.min(dirty.y, r.y);
    const x1 = Math.max(dirty.x + dirty.w, r.x + r.w), y1 = Math.max(dirty.y + dirty.h, r.y + r.h);
    dirty = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  };
  for (const p of pts) { const d = planner.push(p); dabs.push(...d); add(renderer.stamp(d)); }
  const d = planner.end(); dabs.push(...d); add(renderer.stamp(d));
  return { dabs, dirty };
}

/** Size a preset for a thumbnail of `box` px (pixel brushes keep their size). */
export function swatchBrush(b: BrushParams, box: number): BrushParams {
  if (b.pixelPerfect) return cloneBrush(b, { size: Math.max(1, Math.round(b.size * Math.max(1, box / 96))) });
  // keep scattered dabs inside the tile: extent ≈ size · (1 + 2·scatter)
  const spread = 1 + 2 * b.jitter.scatter;
  return cloneBrush(b, { size: Math.max(2, Math.min(b.size, (box * 0.14) / spread)) });
}

/** Paint what the swatch needs underneath (eraser: a plate to erase; smudge: colour bands to drag). */
export function swatchUnderlay(ctx: Ctx2D, b: BrushParams, w: number, h: number) {
  if (b.eraser) {
    ctx.fillStyle = '#8a8a99';
    ctx.fillRect(w * 0.05, h * 0.15, w * 0.9, h * 0.7);
  } else if (b.category === 'smudge' || b.wet.mix >= 0.8) {
    const bands = ['#ff3d7f', '#ffd23d', '#3dd5ff', '#7a5cff'];
    bands.forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect((w * i) / bands.length, h * 0.15, w / bands.length + 1, h * 0.7); });
  }
}

/**
 * Data URLs (PNG) of a sample S-curve stroke for every preset, keyed by preset id.
 * `size` = square thumbnail side in px; `color` = paint colour (default light, for the dark studio UI).
 */
export function renderPresetSwatches(size: number, color = '#f2f2f7', presets: BrushParams[] = BRUSH_PRESETS): Record<string, string> {
  const out: Record<string, string> = {};
  if (typeof document === 'undefined') return out;
  const S = Math.max(16, Math.round(size));
  for (const preset of presets) {
    const c = document.createElement('canvas');
    c.width = S; c.height = S;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) continue;
    const b = swatchBrush(preset, S);
    swatchUnderlay(ctx, b, S, S);
    try { drawStroke(ctx, b, sCurvePoints(S, S, 64, 0.18), { seed: 7, color }); } catch { /* a broken preset gets an empty swatch */ }
    out[preset.id] = c.toDataURL('image/png');
  }
  return out;
}
