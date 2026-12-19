/**
 * POST /api/cut/run — cut ONE picture into its pieces and save each (lib/cut/server.ts). Free: no model, no key,
 * nothing recorded in the spend ledger.
 *
 * Body: CutRunRequest { source: { dataUrl | url:'/generated/…', name?, originPath? }, params (the Cut card's params),
 *       pieces? (piece numbers still to make), node?, nameTemplate?, saveTo?, folder?, subfolder?, projectId?, dryRun? }
 * → 200 CutRunResult { width, height, of, pieces: [{ piece, of, box, shape, fileName, outputPath, url?, thumb? … }], empty }
 * → 400 bad input · 403 local folders for non-owners · 404 library picture missing · 413 too large · 422 not a picture.
 * Body `{ checkOnly: true, saveTo, folder?, subfolder?, source }` → 200 { ok, folder, library } (save checks only).
 * Saves go through lib/files/saveOutput.ts (R18 rules: never overwrites — `wx`, _2; system/agent/app folders refused;
 * project files get the owner sidecar; files in other folders are recorded so the card can show them).
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import { withPrincipal } from '@/lib/auth/requestAuth';
import { canUseLocalPaths } from '@/lib/expand/api';
import { saveErrorStatus, SaveOutputError } from '@/lib/files/saveOutput';
import { checkCutTarget, CutError, runCut, type CutRunRequest } from '@/lib/cut/server';

export const config = { api: { bodyParser: { sizeLimit: '40mb' }, responseLimit: '16mb' } };

async function handler(req: NextApiRequest, res: NextApiResponse, principal: Parameters<typeof canUseLocalPaths>[0]) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const body = (req.body ?? {}) as CutRunRequest & { checkOnly?: unknown };
  if (!body.source || typeof body.source !== 'object') return res.status(400).json({ error: 'source is required' });
  const owner = canUseLocalPaths(principal);
  if (body.saveTo === 'folder' && !owner) return res.status(403).json({ error: 'Local folders are available to the machine owner only' });
  // A picture's own folder is honoured for the machine owner only; anyone else saves to the project folder.
  if (!owner) {
    delete body.source.originPath;
    if (body.saveTo === 'same' || body.saveTo === 'subfolder') body.saveTo = 'project';
  }
  const hdr = req.headers['x-ars-project'];
  if (typeof body.projectId !== 'string' && typeof hdr === 'string') {
    try { body.projectId = decodeURIComponent(hdr); } catch { /* ignore a bad header */ }
  }
  try {
    if (body.checkOnly === true) return res.status(200).json({ ok: true, ...(await checkCutTarget(body)) });
    return res.status(200).json(await runCut(body));
  } catch (err) {
    if (err instanceof CutError) return res.status(err.status).json({ error: err.message });
    if (err instanceof SaveOutputError) return res.status(saveErrorStatus(err)).json({ error: err.message });
    return res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
}

export default withPrincipal(handler, { allowLocal: true });
