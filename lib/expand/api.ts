// ─────────────────────────────────────────────────────────────────────────────
// Expand Image — shared API helpers (server only).
// ─────────────────────────────────────────────────────────────────────────────

import fs from 'fs/promises';
import path from 'path';
import sharp from 'sharp';
import type { Principal } from '@/lib/auth/requestAuth';
import { makeOutputMatcher } from './geometry';
import { cleanUserPath, ExpandPathError, isSourceImage, isSystemPath } from './paths';

/**
 * Reading and writing the machine's own folders is for the machine's owner: the loopback principal only
 * (a request from this machine, lib/auth/requestAuth isTrustedLoopback).
 * R16 SEC-06: a signed-in ADMIN is NOT the owner — on a deployed server that role would read and write the
 * server's disk. Admins keep every app feature; local folders, previews and the trash stay with the machine.
 */
export function canUseLocalPaths(principal: Principal): boolean {
  return principal.kind === 'local';
}

export interface ListedPicture {
  path: string;
  name: string;
  folder: string;
  width: number;
  height: number;
  bytes: number;
}

export interface ListResult {
  files: ListedPicture[];
  skippedOutputs: number;
  errors: { path: string; error: string }[];
  truncated: boolean;
}

export const LIST_LIMIT = 500;

/** Resolve pasted files and folders into the pictures to expand (sorted, de-duplicated). */
export async function listPictures(
  rawPaths: string[],
  opts: { recursive?: boolean; nameTemplate?: string; skipOutputs?: boolean; limit?: number } = {},
): Promise<ListResult> {
  const limit = Math.max(1, Math.min(LIST_LIMIT, opts.limit ?? LIST_LIMIT));
  const isOutput = opts.skipOutputs === false ? () => false : makeOutputMatcher(opts.nameTemplate);
  const found = new Map<string, string>(); // abs → folder
  const errors: ListResult['errors'] = [];
  let skippedOutputs = 0;
  let truncated = false;

  const addFile = (abs: string) => {
    if (found.size >= limit) { truncated = true; return; }
    const base = path.basename(abs);
    if (base.startsWith('.')) return;
    if (!isSourceImage(abs)) return;
    if (isOutput(path.basename(abs, path.extname(abs)))) { skippedOutputs += 1; return; }
    found.set(abs, path.dirname(abs));
  };

  const walk = async (dir: string, depth: number) => {
    let entries: import('fs').Dirent[];
    try { entries = await fs.readdir(dir, { withFileTypes: true }); } catch { errors.push({ path: dir, error: 'Folder not readable' }); return; }
    entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    for (const e of entries) {
      if (found.size >= limit) { truncated = true; return; }
      if (e.name.startsWith('.')) continue;
      const abs = path.join(dir, e.name);
      if (e.isFile()) addFile(abs);
      else if (e.isDirectory() && opts.recursive && depth < 6) await walk(abs, depth + 1);
    }
  };

  for (const raw of rawPaths) {
    if (typeof raw !== 'string' || !raw.trim()) continue;
    let abs: string;
    try { abs = cleanUserPath(raw); } catch (err) { errors.push({ path: raw, error: (err as Error).message }); continue; }
    if (isSystemPath(abs)) { errors.push({ path: abs, error: 'System folders are off limits' }); continue; }
    let st: import('fs').Stats;
    try { st = await fs.stat(abs); } catch { errors.push({ path: abs, error: 'Not found' }); continue; }
    if (st.isDirectory()) await walk(abs, 0);
    else if (st.isFile()) {
      if (!isSourceImage(abs)) errors.push({ path: abs, error: `Unsupported type ${path.extname(abs) || '(none)'}` });
      else found.set(abs, path.dirname(abs)); // a file named explicitly is always taken
    }
  }

  const files: ListedPicture[] = [];
  for (const [abs, folder] of found) {
    try {
      const [meta, st] = await Promise.all([sharp(abs).metadata(), fs.stat(abs)]);
      if (!meta.width || !meta.height) throw new Error('no size');
      const swap = (meta.orientation ?? 1) >= 5; // EXIF 5–8 = rotated 90°
      files.push({
        path: abs, name: path.basename(abs), folder,
        width: swap ? meta.height : meta.width,
        height: swap ? meta.width : meta.height,
        bytes: st.size,
      });
    } catch {
      errors.push({ path: abs, error: 'Could not read the picture' });
    }
  }
  return { files, skippedOutputs, errors, truncated };
}

export function pathErrorStatus(err: unknown): number {
  if (err instanceof ExpandPathError) return err.status;
  return 500;
}
