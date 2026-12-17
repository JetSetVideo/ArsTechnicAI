/**
 * R14 lane STUDIO-BRIDGE — one saved Character Bible.
 * GET    /api/bibles/<id> → SavedBible (this owner's only; 404 otherwise — other owners' ids are not revealed)
 * DELETE /api/bibles/<id> → { deleted: true } (the JSON + its sidecar; the pictures/voices stay in the library)
 */
import fs from 'fs/promises';
import path from 'path';
import type { NextApiRequest, NextApiResponse } from 'next';
import { withPrincipal, type Principal } from '@/lib/auth/requestAuth';
import { generatedDir } from '@/lib/storage/generatedFiles';
import { ownerSidecarName } from '@/lib/storage/reconcileRules';
import { isSavedBibleId } from '@/lib/assets/bibleFiles';
import { findSavedBible, ownerKey } from './index';

async function handler(req: NextApiRequest, res: NextApiResponse, principal: Principal) {
  const id = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  if (!isSavedBibleId(id)) return res.status(400).json({ error: 'Invalid bible id' });
  const found = await findSavedBible(id);
  if (!found || found.saved.owner !== ownerKey(principal)) return res.status(404).json({ error: 'No saved bible with this id' });
  if (req.method === 'GET') return res.status(200).json(found.saved);
  if (req.method === 'DELETE') {
    await fs.unlink(path.join(generatedDir(), found.file));
    await fs.unlink(path.join(generatedDir(), ownerSidecarName(found.file))).catch(() => {});
    return res.status(200).json({ deleted: true });
  }
  res.setHeader('Allow', 'GET, DELETE');
  return res.status(405).json({ error: 'Method not allowed' });
}

export default withPrincipal(handler, { allowLocal: true });
