// ─────────────────────────────────────────────────────────────────────────────
// Nano Banana 3 — persist a painted hard mask (W7 D4, P-dp-7). Server only.
// The Masked Edit node keeps its mask as a file (public/generated/nb3-mask-<sha>.png),
// not as base64 in the project. Binarised here (white > 127 = editable) so a
// lossy client copy can never send grey to the model. Content-addressed.
// ─────────────────────────────────────────────────────────────────────────────

import { createHash } from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import sharp from 'sharp';
import { generatedDir } from '@/lib/storage/generatedFiles';
import { fromDataUrl } from './server';

export const MASK_MAX_BYTES = 12 * 1024 * 1024;
export const MASK_MAX_SIDE = 4096;

export class MaskError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export interface SavedMask { url: string; width: number; height: number; white: number }

/** PNG data URL → binary greyscale PNG under public/generated. */
export async function saveMaskPng(dataUrl: unknown, dir = generatedDir()): Promise<SavedMask> {
  const img = fromDataUrl(dataUrl);
  if (!img || img.mime !== 'image/png') throw new MaskError('mask must be a PNG data URL', 400);
  const buf = Buffer.from(img.data, 'base64');
  if (!buf.length) throw new MaskError('mask is empty', 400);
  if (buf.length > MASK_MAX_BYTES) throw new MaskError('mask is too large', 413);
  let width = 0; let height = 0;
  try {
    const meta = await sharp(buf).metadata();
    width = meta.width ?? 0; height = meta.height ?? 0;
  } catch {
    throw new MaskError('mask is not a readable PNG', 422);
  }
  if (!width || !height || width > MASK_MAX_SIDE || height > MASK_MAX_SIDE) throw new MaskError(`mask must be at most ${MASK_MAX_SIDE} px per side`, 422);
  // Transparent pixels count as protected (black): flatten on black first.
  const { data, info } = await sharp(buf).flatten({ background: '#000000' }).greyscale().raw().toBuffer({ resolveWithObject: true });
  let white = 0;
  const out = Buffer.alloc(info.width * info.height);
  for (let i = 0, p = 0; p < out.length; i += info.channels, p += 1) {
    const on = data[i] > 127;
    out[p] = on ? 255 : 0;
    if (on) white += 1;
  }
  if (!white) throw new MaskError('the mask is empty — paint the area to change', 400);
  const png = await sharp(out, { raw: { width: info.width, height: info.height, channels: 1 } }).png({ compressionLevel: 9 }).toBuffer();
  const hash = createHash('sha256').update(png).digest('hex').slice(0, 16);
  const name = `nb3-mask-${hash}.png`;
  await fs.mkdir(dir, { recursive: true });
  try {
    await fs.writeFile(path.join(dir, name), png, { flag: 'wx' });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
  }
  return { url: `/generated/${name}`, width: info.width, height: info.height, white };
}
