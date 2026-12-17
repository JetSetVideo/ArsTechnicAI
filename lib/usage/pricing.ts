// ─────────────────────────────────────────────────────────────────────────────
// AI spend — token normalisation + list prices (USD, Standard tier).
//
// Pure and client-safe: the ledger (server) prices each call with this table,
// and the home Spend panel shows what the ledger summed. Prices are Google's
// and OpenAI's public list prices per 1M tokens, read 2026-12-08:
//   https://ai.google.dev/gemini-api/docs/pricing
// R14 (lane VOICE): Gemini TTS audio output, read 2026-12-16 on the same page (§Gemini 3.8 Flash TTS /
// Flash-Lite TTS): $0.50 / 1M text in, $9.00 (Flash) / $6.00 (Flash-Lite) per 1M AUDIO out through 2026-12-31,
// doubling from 2027-01-01 ($1.00 in, $18.00 / $12.00 out). Audio = 25 tokens per second.
// A model missing from the table is still counted (calls + tokens) but its
// cost shows as "unpriced" rather than a guessed number.
// ─────────────────────────────────────────────────────────────────────────────

/** Tokens of ONE model call, split the way the price lists bill them. */
export interface UsageTokens {
  /** Prompt tokens (text + image + video inputs). */
  input: number;
  /** Generated text tokens (not thinking). */
  outputText: number;
  /** Generated image tokens (1K = 1120, 2K = 1680, 4K = 3780, 8K = 11340 on Nano Banana 3). */
  outputImage: number;
  /** Thinking tokens — billed at the text output rate. */
  thoughts: number;
  /** Grounding searches (Google Search / Image Search). */
  searches?: number;
  /** Generated AUDIO tokens (Gemini TTS: 25 per second of speech). */
  outputAudio?: number;
}

export interface ModelPrice {
  label: string;
  provider: 'google' | 'openai' | 'elevenlabs' | 'other';
  /** USD per 1M input tokens. */
  input: number;
  /** USD per 1M text + thinking output tokens. */
  outputText: number;
  /** USD per 1M image output tokens. */
  outputImage?: number;
  /** Flat USD per generated image when the provider bills per picture, not tokens. */
  perImage?: number;
  /** USD per 1M image INPUT tokens when it differs from `input` (gpt-image). */
  inputImage?: number;
  /** USD per 1M audio output tokens (TTS). */
  outputAudio?: number;
  /** A scheduled price change: from `from` (ms epoch) these fields replace the ones above. */
  next?: { from: number } & Partial<Pick<ModelPrice, 'input' | 'outputText' | 'outputAudio'>>;
}

/** 2027-01-01T00:00:00Z — Gemini TTS list prices double (source above). */
export const TTS_PRICE_CHANGE_AT = Date.UTC(2027, 0, 1);
/** Audio tokens per second of speech on Gemini TTS (pricing page footnote). */
export const TTS_TOKENS_PER_SEC = 25;

/** Gemini grounding: 5,000 free searches / month, then $14 per 1,000. Billed per search past the free tier. */
export const SEARCH_PRICE_USD = 14 / 1000;

export const MODEL_PRICES: Record<string, ModelPrice> = {
  // ── Google — Nano Banana image models ──────────────────────────────────────
  'gemini-nano-banana-3': { label: 'Nano Banana 3', provider: 'google', input: 1.5, outputText: 7.5, outputImage: 30 },
  'gemini-nano-banana-2.1': { label: 'Nano Banana 2.1', provider: 'google', input: 1.5, outputText: 7.5, outputImage: 30 },
  'gemini-3.1-flash-image': { label: 'Nano Banana 2', provider: 'google', input: 0.5, outputText: 3, outputImage: 60 },
  'gemini-3.1-flash-lite-image': { label: 'Nano Banana 2 Lite', provider: 'google', input: 0.25, outputText: 1.5, outputImage: 30 },
  'gemini-3-pro-image': { label: 'Nano Banana Pro', provider: 'google', input: 2, outputText: 12, outputImage: 120 },
  'gemini-2.5-flash-image': { label: 'Nano Banana (legacy)', provider: 'google', input: 0.3, outputText: 2.5, perImage: 0.039 },
  // ── Google — text models (Dec 2026 promo prices on 3.6/3.8 Flash) ──────────
  'gemini-3.8-flash': { label: 'Gemini 3.8 Flash', provider: 'google', input: 0.75, outputText: 3.75 },
  'gemini-3.7-flash': { label: 'Gemini 3.7 Flash', provider: 'google', input: 0.75, outputText: 3.75 },
  'gemini-3.6-flash': { label: 'Gemini 3.6 Flash', provider: 'google', input: 0.75, outputText: 3.75 },
  'gemini-3.5-flash-lite': { label: 'Gemini 3.5 Flash-Lite', provider: 'google', input: 0.3, outputText: 2.5 },
  'gemini-3.1-flash-lite': { label: 'Gemini 3.1 Flash-Lite', provider: 'google', input: 0.25, outputText: 1.5 },
  'gemini-3-flash-preview': { label: 'Gemini 3 Flash', provider: 'google', input: 0.5, outputText: 3 },
  'gemini-3.1-pro-preview': { label: 'Gemini 3.1 Pro', provider: 'google', input: 2, outputText: 12 },
  'gemini-4-hydrogen': { label: 'Gemini 4 Hydrogen', provider: 'google', input: 1.5, outputText: 7.5 },
  'gemini-4-neon': { label: 'Gemini 4 Neon', provider: 'google', input: 3, outputText: 15 },
  'gemini-4-carbon': { label: 'Gemini 4 Carbon', provider: 'google', input: 4, outputText: 20 },
  // ── Google — speech (TTS) ── https://ai.google.dev/gemini-api/docs/pricing (read 2026-12-16) ──────────────
  'gemini-3.8-flash-tts': {
    label: 'Gemini 3.8 Flash TTS', provider: 'google', input: 0.5, outputText: 0, outputAudio: 9,
    next: { from: TTS_PRICE_CHANGE_AT, input: 1, outputAudio: 18 },
  },
  'gemini-3.8-flash-lite-tts': {
    label: 'Gemini 3.8 Flash-Lite TTS', provider: 'google', input: 0.5, outputText: 0, outputAudio: 6,
    next: { from: TTS_PRICE_CHANGE_AT, input: 1, outputAudio: 12 },
  },
  // ── OpenAI image models (draw / generate routes) ───────────────────────────
  'gpt-image-1': { label: 'GPT Image 1', provider: 'openai', input: 5, inputImage: 10, outputText: 0, outputImage: 40 },
  'gpt-image-1-mini': { label: 'GPT Image 1 mini', provider: 'openai', input: 2, inputImage: 2.5, outputText: 0, outputImage: 8 },
  'dall-e-3': { label: 'DALL·E 3', provider: 'openai', input: 0, outputText: 0, perImage: 0.04 },
};

/** Strip `models/` and version suffixes so `gemini-nano-banana-3-001` prices as `gemini-nano-banana-3`. */
export function priceKey(model: string): string | undefined {
  const id = model.replace(/^models\//, '').trim();
  if (MODEL_PRICES[id]) return id;
  const keys = Object.keys(MODEL_PRICES).sort((a, b) => b.length - a.length);
  return keys.find((k) => id.startsWith(`${k}-`) || id.startsWith(`${k}@`));
}

/** The price row in force at `at` (ms epoch, default now): a scheduled `next` change applies from its date. */
export function priceOf(model: string, at = Date.now()): ModelPrice | undefined {
  const key = priceKey(model);
  const p = key ? MODEL_PRICES[key] : undefined;
  if (!p?.next || at < p.next.from) return p;
  const { from: _from, ...change } = p.next;
  return { ...p, ...change, next: undefined };
}

export const ZERO_TOKENS: UsageTokens = { input: 0, outputText: 0, outputImage: 0, thoughts: 0, searches: 0 };

/**
 * USD for one call, or null when the model is not in the table.
 * `images` = pictures returned (only used by per-image priced models).
 * `inputImageTokens` lets gpt-image bill its image inputs at their own rate.
 */
export function costOf(
  model: string,
  t: UsageTokens,
  opts: { images?: number; inputImageTokens?: number; at?: number } = {},
): number | null {
  const p = priceOf(model, opts.at);
  if (!p) return null;
  const imgIn = Math.min(opts.inputImageTokens ?? 0, t.input);
  const textIn = t.input - imgIn;
  let usd = (textIn * p.input + imgIn * (p.inputImage ?? p.input)) / 1e6;
  usd += ((t.outputText + t.thoughts) * p.outputText) / 1e6;
  if (p.outputImage !== undefined) usd += (t.outputImage * p.outputImage) / 1e6;
  if (p.perImage !== undefined) usd += (opts.images ?? 0) * p.perImage;
  if (p.outputAudio !== undefined) usd += ((t.outputAudio ?? 0) * p.outputAudio) / 1e6;
  usd += (t.searches ?? 0) * SEARCH_PRICE_USD;
  return Math.round(usd * 1e7) / 1e7;
}

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

function modalityTokens(list: unknown, modality: string): number {
  if (!Array.isArray(list)) return 0;
  return list
    .filter((m) => String((m as any)?.modality ?? '').toLowerCase() === modality)
    .reduce((sum, m) => sum + num((m as any)?.tokenCount ?? (m as any)?.tokens), 0);
}

/**
 * generateContent `usageMetadata` → UsageTokens.
 * candidatesTokenCount covers text + image output; the IMAGE share comes from
 * candidatesTokensDetails. thoughtsTokenCount is separate from candidates.
 */
export function tokensFromGenerateContent(usage: any): UsageTokens {
  if (!usage || typeof usage !== 'object') return { ...ZERO_TOKENS };
  const candidates = num(usage.candidatesTokenCount);
  const image = modalityTokens(usage.candidatesTokensDetails, 'image');
  return {
    input: num(usage.promptTokenCount) + num(usage.toolUsePromptTokenCount),
    outputImage: image,
    outputText: Math.max(0, candidates - image),
    thoughts: num(usage.thoughtsTokenCount),
    searches: 0,
  };
}

/** Interactions API `usage` → UsageTokens. */
export function tokensFromInteraction(usage: any): UsageTokens {
  if (!usage || typeof usage !== 'object') return { ...ZERO_TOKENS };
  const out = num(usage.total_output_tokens);
  const image = modalityTokens(usage.output_tokens_by_modality, 'image');
  const searches = Array.isArray(usage.grounding_tool_count)
    ? usage.grounding_tool_count.reduce((s: number, g: any) => s + num(g?.count), 0)
    : 0;
  return {
    input: num(usage.total_input_tokens) + num(usage.total_tool_use_tokens),
    outputImage: image,
    outputText: Math.max(0, out - image),
    thoughts: num(usage.total_thought_tokens),
    searches,
  };
}

/** OpenAI Images API `usage` (gpt-image) → UsageTokens + the image share of the input. */
export function tokensFromOpenAIImages(usage: any): { tokens: UsageTokens; inputImageTokens: number } {
  if (!usage || typeof usage !== 'object') return { tokens: { ...ZERO_TOKENS }, inputImageTokens: 0 };
  return {
    tokens: { input: num(usage.input_tokens), outputText: 0, outputImage: num(usage.output_tokens), thoughts: 0, searches: 0 },
    inputImageTokens: num(usage.input_tokens_details?.image_tokens),
  };
}

/** Nano Banana 3 output-image tokens per tier — used to estimate a run before it is sent. */
export const NB3_IMAGE_TOKENS: Record<'1K' | '2K' | '4K' | '8K', number> = { '1K': 1120, '2K': 1680, '4K': 3780, '8K': 11340 };

export function formatUsd(usd: number | null | undefined): string {
  if (usd === null || usd === undefined) return 'unpriced';
  if (usd === 0) return '$0.00';
  if (usd < 0.01) return `$${usd.toFixed(4)}`;
  if (usd < 100) return `$${usd.toFixed(2)}`;
  return `$${Math.round(usd).toLocaleString('en-US')}`;
}

export function formatTokens(n: number): string {
  if (n < 1000) return String(Math.round(n));
  if (n < 1e6) return `${(n / 1000).toFixed(n < 1e4 ? 1 : 0)}k`;
  return `${(n / 1e6).toFixed(2)}M`;
}
