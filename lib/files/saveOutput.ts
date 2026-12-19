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
import { constants as fsConstants } from 'fs';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import { sanitizeStem, uniqueName } from '@/lib/expand/geometry';
import { cleanUserPath, ExpandPathError, isSystemPath } from '@/lib/expand/paths';
import { generatedDir, isGeneratedName, generatedPath } from '@/lib/storage/generatedFiles';
import { cleanProjectId, makeOwnerRecord, ownerSidecarName } from '@/lib/storage/reconcileRules';
import { cleanSubfolderText, hasVersionToken, libraryStem, nextVersion, outputFormat, versionPattern, withVersion, VERSION_TOKEN, type OutputFormat } from './outputName';
import { isBlockedFolder } from './saveFolder';

// W10 FIX safety: the pure rules (client-safe) live in ./saveFolder — the plan and the runner check the folder with
// them BEFORE paying; this server keeps refusing with the same rules.
export { checkSaveFolder, isBlockedFolder } from './saveFolder';

/**
 * R16 FIX K7: the app's own checkout (process.cwd(): code, public/, .ars-data) and ARS_DATA_DIR are never an
 * "Another folder" target. The library (public/generated) is written only through its own branch.
 */
export function appRoots(): string[] {
  return [process.cwd(), process.env.ARS_DATA_DIR ?? ''].filter((r) => r.trim().length > 0);
}

/** Server folder guard: the old expand blocklist + ~/Library, /private, dot-folders, the app (lib/files/saveFolder.ts). */
const offLimits = (folder: string): boolean => isSystemPath(folder) || isBlockedFolder(folder, os.homedir(), appRoots());
/** R18 N1: the same typed-path guard for Resize (lib/expand/server.ts) — one rule for every save. */
export const isOffLimitsFolder = offLimits;

// ── R16 SEC-04/05: real paths, not typed paths ───────────────────────────────
// The typed path is only half the story: `/Volumes/Macintosh HD` links to `/`, a folder can be a symlink into
// ~/Library… Every server decision runs again on the REAL path: the deepest existing ancestor is resolved with
// realpath and the part that does not exist yet is appended. macOS shows /tmp as /private/tmp: that one alias is
// mapped back (typed /tmp is allowed, typed /private is not).
function macAlias(real: string): string {
  return real === '/private/tmp' || real.startsWith('/private/tmp/') ? real.slice('/private'.length) : real;
}

/** The real path of `abs` (existing part resolved, missing tail kept), or null when nothing on the way resolves. */
export async function realPathOf(abs: string): Promise<string | null> {
  let cur = path.resolve(abs);
  const tail: string[] = [];
  for (let i = 0; i < 64; i += 1) {
    try {
      const real = await fs.realpath(cur);
      return macAlias(tail.length ? path.join(real, ...tail.reverse()) : real);
    } catch {
      const up = path.dirname(cur);
      if (up === cur) return null;
      tail.push(path.basename(cur));
      cur = up;
    }
  }
  return null;
}

/** Throws when the folder's REAL location is a system / blocked folder (typed path already checked). */
export async function assertRealFolder(folder: string): Promise<string> {
  const real = await realPathOf(folder);
  const home = await fs.realpath(os.homedir()).catch(() => os.homedir());
  const roots = await Promise.all(appRoots().map((r) => fs.realpath(r).then(macAlias).catch(() => r)));
  if (!real || isSystemPath(real) || isBlockedFolder(real, home, [...appRoots(), ...roots])) throw new SaveOutputError('System folders are off limits');
  return real;
}

/**
 * R16 SEC-07: can this process write there? The folder itself when it exists, else the nearest existing parent
 * (the save creates the rest). Throws a plain sentence; nothing is written.
 */
export async function assertWritableFolder(folder: string): Promise<void> {
  let cur = path.resolve(folder);
  for (let i = 0; i < 64; i += 1) {
    const st = await fs.stat(cur).catch(() => null);
    // R18 FIX (BRK-04 P1): a link whose target is missing used to pass (the climb went past it) and the save then
    // failed with EEXIST AFTER the paid call. Refuse it here, before anything is sent.
    if (!st && (await fs.lstat(cur).catch(() => null))?.isSymbolicLink()) {
      throw new SaveOutputError(`Save to: “${cur}” is a link to a folder that is not there. Pick another folder. Nothing was sent.`);
    }
    if (st) {
      if (!st.isDirectory()) throw new SaveOutputError(`Save to: “${cur}” is a file, not a folder. Nothing was sent.`);
      try { await fs.access(cur, fsConstants.W_OK); } catch {
        throw new SaveOutputError(`Save to: no permission to write in “${cur}”. Pick another folder. Nothing was sent.`, 403);
      }
      return;
    }
    const up = path.dirname(cur);
    if (up === cur) break;
    cur = up;
  }
  throw new SaveOutputError(`Save to: “${folder}” cannot be reached. Nothing was sent.`);
}

// ── R16 SEC-05: the preview only shows files this app saved ─────────────────
// Every picture written outside the library is recorded (real path) in .ars-data/saved-outputs.jsonl; GET ?file=
// serves a file only when it is listed, is a plain file (no symlink) and starts with real picture bytes.
// Under vitest the list stays in memory unless ARS_DATA_DIR is set (no writes into the repo's .ars-data).
//
// R18 FIX O5: two kinds of line. `{path, at}` (no `how`) = a file this app wrote (save-output, Resize since R18 —
// lines written before R18 FIX have this shape too and keep meaning "show it"). `{path, at, how:'registered', file}` =
// a picture the owner asked to show with "Show it here" (a Resize result saved before R18); it is dropped as soon as
// no project draft names it any more (`file` = the path as the draft wrote it).
type SavedRecord = { how: 'saved' } | { how: 'registered'; file: string };
const SAVED = new Map<string, SavedRecord>();
let savedLoaded: Promise<void> | null = null;
/** Ledger writes run one after the other (append / drop never interleave). */
let ledgerQueue: Promise<unknown> = Promise.resolve();
function savedLedgerPath(): string | null {
  if (process.env.ARS_DATA_DIR) return path.join(process.env.ARS_DATA_DIR, 'saved-outputs.jsonl');
  if (process.env.NODE_ENV === 'test' || process.env.VITEST) return null;
  return path.join(process.cwd(), '.ars-data', 'saved-outputs.jsonl');
}
function recordOfLine(j: unknown): SavedRecord {
  const o = (j ?? {}) as { how?: unknown; file?: unknown };
  return o.how === 'registered' && typeof o.file === 'string' ? { how: 'registered', file: o.file } : { how: 'saved' };
}
function loadSaved(): Promise<void> {
  if (savedLoaded) return savedLoaded;
  savedLoaded = (async () => {
    const file = savedLedgerPath();
    if (!file) return;
    const text = await fs.readFile(file, 'utf8').catch(() => '');
    for (const line of text.split('\n')) {
      try {
        const j = JSON.parse(line);
        if (typeof j?.path !== 'string') continue;
        const rec = recordOfLine(j);
        // A plain "saved" line wins over a registration of the same file.
        if (rec.how === 'saved' || !SAVED.has(j.path)) SAVED.set(j.path, rec);
      } catch { /* skip */ }
    }
  })();
  return savedLoaded;
}
function queueLedger<T>(job: () => Promise<T>): Promise<T> {
  const run = ledgerQueue.then(job, job);
  ledgerQueue = run.catch(() => undefined);
  return run;
}
async function appendRecord(real: string, rec: SavedRecord): Promise<void> {
  const file = savedLedgerPath();
  if (!file) return;
  const line = rec.how === 'registered'
    ? { path: real, at: new Date().toISOString(), how: 'registered', file: rec.file }
    : { path: real, at: new Date().toISOString() };
  await queueLedger(async () => {
    await fs.mkdir(path.dirname(file), { recursive: true }).catch(() => {});
    await fs.appendFile(file, `${JSON.stringify(line)}\n`).catch(() => {});
  });
}
export async function rememberSavedFile(abs: string): Promise<void> {
  const real = (await fs.realpath(abs).catch(() => null)) ?? abs;
  await loadSaved();
  if (SAVED.get(real)?.how === 'saved') return;
  SAVED.set(real, { how: 'saved' });
  await appendRecord(real, { how: 'saved' });
}
/** R18 FIX O5: forget a REGISTERED record (memory + ledger file; other lines are kept byte for byte). */
async function dropRegistered(real: string): Promise<void> {
  if (SAVED.get(real)?.how !== 'registered') return;
  SAVED.delete(real);
  const file = savedLedgerPath();
  if (!file) return;
  await queueLedger(async () => {
    const text = await fs.readFile(file, 'utf8').catch(() => null);
    if (text === null) return;
    const keep = text.split('\n').filter((line) => {
      if (!line.trim()) return false;
      try { const j = JSON.parse(line); return !(j?.path === real && recordOfLine(j).how === 'registered'); } catch { return true; }
    });
    const tmp = `${file}.${process.pid}.tmp`;
    await fs.writeFile(tmp, keep.length ? `${keep.join('\n')}\n` : '');
    await fs.rename(tmp, file);
  });
}
/** Test hook. */
export function forgetSavedFiles(): void { SAVED.clear(); savedLoaded = null; }

/** PNG / JPEG / WebP signatures (the only types the preview serves). */
export function pictureTypeOfBytes(head: Buffer): string | null {
  if (head.length >= 8 && head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'image/jpeg';
  if (head.length >= 12 && head.toString('latin1', 0, 4) === 'RIFF' && head.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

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
  /** The picture it came from was lossless (PNG/TIFF…): a WebP output is written lossless (fidelity lane). */
  lossless?: boolean;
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
  /** The `{v}` number written (next free version for that name), when the name had `{v}`. */
  version?: number;
  /** WebP written lossless (lossless source). */
  lossless?: boolean;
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
    if (offLimits(folder)) throw new SaveOutputError('System folders are off limits');
    return { folder, library: false, fellBack: false };
  }
  if (saveTo === 'same' || saveTo === 'subfolder') {
    let dir = '';
    if (typeof req.originPath === 'string' && req.originPath.trim()) {
      try { dir = path.dirname(cleanUserPath(req.originPath)); } catch { dir = ''; }
    }
    // R16 FIX K7: a picture that already lives in the library (its outputPath is in public/generated, inside the
    // app checkout) saves beside itself = into the library, by the library's rules (flat, owner sidecar).
    const lib = path.resolve(generatedDir());
    if (dir && (path.resolve(dir) === lib || path.resolve(dir).startsWith(`${lib}${path.sep}`))) {
      return { folder: generatedDir(), library: true, fellBack: false };
    }
    if (dir) {
      const folder = saveTo === 'subfolder' ? path.join(dir, sub || 'generated') : dir;
      if (offLimits(folder)) throw new SaveOutputError('System folders are off limits');
      return { folder, library: false, fellBack: false };
    }
    return { folder: generatedDir(), library: true, fellBack: true };
  }
  return { folder: generatedDir(), library: true, fellBack: false };
}

/** Exclusive write: `name`, else `stem_2.ext`, `stem_3.ext`… — never replaces a file (copied from lib/expand/server.ts). */
export async function writeExclusive(folder: string, fileName: string, data: Buffer | string): Promise<string> {
  if (offLimits(folder) && path.resolve(folder) !== path.resolve(generatedDir())) throw new SaveOutputError('System folders are off limits');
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

async function encode(buf: Buffer, fmt: OutputFormat, quality = 92, lossless = false): Promise<{ data: Buffer; width: number; height: number }> {
  const q = Math.max(60, Math.min(100, Math.round(Number.isFinite(quality) ? quality : 92)));
  let img = sharp(buf, { limitInputPixels: 120_000_000 }).rotate();
  if (fmt === 'jpg') img = img.flatten({ background: '#ffffff' }).jpeg({ quality: q, mozjpeg: true });
  else if (fmt === 'png') img = img.png({ compressionLevel: 6 });
  // A lossless source (restoration of a PNG scan) is never recompressed lossy.
  else img = lossless ? img.webp({ lossless: true }) : img.webp({ quality: q });
  const out = await img.toBuffer({ resolveWithObject: true });
  return { data: out.data, width: out.info.width, height: out.info.height };
}

export async function saveOutput(req: SaveOutputRequest): Promise<SaveOutputResult> {
  if (!req || (req.kind !== 'image' && req.kind !== 'text')) throw new SaveOutputError('kind must be image | text');
  const { folder, library, fellBack } = resolveOutputFolder(req);
  // R16 SEC-04: the typed folder passed; its REAL location must pass too (no /Volumes/<start disk>/…, no links).
  if (!library) await assertRealFolder(folder);
  const rawStem = typeof req.stem === 'string' ? req.stem : '';
  // `{v}` (next free version for this name) survives cleaning and is resolved against the folder below.
  const clean = (x: string) => (library ? libraryStem(sanitizeStem(x)) : sanitizeStem(x));
  // sanitizeStem keeps braces and libraryStem keeps the `{v}` token, so one rule covers both.
  const stem = clean(rawStem);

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
    try { enc = await encode(await pictureBytes(req), fmt, Number(req.quality ?? 92), req.lossless === true); } catch (err) {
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
  let fileName: string;
  let version: number | undefined;
  if (hasVersionToken(stem)) {
    // Next free version for THIS name (continues from the highest number on disk), exclusive write; a race for the
    // same number moves on to the next one instead of adding _2.
    if (offLimits(folder) && path.resolve(folder) !== path.resolve(generatedDir())) throw new SaveOutputError('System folders are off limits');
    version = nextVersion(stem, taken);
    const re = versionPattern(stem);
    for (let tries = 0; ; tries += 1) {
      const name = `${withVersion(stem, version)}.${ext}`;
      try {
        if (!taken.has(name)) { await fs.mkdir(folder, { recursive: true }); await fs.writeFile(path.join(folder, name), data, { flag: 'wx' }); fileName = name; break; }
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
      }
      if (tries > 200) throw new SaveOutputError('Could not find a free version number', 409);
      try { taken = new Set(await fs.readdir(folder)); } catch { /* keep */ }
      version = Math.max(version + 1, nextVersion(stem, [...taken].filter((f) => re.test(f))));
    }
  } else {
    fileName = await writeExclusive(folder, uniqueName(stem, ext, (f) => taken.has(f)), data);
  }
  const outputPath = path.join(folder, fileName);
  // R16 SEC-05: the card may read this file back through GET ?file= — only files recorded here are served.
  if (!library) await rememberSavedFile(outputPath);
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
    ...(version !== undefined ? { version } : {}),
    ...(req.lossless === true && req.kind === 'image' && ext === 'webp' ? { lossless: true } : {}),
  };
}

// ── R16 FIX K5 (lane SAFE): the names the next saves into the LIBRARY will really get ───────────────────────────
const NAME_EXTS = /\.(webp|png|jpg|jpeg|txt|json|md)$/i;
const MAX_NAMES = 500;

/** "hero_{v}.png" → { stem: 'hero_{v}', ext: 'png' }; a bare stem is a picture (webp, the save default). */
function splitName(raw: string): { stem: string; ext: string } {
  const s = String(raw ?? '');
  const m = NAME_EXTS.exec(s);
  if (!m) return { stem: s, ext: 'webp' };
  const ext = m[1].toLowerCase();
  return { stem: s.slice(0, -m[0].length), ext: ext === 'jpeg' ? 'jpg' : ext };
}

/**
 * Read-only: the file names the next `count` saves into the project library (public/generated) would get, in order.
 * Each entry of `stems` is a stem the runner sends (`{v}` kept) with or without its extension (`.webp|png|jpg|txt|
 * json|md`; none = webp). Entries are used in order and cycle when `count` > stems.length (default count =
 * stems.length, max 500). Same rules as saveOutput: library cleaning (`libraryStem(sanitizeStem())`), `{v}` = next free
 * version for that name against the folder, a taken name → `_2`, `_3`… Each answer counts as taken for the next one,
 * exactly like consecutive saves. Writes nothing; a missing folder = nothing taken.
 */
export async function nextFreeNames(stems: string[], count?: number): Promise<string[]> {
  const list = Array.isArray(stems) ? stems.filter((s) => typeof s === 'string') : [];
  if (!list.length) return [];
  const n = Math.max(0, Math.min(MAX_NAMES, Math.floor(Number.isFinite(count as number) ? (count as number) : list.length)));
  let names: string[] = [];
  try { names = await fs.readdir(generatedDir()); } catch { /* no library yet */ }
  const taken = new Set(names);
  const out: string[] = [];
  for (let i = 0; i < n; i += 1) {
    const { stem: raw, ext } = splitName(list[i % list.length]);
    const stem = libraryStem(sanitizeStem(raw));
    let name: string;
    if (hasVersionToken(stem)) {
      let v = nextVersion(stem, taken);
      name = `${withVersion(stem, v)}.${ext}`;
      while (taken.has(name)) { v += 1; name = `${withVersion(stem, v)}.${ext}`; }
    } else {
      name = uniqueName(stem, ext, (f) => taken.has(f));
    }
    taken.add(name);
    out.push(name);
  }
  return out;
}

const PREVIEW_TYPES: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };

/**
 * R15 FIX ADV-02: a picture saved to a folder the owner picked, read back for the card (GET save-output?file=).
 * Only pictures (png/jpg/webp), never system / blocked folders, never a folder that is not a real file path.
 * Throws SaveOutputError (400/404) otherwise. The route checks the owner first.
 */
export async function savedPictureFile(raw: unknown): Promise<{ abs: string; type: string; size: number }> {
  if (typeof raw !== 'string' || !raw.trim()) throw new SaveOutputError('file is required');
  let abs: string;
  try { abs = cleanUserPath(raw); } catch (err) { throw new SaveOutputError((err as Error).message); }
  if (!PREVIEW_TYPES[path.extname(abs).toLowerCase()]) throw new SaveOutputError('Only saved pictures can be shown');
  if (offLimits(path.dirname(abs))) throw new SaveOutputError('System folders are off limits');
  // R16 SEC-05: never follow a link, check the REAL folder, serve only files this app saved, sniff the bytes.
  const lst = await fs.lstat(abs).catch(() => null);
  if (!lst) throw new SaveOutputError('The saved picture is not there any more', 404);
  if (lst.isSymbolicLink() || !lst.isFile()) throw new SaveOutputError('Only saved pictures can be shown');
  const real = await assertRealFolder(path.dirname(abs)).then((dir) => path.join(dir, path.basename(abs)));
  await loadSaved();
  const realFile = (await fs.realpath(abs).catch(() => real));
  // R18 FIX O5: nothing is adopted here any more (BRK-05). A Resize result saved before R18 shows only after the
  // owner's "Show it here" (registerSavedFile); that record lasts while a project draft still names the file and
  // the file is still a single-link plain file.
  const key = SAVED.has(realFile) ? realFile : macAlias(realFile);
  const rec = SAVED.get(key);
  if (!rec) throw new SaveOutputError(NOT_SAVED, 404);
  if (rec.how === 'registered') {
    const { refs } = await draftIndex();
    if (!refs.has(path.normalize(rec.file)) && !refs.has(path.normalize(abs))) {
      await dropRegistered(key);
      throw new SaveOutputError(NOT_SAVED, 404);
    }
    if (lst.nlink !== 1) throw new SaveOutputError('Only saved pictures can be shown');
  }
  const fh = await fs.open(abs, 'r');
  let head: Buffer;
  try { head = Buffer.alloc(16); await fh.read(head, 0, 16, 0); } finally { await fh.close(); }
  const type = pictureTypeOfBytes(head);
  if (!type) throw new SaveOutputError('Only saved pictures can be shown');
  return { abs: realFile, type, size: lst.size };
}

// ── R18 FIX O5 + O7: "Show it here" — explicit, one-file registration of Resize results saved before R18 ─────────
// Before R18 `/api/expand/run` wrote its own file and never recorded it, so the card's preview (GET ?file=) refuses the
// user's own Resize result. R18 adopted such files AUTOMATICALLY from any project draft (BRK-05: a forged draft made
// any home picture servable for good). Now nothing is adopted on its own: the card shows "Can't show it here — saved
// before this version · Show it here" and the OWNER's click registers THAT one file (POST /api/pipeline/register-saved
// { file }) when ALL of these hold:
//   • a project draft in the app's data folder has a Resize (`image-expand`) version whose `meta.outputPath` is that
//     file, whose card picture is the preview URL for that same path and whose `meta.name` is the file's name
//     (optionally: that project / card / version, when the click names them);
//   • the folder is allowed (typed AND real path: no system / agent / app folder — cloud-sync folders are allowed);
//   • it is a plain file (no symlink) with ONE link (a hard link could be any file's bytes) starting with PNG / JPEG /
//     WebP bytes.
// The record says `how:'registered'` and drops as soon as no draft names the file any more (checked when served).
// O7 (BRK-07): drafts are indexed one file at a time, cached by name + mtime + size; only a changed draft is parsed
// again, concurrent callers share one scan, and a draft over 64 MB is skipped.
const DRAFT_FILE = /^pipeline-(.+)-draft\.json$/;
const MAX_DRAFT_BYTES = 64 * 1024 * 1024;
const PREVIEW_PREFIX = '/api/pipeline/save-output?';
const NOT_SAVED = 'Only pictures this app saved can be shown';
/** The card's reason word for a Resize result saved before R18 that "Show it here" can register. */
export const SAVED_BEFORE_REASON = 'saved before this version';

function draftsDir(): string | null {
  if (process.env.ARS_DATA_DIR) return process.env.ARS_DATA_DIR;
  if (process.env.NODE_ENV === 'test' || process.env.VITEST) return null;
  return path.join(process.cwd(), '.ars-data');
}

/** A Resize version that names a saved file (as the Resize runner wrote it). */
export interface DraftResizeRef { file: string; name: string; projectId: string; nodeId: string; versionId: string }
interface DraftFileIndex { mtimeMs: number; size: number; resize: DraftResizeRef[]; refs: string[] }
interface DraftIndex { resize: DraftResizeRef[]; refs: Set<string>; parsed: number }

const DRAFT_CACHE = new Map<string, DraftFileIndex>();
let draftScan: Promise<DraftIndex> | null = null;
/** Test hook. */
export function forgetDraftIndex(): void { DRAFT_CACHE.clear(); draftScan = null; }

/** The file a version's card picture previews (`/api/pipeline/save-output?file=<path>`), or null. */
function previewedFile(image: unknown): string | null {
  if (typeof image !== 'string' || !image.startsWith(PREVIEW_PREFIX)) return null;
  try { return new URLSearchParams(image.slice(PREVIEW_PREFIX.length)).get('file'); } catch { return null; }
}
const absFile = (p: unknown): string | null => (typeof p === 'string' && path.isAbsolute(p) && !p.includes('\0') ? path.normalize(p) : null);

function indexDraft(fileName: string, text: string): Omit<DraftFileIndex, 'mtimeMs' | 'size'> {
  const resize: DraftResizeRef[] = [];
  const refs = new Set<string>();
  let draft: { projectId?: unknown; nodes?: unknown };
  try { draft = JSON.parse(text); } catch { return { resize, refs: [] }; }
  const projectId = typeof draft?.projectId === 'string' ? draft.projectId : (DRAFT_FILE.exec(fileName)?.[1] ?? '');
  const nodes = Array.isArray(draft?.nodes) ? draft.nodes : [];
  for (const node of nodes as Array<{ id?: unknown; type?: unknown; variants?: unknown }>) {
    if (!node || !Array.isArray(node.variants)) continue;
    for (const v of node.variants as Array<{ id?: unknown; image?: unknown; meta?: Record<string, unknown> }>) {
      const shown = absFile(previewedFile(v?.image));
      const out = absFile(v?.meta?.outputPath);
      if (shown) refs.add(shown);
      if (out) refs.add(out);
      if (node.type !== 'image-expand' || !out || shown !== out) continue;
      resize.push({
        file: out, name: typeof v.meta?.name === 'string' ? v.meta.name : '', projectId,
        nodeId: typeof node.id === 'string' ? node.id : '', versionId: typeof v.id === 'string' ? v.id : '',
      });
    }
  }
  return { resize, refs: [...refs] };
}

async function scanDrafts(): Promise<DraftIndex> {
  const dir = draftsDir();
  if (!dir) return { resize: [], refs: new Set(), parsed: 0 };
  const names = (await fs.readdir(dir).catch(() => [] as string[])).filter((n) => DRAFT_FILE.test(n)).sort();
  const seen = new Set(names);
  for (const k of [...DRAFT_CACHE.keys()]) if (!seen.has(k)) DRAFT_CACHE.delete(k);
  let parsed = 0;
  const resize: DraftResizeRef[] = [];
  const refs = new Set<string>();
  for (const n of names) {
    const st = await fs.stat(path.join(dir, n)).catch(() => null);
    if (!st || !st.isFile() || st.size > MAX_DRAFT_BYTES) { DRAFT_CACHE.delete(n); continue; }
    let entry = DRAFT_CACHE.get(n);
    if (!entry || entry.mtimeMs !== st.mtimeMs || entry.size !== st.size) {
      const text = await fs.readFile(path.join(dir, n), 'utf8').catch(() => null);
      if (text === null) { DRAFT_CACHE.delete(n); continue; }
      entry = { mtimeMs: st.mtimeMs, size: st.size, ...indexDraft(n, text) };
      DRAFT_CACHE.set(n, entry);
      parsed += 1;
    }
    resize.push(...entry.resize);
    for (const r of entry.refs) refs.add(r);
  }
  return { resize, refs, parsed };
}

/** Every draft's Resize refs + every file any draft version names. One scan at a time (callers share it). */
export function draftIndex(): Promise<DraftIndex> {
  if (draftScan) return draftScan;
  const run = scanDrafts().finally(() => { if (draftScan === run) draftScan = null; });
  draftScan = run;
  return run;
}

/** Every picture a Resize version in a project draft says it saved (absolute paths, de-duplicated, read-only). */
export async function draftResizePaths(): Promise<string[]> {
  return [...new Set((await draftIndex()).resize.map((r) => r.file))];
}

/** null when `abs` may join the ledger (allowed folder, single-link plain file, picture bytes), else the plain reason. */
async function adoptRefusal(abs: string): Promise<string | null> {
  if (!PREVIEW_TYPES[path.extname(abs).toLowerCase()]) return 'not a PNG, JPEG or WebP picture';
  if (offLimits(path.dirname(abs))) return 'it is in a system folder';
  const lst = await fs.lstat(abs).catch(() => null);
  if (!lst) return 'the file is not there any more';
  if (lst.isSymbolicLink() || !lst.isFile()) return 'not a plain picture file';
  if (lst.nlink !== 1) return 'not a plain picture file (it is linked to another file)';
  try { await assertRealFolder(path.dirname(abs)); } catch { return 'it is in a system folder'; }
  const fh = await fs.open(abs, 'r').catch(() => null);
  if (!fh) return 'this app cannot read the file';
  const head = Buffer.alloc(16);
  try { await fh.read(head, 0, 16, 0); } finally { await fh.close(); }
  if (!pictureTypeOfBytes(head)) return 'not a PNG, JPEG or WebP picture';
  return null;
}

/** Which card version the click is about (all optional; given = must match). */
export interface ShowItHereWhere { projectId?: unknown; nodeId?: unknown; versionId?: unknown }

/** The draft Resize version that names `abs` with its own file name (and matches `where`), or null. */
async function namingVersion(abs: string, where: ShowItHereWhere = {}): Promise<DraftResizeRef | null> {
  const want = path.normalize(abs);
  const base = path.basename(want);
  const eq = (given: unknown, have: string) => typeof given !== 'string' || !given || given === have;
  const { resize } = await draftIndex();
  return resize.find((r) => r.file === want && r.name === base
    && eq(where.projectId, r.projectId) && eq(where.nodeId, r.nodeId) && eq(where.versionId, r.versionId)) ?? null;
}

export interface ShowItHereResult { ok: true; file: string; known: boolean }

/**
 * POST /api/pipeline/register-saved { file, projectId?, nodeId?, versionId? } — the owner's "Show it here" click.
 * Registers THAT one file (see the rules above). Throws SaveOutputError with the plain reason (404 not named by a
 * draft / not there · 400 refused). Idempotent: an already-shown file answers known:true and writes nothing.
 */
export async function registerSavedFile(raw: unknown, where: ShowItHereWhere = {}): Promise<ShowItHereResult> {
  if (typeof raw !== 'string' || !raw.trim()) throw new SaveOutputError('file is required');
  let abs: string;
  try { abs = cleanUserPath(raw); } catch (err) { throw new SaveOutputError((err as Error).message); }
  await loadSaved();
  const real = (await fs.realpath(abs).catch(() => null)) ?? abs;
  const known = SAVED.get(real) ?? SAVED.get(macAlias(real));
  if (known?.how === 'saved') return { ok: true, file: abs, known: true };
  if (!(await namingVersion(abs, where))) throw new SaveOutputError('No Resize result in your projects is saved under that name', 404);
  const reason = await adoptRefusal(abs);
  if (reason) throw new SaveOutputError(`Can't show it here — ${reason}`, reason.startsWith('the file is not there') ? 404 : 400);
  if (known) return { ok: true, file: abs, known: true };
  SAVED.set(real, { how: 'registered', file: abs });
  await appendRecord(real, { how: 'registered', file: abs });
  return { ok: true, file: abs, known: false };
}

export type SavedPictureState = { ok: true } | { ok: false; reason: string; canRegister?: true };

/**
 * The card's "Can't show it here — <reason>" words for a saved-picture URL that failed to load (never throws).
 * Same checks as the GET preview; `canRegister: true` (+ reason "saved before this version") when "Show it here"
 * would register it. Read-only: never registers anything.
 */
export async function savedPictureState(raw: unknown, where: ShowItHereWhere = {}): Promise<SavedPictureState> {
  try {
    await savedPictureFile(raw);
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg === NOT_SAVED && typeof raw === 'string') {
      try {
        const abs = cleanUserPath(raw);
        if ((await namingVersion(abs, where)) && !(await adoptRefusal(abs))) return { ok: false, reason: SAVED_BEFORE_REASON, canRegister: true };
      } catch { /* fall through */ }
    }
    const reason = /not there any more/i.test(msg) ? 'the file is not there any more (moved, renamed or deleted)'
      : /system folders/i.test(msg) ? 'it is in a system folder'
        : /this app saved/i.test(msg) ? 'this app did not save it'
          : /only saved pictures|full path|invalid path|required/i.test(msg) ? 'not a PNG, JPEG or WebP picture file'
            : 'this app cannot read the file';
    return { ok: false, reason };
  }
}

/**
 * R15 FIX BRK-08: the folder a save WOULD use (same checks as saveOutput), without writing anything.
 * R16 SEC-04/07: async — also checks the REAL folder and that this process can write there (a paid picture must
 * never be refused after the call).
 */
export async function checkSaveTarget(req: Pick<SaveOutputRequest, 'saveTo' | 'folder' | 'subfolder' | 'originPath'>): Promise<{ folder: string; library: boolean }> {
  const { folder, library } = resolveOutputFolder(req);
  if (!library) {
    await assertRealFolder(folder);
    await assertWritableFolder(folder);
  }
  return { folder, library };
}

export function saveErrorStatus(err: unknown): number {
  if (err instanceof SaveOutputError || err instanceof ExpandPathError) return err.status;
  return 500;
}
