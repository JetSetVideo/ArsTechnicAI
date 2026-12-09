/**
 * Trash bin for Explorer deletes.
 *   GET                                   → { items: TrashRecord[] }
 *   POST { action: 'trash', filename?, name, folderPath, asset? } → { item }
 *   POST { action: 'restore', id }        → { item }  (item.url = where the file is now)
 *   POST { action: 'purge', id }          → { ok: true }  (deleted for good)
 * Moving files on disk is for the machine owner only (same rule as local folders in Resize).
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import { withPrincipal, type Principal } from '@/lib/auth/requestAuth';
import { canUseLocalPaths } from '@/lib/expand/api';
import { listTrash, purgeItem, restoreItem, trashItem, TrashError } from '@/lib/storage/trash';

async function handler(req: NextApiRequest, res: NextApiResponse, principal: Principal) {
  if (!canUseLocalPaths(principal)) return res.status(403).json({ error: 'The trash is available to the machine owner only' });
  try {
    if (req.method === 'GET') return res.status(200).json({ items: await listTrash() });
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      return res.status(405).json({ error: 'Method not allowed' });
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (body.action === 'trash') return res.status(200).json({ item: await trashItem(body) });
    if (body.action === 'restore') return res.status(200).json({ item: await restoreItem(body.id) });
    if (body.action === 'purge') { await purgeItem(body.id); return res.status(200).json({ ok: true }); }
    return res.status(400).json({ error: 'Unknown action' });
  } catch (err) {
    if (err instanceof TrashError) return res.status(err.status).json({ error: err.message });
    console.error('[trash]', err);
    return res.status(500).json({ error: 'Trash operation failed' });
  }
}

export default withPrincipal(handler, { allowLocal: true });
