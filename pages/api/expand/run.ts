/**
 * POST /api/expand/run — expand ONE picture and save it (lib/expand/server.ts).
 *
 * Body: ExpandRequest (source.path on this machine, or source.dataUrl from the canvas)
 *       + apiKey (the user's Google key, as /api/pipeline/generate takes it).
 * → 200 ExpandResult { outputPath, fileName, folder, canvas, rect, model, thumb, … }
 *   (with dryRun: the plan only — sizes, prompt, file name — nothing generated or written)
 * → 400 bad input · 403 local paths for non-owners · 404 missing source · 422 undecodable
 * → 401/403/429 mirrored from Google · 502 no model produced an image.
 * The result is never written over an existing file: name_2, name_3… instead.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import { withPrincipal } from '@/lib/auth/requestAuth';
import { canUseLocalPaths } from '@/lib/expand/api';
import { makeGeminiCaller, ModelError, scrub } from '@/lib/expand/gemini';
import { ExpandPathError } from '@/lib/expand/paths';
import { recordUsage } from '@/lib/usage/ledger';
import { ExpandError, runExpand, type ExpandRequest } from '@/lib/expand/server';

export const config = { api: { bodyParser: { sizeLimit: '40mb' }, responseLimit: '8mb' } };

const callModel = makeGeminiCaller(fetch, ({ model, tokens, images }) =>
  recordUsage({ model, provider: 'google', feature: 'expand', tokens, images }).then(() => undefined));

async function handler(req: NextApiRequest, res: NextApiResponse, principal: Parameters<typeof canUseLocalPaths>[0]) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const body = (req.body ?? {}) as ExpandRequest & { apiKey?: string };
  if (!body.source || typeof body.source !== 'object') return res.status(400).json({ error: 'source is required' });
  const owner = canUseLocalPaths(principal);
  if ((typeof body.source.path === 'string' || body.saveTo === 'folder') && !owner) {
    return res.status(403).json({ error: 'Local folders are available to the machine owner only' });
  }
  // A wired picture's folder (source.originPath) is only honoured for the machine owner; otherwise it saves to the library.
  if (!owner) delete body.source.originPath;
  const hasFolder = typeof body.source.path === 'string' || typeof body.source.originPath === 'string';
  if (!hasFolder && (body.saveTo === 'same' || body.saveTo === 'subfolder' || body.saveTo === undefined)) body.saveTo = 'library';
  const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
  try {
    const result = await runExpand({ ...body }, { callModel, apiKey });
    return res.status(200).json(result);
  } catch (err) {
    if (err instanceof ExpandPathError || err instanceof ExpandError) return res.status(err.status).json({ error: err.message });
    if (err instanceof ModelError) return res.status([400, 401, 403, 429].includes(err.status) ? err.status : 502).json({ error: err.message, model: err.model });
    const message = scrub(err instanceof Error ? err.message : String(err), apiKey);
    return res.status(500).json({ error: message });
  }
}

export default withPrincipal(handler, { allowLocal: true });
