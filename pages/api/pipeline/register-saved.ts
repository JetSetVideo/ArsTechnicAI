/**
 * R18 N1 + R18 FIX O5 (lane SAFE) — "Show it here". Owner only (loopback machine owner, like every local-folder route).
 *
 * GET /api/pipeline/register-saved?file=<absolute path>[&projectId=&nodeId=&versionId=]
 *   Why a saved picture (GET save-output?file=) does or does not show, for the card's "Can't show it here — <reason>".
 *   Read-only (never registers). A Resize result saved before R18 that the owner may register answers
 *   { ok: false, reason: 'saved before this version', canRegister: true }.
 *   → 200 { ok: true } | { ok: false, reason, canRegister? } · 403 non-owner.
 *
 * POST /api/pipeline/register-saved  body { file, projectId?, nodeId?, versionId? }
 *   The owner's "Show it here" click: registers THAT one file, only when a project draft's Resize version names it with
 *   its own file name (and the given project / card / version, when sent), the folder is allowed (typed + real path),
 *   and it is a single-link plain file with PNG / JPEG / WebP bytes. The record drops when no draft names the file.
 *   → 200 { ok: true, file, known } · 400 / 404 { error: "<plain sentence>" } · 403 non-owner · 405 other methods.
 *   No bulk registration and no automatic adoption any more (BRK-05).
 *
 * Never writes a picture, never reads a draft outside the app's data folder, never calls a model.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import { withPrincipal, type Principal } from '@/lib/auth/requestAuth';
import { canUseLocalPaths } from '@/lib/expand/api';
import { registerSavedFile, saveErrorStatus, savedPictureState } from '@/lib/files/saveOutput';

const one = (v: unknown): unknown => (Array.isArray(v) ? v[0] : v);

export async function handleRegisterSaved(req: NextApiRequest, res: NextApiResponse, principal: Principal) {
  res.setHeader('Cache-Control', 'no-store');
  if (!canUseLocalPaths(principal)) return res.status(403).json({ error: 'Local folders are available to the machine owner only' });
  if (req.method === 'GET') {
    const q = req.query ?? {};
    return res.status(200).json(await savedPictureState(one(q.file), { projectId: one(q.projectId), nodeId: one(q.nodeId), versionId: one(q.versionId) }));
  }
  if (req.method === 'POST') {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    try {
      return res.status(200).json(await registerSavedFile(body.file, { projectId: body.projectId, nodeId: body.nodeId, versionId: body.versionId }));
    } catch (err) {
      const status = saveErrorStatus(err);
      return res.status(status).json({ error: status === 500 ? 'Could not check the file' : (err as Error).message });
    }
  }
  res.setHeader('Allow', 'GET, POST');
  return res.status(405).json({ error: 'Method not allowed' });
}

export default withPrincipal(handleRegisterSaved, { allowLocal: true });
