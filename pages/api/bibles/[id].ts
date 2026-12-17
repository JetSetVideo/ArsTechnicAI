/**
 * R14 lane STUDIO-BRIDGE — one saved Character Bible.
 * GET    /api/bibles/<id> → SavedBible (this owner's only; 404 otherwise — other owners' ids are not revealed)
 * DELETE /api/bibles/<id> → { deleted: true } (the JSON + its sidecar; the pictures/voices stay in the library)
 * PATCH  /api/bibles/<id> { scope: 'library' | 'project', projectId? } → { id, name, scope, projectId? }
 *   R15.2 FIX F4: "Move to the library" / "Move to this project" — the ONLY way a saved copy changes scope. Moving into
 *   or out of a project needs the caller's open project (`x-ars-project`) to be that project.
 */
import fs from 'fs/promises';
import path from 'path';
import type { NextApiRequest, NextApiResponse } from 'next';
import { withPrincipal, type Principal } from '@/lib/auth/requestAuth';
import { generatedDir } from '@/lib/storage/generatedFiles';
import { makeOwnerRecord, ownerSidecarName } from '@/lib/storage/reconcileRules';
import { isSavedBibleId, scopeOf, type SavedBible } from '@/lib/assets/bibleFiles';
import { callerProject, findSavedBible, ownerKey } from './index';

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
  if (req.method === 'PATCH') {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    if (body.scope !== 'project' && body.scope !== 'library') return res.status(400).json({ error: 'Invalid scope' });
    const from = scopeOf(found.saved);
    const here = await callerProject(undefined, req.headers['x-ars-project']);
    if (from.scope === 'project' && here !== from.projectId) return res.status(403).json({ error: 'This copy is saved in another project: open that project to move it' });
    let to: { scope: 'library' } | { scope: 'project'; projectId: string };
    if (body.scope === 'project') {
      const target = await callerProject(body.projectId, req.headers['x-ars-project']);
      if (!target) return res.status(400).json({ error: 'Open a saved project first: this project has no saved draft yet' });
      to = { scope: 'project', projectId: target };
    } else {
      to = { scope: 'library' };
    }
    const { scope: _s, projectId: _p, ...rest } = found.saved;
    const next: SavedBible = { ...rest, savedAt: Date.now(), ...(to.scope === 'project' ? to : {}) };
    await fs.writeFile(path.join(generatedDir(), found.file), JSON.stringify(next, null, 2), { flag: 'w' });
    if (to.scope === 'project') {
      await fs.writeFile(path.join(generatedDir(), ownerSidecarName(found.file)), JSON.stringify(makeOwnerRecord(to.projectId)), { flag: 'w' }).catch(() => {});
    }
    return res.status(200).json({ id: found.saved.id, name: found.saved.name, ...to });
  }
  res.setHeader('Allow', 'GET, DELETE, PATCH');
  return res.status(405).json({ error: 'Method not allowed' });
}

export default withPrincipal(handler, { allowLocal: true });
