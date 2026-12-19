// ─────────────────────────────────────────────────────────────────────────────
// Nano Banana 3 — server side: send one op to the Interactions API, save every
// returned picture under public/generated (nb3-<sha>-<kind>-<i>.<ext>), record
// the spend in the usage ledger. The key travels in x-goog-api-key only and is
// scrubbed from any error text.
// ─────────────────────────────────────────────────────────────────────────────

import { createHash } from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import sharp from 'sharp';
import { generatedDir } from '@/lib/storage/generatedFiles';
import { recordUsage } from '@/lib/usage/ledger';
import { NB3_IMAGE_TOKENS, costOf, tokensFromInteraction, type UsageTokens } from '@/lib/usage/pricing';
import { INTERACTIONS_URL, NB3_MODEL, buildInteraction, parseInteraction, sanitizeSvg, type Nb3Op } from './ops';

export class Nb3Error extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export interface Nb3Picture { url: string; mime: string; width: number; height: number; bytes: number }

export interface Nb3Result {
  kind: Nb3Op['kind'];
  model: string;
  images: Nb3Picture[];
  svgUrl?: string;
  text?: string;
  interactionId?: string;
  /** R17 (OPTIONS P4): Google's rendered search suggestions (HTML) when grounding ran — must be shown [IG]. */
  searchSuggestions?: string;
  tokens: UsageTokens;
  cost: number | null;
  estimated: boolean;
}

const scrub = (msg: string, key: string) => (key ? msg.split(key).join('***') : msg);
const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

/** Turn a data URL into the op's {mime,data}. */
export function fromDataUrl(src: unknown): { mime: string; data: string } | undefined {
  if (typeof src !== 'string') return undefined;
  const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(src);
  return m ? { mime: m[1], data: m[2].replace(/\s+/g, '') } : undefined;
}

async function save(buf: Buffer, kind: string, index: number, ext: string): Promise<string> {
  const hash = createHash('sha256').update(buf).digest('hex').slice(0, 16);
  const name = `nb3-${hash}-${kind}-${index}.${ext}`;
  const dir = generatedDir();
  await fs.mkdir(dir, { recursive: true });
  try {
    await fs.writeFile(path.join(dir, name), buf, { flag: 'wx' });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
  }
  return `/generated/${name}`;
}

export async function runNb3(
  op: Nb3Op,
  apiKey: string,
  opts: { fetchImpl?: typeof fetch; timeoutMs?: number; record?: boolean } = {},
): Promise<Nb3Result> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const body = buildInteraction(op);
  const ctrl = new AbortController();
  // Layer splits and 4K/8K at high thinking can take minutes (docs: >= 300 s).
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 330_000);
  let resp: Response;
  try {
    resp = await fetchImpl(INTERACTIONS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
  } catch (err) {
    const aborted = (err as Error)?.name === 'AbortError';
    throw new Nb3Error(aborted ? 'Nano Banana 3 took longer than 5½ minutes — try a smaller size or lower thinking' : `Google API unreachable: ${scrub(String((err as Error)?.message ?? err), apiKey)}`, aborted ? 504 : 502);
  } finally {
    clearTimeout(timer);
  }
  const json: any = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const message = scrub(String(json?.error?.message ?? `HTTP ${resp.status}`), apiKey);
    const status = [400, 401, 403, 404, 429].includes(resp.status) ? resp.status : 502;
    throw new Nb3Error(`${NB3_MODEL}: ${message}`, status);
  }

  const parsed = parseInteraction(json);
  const images: Nb3Picture[] = [];
  for (let i = 0; i < parsed.images.length; i += 1) {
    const img = parsed.images[i];
    const buf = Buffer.from(img.data, 'base64');
    let width = 0; let height = 0;
    try {
      const meta = await sharp(buf, { limitInputPixels: 300_000_000 }).metadata();
      width = meta.width ?? 0; height = meta.height ?? 0;
    } catch { /* keep 0 — the file is still saved */ }
    const url = await save(buf, op.kind, i, EXT[img.mime] ?? 'png');
    images.push({ url, mime: img.mime, width, height, bytes: buf.length });
  }
  let svgUrl: string | undefined;
  if (parsed.svg) svgUrl = await save(Buffer.from(sanitizeSvg(parsed.svg), 'utf8'), op.kind, 0, 'svg');

  // Tokens as Google reported them; without a usage block, estimate from the size tier.
  let tokens = tokensFromInteraction(parsed.usage);
  let estimated = false;
  if (tokens.input + tokens.outputImage + tokens.outputText + tokens.thoughts === 0) {
    estimated = true;
    tokens = { input: op.image ? 1120 : 0, outputText: 0, outputImage: images.length * NB3_IMAGE_TOKENS[op.size ?? '2K'], thoughts: 0, searches: 0 };
  }
  const cost = costOf(NB3_MODEL, tokens, { images: images.length });
  if (opts.record !== false) {
    await recordUsage({ model: NB3_MODEL, provider: 'google', feature: `nb3-${op.kind}`, tokens, images: images.length + (svgUrl ? 1 : 0), estimated });
  }

  if (!images.length && !svgUrl) {
    throw new Nb3Error(`${NB3_MODEL} returned no image${parsed.text ? `: ${parsed.text.slice(0, 200)}` : ''}`, 502);
  }
  return { kind: op.kind, model: NB3_MODEL, images, svgUrl, text: parsed.text, interactionId: parsed.interactionId, tokens, cost, estimated, ...(parsed.searchSuggestions ? { searchSuggestions: parsed.searchSuggestions } : {}) };
}
