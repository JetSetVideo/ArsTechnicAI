/**
 * POST /api/nb3/run — one Nano Banana 3 operation on a node picture.
 *
 * Body: { apiKey, op: Nb3Op without image/mask, image?: data URL, mask?: PNG data URL }
 *   op.kind = edit | layers | cutout | upscale | svg | perceive (lib/nb3/ops.ts)
 * → 200 Nb3Result { images: [{ url: /generated/nb3-…, width, height }], svgUrl?, tokens, cost }
 * → 400 bad op · 401/403/429 mirrored from Google · 502 no image · 504 timeout.
 * Every call (even a failed parse) that Google billed is written to the usage ledger.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import { withPrincipal } from '@/lib/auth/requestAuth';
import { validateOp, type Nb3Op } from '@/lib/nb3/ops';
import { Nb3Error, fromDataUrl, runNb3 } from '@/lib/nb3/server';
import { nb3ErrorResponse } from '@/lib/nb3/errorShape';
import { isModelMissingMessage, optionRefusalSentence, refusedOptionOf, sentExtras, type SentOptions } from '@/lib/pipeline/generateModels';

export const config = { api: { bodyParser: { sizeLimit: '60mb' }, responseLimit: '2mb' } };

async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const body = (req.body ?? {}) as { apiKey?: string; op?: Partial<Nb3Op>; image?: string; mask?: string; refs?: { src: string; label?: string }[] };
  const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
  if (!apiKey) return res.status(400).json({ error: 'Google API key required — add it in Settings → AI Provider.' });
  const image = body.image !== undefined ? fromDataUrl(body.image) : undefined;
  if (body.image !== undefined && !image) return res.status(400).json({ error: 'image must be a PNG/JPEG/WebP data URL' });
  const mask = body.mask !== undefined ? fromDataUrl(body.mask) : undefined;
  if (body.mask !== undefined && !mask) return res.status(400).json({ error: 'mask must be a PNG data URL' });

  let refs: Nb3Op['refs'];
  if (body.refs !== undefined) {
    if (!Array.isArray(body.refs)) return res.status(400).json({ error: 'refs must be an array' });
    refs = [];
    for (const r of body.refs) {
      const img = fromDataUrl(r?.src);
      if (!img) return res.status(400).json({ error: 'each ref must be a PNG/JPEG/WebP data URL' });
      refs.push({ ...img, ...(typeof r.label === 'string' ? { label: r.label } : {}) });
    }
  }
  const v = validateOp({ ...(body.op ?? {}), image, mask, ...(refs ? { refs } : {}) });
  if (!v.ok) return res.status(400).json({ error: v.error });
  try {
    const result = await runNb3(v.op, apiKey);
    return res.status(200).json(result);
  } catch (err) {
    // R12 LK1: a key that cannot reach Nano Banana 3 answers the structured R4 shape (card → "Fix model").
    if (err instanceof Nb3Error) {
      // R17 FIX M1 (BRK-01): a 400 that names an option Nano Banana 3 refused (or any 400 when the op carried R17
      // options) is the request's fault — say which option and how to reset it, never "model unavailable".
      const refusal = optionRefusal(v.op, err.status, err.message);
      if (refusal) return res.status(400).json(refusal);
      const shaped = nb3ErrorResponse(err.status, err.message);
      return res.status(shaped.status).json(shaped.body);
    }
    const message = String(err instanceof Error ? err.message : err).split(apiKey).join('***');
    return res.status(500).json({ error: message });
  }
}

/** R17 FIX M1: the option-refused answer for a failed edit, or null (then the R12 shape applies). Exported for tests. */
export function optionRefusal(op: Partial<Nb3Op>, status: number, message: string): { error: string; code: 'option-refused'; option?: string; model: string; google: string } | null {
  if (op.kind !== 'edit' || status !== 400 || isModelMissingMessage(message)) return null;
  const sent: SentOptions = { thinking: op.thinking, grounding: op.grounding, safety: op.safety, background: op.background, imageSize: op.size, aspectRatio: op.aspectRatio };
  const option = refusedOptionOf(400, message, sent);
  if (!option && !sentExtras({ grounding: op.grounding, safety: op.safety, background: op.background === 'auto' ? undefined : op.background }).length) return null;
  return { error: optionRefusalSentence('nb3', option, sent), code: 'option-refused', ...(option ? { option } : {}), model: 'gemini-nano-banana-3', google: message.slice(0, 500) };
}

export default withPrincipal(handler, { allowLocal: true });
