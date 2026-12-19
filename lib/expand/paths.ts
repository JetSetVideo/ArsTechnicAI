// ─────────────────────────────────────────────────────────────────────────────
// Expand Image — local path handling (server only).
//
// The app runs on the artist's own Mac or Ubuntu box, so the expand pipeline
// reads pictures where they live and writes the result beside them. These
// guards keep that to image files outside system folders, and never replace
// an existing file.
// ─────────────────────────────────────────────────────────────────────────────

import os from 'os';
import path from 'path';
import { foldPathName } from '@/lib/files/saveFolder';

/** Formats sharp decodes in the prebuilt binaries on macOS arm64 and Linux x64. */
export const SOURCE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.tif', '.tiff', '.avif', '.gif']);

const BLOCKED_PREFIXES = [
  '/etc/', '/var/', '/usr/', '/bin/', '/sbin/', '/sys/', '/proc/', '/dev/', '/boot/', '/root/',
  '/system/', '/private/etc/', '/private/var/', '/library/', '/applications/',
  'c:/windows/', 'c:/program files/', 'c:/program files (x86)/', 'c:/system/',
];

export class ExpandPathError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

/**
 * Accept what people paste: quotes, `file://` URLs, `~/`, and Terminal-escaped
 * spaces (`My\ Photos`). Returns an absolute, normalised path.
 */
export function cleanUserPath(raw: string): string {
  if (typeof raw !== 'string' || raw.includes('\0')) {
    throw new ExpandPathError('Invalid path');
  }
  let p = raw.trim();
  if ((p.startsWith('"') && p.endsWith('"')) || (p.startsWith("'") && p.endsWith("'"))) p = p.slice(1, -1);
  if (p.startsWith('file://')) {
    try { p = decodeURIComponent(new URL(p).pathname); } catch { /* keep as typed */ }
  }
  if (p.includes('\0')) throw new ExpandPathError('Invalid path');
  if (p === '~') p = os.homedir();
  else if (p.startsWith('~/')) p = path.join(os.homedir(), p.slice(2));
  if (process.platform !== 'win32') p = p.replace(/\\(.)/g, '$1');
  if (!path.isAbsolute(p)) throw new ExpandPathError(`Use a full path (starting with / or ~): ${raw.trim().slice(0, 200)}`);
  return path.normalize(p);
}

export function isSystemPath(abs: string): boolean {
  if (typeof abs !== 'string' || !abs.trim()) return true;
  const unified = path.posix.normalize(abs.replace(/\\/g, '/'));
  // R18 FIX O6: the disk folds names (case + Unicode): compare the folded name, as saveFolder does.
  const lower = foldPathName(unified).replace(/\/+$/, '') + '/';
  if (lower === '/') return true;
  return BLOCKED_PREFIXES.some((prefix) => lower.startsWith(prefix));
}

export function isSourceImage(abs: string): boolean {
  if (typeof abs !== 'string' || abs.includes('\0')) return false;
  return SOURCE_EXTS.has(path.extname(abs).toLowerCase());
}

export function assertReadableImagePath(raw: string): string {
  const abs = cleanUserPath(raw);
  if (isSystemPath(abs)) throw new ExpandPathError('System folders are off limits');
  if (!isSourceImage(abs)) throw new ExpandPathError(`Not a supported picture (${[...SOURCE_EXTS].join(' ')}): ${path.basename(abs)}`);
  return abs;
}

/** A sub-folder name typed in the inspector: one plain segment, no traversal. */
export function cleanSubfolder(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  const clean = s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '').slice(0, 80);
  return clean || 'expanded';
}
