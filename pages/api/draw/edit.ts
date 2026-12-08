/**
 * POST /api/draw/edit — key-safe forwarder for image edits / generations (lane `genfill`).
 *
 * Body (JSON, ≤ 8 MB):
 *   { provider: 'openai' | 'openai-compatible', baseUrl?: string (compatible only, http/https),
 *     model: string, prompt: string, image?: PNG data URL, mask?: PNG data URL (alpha: transparent = edit),
 *     size?: 'WxH' | 'auto', seed?: number }
 * Header: `x-ars-model-key: <provider key>` — forwarded as `Authorization: Bearer`, never logged, never stored,
 *   never echoed (provider error text is scrubbed of it).
 * → 200 { dataUrl, model }   with image → <base>/images/edits (multipart); without → <base>/images/generations (JSON)
 * → 400 bad input / missing key header · 401 non-local caller without a principal · 405 · 413 body > 8 MB
 * → 401/403/429/400 mirrored from the provider, other provider failures 502.
 * Access mirrors pages/api/telemetry/logs.ts: machine owner over trusted loopback, or a signed-in user.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import { authenticate } from '@/lib/auth/requestAuth';
import { scrubSecret } from '@/lib/draw/ai/errors';
import { isImageDataUrl, isPngDataUrl, joinEndpoint } from '@/lib/draw/ai/math';
import { recordUsage } from '@/lib/usage/ledger';
import { ZERO_TOKENS, tokensFromOpenAIImages } from '@/lib/usage/pricing';

export const config = { api: { bodyParser: false } };

export const MAX_BODY_BYTES = 8 * 1024 * 1024;
export const KEY_HEADER = 'x-ars-model-key';
const OPENAI_BASE = 'https://api.openai.com/v1';
const MAX_RESULT_BYTES = 25 * 1024 * 1024;

class TooLarge extends Error {}

async function readBody(req: NextApiRequest, max: number): Promise<string> {
  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && declared > max) throw new TooLarge();
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer | string>) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
    size += buf.length;
    if (size > max) throw new TooLarge();
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export interface EditBody {
  provider: 'openai' | 'openai-compatible';
  baseUrl?: string;
  model: string;
  prompt: string;
  image?: string;
  mask?: string;
  size?: string;
  seed?: number;
}

/** Validate the parsed body. Returns an error string (400) or the clean body. */
export function validateEditBody(raw: unknown): { ok: true; body: EditBody } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'body must be a JSON object' };
  const b = raw as Record<string, unknown>;
  if (b.provider !== 'openai' && b.provider !== 'openai-compatible') return { ok: false, error: "provider must be 'openai' or 'openai-compatible'" };
  if (typeof b.model !== 'string' || !/^[\w.\-/:@]{1,128}$/.test(b.model)) return { ok: false, error: 'model is required (1-128 chars of [A-Za-z0-9._-/:@])' };
  if (typeof b.prompt !== 'string' || !b.prompt.trim()) return { ok: false, error: 'prompt is required' };
  if (b.prompt.length > 32000) return { ok: false, error: 'prompt too long (max 32000 chars)' };
  if (b.image !== undefined && !isImageDataUrl(b.image)) return { ok: false, error: 'image must be a base64 PNG/JPEG/WebP data URL' };
  if (b.mask !== undefined && !isPngDataUrl(b.mask)) return { ok: false, error: 'mask must be a base64 PNG data URL' };
  if (b.mask !== undefined && b.image === undefined) return { ok: false, error: 'mask needs an image' };
  if (b.size !== undefined && (typeof b.size !== 'string' || !/^(auto|\d{1,4}x\d{1,4})$/.test(b.size))) return { ok: false, error: "size must be 'WxH' or 'auto'" };
  if (b.seed !== undefined && (typeof b.seed !== 'number' || !Number.isFinite(b.seed))) return { ok: false, error: 'seed must be a number' };
  let baseUrl: string | undefined;
  if (b.provider === 'openai-compatible') {
    if (typeof b.baseUrl !== 'string') return { ok: false, error: 'baseUrl is required for openai-compatible' };
    try {
      const u = new URL(b.baseUrl);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('protocol');
      if (u.username || u.password) return { ok: false, error: 'baseUrl must not embed credentials' };
    } catch {
      return { ok: false, error: 'baseUrl must be an http(s) URL' };
    }
    baseUrl = b.baseUrl;
  }
  return {
    ok: true,
    body: {
      provider: b.provider, model: b.model, prompt: b.prompt,
      ...(baseUrl ? { baseUrl } : {}),
      ...(typeof b.image === 'string' ? { image: b.image } : {}),
      ...(typeof b.mask === 'string' ? { mask: b.mask } : {}),
      ...(typeof b.size === 'string' ? { size: b.size } : {}),
      ...(typeof b.seed === 'number' ? { seed: b.seed } : {}),
    },
  };
}

function dataUrlToBlob(dataUrl: string): Blob {
  const m = /^data:([\w/+.-]+);base64,(.*)$/s.exec(dataUrl)!;
  return new Blob([Buffer.from(m[2], 'base64')], { type: m[1] });
}

/** Read the image out of an OpenAI-style images response ({ data: [{ b64_json | url }] }). */
async function extractImage(json: any, key: string): Promise<string | null> {
  const item = json?.data?.[0];
  if (!item) return null;
  if (typeof item.b64_json === 'string' && item.b64_json) return `data:image/png;base64,${item.b64_json}`;
  if (typeof item.url === 'string' && /^https?:\/\//.test(item.url)) {
    const r = await fetch(item.url);
    if (!r.ok) throw new Error(`result download failed (HTTP ${r.status})`);
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > MAX_RESULT_BYTES) throw new Error('result image too large');
    const type = (r.headers.get('content-type') || 'image/png').split(';')[0];
    return `data:${type};base64,${buf.toString('base64')}`;
  }
  void key;
  return null;
}

/** Build the upstream request (exported for tests: URL + headers + body, key only in Authorization). */
export function buildUpstream(body: EditBody, key: string): { url: string; init: RequestInit } {
  const base = body.provider === 'openai' ? OPENAI_BASE : body.baseUrl!;
  const dalle = /^dall-e/i.test(body.model);
  const wantB64 = body.provider === 'openai-compatible' || dalle;
  const headers: Record<string, string> = { Authorization: `Bearer ${key}` };
  if (body.image) {
    const form = new FormData();
    form.append('model', body.model);
    form.append('prompt', body.prompt);
    form.append('n', '1');
    if (body.size) form.append('size', body.size);
    if (wantB64) form.append('response_format', 'b64_json');
    if (body.provider === 'openai-compatible' && typeof body.seed === 'number') form.append('seed', String(body.seed));
    form.append('image', dataUrlToBlob(body.image), 'image.png');
    if (body.mask) form.append('mask', dataUrlToBlob(body.mask), 'mask.png');
    return { url: joinEndpoint(base, '/images/edits'), init: { method: 'POST', headers, body: form } };
  }
  headers['Content-Type'] = 'application/json';
  return {
    url: joinEndpoint(base, '/images/generations'),
    init: {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: body.model, prompt: body.prompt, n: 1,
        ...(body.size ? { size: body.size } : {}),
        ...(wantB64 ? { response_format: 'b64_json' } : {}),
        ...(body.provider === 'openai-compatible' && typeof body.seed === 'number' ? { seed: body.seed } : {}),
      }),
    },
  };
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const principal = await authenticate(req, res, { allowLocal: true });
  if (!principal) return res.status(401).json({ error: 'Authentication required', code: 'UNAUTHORIZED' });

  let text: string;
  try {
    text = await readBody(req, MAX_BODY_BYTES);
  } catch (e) {
    if (e instanceof TooLarge) return res.status(413).json({ error: 'Request too large (max 8 MB). Use a smaller selection.' });
    return res.status(400).json({ error: 'Could not read the request body' });
  }
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { return res.status(400).json({ error: 'Malformed JSON' }); }
  const v = validateEditBody(parsed);
  if (!v.ok) return res.status(400).json({ error: v.error });

  const rawKey = req.headers[KEY_HEADER];
  const key = (Array.isArray(rawKey) ? rawKey[0] : rawKey)?.trim();
  if (!key) return res.status(400).json({ error: `Missing ${KEY_HEADER} header — add the provider key in Settings › AI Models.` });
  if (key.length > 1024 || /[\s\r\n]/.test(key)) return res.status(400).json({ error: `Malformed ${KEY_HEADER} header` });

  const { url, init } = buildUpstream(v.body, key);
  let upstream: Response;
  try {
    upstream = await fetch(url, init);
  } catch (e) {
    return res.status(502).json({ error: `Provider unreachable: ${scrubSecret(e instanceof Error ? e.message : String(e), key)}` });
  }
  const json = await upstream.json().catch(() => ({}));
  if (!upstream.ok) {
    const msg = scrubSecret(json?.error?.message ?? json?.error ?? `HTTP ${upstream.status}`, key);
    const status = [400, 401, 403, 413, 429].includes(upstream.status) ? upstream.status : 502;
    return res.status(status).json({ error: msg, providerStatus: upstream.status });
  }
  try {
    const dataUrl = await extractImage(json, key);
    const { tokens, inputImageTokens } = tokensFromOpenAIImages(json?.usage);
    const reported = tokens.input + tokens.outputImage > 0;
    await recordUsage({
      model: v.body.model, provider: v.body.provider === 'openai' ? 'openai' : 'openai-compatible', feature: 'draw-edit',
      tokens: reported ? tokens : { ...ZERO_TOKENS }, inputImageTokens, images: dataUrl ? 1 : 0, estimated: !reported,
    });
    if (!dataUrl) return res.status(502).json({ error: 'Provider returned no image' });
    return res.status(200).json({ dataUrl, model: v.body.model });
  } catch (e) {
    return res.status(502).json({ error: scrubSecret(e instanceof Error ? e.message : String(e), key) });
  }
}
