/**
 * Path guards for routes that build file names from request input.
 *
 * `canvas-${projectId}.json` with projectId = "x/../../../anything" used to
 * resolve outside .ars-data (proven: an unauthenticated POST wrote
 * /tmp/ars-poc-*.json). Every id that becomes part of a path goes through
 * isSafeId, and every final path through resolveInside.
 */
import path from 'path';

/** Ids are uuids, cuids or slugs: letters, digits, '-' and '_' — no dots, no separators. */
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;

/**
 * True when `id` is a non-empty string matching SAFE_ID (≤128 chars), with no NUL.
 * Rejects dots and path separators so ids can safely join into filenames.
 */
export function isSafeId(id: unknown): id is string {
  return typeof id === 'string' && !id.includes('\0') && SAFE_ID.test(id);
}

/** Thrown when `resolveInside` would leave its base directory or sees a NUL byte. */
export class UnsafePathError extends Error {
  constructor(message = 'Path escapes its base directory') {
    super(message);
    this.name = 'UnsafePathError';
  }
}

/**
 * Resolve `parts` under `base` and refuse anything that lands outside it.
 * Rejects embedded NUL in `base` or any part. Uses `path.resolve` + prefix
 * check (`root + sep`); when `base` is filesystem root `'/'`, the prefix is
 * `'/'` itself so children under `/` remain valid.
 */
export function resolveInside(base: string, ...parts: string[]): string {
  if (typeof base !== 'string' || base.includes('\0')) {
    throw new UnsafePathError('Path contains NUL byte');
  }
  for (const part of parts) {
    if (typeof part !== 'string' || part.includes('\0')) {
      throw new UnsafePathError('Path contains NUL byte');
    }
  }
  const root = path.resolve(base);
  const target = path.resolve(root, ...parts);
  const prefix = root.endsWith(path.sep) ? root : root + path.sep;
  if (target !== root && !target.startsWith(prefix)) throw new UnsafePathError();
  return target;
}

/**
 * Asset keys (e.g. "disk-gen_portrait_2026-07-01T12-45-13.png") may contain dots.
 * They are only ever database keys and URL segments — never file paths (blobs are
 * named by hash) — but still exclude separators and "..".
 */
const SAFE_ASSET_KEY = /^[A-Za-z0-9][A-Za-z0-9._-]{0,200}$/;

/**
 * True for asset-key strings (≤201 chars) with no NUL, no `..`, and SAFE_ASSET_KEY shape.
 * Unlike `isSafeId`, dots are allowed so generated filenames stay addressable.
 */
export function isSafeAssetKey(id: unknown): id is string {
  return typeof id === 'string' && !id.includes('\0') && SAFE_ASSET_KEY.test(id) && !id.includes('..');
}
