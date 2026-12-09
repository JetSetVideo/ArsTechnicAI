// ─────────────────────────────────────────────────────────────────────────────
// W10 lane `generate` — save one node output to disk with its name (server only: fs + sharp).
//
// Same rules as Resize (lib/expand/server.ts — reused, not edited): the folder is the project library
// (public/generated = "<project>/Generated" in Explorer, owner sidecar from the project id), the folder of the
// picture it came from (same / sub-folder), or a folder the machine owner picked; system folders are refused;
// a name is NEVER overwritten (`uniqueName` against the listing, then an exclusive `wx` write that retries _2, _3…).
// The name itself is rendered by the caller with lib/files/outputName.ts (so the preview is the file name); this
// module only makes it safe for the target and resolves clashes.
// ─────────────────────────────────────────────────────────────────────────────

import fs from 'fs/promises';
import path from 'path';
import sharp from 'sharp';
import { sanitizeStem, uniqueName } from '@/lib/expand/geometry';
import { cleanUserPath, ExpandPathError, isSystemPath } from '@/lib/expand/paths';
import { generatedDir, isGeneratedName, generatedPath } from '@/lib/storage/generatedFiles';
import { cleanProjectId, makeOwnerRecord, ownerSidecarName } from '@/lib/storage/reconcileRules';
import { cleanSubfolderText, libraryStem, outputFormat, type OutputFormat } from './outputName';

export type SaveTo = 'project' | 'same' | 'subfolder' | 'folder';

export interface SaveOutputRequest {
  kind: 'image' | 'text';
  /** image: a data URL… */
  data?: string;
  /** …or a picture already in the library (`/generated/<name>`, e.g. a Nano Banana 3 result) to copy under the new name. */
  url?: string;
  /** text: the content. */
  text?: string;
  /** File name without extension (from renderOutputStem / generatePlan). */
  stem: string;
  /** image: webp | png | jpg. text: txt | json | md. */
  format?: string;
  saveTo?: SaveTo;
  folder?: string;
  subfolder?: string;
  /** File path of the picture the output came from (Same folder / Sub-folder). */
  originPath?: string;
  /** Project id → owner sidecar for library files (Explorer lists them under <project>/Generated). */
  projectId?: string;
  quality?: number;
}

export interface SaveOutputResult {
  outputPath: string;
  fileName: string;
  folder: string;
  /** Only for library files (served from /generated). */
  url?: string;
  /** 640-px JPEG data URL for pictures saved outside the library (the card's only way to show them). */
  thumb?: string;
  width?: number;
  height?: number;
  bytes: number;
  library: boolean;
  /** Same / Sub-folder was asked but the picture has no folder: saved to the project library instead. */
  fellBack?: boolean;
}

export class SaveOutputError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

const MAX_BYTES = 40 * 1024 * 1024;
const TEXT_EXTS = new Set(['txt', 'json', 'md']);

/** Which folder, and whether that is the library. Throws SaveOutputError on a missing / system folder. */
export function resolveOutputFolder(req: Pick<SaveOutputRequest, 'saveTo' | 'folder' | 'subfolder' | 'originPath'>): { folder: string; library: boolean; fellBack: boolean } {
  const saveTo = req.saveTo ?? 'project';
  const sub = cleanSubfolderText(req.subfolder);
  if (saveTo === 'folder') {
    if (typeof req.folder !== 'string' || !req.folder.trim()) throw new SaveOutputError('Choose a folder to save to');
    let abs: string;
    try { abs = cleanUserPath(req.folder); } catch (err) { throw new SaveOutputError((err as Error).message); }
    const folder = sub ? path.join(abs, sub) : abs;
    if (isSystemPath(folder)) throw new SaveOutputError('System folders are off limits');
    return { folder, library: false, fellBack: false };
  }
  if (saveTo === 'same' || saveTo === 'subfolder') {
    let dir = '';
    if (typeof req.originPath === 'string' && req.originPath.trim()) {
      try { dir = path.dirname(cleanUserPath(req.originPath)); } catch { dir = ''; }
    }
    if (dir) {
      const folder = saveTo === 'subfolder' ? path.join(dir, sub || 'generated') : dir;
      if (isSystemPath(folder)) throw new SaveOutputError('System folders are off limits');
      return { folder, library: false, fellBack: false };
    }
    return { folder: generatedDir(), library: true, fellBack: true };
  }
  return { folder: generatedDir(), library: true, fellBack: false };
}

/** Exclusive write: `name`, else `stem_2.ext`, `stem_3.ext`… — never replaces a file (copied from lib/expand/server.ts). */
export async function writeExclusive(folder: string, fileName: string, data: Buffer | string): Promise<string> {
  if (isSystemPath(folder)) throw new SaveOutputError('System folders are off limits');
  await fs.mkdir(folder, { recursive: true });
  const ext = path.extname(fileName);
  const stem = path.basename(fileName, ext);
  for (let i = 0; i < 200; i += 1) {
    const name = i === 0 ? fileName : `${stem}_${i + 1}${ext}`;
    try {
      await fs.writeFile(path.join(folder, name), data, { flag: 'wx' });
      return name;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
    }
  }
  throw new SaveOutputError('Could not find a free file name', 409);
}

async function pictureBytes(req: SaveOutputRequest): Promise<Buffer> {
  if (typeof req.data === 'string' && req.data.startsWith('data:')) {
    const m = /^data:[\w/+.-]+;base64,(.+)$/s.exec(req.data);
    if (!m) throw new SaveOutputError('Picture data is not a base64 data URL');
    const buf = Buffer.from(m[1], 'base64');
    if (buf.length > MAX_BYTES) throw new SaveOutputError('Picture too large (max 40 MB)', 413);
    return buf;
  }
  if (typeof req.url === 'string' && req.url.startsWith('/generated/')) {
    const name = decodeURIComponent(req.url.slice('/generated/'.length).split(/[?#]/)[0]);
    if (!isGeneratedName(name)) throw new SaveOutputError('Not a library picture');
    try { return await fs.readFile(generatedPath(name)); } catch { throw new SaveOutputError('Library picture not found', 404); }
  }
  throw new SaveOutputError('Send the picture as data (data URL) or url (/generated/…)');
}

async function encode(buf: Buffer, fmt: OutputFormat, quality = 92): Promise<{ data: Buffer; width: number; height: number }> {
  const q = Math.max(60, Math.min(100, Math.round(Number.isFinite(quality) ? quality : 92)));
  let img = sharp(buf, { limitInputPixels: 120_000_000 }).rotate();
  if (fmt === 'jpg') img = img.flatten({ background: '#ffffff' }).jpeg({ quality: q, mozjpeg: true });
  else if (fmt === 'png') img = img.png({ compressionLevel: 6 });
  else img = img.webp({ quality: q });
  const out = await img.toBuffer({ resolveWithObject: true });
  return { data: out.data, width: out.info.width, height: out.info.height };
}

export async function saveOutput(req: SaveOutputRequest): Promise<SaveOutputResult> {
  if (!req || (req.kind !== 'image' && req.kind !== 'text')) throw new SaveOutputError('kind must be image | text');
  const { folder, library, fellBack } = resolveOutputFolder(req);
  const rawStem = typeof req.stem === 'string' ? req.stem : '';
  const stem = library ? libraryStem(sanitizeStem(rawStem)) : sanitizeStem(rawStem);

  let data: Buffer | string;
  let ext: string;
  let width: number | undefined;
  let height: number | undefined;
  let thumbSrc: Buffer | undefined;
  if (req.kind === 'text') {
    if (typeof req.text !== 'string' || !req.text.length) throw new SaveOutputError('text is empty');
    if (Buffer.byteLength(req.text) > MAX_BYTES) throw new SaveOutputError('Text too large', 413);
    ext = TEXT_EXTS.has(String(req.format)) ? String(req.format) : 'txt';
    data = req.text;
  } else {
    const fmt = outputFormat(req.format);
    let enc: { data: Buffer; width: number; height: number };
    try { enc = await encode(await pictureBytes(req), fmt, Number(req.quality ?? 92)); } catch (err) {
      if (err instanceof SaveOutputError) throw err;
      throw new SaveOutputError('Not a picture this machine can read', 422);
    }
    ext = fmt;
    data = enc.data;
    width = enc.width;
    height = enc.height;
    thumbSrc = enc.data;
  }

  let taken = new Set<string>();
  try { taken = new Set(await fs.readdir(folder)); } catch { /* new folder */ }
  const fileName = await writeExclusive(folder, uniqueName(stem, ext, (f) => taken.has(f)), data);
  const outputPath = path.join(folder, fileName);
  const owner = library ? cleanProjectId(req.projectId) : null;
  if (owner) {
    await fs.writeFile(path.join(folder, ownerSidecarName(fileName)), JSON.stringify(makeOwnerRecord(owner)), { flag: 'wx' }).catch(() => {});
  }
  let thumb: string | undefined;
  if (thumbSrc && !library) {
    const t = await sharp(thumbSrc).resize(640, 640, { fit: 'inside' }).jpeg({ quality: 80 }).toBuffer();
    thumb = `data:image/jpeg;base64,${t.toString('base64')}`;
  }
  return {
    outputPath, fileName, folder,
    url: library ? `/generated/${encodeURIComponent(fileName)}` : undefined,
    thumb, width, height, bytes: typeof data === 'string' ? Buffer.byteLength(data) : data.length, library,
    ...(fellBack ? { fellBack } : {}),
  };
}

export function saveErrorStatus(err: unknown): number {
  if (err instanceof SaveOutputError || err instanceof ExpandPathError) return err.status;
  return 500;
}
