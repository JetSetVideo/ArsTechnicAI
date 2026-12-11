// ─────────────────────────────────────────────────────────────────────────────
// Nano Banana 3 — browser side: prepare the base picture + hard mask at the
// sizes the API accepts, and call /api/nb3/run.
// ─────────────────────────────────────────────────────────────────────────────

import type { AssetLayer } from '@/types/pipeline';
import type { Nb3Op } from './ops';
import type { Nb3Result } from './server';
import { apiErrorFrom } from '@/lib/pipeline/modelError';

/** Hard masks: base must be ≥ 512 px on each side and within the 2K patch budget (2048×2048 px). */
export const MASK_MIN_SIDE = 512;
export const MASK_MAX_PIXELS = 2048 * 2048;

export function maskWorkingSize(w: number, h: number): { w: number; h: number } {
  let scale = 1;
  if (w * h > MASK_MAX_PIXELS) scale = Math.sqrt(MASK_MAX_PIXELS / (w * h));
  if (Math.min(w, h) * scale < MASK_MIN_SIDE) scale = MASK_MIN_SIDE / Math.min(w, h);
  // Downscales floor (rounding up could cross the pixel budget); upscales ceil (to stay ≥ 512).
  const r = scale < 1 ? Math.floor : Math.ceil;
  return { w: Math.max(1, r(w * scale)), h: Math.max(1, r(h * scale)) };
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Picture could not be loaded'));
    img.src = src;
  });
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  return [c, ctx];
}

/** Paint the workshop's mask layers (include = white, exclude = black on top) at w×h. */
export function paintMaskLayers(ctx: CanvasRenderingContext2D, layers: AssetLayer[], w: number, h: number): number {
  const masks = layers.filter((l) => l.kind === 'mask' && l.visible !== false);
  const draw = (l: AssetLayer) => {
    const x = l.x * w; const y = l.y * h; const lw = l.w * w; const lh = l.h * h;
    ctx.save();
    if (l.rotation) {
      ctx.translate(x + lw / 2, y + lh / 2);
      ctx.rotate((l.rotation * Math.PI) / 180);
      ctx.translate(-(x + lw / 2), -(y + lh / 2));
    }
    ctx.beginPath();
    if (l.shape === 'ellipse') ctx.ellipse(x + lw / 2, y + lh / 2, lw / 2, lh / 2, 0, 0, Math.PI * 2);
    else ctx.rect(x, y, lw, lh);
    ctx.fill();
    ctx.restore();
  };
  ctx.fillStyle = '#fff';
  masks.filter((l) => l.maskMode !== 'exclude').forEach(draw);
  ctx.fillStyle = '#000';
  masks.filter((l) => l.maskMode === 'exclude').forEach(draw);
  return masks.length;
}

/**
 * Base + binary mask, same pixel size, both PNG data URLs.
 * `paint` is a canvas the user painted on (white = edit), any size: it is
 * stretched onto the picture. Returns null when no pixel is editable.
 */
export async function buildBaseAndMask(
  pictureSrc: string,
  paint: HTMLCanvasElement | null,
  layers: AssetLayer[] = [],
): Promise<{ base: string; mask: string; width: number; height: number } | null> {
  const img = await loadImage(pictureSrc);
  const { w, h } = maskWorkingSize(img.naturalWidth, img.naturalHeight);
  const [baseC, baseCtx] = canvas(w, h);
  baseCtx.drawImage(img, 0, 0, w, h);
  const [maskC, maskCtx] = canvas(w, h);
  maskCtx.fillStyle = '#000';
  maskCtx.fillRect(0, 0, w, h);
  if (paint) maskCtx.drawImage(paint, 0, 0, w, h);
  paintMaskLayers(maskCtx, layers, w, h);
  // Binarise: anything > 127 luminance is editable; NB3 rejects soft masks' grey as ambiguous.
  const px = maskCtx.getImageData(0, 0, w, h);
  let white = 0;
  for (let i = 0; i < px.data.length; i += 4) {
    const lum = (px.data[i] + px.data[i + 1] + px.data[i + 2]) / 3;
    const a = px.data[i + 3] / 255;
    const on = lum * a > 127;
    if (on) white += 1;
    px.data[i] = px.data[i + 1] = px.data[i + 2] = on ? 255 : 0;
    px.data[i + 3] = 255;
  }
  if (white === 0) return null;
  maskCtx.putImageData(px, 0, 0);
  return { base: baseC.toDataURL('image/png'), mask: maskC.toDataURL('image/png'), width: w, height: h };
}

export async function pictureSize(src: string): Promise<{ w: number; h: number }> {
  const img = await loadImage(src);
  return { w: img.naturalWidth, h: img.naturalHeight };
}

/**
 * A painted mask canvas (ink alpha, any colour) → binary white-on-black PNG data URL at the
 * same size, or null when nothing is painted. Same rule as buildBaseAndMask (lum·alpha > 127).
 */
export function maskCanvasToPng(paint: HTMLCanvasElement): string | null {
  const [c, ctx] = canvas(paint.width, paint.height);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(paint, 0, 0);
  const px = ctx.getImageData(0, 0, c.width, c.height);
  let white = 0;
  for (let i = 0; i < px.data.length; i += 4) {
    const on = (px.data[i] + px.data[i + 1] + px.data[i + 2]) / 3 > 127;
    if (on) white += 1;
    px.data[i] = px.data[i + 1] = px.data[i + 2] = on ? 255 : 0;
    px.data[i + 3] = 255;
  }
  if (!white) return null;
  ctx.putImageData(px, 0, 0);
  return c.toDataURL('image/png');
}

/** Save a painted mask as a file (POST /api/nb3/mask). Null when nothing is painted. */
export async function saveMaskCanvas(paint: HTMLCanvasElement): Promise<{ url: string; width: number; height: number } | null> {
  const png = maskCanvasToPng(paint);
  if (!png) return null;
  const resp = await fetch('/api/nb3/mask', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mask: png }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data?.error || `Mask could not be saved (${resp.status})`);
  return data as { url: string; width: number; height: number };
}

/** A stored mask picture (white = editable) drawn into a canvas, e.g. to re-open the painter or build the hard mask. */
export async function maskToCanvas(src: string): Promise<HTMLCanvasElement> {
  const img = await loadImage(src);
  const [c, ctx] = canvas(img.naturalWidth, img.naturalHeight);
  ctx.drawImage(img, 0, 0);
  return c;
}

export type Nb3Request = Omit<Nb3Op, 'image' | 'mask' | 'refs'>;

/** `refs`: extra pictures (data URLs) sent after the source, each optionally labelled for the model. */
export async function callNb3(body: { apiKey: string; op: Nb3Request; image?: string; mask?: string; refs?: { src: string; label?: string }[] }): Promise<Nb3Result> {
  const resp = await fetch('/api/nb3/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await resp.json().catch(() => ({}));
  // R12 LK1: `code: 'model-unavailable'` becomes a ModelUnavailableError (runNode records it → card "Fix model").
  if (!resp.ok) throw apiErrorFrom('Nano Banana 3', resp.status, data);
  return data as Nb3Result;
}
