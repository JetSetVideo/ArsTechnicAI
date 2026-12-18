/**
 * POST /api/pipeline/save-output — write one node output (picture or text) under its rendered name
 * (lib/files/saveOutput.ts). Used by the Generate runner after a model call; it never calls a model itself.
 *
 * Body: SaveOutputRequest { kind, data | url | text, stem, format, saveTo, folder?, subfolder?, originPath?, projectId? }
 * Header `x-ars-project` also sets the owner project (as /api/import/picture).
 * → 200 { outputPath, fileName, folder, url? (library), thumb? (other folders), width, height, bytes, library, fellBack? }
 * → 400 bad input · 403 local folders for non-owners · 404 library picture missing · 413 too large · 422 not a picture.
 * Never overwrites: a taken name becomes name_2, name_3…
 *
 * R15 FIX (lane SHEET):
 * - Body `{ checkOnly: true, saveTo, folder? }` (BRK-08) = the same owner + folder checks, nothing written →
 *   200 { ok: true, folder, library } · 403 / 400 as a real save. Runners call it BEFORE a paid model call.
 * - GET ?file=<absolute path> (ADV-02) = a picture saved to a folder the owner picked, for the card (owner only, png /
 *   jpg / webp, no system folders). The card points here instead of an inline copy, so autosave never copies an
 *   other-folder save into the shared library.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import { withPrincipal, type Principal } from '@/lib/auth/requestAuth';
import { canUseLocalPaths } from '@/lib/expand/api';
import { createReadStream } from 'fs';
import { checkSaveTarget, saveErrorStatus, saveOutput, savedPictureFile, type SaveOutputRequest } from '@/lib/files/saveOutput';

export const config = { api: { bodyParser: { sizeLimit: '45mb' }, responseLimit: '8mb' } };

export async function handleSaveOutput(req: NextApiRequest, res: NextApiResponse, principal: Principal) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET' || req.method === 'HEAD') return servePreview(req, res, principal);
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, HEAD, POST');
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
    if ((body as { checkOnly?: unknown }).checkOnly === true) return res.status(200).json({ ok: true, ...(await checkSaveTarget(request)) });
    return res.status(200).json(await saveOutput(request));
  } catch (err) {
    const status = saveErrorStatus(err);
    return res.status(status).json({ error: status === 500 ? 'Could not save the file' : (err as Error).message });
  }
}

async function servePreview(req: NextApiRequest, res: NextApiResponse, principal: Principal) {
  if (!canUseLocalPaths(principal)) return res.status(403).json({ error: 'Local folders are available to the machine owner only' });
  const file = Array.isArray(req.query.file) ? req.query.file[0] : req.query.file;
  try {
    const pic = await savedPictureFile(file);
    res.setHeader('Content-Type', pic.type);
    res.setHeader('Content-Length', String(pic.size));
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.method === 'HEAD') return res.status(200).end();
    res.status(200);
    createReadStream(pic.abs).on('error', () => res.destroy()).pipe(res);
    return undefined;
  } catch (err) {
    const status = saveErrorStatus(err);
    return res.status(status).json({ error: status === 500 ? 'Could not read the file' : (err as Error).message });
  }
}

export default withPrincipal(handleSaveOutput, { allowLocal: true });
