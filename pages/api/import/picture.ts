/**
 * POST /api/import/picture — store one imported picture in this machine's library
 * (public/generated) and return its URL, so import nodes can hold a whole folder
 * without carrying megabytes of base64 in the project file.
 *
 * Body: the raw image bytes (≤ 80 MB). Headers: `x-ars-name` (original file name,
 * URI-encoded), optional `x-ars-project` (owner sidecar, as /api/generate writes).
 * → 200 { url, name, width, height, bytes, originalWidth, originalHeight }
 * The picture is EXIF-rotated, metadata-stripped and capped at 2048 px (same rule
 * as canvas ingest, lib/pipeline/ingest.ts), WebP q92. Content-addressed: the same
 * picture imported twice is one file.
 * → 400 empty · 413 too large · 422 not a picture. Owner over loopback or a signed-in user.
 */
import { createHash } from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import sharp from 'sharp';
import type { NextApiRequest, NextApiResponse } from 'next';
import { withPrincipal } from '@/lib/auth/requestAuth';
import { generatedDir } from '@/lib/storage/generatedFiles';
import { cleanProjectId, makeOwnerRecord, ownerSidecarName } from '@/lib/storage/reconcileRules';

export const config = { api: { bodyParser: false } };

export const MAX_IMPORT_BYTES = 80 * 1024 * 1024;
export const IMPORT_MAX_DIMENSION = 2048;

class TooLarge extends Error {}

async function readRaw(req: NextApiRequest): Promise<Buffer> {
  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && declared > MAX_IMPORT_BYTES) throw new TooLarge();
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer | string>) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
    size += buf.length;
    if (size > MAX_IMPORT_BYTES) throw new TooLarge();
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

/** ASCII slug for public/generated (its names are [A-Za-z0-9._-]). */
export function importSlug(original: string): string {
  const stem = path.basename(original, path.extname(original));
  const slug = stem.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '-').replace(/-+/g, '-').replace(/^[-_]+|[-_]+$/g, '').slice(0, 60);
  return slug || 'picture';
}

function header(req: NextApiRequest, name: string): string {
  const raw = req.headers[name];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value) return '';
  try { return decodeURIComponent(value); } catch { return value; }
}

async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  let raw: Buffer;
  try {
    raw = await readRaw(req);
  } catch (err) {
    if (err instanceof TooLarge) return res.status(413).json({ error: 'Picture too large (max 80 MB)' });
    return res.status(400).json({ error: 'Could not read the upload' });
  }
  if (raw.length === 0) return res.status(400).json({ error: 'Empty upload' });
  const original = header(req, 'x-ars-name') || 'picture';

  let out: { data: Buffer; info: sharp.OutputInfo };
  let meta: sharp.Metadata;
  try {
    meta = await sharp(raw, { limitInputPixels: 120_000_000 }).metadata();
    if (!meta.width || !meta.height) throw new Error('no size');
    out = await sharp(raw, { limitInputPixels: 120_000_000 })
      .rotate()
      .resize(IMPORT_MAX_DIMENSION, IMPORT_MAX_DIMENSION, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 92 })
      .toBuffer({ resolveWithObject: true });
  } catch {
    return res.status(422).json({ error: `${original}: not a picture this machine can read` });
  }

  const hash = createHash('sha256').update(out.data).digest('hex').slice(0, 16);
  const name = `imp-${hash}-${importSlug(original)}.webp`;
  const dir = generatedDir();
  await fs.mkdir(dir, { recursive: true });
  try {
    await fs.writeFile(path.join(dir, name), out.data, { flag: 'wx' });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EEXIST') return res.status(500).json({ error: 'Could not save the picture' });
  }
  const owner = cleanProjectId(header(req, 'x-ars-project'));
  if (owner) {
    await fs.writeFile(path.join(dir, ownerSidecarName(name)), JSON.stringify(makeOwnerRecord(owner)), { flag: 'wx' }).catch(() => {});
  }
  const swap = (meta.orientation ?? 1) >= 5;
  return res.status(200).json({
    url: `/generated/${name}`,
    name: original,
    width: out.info.width,
    height: out.info.height,
    bytes: out.data.length,
    originalWidth: swap ? meta.height : meta.width,
    originalHeight: swap ? meta.width : meta.height,
  });
}

export default withPrincipal(handler, { allowLocal: true });
