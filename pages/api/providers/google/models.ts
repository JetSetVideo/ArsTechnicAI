/**
 * GET /api/providers/google/models — R16 H2 free probe: which models Google LISTS for the caller's key.
 *
 * Key in the `x-goog-api-key` request header only (never a query param: URLs reach logs). Calls Google ListModels
 * (free, no generation), cached per key hash for 10 min (lib/ai/keyModels.ts). Never logs or echoes the key.
 * → 200 { models: string[], image: GenerateModelId[] (cheapest first), defaultModel, cached }
 * → 400 no key · 401/403/429 mirrored · 502 Google unreachable.
 *
 * Static route: wins over pages/api/providers/[provider]/models.ts for `google` only.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import { withPrincipal } from '@/lib/auth/requestAuth';
import { defaultImageModel, listServedModels, servedImageModels, type FetchLike } from '@/lib/ai/keyModels';

const realFetch: FetchLike = (url, init) => fetch(url, init) as never;

export async function modelsHandler(req: NextApiRequest, res: NextApiResponse, fetchImpl: FetchLike = realFetch) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const raw = req.headers['x-goog-api-key'];
  const apiKey = (Array.isArray(raw) ? raw[0] : raw ?? '').trim();
  if (!apiKey) return res.status(400).json({ error: 'Google API key required — add it in Settings → AI Provider.' });
  try {
    const { ids, cached } = await listServedModels(apiKey, fetchImpl);
    return res.status(200).json({ models: ids, image: servedImageModels(ids), defaultModel: defaultImageModel(ids), cached });
  } catch (err) {
    const status = Number((err as { status?: number })?.status);
    const message = String(err instanceof Error ? err.message : err).split(apiKey).join('***');
    return res.status(status >= 400 && status < 600 ? (status === 400 ? 401 : status) : 502).json({ error: message });
  }
}

export default withPrincipal((req, res) => modelsHandler(req, res), { allowLocal: true });
