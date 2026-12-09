/**
 * Trash bin for Explorer deletes.
 *   GET                                   → { items: TrashRecord[] }
 *   POST { action: 'trash', filename?, name, folderPath, asset? } → { item }
 *   POST { action: 'restore', id }        → { item }  (item.url = where the file is now)
 *   POST { action: 'purge', id }          → { ok: true }  (deleted for good)
 * Moving files on disk is for the machine owner only (same rule as local folders in Resize).
 *
 * Project picture records (G2, `.ars-data/held-pictures-*.json`) follow the file: a trash MARKS
 * their entries (hidden, not forgotten), a restore unmarks them so the picture is back in every
 * project folder that listed it (D2), a purge drops them. A record failure never fails the trash op.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import { withPrincipal, type Principal } from '@/lib/auth/requestAuth';
import { canUseLocalPaths } from '@/lib/expand/api';
import { listTrash, purgeItem, restoreItem, trashItem, TrashError } from '@/lib/storage/trash';
import { dropTrashedEverywhere, markTrashedEverywhere, restoreTrashedEverywhere } from '@/pages/api/workspace/canvas-pictures-record';

async function quietly(job: () => Promise<unknown>): Promise<void> {
  try { await job(); } catch (err) { console.error('[trash] picture records', err); }
}

async function handler(req: NextApiRequest, res: NextApiResponse, principal: Principal) {
  if (!canUseLocalPaths(principal)) return res.status(403).json({ error: 'The trash is available to the machine owner only' });
  try {
    if (req.method === 'GET') return res.status(200).json({ items: await listTrash() });
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      return res.status(405).json({ error: 'Method not allowed' });
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (body.action === 'trash') {
      const item = await trashItem(body);
      if (item.filename) await quietly(() => markTrashedEverywhere(item.filename!, item.id));
      return res.status(200).json({ item });
    }
    if (body.action === 'restore') {
      const item = await restoreItem(body.id);
      await quietly(() => restoreTrashedEverywhere(item.id, item.url));
      return res.status(200).json({ item });
    }
    if (body.action === 'purge') {
      await purgeItem(body.id);
      if (typeof body.id === 'string') await quietly(() => dropTrashedEverywhere(body.id as string));
      return res.status(200).json({ ok: true });
    }
    return res.status(400).json({ error: 'Unknown action' });
  } catch (err) {
    if (err instanceof TrashError) return res.status(err.status).json({ error: err.message });
    console.error('[trash]', err);
    return res.status(500).json({ error: 'Trash operation failed' });
  }
}

export default withPrincipal(handler, { allowLocal: true });
