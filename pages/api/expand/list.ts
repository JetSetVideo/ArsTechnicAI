/**
 * POST /api/expand/list — the pictures an Expand Image node will process.
 *
 * Body: { paths: string[] (files and/or folders, as pasted), recursive?: boolean,
 *         nameTemplate?: string, skipOutputs?: boolean (default true) }
 * → 200 { files: [{ path, name, folder, width, height, bytes }], skippedOutputs, errors, truncated }
 * Folders list their pictures (sorted by name); files this node wrote earlier
 * (matching the name template) are skipped so a re-run does not expand them again.
 * Owner over loopback, or a signed-in admin (lib/expand/api.ts).
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import { withPrincipal } from '@/lib/auth/requestAuth';
import { canUseLocalPaths, listPictures } from '@/lib/expand/api';

async function handler(req: NextApiRequest, res: NextApiResponse, principal: Parameters<typeof canUseLocalPaths>[0]) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!canUseLocalPaths(principal)) return res.status(403).json({ error: 'Local folders are available to the machine owner only' });
  const { paths, recursive, nameTemplate, skipOutputs } = (req.body ?? {}) as {
    paths?: unknown; recursive?: unknown; nameTemplate?: unknown; skipOutputs?: unknown;
  };
  if (!Array.isArray(paths) || paths.length === 0) return res.status(400).json({ error: 'paths must be a non-empty array' });
  if (paths.length > 200) return res.status(400).json({ error: 'Too many paths (max 200)' });
  const result = await listPictures(paths.filter((p): p is string => typeof p === 'string'), {
    recursive: recursive === true,
    nameTemplate: typeof nameTemplate === 'string' ? nameTemplate : undefined,
    skipOutputs: skipOutputs !== false,
  });
  return res.status(200).json(result);
}

export default withPrincipal(handler, { allowLocal: true });
