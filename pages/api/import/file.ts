/**
 * POST /api/import/file — store one imported NON-picture file (video, audio, document, 3D model) in this machine's
 * library (public/generated) and describe it, so the W10 Import node can hold it by URL.
 * Pictures keep their own route (/api/import/picture: scaled WebP copy).
 *
 * Body: the raw file bytes. Headers: `x-ars-name` (original file name, URI-encoded), optional `x-ars-project`
 * (owner sidecar `.<file>.owner.json`, same as /api/import/picture).
 * → 200 { url, name, kind, format, bytes,
 *         text?, textStatus?: 'read'|'unread', chars?, pages?, rows?      (documents: txt/md/csv as-is, pdf best-effort)
 *         durationSec?, width?, height?, poster?                          (video/audio: ffprobe/ffmpeg when installed) }
 * The ORIGINAL bytes are copied unchanged (content-addressed `imp-<sha16>-<slug>.<ext>`; the same file twice = one
 * file). The user's original on disk is never touched.
 * → 400 empty · 413 too large · 415 not a supported kind (or a picture: use /api/import/picture).
 * Owner over loopback or a signed-in user.
 */
import { createHash } from 'crypto';
import { execFile } from 'child_process';
import { existsSync } from 'fs';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import type { NextApiRequest, NextApiResponse } from 'next';
import { withPrincipal } from '@/lib/auth/requestAuth';
import { generatedDir } from '@/lib/storage/generatedFiles';
import { cleanProjectId, makeOwnerRecord, ownerSidecarName } from '@/lib/storage/reconcileRules';
import { classifyFile, csvRowCount, fileExt, MAX_DOC_CHARS, MAX_FILE_BYTES, type FileKind } from '@/lib/import/importKinds';
import { extractPdfText } from '@/lib/import/pdfText';

export const config = { api: { bodyParser: false } };

/** Largest cap of any kind; the per-kind cap is checked after the name is known. */
const MAX_ANY = Math.max(...Object.values(MAX_FILE_BYTES));

class TooLarge extends Error {}

async function readRaw(req: NextApiRequest, cap: number): Promise<Buffer> {
  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && declared > cap) throw new TooLarge();
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer | string>) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
    size += buf.length;
    if (size > cap) throw new TooLarge();
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

function header(req: NextApiRequest, name: string): string {
  const raw = req.headers[name];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value) return '';
  try { return decodeURIComponent(value); } catch { return value; }
}

/** ASCII slug for public/generated (its names are [A-Za-z0-9._-]). */
export function fileSlug(original: string): string {
  const stem = path.basename(original, path.extname(original));
  const slug = stem.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '-').replace(/-+/g, '-').replace(/^[-_]+|[-_]+$/g, '').slice(0, 60);
  return slug || 'file';
}

/** Library name for an imported file: `imp-<sha16>-<slug>.<ext>` (ext lower case, [a-z0-9]). */
export function importedFileName(hash: string, original: string): string {
  const ext = fileExt(original).replace(/[^a-z0-9]/g, '') || 'bin';
  return `imp-${hash.slice(0, 16)}-${fileSlug(original)}.${ext}`;
}

/** UTF-8 text (BOM stripped); falls back to Latin-1 when the bytes are not valid UTF-8. */
export function decodeText(raw: Buffer): string {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(raw);
  } catch {
    text = raw.toString('latin1');
  }
  return text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
}

export interface DocumentText { text?: string; textStatus: 'read' | 'unread'; chars: number; pages?: number; rows?: number; truncated?: boolean }

export function documentText(raw: Buffer, format: string): DocumentText {
  const fmt = format.toLowerCase();
  let text = '';
  let pages: number | undefined;
  let status: 'read' | 'unread' = 'read';
  if (fmt === 'pdf') {
    const pdf = extractPdfText(raw);
    text = pdf.text; pages = pdf.pages || undefined; status = pdf.status;
  } else {
    text = decodeText(raw);
    if (!text.trim()) status = 'unread';
  }
  const truncated = text.length > MAX_DOC_CHARS;
  if (truncated) text = text.slice(0, MAX_DOC_CHARS);
  const rows = fmt === 'csv' && status === 'read' ? csvRowCount(text) : undefined;
  return {
    ...(status === 'read' ? { text } : {}),
    textStatus: status,
    chars: status === 'read' ? text.length : 0,
    ...(pages ? { pages } : {}),
    ...(rows !== undefined ? { rows } : {}),
    ...(truncated ? { truncated } : {}),
  };
}

// ── ffprobe / ffmpeg (optional: a machine without them still imports, just without duration/poster) ─────────

function findTool(name: 'ffprobe' | 'ffmpeg'): string | null {
  for (const dir of ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin']) {
    const p = path.join(dir, name);
    if (existsSync(p)) return p;
  }
  return null;
}

function run(cmd: string, args: string[], timeoutMs = 20_000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => (err ? reject(err) : resolve(String(stdout))));
  });
}

export interface MediaProbe { durationSec?: number; width?: number; height?: number }

/** Parse `ffprobe -print_format json -show_format -show_streams` output. */
export function parseProbe(json: string): MediaProbe {
  try {
    const data = JSON.parse(json) as { format?: { duration?: string }; streams?: { codec_type?: string; width?: number; height?: number; duration?: string }[] };
    const video = data.streams?.find((s) => s.codec_type === 'video' && s.width && s.height);
    const dur = Number(data.format?.duration ?? data.streams?.find((s) => s.duration)?.duration);
    return {
      ...(Number.isFinite(dur) && dur > 0 ? { durationSec: Math.round(dur * 100) / 100 } : {}),
      ...(video ? { width: video.width, height: video.height } : {}),
    };
  } catch {
    return {};
  }
}

async function probe(file: string): Promise<MediaProbe> {
  const ffprobe = findTool('ffprobe');
  if (!ffprobe) return {};
  try {
    return parseProbe(await run(ffprobe, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file]));
  } catch {
    return {};
  }
}

/** First-second frame of a video as a small WebP beside it (`…-poster.webp`); null when ffmpeg is missing/fails. */
async function poster(file: string, dir: string, name: string, owner: string | null): Promise<string | null> {
  const ffmpeg = findTool('ffmpeg');
  if (!ffmpeg) return null;
  const tmp = path.join(os.tmpdir(), `ars-poster-${process.pid}-${Date.now()}.png`);
  try {
    await run(ffmpeg, ['-v', 'error', '-y', '-ss', '0.5', '-i', file, '-frames:v', '1', tmp]).catch(() => run(ffmpeg, ['-v', 'error', '-y', '-i', file, '-frames:v', '1', tmp]));
    const webp = await sharp(tmp).resize(640, 640, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
    const posterName = name.replace(/\.[a-z0-9]+$/, '') + '-poster.webp';
    await fs.writeFile(path.join(dir, posterName), webp, { flag: 'wx' }).catch((e: NodeJS.ErrnoException) => { if (e.code !== 'EEXIST') throw e; });
    if (owner) await fs.writeFile(path.join(dir, ownerSidecarName(posterName)), JSON.stringify(makeOwnerRecord(owner)), { flag: 'wx' }).catch(() => {});
    return `/generated/${posterName}`;
  } catch {
    return null;
  } finally {
    await fs.rm(tmp, { force: true }).catch(() => {});
  }
}

async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const original = header(req, 'x-ars-name') || 'file';
  const declared = Number(req.headers['content-length']);
  const c = classifyFile({ name: original, size: Number.isFinite(declared) ? declared : undefined });
  if ('skip' in c) {
    const code = c.skip === 'empty file' ? 400 : /too large/.test(c.skip) ? 413 : 415;
    return res.status(code).json({ error: `${original}: ${c.skip}` });
  }
  if (c.kind === 'picture') return res.status(415).json({ error: `${original}: pictures go through /api/import/picture` });
  const kind: FileKind = c.kind;

  let raw: Buffer;
  try {
    raw = await readRaw(req, Math.min(MAX_ANY, MAX_FILE_BYTES[kind]));
  } catch (err) {
    if (err instanceof TooLarge) return res.status(413).json({ error: `${original}: too large (max ${Math.round(MAX_FILE_BYTES[kind] / 1024 / 1024)} MB)` });
    return res.status(400).json({ error: 'Could not read the upload' });
  }
  if (raw.length === 0) return res.status(400).json({ error: 'Empty upload' });

  const hash = createHash('sha256').update(raw).digest('hex');
  const name = importedFileName(hash, original);
  const dir = generatedDir();
  await fs.mkdir(dir, { recursive: true });
  const full = path.join(dir, name);
  try {
    await fs.writeFile(full, raw, { flag: 'wx' });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EEXIST') return res.status(500).json({ error: 'Could not save the file' });
  }
  const owner = cleanProjectId(header(req, 'x-ars-project'));
  if (owner) {
    await fs.writeFile(path.join(dir, ownerSidecarName(name)), JSON.stringify(makeOwnerRecord(owner)), { flag: 'wx' }).catch(() => {});
  }

  const base = { url: `/generated/${name}`, name: original, kind, format: c.format.toLowerCase(), bytes: raw.length };
  if (kind === 'document') return res.status(200).json({ ...base, ...documentText(raw, c.format) });
  if (kind === 'video' || kind === 'audio') {
    const info = await probe(full);
    const still = kind === 'video' ? await poster(full, dir, name, owner) : null;
    return res.status(200).json({ ...base, ...info, ...(still ? { poster: still } : {}) });
  }
  return res.status(200).json(base);
}

export default withPrincipal(handler, { allowLocal: true });
