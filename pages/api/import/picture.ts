/**
 * POST /api/import/picture — store one imported picture in this machine's library
 * (public/generated) and return its URL, so import nodes can hold a whole folder
 * without carrying megabytes of base64 in the project file.
 *
 * Body: the raw image bytes (≤ 80 MB). Headers: `x-ars-name` (original file name,
 * URI-encoded), optional `x-ars-project` (owner sidecar, as /api/generate writes).
 * → 200 { url, name, width, height, bytes, originalWidth, originalHeight,
 *         masterUrl, masterBytes, masterFormat, modelUrl, modelWidth, modelHeight, modelBytes }
 * `url` is the WORKING COPY the cards show: EXIF-rotated, metadata-stripped and capped at 2048 px (same rule as
 * canvas ingest, lib/pipeline/ingest.ts), WebP q92. Content-addressed: the same picture imported twice is one file.
 * W10 fix (fidelity): the ORIGINAL bytes are kept too, unchanged, as the master (`imp-<sha>-<slug>-original.<ext>`),
 * and `modelUrl` is what Generate sends: the master itself when a model can take it (PNG/JPEG/WebP, upright, long
 * edge ≤ MODEL_MAX_SIDE, ≤ MODEL_MAX_BYTES), else a copy at the model's max size (PNG for lossless sources).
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
/** Largest picture sent to a model (Gemini 4K output; inputs above this are tiled down anyway). */
export const MODEL_MAX_SIDE = 4096;
/** Inline-request budget per picture (Gemini caps a request at ~20 MB; base64 adds a third). */
export const MODEL_MAX_BYTES = 12 * 1024 * 1024;
const MASTER_EXT: Record<string, string> = { png: 'png', jpeg: 'jpg', webp: 'webp', tiff: 'tif', gif: 'gif', heif: 'heic', avif: 'avif', svg: 'svg' };
const SENDABLE = new Set(['png', 'jpeg', 'webp']);
const LOSSLESS = new Set(['png', 'tiff', 'gif']);

async function writeOnce(dir: string, name: string, data: Buffer, owner: string | null): Promise<void> {
  try {
    await fs.writeFile(path.join(dir, name), data, { flag: 'wx' });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
  }
  if (owner) await fs.writeFile(path.join(dir, ownerSidecarName(name)), JSON.stringify(makeOwnerRecord(owner)), { flag: 'wx' }).catch(() => {});
}

/** The picture a model gets: the master when it fits, else a copy at the model's max size. Exported for tests. */
export async function modelCopy(raw: Buffer, meta: sharp.Metadata): Promise<{ data: Buffer | null; ext: string; width: number; height: number }> {
  const fmt = String(meta.format ?? '');
  const swap = (meta.orientation ?? 1) >= 5;
  const w = (swap ? meta.height : meta.width) ?? 0;
  const h = (swap ? meta.width : meta.height) ?? 0;
  const upright = (meta.orientation ?? 1) === 1;
  if (SENDABLE.has(fmt) && upright && Math.max(w, h) <= MODEL_MAX_SIDE && raw.length <= MODEL_MAX_BYTES) {
    return { data: null, ext: MASTER_EXT[fmt], width: w, height: h };
  }
  const base = () => sharp(raw, { limitInputPixels: 120_000_000 }).rotate()
    .resize(MODEL_MAX_SIDE, MODEL_MAX_SIDE, { fit: 'inside', withoutEnlargement: true });
  let out = LOSSLESS.has(fmt)
    ? await base().png({ compressionLevel: 9 }).toBuffer({ resolveWithObject: true })
    : await base().jpeg({ quality: 95 }).toBuffer({ resolveWithObject: true });
  if (out.data.length > MODEL_MAX_BYTES) out = await base().jpeg({ quality: 95 }).toBuffer({ resolveWithObject: true });
  if (out.data.length > MODEL_MAX_BYTES) {
    out = await sharp(raw, { limitInputPixels: 120_000_000 }).rotate().resize(3072, 3072, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 90 }).toBuffer({ resolveWithObject: true });
  }
  return { data: out.data, ext: out.info.format === 'png' ? 'png' : 'jpg', width: out.info.width, height: out.info.height };
}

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

export class ImportPictureError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export interface StoredImportedPicture {
  url: string;
  name: string;
  width: number;
  height: number;
  bytes: number;
  originalWidth?: number;
  originalHeight?: number;
  masterUrl?: string;
  masterBytes?: number;
  masterFormat?: string;
  modelUrl?: string;
  modelWidth?: number;
  modelHeight?: number;
  modelBytes?: number;
}

/** Store picture bytes in public/generated. Shared by the upload route and local-folder import. */
export async function storeImportedPicture(
  raw: Buffer,
  original: string,
  projectHeader = '',
  keepMaster = false,
): Promise<StoredImportedPicture> {
  if (raw.length === 0) throw new ImportPictureError('Empty upload', 400);
  if (raw.length > MAX_IMPORT_BYTES) throw new ImportPictureError('Picture too large (max 80 MB)', 413);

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
    throw new ImportPictureError(`${original}: not a picture this machine can read`, 422);
  }

  const hash = createHash('sha256').update(out.data).digest('hex').slice(0, 16);
  const name = `imp-${hash}-${importSlug(original)}.webp`;
  const dir = generatedDir();
  await fs.mkdir(dir, { recursive: true });
  try {
    await fs.writeFile(path.join(dir, name), out.data, { flag: 'wx' });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw new ImportPictureError('Could not save the picture', 500);
  }
  const owner = cleanProjectId(projectHeader);
  if (owner) {
    await fs.writeFile(path.join(dir, ownerSidecarName(name)), JSON.stringify(makeOwnerRecord(owner)), { flag: 'wx' }).catch(() => {});
  }
  const swap = (meta.orientation ?? 1) >= 5;
  const base: StoredImportedPicture = {
    url: `/generated/${name}`,
    name: original,
    width: out.info.width,
    height: out.info.height,
    bytes: out.data.length,
    originalWidth: swap ? meta.height : meta.width,
    originalHeight: swap ? meta.width : meta.height,
  };
  if (!keepMaster) return base;
  const fmt = String(meta.format ?? '');
  const rawHash = createHash('sha256').update(raw).digest('hex').slice(0, 16);
  const masterName = `imp-${rawHash}-${importSlug(original)}-original.${MASTER_EXT[fmt] ?? 'bin'}`;
  let model: Awaited<ReturnType<typeof modelCopy>>;
  try {
    await writeOnce(dir, masterName, raw, owner);
    model = await modelCopy(raw, meta);
  } catch {
    throw new ImportPictureError('Could not save the original picture', 500);
  }
  const modelName = model.data ? `imp-${rawHash}-${importSlug(original)}-model.${model.ext}` : masterName;
  if (model.data) {
    try { await writeOnce(dir, modelName, model.data, owner); } catch { throw new ImportPictureError('Could not save the picture', 500); }
  }
  return {
    ...base,
    masterUrl: `/generated/${masterName}`,
    masterBytes: raw.length,
    masterFormat: MASTER_EXT[fmt] ?? fmt,
    modelUrl: `/generated/${modelName}`,
    modelWidth: model.width,
    modelHeight: model.height,
    modelBytes: model.data ? model.data.length : raw.length,
  };
}

export async function handleImportPicture(req: NextApiRequest, res: NextApiResponse) {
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
  const original = header(req, 'x-ars-name') || 'picture';
  try {
    const stored = await storeImportedPicture(raw, original, header(req, 'x-ars-project'), header(req, 'x-ars-master') === '1');
    return res.status(200).json(stored);
  } catch (err) {
    if (err instanceof ImportPictureError) return res.status(err.status).json({ error: err.message });
    return res.status(500).json({ error: 'Could not save the picture' });
  }
}

export default withPrincipal(handleImportPicture, { allowLocal: true });
