/**
 * POST /api/nb3/mask — save the hard mask painted on a Masked Edit node (W7 D4).
 *
 * Body: { mask: PNG data URL } (white = editable, any size ≤ 4096 px per side)
 * → 200 { url: /generated/nb3-mask-<sha>.png, width, height, white }  (binarised, content-addressed)
 * → 400 not a PNG / empty mask · 413 too large · 422 unreadable or too big. Free: no model call.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import { withPrincipal } from '@/lib/auth/requestAuth';
import { MaskError, saveMaskPng } from '@/lib/nb3/maskStore';

export const config = { api: { bodyParser: { sizeLimit: '16mb' } } };

async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const saved = await saveMaskPng((req.body ?? {}).mask);
    return res.status(200).json(saved);
  } catch (err) {
    if (err instanceof MaskError) return res.status(err.status).json({ error: err.message });
    return res.status(500).json({ error: String(err instanceof Error ? err.message : err) });
  }
}

export default withPrincipal(handler, { allowLocal: true });
