/**
 * Stroke swatches for the brush panel preview and the library thumbnails (lane `studio`).
 * Uses the brush lane's own `renderPresetSwatches` when it exists; otherwise drives the real
 * planner + renderer along an S-curve with a pressure ramp. Returns null when the engine is missing.
 */
import type { BrushParams, StrokeInput } from '../types';
import { mods } from './modules';

const cache = new Map<string, string>();

function sCurve(w: number, h: number, n = 48): StrokeInput[] {
  const out: StrokeInput[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    out.push({
      x: w * 0.08 + u * w * 0.84,
      y: h / 2 + Math.sin(u * Math.PI * 2) * h * 0.24,
      pressure: Math.sin(u * Math.PI) * 0.9 + 0.1,
      tiltX: 0, tiltY: 0, t: i * 8, pointerType: 'pen',
    });
  }
  return out;
}

/** Draw one preview stroke of `b` into `canvas` (cleared first). Returns false if the engine is missing. */
export function drawSwatch(canvas: HTMLCanvasElement, b: BrushParams, color: string): boolean {
  const m = mods();
  if (!m.planner || !m.rasterize) return false;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  // keep the preview readable: cap the size to the swatch height
  const size = Math.max(2, Math.min(b.size, canvas.height * 0.45));
  const params = m.brushPresets ? m.brushPresets.cloneBrush(b, { size, eraser: false }) : { ...b, size, eraser: false };
  if (b.eraser) { ctx.fillStyle = color; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  const eraseParams = b.eraser ? { ...params, eraser: true } : params;
  try {
    const renderer = m.rasterize.createBrushRenderer(ctx, eraseParams, { alphaLock: false });
    const planner = m.planner.createStrokePlanner(eraseParams, { seed: 7, color });
    for (const p of sCurve(canvas.width, canvas.height)) renderer.stamp(planner.push(p));
    renderer.stamp(planner.end());
    return true;
  } catch {
    return false;
  }
}

/** Data-URL thumbnail for a preset (cached by id + colour). Uses the brush lane's square renderPresetSwatches. */
export function presetThumb(b: BrushParams, color: string, w = 160, h = 48): string | null {
  const key = `${b.id}|${color}|${w}x${h}|${JSON.stringify(b).length}`;
  const hit = cache.get(key); if (hit) return hit;
  const lane = mods().swatches?.renderPresetSwatches;
  if (lane) {
    try {
      const r = lane(Math.max(w, h), color, [b]);
      const url = r[b.id];
      if (typeof url === 'string') { cache.set(key, url); return url; }
    } catch { /* fall through to our own */ }
  }
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  if (!drawSwatch(c, b, color)) return null;
  const url = c.toDataURL('image/png');
  cache.set(key, url);
  return url;
}
