/**
 * Browser canvas helpers for generative fill (lane `genfill`).
 * Never uses fetch() for data URLs (the self-test counts fetch calls; data: decoding is local).
 */
import { whiteMaskToAlphaMask } from './math';

export type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;
export type AnyCtx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export function makeCanvas(w: number, h: number): AnyCanvas {
  const W = Math.max(1, Math.round(w));
  const H = Math.max(1, Math.round(h));
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    return c;
  }
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(W, H);
  throw new Error('No canvas available in this environment');
}

export function ctx2d(c: AnyCanvas): AnyCtx {
  const ctx = (c as HTMLCanvasElement).getContext('2d', { willReadFrequently: true }) as AnyCtx | null;
  if (!ctx) throw new Error('2D context unavailable');
  return ctx;
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64.replace(/\s+/g, ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Decode a base64 image data URL to something drawImage accepts. */
export async function decodeDataUrl(dataUrl: string): Promise<CanvasImageSource & { width: number; height: number }> {
  const m = /^data:([\w/+.-]+);base64,(.*)$/s.exec(dataUrl);
  if (!m) throw new Error('Result is not a base64 image data URL');
  const blob = new Blob([base64ToBytes(m[2]) as BlobPart], { type: m[1] });
  if (typeof createImageBitmap === 'function') return createImageBitmap(blob);
  // Fallback: <img> with an object URL.
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => { img.onload = () => resolve(); img.onerror = () => reject(new Error('Image decode failed')); img.src = url; });
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function canvasToPng(c: AnyCanvas): Promise<string> {
  if (typeof (c as HTMLCanvasElement).toDataURL === 'function') return (c as HTMLCanvasElement).toDataURL('image/png');
  const blob = await (c as OffscreenCanvas).convertToBlob({ type: 'image/png' });
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/** Draw a data URL stretched into a w×h canvas. */
export async function rasterizeDataUrl(dataUrl: string, w: number, h: number): Promise<AnyCanvas> {
  const img = await decodeDataUrl(dataUrl);
  const c = makeCanvas(w, h);
  const ctx = ctx2d(c);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);
  return c;
}

export async function resizeDataUrl(dataUrl: string, w: number, h: number): Promise<string> {
  return canvasToPng(await rasterizeDataUrl(dataUrl, w, h));
}

/** Our white=edit mask → OpenAI's alpha mask (transparent = edit), optionally resized. */
export async function whiteMaskPngToAlphaPng(maskPng: string, w?: number, h?: number): Promise<string> {
  const img = await decodeDataUrl(maskPng);
  const W = w ?? img.width;
  const H = h ?? img.height;
  const c = makeCanvas(W, H);
  const ctx = ctx2d(c);
  ctx.drawImage(img, 0, 0, W, H);
  const data = ctx.getImageData(0, 0, W, H);
  data.data.set(whiteMaskToAlphaMask(data.data));
  ctx.putImageData(data, 0, 0);
  return canvasToPng(c);
}
