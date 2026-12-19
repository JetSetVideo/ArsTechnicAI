/**
 * GET /api/pipeline/next-names?stems=<JSON array>&count=<n> — R16 FIX K5 (lane FACE, ADV-01/11).
 *
 * Read-only: the file names the next saves into the project LIBRARY would really get, in order (`{v}` resolved, a
 * taken name → `_2`, `_3`…, each answer counting as taken for the next — exactly like consecutive saves). The Generate
 * card face and panel show them on the output line so the line names the file the next run writes, not a guess.
 * The resolving is lane SAFE's `nextFreeNames` (lib/files/saveOutput.ts); this route only checks who asks.
 *
 * `stems`: JSON array of strings (stem with extension, `{v}` kept), at most 60 entries / 8 000 characters.
 * → 200 { names: string[] } · 400 bad input · 403 not the machine owner (same rule as GET save-output) · 405.
 * Nothing is written; no model is called.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import { withPrincipal, type Principal } from '@/lib/auth/requestAuth';
import { canUseLocalPaths } from '@/lib/expand/api';
import { nextFreeNames } from '@/lib/files/saveOutput';
import { NEXT_NAMES_MAX } from '@/lib/files/outputName';

const MAX_QUERY_CHARS = 8000;

/** Parse `stems` (JSON array or repeated params). Null when it is not a short list of non-empty strings. */
export function parseStems(raw: unknown): string[] | null {
  let list: unknown = raw;
  if (Array.isArray(raw)) list = raw.length === 1 ? raw[0] : raw;
  if (typeof list === 'string') {
    if (list.length > MAX_QUERY_CHARS) return null;
    try { list = JSON.parse(list); } catch { return null; }
  }
  if (!Array.isArray(list) || !list.length || list.length > NEXT_NAMES_MAX) return null;
  if (!list.every((s) => typeof s === 'string' && s.trim() && s.length <= 300)) return null;
  return list as string[];
}

export async function handleNextNames(req: NextApiRequest, res: NextApiResponse, principal: Principal) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  // Same rule as GET save-output: file names on this machine are for the machine owner only.
  if (!canUseLocalPaths(principal)) return res.status(403).json({ error: 'File names are available to the machine owner only' });
  const stems = parseStems(req.query.stems);
  if (!stems) return res.status(400).json({ error: `stems must be a JSON list of 1–${NEXT_NAMES_MAX} file names` });
  try {
    return res.status(200).json({ names: await nextFreeNames(stems) });
  } catch {
    return res.status(500).json({ error: 'Could not read the Library' });
  }
}

export default withPrincipal(handleNextNames, { allowLocal: true });
