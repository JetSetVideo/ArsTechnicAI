// ─────────────────────────────────────────────────────────────────────────────
// Trash bin for Explorer deletes (server side).
//
// Deleting a picture in the Explorer used to drop it from the tree only: the file stayed in
// public/generated and the disk scan (hooks/useDiskReconciliation.ts) listed it again on the
// next load. Now the file (and its `.<name>.owner.json` sidecar) MOVES to
// `.ars-data/trash/<id>/`, with a manifest that remembers where it was listed, so History →
// Trash can put it back exactly, or delete it for good.
//
// Entries without a file (inline pictures, prompts) are trashed as a manifest only, so they can
// still be restored into the tree.
// ─────────────────────────────────────────────────────────────────────────────

import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';

export interface TrashRecord {
  id: string;
  /** File name in public/generated, when the item was a file. */
  filename?: string;
  /** Explorer label (asset name). */
  name: string;
  /** Explorer folder it was listed in (e.g. /projects/x/generated). */
  folderPath: string;
  /** The Explorer asset record, so restore lists it the same way (large inline data is dropped). */
  asset?: Record<string, unknown>;
  trashedAt: number;
  sizeBytes?: number;
}

export class TrashError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

export interface TrashDirs { generatedDir: string; trashDir: string }

export const defaultTrashDirs = (): TrashDirs => ({
  generatedDir: path.join(process.cwd(), 'public', 'generated'),
  trashDir: path.join(process.cwd(), '.ars-data', 'trash'),
});

const ownerSidecar = (name: string) => `.${name}.owner.json`;
const ID_RE = /^[a-z0-9-]{8,64}$/;

/** A bare, visible file name inside public/generated — no paths, no dotfiles. */
export function safeGeneratedName(name: unknown): string {
  if (typeof name !== 'string' || !name || name.length > 255) throw new TrashError('Bad file name');
  const base = path.basename(name);
  if (base !== name || base.startsWith('.') || base.includes('\0')) throw new TrashError('Bad file name');
  return base;
}

/** `/generated/x.png`, `/api/files/generated/x.png` (optionally with ?query) → `x.png`; anything else → null. */
export function generatedNameFromUrl(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  const m = /^\/(?:api\/files\/)?generated\/([^/?#]+)(?:[?#].*)?$/.exec(url);
  if (!m) return null;
  try { return safeGeneratedName(decodeURIComponent(m[1])); } catch { return null; }
}

/** Large inline pictures are not worth keeping in a manifest (the file is the picture). */
function slimAsset(asset: unknown): Record<string, unknown> | undefined {
  if (!asset || typeof asset !== 'object') return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(asset as Record<string, unknown>)) {
    if (typeof v === 'string' && v.startsWith('data:') && v.length > 400_000) continue;
    out[k] = v;
  }
  return out;
}

async function exists(p: string): Promise<boolean> {
  try { await fs.access(p); return true; } catch { return false; }
}

async function move(from: string, to: string): Promise<void> {
  try { await fs.rename(from, to); }
  catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EXDEV') throw err;
    await fs.copyFile(from, to);
    await fs.unlink(from);
  }
}

export async function trashItem(
  input: { filename?: unknown; name?: unknown; folderPath?: unknown; asset?: unknown },
  dirs: TrashDirs = defaultTrashDirs(),
): Promise<TrashRecord> {
  const filename = input.filename === undefined || input.filename === null ? undefined : safeGeneratedName(input.filename);
  const name = typeof input.name === 'string' && input.name.trim() ? input.name.trim().slice(0, 255) : filename;
  if (!name) throw new TrashError('Nothing to trash');
  const folderPath = typeof input.folderPath === 'string' && input.folderPath.startsWith('/') ? input.folderPath.slice(0, 1024) : '/';

  const id = `${Date.now().toString(36)}-${crypto.randomBytes(6).toString('hex')}`;
  const dir = path.join(dirs.trashDir, id);
  await fs.mkdir(dir, { recursive: true });
  let sizeBytes: number | undefined;
  let movedFile: string | undefined;

  if (filename) {
    const src = path.join(dirs.generatedDir, filename);
    if (await exists(src)) {
      sizeBytes = (await fs.stat(src)).size;
      await move(src, path.join(dir, filename));
      movedFile = filename;
      const side = path.join(dirs.generatedDir, ownerSidecar(filename));
      if (await exists(side)) await move(side, path.join(dir, ownerSidecar(filename)));
    }
  }

  const record: TrashRecord = {
    id, name, folderPath, trashedAt: Date.now(),
    ...(movedFile ? { filename: movedFile } : {}),
    ...(sizeBytes !== undefined ? { sizeBytes } : {}),
    ...(slimAsset(input.asset) ? { asset: slimAsset(input.asset) } : {}),
  };
  await fs.writeFile(path.join(dir, 'record.json'), JSON.stringify(record, null, 2));
  return record;
}

export async function listTrash(dirs: TrashDirs = defaultTrashDirs()): Promise<TrashRecord[]> {
  let names: string[] = [];
  try { names = await fs.readdir(dirs.trashDir); } catch { return []; }
  const out: TrashRecord[] = [];
  for (const n of names) {
    if (!ID_RE.test(n)) continue;
    try { out.push(JSON.parse(await fs.readFile(path.join(dirs.trashDir, n, 'record.json'), 'utf8')) as TrashRecord); }
    catch { /* half-written or foreign folder: skip */ }
  }
  return out.sort((a, b) => b.trashedAt - a.trashedAt);
}

async function readRecord(id: unknown, dirs: TrashDirs): Promise<TrashRecord> {
  if (typeof id !== 'string' || !ID_RE.test(id)) throw new TrashError('Bad trash id');
  try { return JSON.parse(await fs.readFile(path.join(dirs.trashDir, id, 'record.json'), 'utf8')) as TrashRecord; }
  catch { throw new TrashError('Not in the trash', 404); }
}

/** First free name: x.png → x (restored).png → x (restored 2).png */
async function freeName(dir: string, name: string): Promise<string> {
  if (!(await exists(path.join(dir, name)))) return name;
  const ext = path.extname(name); const stem = path.basename(name, ext);
  for (let i = 1; i < 1000; i++) {
    const candidate = `${stem} (restored${i > 1 ? ` ${i}` : ''})${ext}`;
    if (!(await exists(path.join(dir, candidate)))) return candidate;
  }
  throw new TrashError('No free name to restore to', 409);
}

/** Moves the file back (renamed if the name was taken meanwhile) and returns the record with the final name/url. */
export async function restoreItem(id: unknown, dirs: TrashDirs = defaultTrashDirs()): Promise<TrashRecord & { url?: string }> {
  const record = await readRecord(id, dirs);
  const dir = path.join(dirs.trashDir, record.id);
  let url: string | undefined;
  let filename = record.filename;
  if (filename) {
    const held = path.join(dir, filename);
    if (await exists(held)) {
      await fs.mkdir(dirs.generatedDir, { recursive: true });
      const target = await freeName(dirs.generatedDir, filename);
      await move(held, path.join(dirs.generatedDir, target));
      const side = path.join(dir, ownerSidecar(filename));
      if (await exists(side)) await move(side, path.join(dirs.generatedDir, ownerSidecar(target)));
      filename = target;
      url = `/generated/${encodeURIComponent(target)}`;
    }
  }
  await fs.rm(dir, { recursive: true, force: true });
  return { ...record, ...(filename ? { filename } : {}), ...(url ? { url } : {}) };
}

export async function purgeItem(id: unknown, dirs: TrashDirs = defaultTrashDirs()): Promise<void> {
  const record = await readRecord(id, dirs);
  await fs.rm(path.join(dirs.trashDir, record.id), { recursive: true, force: true });
}
