/**
 * R18 N1 (lane SAVE) — results always show. Owner only (loopback machine owner, like every local-folder route).
 *
 * POST /api/pipeline/register-saved
 *   Registers the Resize results saved BEFORE R18 (the expand route never recorded them, so the card preview refused
 *   them): every picture an `image-expand` version in a project draft points at (`meta.outputPath` + its preview URL),
 *   only when the folder is allowed (typed + real path), it is a plain file and its bytes are PNG / JPEG / WebP.
 *   → 200 { registered: string[], known: number, skipped: [{ path, reason }] } · 403 non-owner. Idempotent.
 *
 * GET /api/pipeline/register-saved?file=<absolute path>
 *   Why a saved picture (GET save-output?file=) does or does not show, for the card's "Can't show it here — <reason>"
 *   state. Same checks as the preview (a pre-R18 Resize result named by a draft is adopted on the way).
 *   → 200 { ok: true } | { ok: false, reason } · 403 non-owner.
 *
 * Never writes a picture, never reads a draft outside the app's data folder, never calls a model.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import { withPrincipal, type Principal } from '@/lib/auth/requestAuth';
import { canUseLocalPaths } from '@/lib/expand/api';
import { registerDraftPictures, savedPictureState } from '@/lib/files/saveOutput';

export async function handleRegisterSaved(req: NextApiRequest, res: NextApiResponse, principal: Principal) {
  res.setHeader('Cache-Control', 'no-store');
  if (!canUseLocalPaths(principal)) return res.status(403).json({ error: 'Local folders are available to the machine owner only' });
  if (req.method === 'GET') {
    const file = Array.isArray(req.query.file) ? req.query.file[0] : req.query.file;
    return res.status(200).json(await savedPictureState(file));
  }
  if (req.method === 'POST') {
    try {
      return res.status(200).json(await registerDraftPictures());
    } catch {
      return res.status(500).json({ error: 'Could not read the project drafts' });
    }
  }
  res.setHeader('Allow', 'GET, POST');
  return res.status(405).json({ error: 'Method not allowed' });
}

export default withPrincipal(handleRegisterSaved, { allowLocal: true });
