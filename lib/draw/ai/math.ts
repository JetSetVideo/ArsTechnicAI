/**
 * PURE maths for generative fill (lane `genfill`) — no DOM, no stores; unit-tested in tests/lib/draw/ai.test.ts.
 */
import type { Rect } from '../types';

export const DEFAULT_MAX_SIDE = 1024;
export const DEFAULT_PADDING = 32;

export interface RegionPlan {
  /** Region of the document (integer doc px, clamped to the doc). */
  region: Rect;
  /** Pixel size of the image sent to the provider: long side ≤ maxSide, both multiples of 8. */
  outW: number;
  outH: number;
  /** outW / region.w (≈ outH / region.h). */
  scale: number;
}

/** Round to a multiple of 8, never below 8 and never above `cap` (cap itself floored to a multiple of 8). */
export function toMultipleOf8(v: number, cap = Infinity): number {
  const capped = Math.max(8, Math.floor(cap / 8) * 8);
  const r = Math.max(8, Math.round(v / 8) * 8);
  return Math.min(r, capped);
}

/** Intersect a rect with [0,0,docW,docH] and snap outward to whole pixels. Empty → null. */
export function clampRect(r: Rect, docW: number, docH: number): Rect | null {
  const x0 = Math.max(0, Math.floor(r.x));
  const y0 = Math.max(0, Math.floor(r.y));
  const x1 = Math.min(docW, Math.ceil(r.x + r.w));
  const y1 = Math.min(docH, Math.ceil(r.y + r.h));
  if (x1 <= x0 || y1 <= y0) return null;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/**
 * Region maths: bbox + padding, clamped to the doc, then the image size is scaled so the long side ≤ maxSide
 * and both sides are multiples of 8 (what diffusion/image-edit models expect).
 */
export function planRegion(bbox: Rect, docW: number, docH: number, o: { padding?: number; maxSide?: number } = {}): RegionPlan | null {
  const pad = Math.max(0, o.padding ?? DEFAULT_PADDING);
  const maxSide = Math.max(8, o.maxSide ?? DEFAULT_MAX_SIDE);
  const region = clampRect({ x: bbox.x - pad, y: bbox.y - pad, w: bbox.w + pad * 2, h: bbox.h + pad * 2 }, docW, docH);
  if (!region) return null;
  const long = Math.max(region.w, region.h);
  const scale = long > maxSide ? maxSide / long : 1;
  const outW = toMultipleOf8(region.w * scale, maxSide);
  const outH = toMultipleOf8(region.h * scale, maxSide);
  return { region, outW, outH, scale: outW / region.w };
}

/** Bounding box of pixels with alpha > threshold in an RGBA buffer, or null when empty. */
export function alphaBBox(rgba: ArrayLike<number>, w: number, h: number, threshold = 0): Rect | null {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    for (let x = 0; x < w; x++) {
      if (rgba[row + x * 4 + 3] > threshold) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null;
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** Luminance of an RGBA pixel weighted by its alpha (a transparent pixel counts as black = keep). */
function maskValue(r: number, g: number, b: number, a: number): number {
  return Math.round(((0.299 * r + 0.587 * g + 0.114 * b) * a) / 255);
}

/**
 * Mask polarity conversion for OpenAI image edits.
 * Ours: white = edit, black = keep (opaque greyscale). OpenAI: alpha 0 (transparent) = edit, opaque = keep.
 * Output pixel = black with alpha = 255 − whiteness (soft edges preserved).
 */
export function whiteMaskToAlphaMask(rgba: ArrayLike<number>): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba.length);
  for (let i = 0; i < rgba.length; i += 4) {
    const v = maskValue(rgba[i], rgba[i + 1], rgba[i + 2], rgba[i + 3]);
    out[i] = 0; out[i + 1] = 0; out[i + 2] = 0;
    out[i + 3] = 255 - v;
  }
  return out;
}

/** Layer alpha → our white mask (white where the layer has pixels). */
export function alphaToWhiteMask(rgba: ArrayLike<number>): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba.length);
  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3];
    out[i] = a; out[i + 1] = a; out[i + 2] = a; out[i + 3] = 255;
  }
  return out;
}

/** Sizes gpt-image-1 accepts, chosen by aspect. dall-e-2 only takes squares. */
export function openAISize(model: string, w: number, h: number): '1024x1024' | '1536x1024' | '1024x1536' | '512x512' | '256x256' {
  if (/^dall-e-2/i.test(model)) {
    const long = Math.max(w, h);
    return long <= 256 ? '256x256' : long <= 512 ? '512x512' : '1024x1024';
  }
  const ar = w / h;
  if (ar > 1.2) return '1536x1024';
  if (ar < 1 / 1.2) return '1024x1536';
  return '1024x1024';
}

/** Gemini imageConfig.aspectRatio values; picks the closest to w:h. */
export const GEMINI_ASPECTS = ['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9'] as const;
export function nearestAspect(w: number, h: number): string {
  const target = Math.log(w / h);
  let best: string = GEMINI_ASPECTS[0];
  let bestD = Infinity;
  for (const a of GEMINI_ASPECTS) {
    const [aw, ah] = a.split(':').map(Number);
    const d = Math.abs(Math.log(aw / ah) - target);
    if (d < bestD) { bestD = d; best = a; }
  }
  return best;
}

/**
 * Join an OpenAI-compatible base URL with an endpoint path. Accepts bases with or without a trailing slash
 * and with or without `/v1` (adds `/v1` only when the base has no path at all).
 */
export function joinEndpoint(baseUrl: string, path: '/images/edits' | '/images/generations'): string {
  const u = new URL(baseUrl.trim());
  let p = u.pathname.replace(/\/+$/, '');
  if (p === '') p = '/v1';
  if (p.endsWith('/images/edits') || p.endsWith('/images/generations')) p = p.replace(/\/images\/(edits|generations)$/, '');
  u.pathname = `${p}${path}`;
  u.search = '';
  u.hash = '';
  return u.toString();
}

/** Byte length of the payload of a base64 data URL (no decoding). */
export function dataUrlBytes(dataUrl: string): number {
  const i = dataUrl.indexOf(',');
  const b64 = i >= 0 ? dataUrl.slice(i + 1) : dataUrl;
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.floor((b64.length * 3) / 4) - pad;
}

/** Width/height of a PNG data URL read from its IHDR chunk (no decoding). null when not a PNG. */
export function pngSize(dataUrl: string): { w: number; h: number } | null {
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]{32})/.exec(dataUrl);
  if (!m) return null;
  const bin = typeof atob === 'function' ? atob(m[1]) : Buffer.from(m[1], 'base64').toString('binary');
  if (bin.charCodeAt(1) !== 0x50 || bin.slice(12, 16) !== 'IHDR') return null;
  const u32 = (o: number) => ((bin.charCodeAt(o) << 24) | (bin.charCodeAt(o + 1) << 16) | (bin.charCodeAt(o + 2) << 8) | bin.charCodeAt(o + 3)) >>> 0;
  return { w: u32(16), h: u32(20) };
}

export function isPngDataUrl(s: unknown): s is string {
  return typeof s === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/]/.test(s);
}

export function isImageDataUrl(s: unknown): s is string {
  return typeof s === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(s);
}
