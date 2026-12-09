/**
 * POST /api/pipeline/save-output — write one node output (picture or text) under its rendered name
 * (lib/files/saveOutput.ts). Used by the Generate runner after a model call; it never calls a model itself.
 *
 * Body: SaveOutputRequest { kind, data | url | text, stem, format, saveTo, folder?, subfolder?, originPath?, projectId? }
 * Header `x-ars-project` also sets the owner project (as /api/import/picture).
 * → 200 { outputPath, fileName, folder, url? (library), thumb? (other folders), width, height, bytes, library, fellBack? }
 * → 400 bad input · 403 local folders for non-owners · 404 library picture missing · 413 too large · 422 not a picture.
 * Never overwrites: a taken name becomes name_2, name_3…
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import { withPrincipal, type Principal } from '@/lib/auth/requestAuth';
import { canUseLocalPaths } from '@/lib/expand/api';
import { saveErrorStatus, saveOutput, type SaveOutputRequest } from '@/lib/files/saveOutput';

export const config = { api: { bodyParser: { sizeLimit: '45mb' }, responseLimit: '8mb' } };

export async function handleSaveOutput(req: NextApiRequest, res: NextApiResponse, principal: Principal) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const body = (req.body ?? {}) as SaveOutputRequest;
  if (!body || typeof body !== 'object') return res.status(400).json({ error: 'JSON body required' });
  const saveTo = body.saveTo ?? 'project';
  const owner = canUseLocalPaths(principal);
  if (saveTo === 'folder' && !owner) return res.status(403).json({ error: 'Local folders are available to the machine owner only' });
  // A picture's own folder is only honoured for the machine owner; anyone else saves to the project library.
  const request: SaveOutputRequest = { ...body, saveTo };
  if (!owner && (saveTo === 'same' || saveTo === 'subfolder')) { request.saveTo = 'project'; delete request.originPath; }
  const hdr = req.headers['x-ars-project'];
  if (!request.projectId && typeof hdr === 'string') request.projectId = decodeURIComponent(hdr);
  try {
    return res.status(200).json(await saveOutput(request));
  } catch (err) {
    const status = saveErrorStatus(err);
    return res.status(status).json({ error: status === 500 ? 'Could not save the file' : (err as Error).message });
  }
}

export default withPrincipal(handleSaveOutput, { allowLocal: true });
