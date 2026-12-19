/**
 * POST /api/expand/count — R18 FIX O1: how many pictures a Resize card's Source box holds, so the toolbar prices a
 * folder by its files (never as 1 picture). Owner only (loopback), read-only, nothing written.
 *
 * Body: { paths: string[], recursive?: boolean, nameTemplate?: string }
 * → 200 { count, truncated } — the SAME listing /api/expand/list hands the runner (lib/expand/api listPictures),
 *   cached per folder mtime (lib/expand/server countSourcePictures).
 * → 400 bad input · 403 not the machine owner · 405 not POST.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import { withPrincipal } from '@/lib/auth/requestAuth';
import { canUseLocalPaths } from '@/lib/expand/api';
import { countSourcePictures } from '@/lib/expand/server';

export async function countHandler(req: NextApiRequest, res: NextApiResponse, principal: Parameters<typeof canUseLocalPaths>[0]) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!canUseLocalPaths(principal)) return res.status(403).json({ error: 'Local folders are available to the machine owner only' });
  const { paths, recursive, nameTemplate } = (req.body ?? {}) as { paths?: unknown; recursive?: unknown; nameTemplate?: unknown };
  if (!Array.isArray(paths) || paths.length === 0) return res.status(400).json({ error: 'paths must be a non-empty array' });
  if (paths.length > 200) return res.status(400).json({ error: 'Too many paths (max 200)' });
  const lines = paths.filter((p): p is string => typeof p === 'string');
  const out = await countSourcePictures(lines, {
    recursive: recursive === true, nameTemplate: typeof nameTemplate === 'string' ? nameTemplate : undefined,
  });
  return res.status(200).json({ count: out.count, truncated: out.truncated });
}

export default withPrincipal(countHandler, { allowLocal: true });
