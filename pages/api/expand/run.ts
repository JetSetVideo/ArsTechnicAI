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
 * R18 N1: saves go through save-output's guards (typed + real folder, agent/app folders, write permission — all
 * checked BEFORE the model is called) and every file outside the library is recorded so the card preview shows it.
 * Body `{ checkOnly: true, saveTo, folder?, subfolder?, source }` → 200 { ok, folder, library } (nothing read/written).
 * Model failures are structured: 502 { error, code:'model-unavailable', tried } · 422 { code:'no-picture', billed }.
 * R18 FIX: NB3 Extend ≤ 2K sends the hard mask (result `masked: true`); a paid picture the chosen folder refused is
 * kept in the Library (`keptInLibrary`), or 500 { code:'save-failed', billed } when it could not be written at all.
 * Fallbacks only to models priced at or below the asked one (lib/expand/gemini.ts expandCandidates).
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import { withPrincipal } from '@/lib/auth/requestAuth';
import { canUseLocalPaths } from '@/lib/expand/api';
import { makeGeminiCaller, ModelError, scrub, type UsageSink } from '@/lib/expand/gemini';
import { ExpandPathError } from '@/lib/expand/paths';
import { recordUsage } from '@/lib/usage/ledger';
import { checkExpandTarget, ExpandError, makeExtendCaller, makeNb3MaskCaller, PaidNotSavedError, runExpand, type ExpandRequest } from '@/lib/expand/server';

export const config = { api: { bodyParser: { sizeLimit: '40mb' }, responseLimit: '8mb' } };

const usage: UsageSink = ({ model, tokens, images }) =>
  recordUsage({ model, provider: 'google', feature: 'expand', tokens, images }).then(() => undefined);
// R18 FIX O2: Nano Banana 3 Extend at ≤ 2K carries the hard mask (Interactions); every other call is generateContent.
const callModel = makeExtendCaller(makeGeminiCaller(fetch, usage), makeNb3MaskCaller(fetch, usage));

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
  // R18 N1: library saves get the project's owner sidecar (same header as save-output).
  const hdr = req.headers['x-ars-project'];
  if (typeof body.projectId !== 'string' && typeof hdr === 'string') {
    try { body.projectId = decodeURIComponent(hdr); } catch { /* ignore a bad header */ }
  }
  const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
  try {
    // R18 N1: `{ checkOnly: true }` = the save checks only (owner, typed + real folder, write permission) — no picture
    // read, no model, nothing written. Runners call it before the first paid picture of a batch.
    if ((body as { checkOnly?: unknown }).checkOnly === true) return res.status(200).json({ ok: true, ...(await checkExpandTarget(body)) });
    const result = await runExpand({ ...body }, { callModel, apiKey });
    return res.status(200).json(result);
  } catch (err) {
    // R18 FIX O4: paid, but the picture could not be written anywhere — billed, the runner stops the batch.
    if (err instanceof PaidNotSavedError) return res.status(500).json({ error: scrub(err.message, apiKey), code: 'save-failed', billed: true });
    if (err instanceof ExpandPathError || err instanceof ExpandError) return res.status(err.status).json({ error: err.message });
    if (err instanceof ModelError) {
      return res.status([400, 401, 403, 422, 429].includes(err.status) ? err.status : 502).json({
        error: err.message, model: err.model,
        ...(err.code ? { code: err.code } : {}), ...(err.tried.length ? { tried: err.tried } : {}),
        ...(err.billed ? { billed: true } : {}),
      });
    }
    const message = scrub(err instanceof Error ? err.message : String(err), apiKey);
    return res.status(500).json({ error: message });
  }
}

export default withPrincipal(handler, { allowLocal: true });
