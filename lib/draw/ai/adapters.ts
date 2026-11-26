/**
 * Generation adapters — provider broker for the Drawing Studio (lane `genfill`).
 *
 * | adapter id        | route                         | mask                                   | key slot (settings.aiProvider.apiKeys) |
 * |-------------------|-------------------------------|----------------------------------------|----------------------------------------|
 * | google-gemini     | POST /api/pipeline/generate   | sent as a 2nd reference image (hint)   | GOOGLE_IMAGEN (body.apiKey, as the workshop does) |
 * | openai            | POST /api/draw/edit           | alpha mask (transparent = edit)        | OPENAI_DALLE (header x-ars-model-key only) |
 * | custom:<id>       | POST /api/draw/edit           | alpha mask when config.supportsMask    | <config id> (header x-ars-model-key only) |
 * | stability/replicate/fal | —                       | —                                      | not wired yet (UNSUPPORTED)            |
 *
 * The provider can never paint outside the selection: place.ts clips every result client-side.
 * `clientMasked` on the result says whether the provider itself honoured the mask exactly.
 * Keys are read at call time and never returned (keyStatus says only 'set' | 'missing').
 */
import type { GenAdapter, GenRequest, GenResult, ModelRef } from '../types';
import { useSettingsStore } from '@/stores/settingsStore';
import { BANANA_IMAGE_MODELS } from '@/lib/pipeline/bananaModels';
import { GenError, isAbortError, scrubSecret, throwIfAborted } from './errors';
import { nearestAspect, openAISize, pngSize } from './math';
import { resizeDataUrl, whiteMaskPngToAlphaPng } from './canvas';

// ───────────────────────────── keys ─────────────────────────────

export type KeySlot = 'GOOGLE_IMAGEN' | 'OPENAI_DALLE' | 'STABILITY' | 'FAL' | 'REPLICATE' | string;
type KeyResolver = (slot: KeySlot) => string | undefined;

let keyResolverOverride: KeyResolver | null = null;

/** Tests and the browser self-test only: substitute the key source. Pass null to restore settings. */
export function __setKeyResolver(fn: KeyResolver | null): void {
  keyResolverOverride = fn;
}

function readKey(slot: KeySlot): string | undefined {
  try {
    if (keyResolverOverride) return keyResolverOverride(slot)?.trim() || undefined;
    const keys = (useSettingsStore.getState().settings?.aiProvider?.apiKeys ?? {}) as Record<string, string | undefined>;
    const k = keys[slot];
    return typeof k === 'string' && k.trim() ? k.trim() : undefined;
  } catch {
    return undefined;
  }
}

function requireKey(slot: KeySlot, label: string): string {
  const k = readKey(slot);
  if (!k) throw new GenError('NO_KEY', `No API key for ${label}. Add it in Settings › AI Models.`);
  return k;
}

// ───────────────────────────── transport ─────────────────────────────

async function postJson(url: string, init: { headers?: Record<string, string>; body: unknown; signal?: AbortSignal; secret: string; label: string }): Promise<Record<string, unknown>> {
  throwIfAborted(init.signal);
  let resp: Response;
  try {
    resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
      body: JSON.stringify(init.body),
      signal: init.signal,
    });
  } catch (e) {
    if (isAbortError(e) || init.signal?.aborted) throw new GenError('ABORTED', 'Generation cancelled.');
    throw new GenError('NETWORK', `Could not reach ${init.label}: ${scrubSecret(e instanceof Error ? e.message : String(e), init.secret)}`);
  }
  const json = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
  if (!resp.ok) {
    const raw = json.error;
    const msg = scrubSecret(typeof raw === 'string' ? raw : (raw as { message?: string } | undefined)?.message ?? `HTTP ${resp.status}`, init.secret);
    if (resp.status === 413) throw new GenError('TOO_LARGE', `The image is too large for ${init.label} (max 8 MB). Use a smaller selection.`, 413);
    if (resp.status === 401 || resp.status === 403) throw new GenError('PROVIDER', `${init.label} rejected the key (${resp.status}): ${msg}. Check it in Settings › AI Models.`, resp.status);
    if (resp.status === 429) throw new GenError('PROVIDER', `${init.label} rate limit or quota reached: ${msg}`, 429);
    throw new GenError('PROVIDER', `${init.label} failed (${resp.status}): ${msg}`, resp.status);
  }
  return json;
}

function resultDataUrl(json: Record<string, unknown>, label: string): string {
  const d = json.dataUrl;
  if (typeof d !== 'string' || !/^data:image\//.test(d)) {
    const text = typeof json.text === 'string' ? `: ${json.text.slice(0, 160)}` : '';
    throw new GenError('PROVIDER', `${label} returned no image${text}`);
  }
  return d;
}

function withNegative(prompt: string, negative?: string): string {
  const p = prompt.trim();
  return negative && negative.trim() ? `${p}\nAvoid: ${negative.trim()}` : p;
}

// ───────────────────────────── Gemini ─────────────────────────────

export const GEMINI_ROUTE = '/api/pipeline/generate';

/** System wrapper telling Gemini the mask semantics (it has no native inpaint; the client masks afterwards). */
export function geminiSystem(hasSource: boolean, hasMask: boolean): string {
  const lines = [
    'You are an image editor working on a crop of a larger drawing.',
  ];
  if (hasSource) lines.push('Image 1 is the source region. Return the FULL region as one image, same framing, same aspect ratio, same perspective and lighting, so it can be placed back exactly.');
  if (hasMask) lines.push('Image 2 is a mask of the same size: WHITE = change this area according to the prompt, BLACK = keep exactly as in image 1. Blend the edges of the white area seamlessly into the black area.');
  if (!hasSource) lines.push('Create a new image for the region described by the prompt.');
  lines.push('Never add borders, frames, captions, watermarks or text unless the prompt asks for them. Output an image, not a description.');
  return lines.join('\n');
}

const geminiAdapter: GenAdapter = {
  id: 'google-gemini',
  label: 'Google Gemini (Nano Banana)',
  provider: 'google-gemini',
  supports: { textToImage: true, edit: true, inpaint: false },
  keyStatus: () => (readKey('GOOGLE_IMAGEN') ? 'set' : 'missing'),
  async run(req: GenRequest, signal?: AbortSignal): Promise<GenResult> {
    const apiKey = requireKey('GOOGLE_IMAGEN', 'Google Gemini');
    const images = [req.sourcePng, req.sourcePng ? req.maskPng : undefined].filter((s): s is string => typeof s === 'string');
    const model = req.model.model && req.model.model !== 'auto' ? req.model.model : undefined;
    const json = await postJson(GEMINI_ROUTE, {
      body: {
        kind: 'image',
        prompt: withNegative(req.prompt, req.negativePrompt),
        system: geminiSystem(!!req.sourcePng, !!(req.sourcePng && req.maskPng)),
        images,
        aspectRatio: nearestAspect(req.region.w, req.region.h),
        ...(model ? { model } : {}),
        apiKey,
      },
      signal,
      secret: apiKey,
      label: 'Google Gemini',
    });
    return {
      dataUrl: resultDataUrl(json, 'Google Gemini'),
      model: `google-gemini/${typeof json.model === 'string' ? json.model : model ?? BANANA_IMAGE_MODELS[0]}`,
      clientMasked: true,
      meta: { maskSent: images.length > 1 },
    };
  },
};

// ───────────────────────────── OpenAI & compatible (via /api/draw/edit) ─────────────────────────────

export const EDIT_ROUTE = '/api/draw/edit';
export const KEY_HEADER = 'x-ars-model-key';

interface EditCall {
  provider: 'openai' | 'openai-compatible';
  baseUrl?: string;
  model: string;
  key: string;
  label: string;
  sendMask: boolean;
  /** Free sizes (compatible servers) vs OpenAI's fixed list. */
  freeSize: boolean;
}

async function runEdit(call: EditCall, req: GenRequest, signal?: AbortSignal): Promise<{ json: Record<string, unknown>; maskSent: boolean }> {
  const src = req.sourcePng ? pngSize(req.sourcePng) : null;
  const w = src?.w ?? req.region.w;
  const h = src?.h ?? req.region.h;
  const dalle2 = /^dall-e-2/i.test(call.model);
  let size = call.freeSize ? `${w}x${h}` : openAISize(call.model, w, h);
  let image = req.sourcePng;
  let mask: string | undefined;
  if (image && dalle2) {
    // dall-e-2 edits need a square PNG; stretch (place.ts stretches the result back to the region).
    const side = Number(size.split('x')[0]);
    image = await resizeDataUrl(image, side, side);
    if (call.sendMask && req.maskPng) mask = await whiteMaskPngToAlphaPng(req.maskPng, side, side);
  } else if (image && call.sendMask && req.maskPng) {
    mask = await whiteMaskPngToAlphaPng(req.maskPng);
  }
  if (!image && !call.freeSize) size = openAISize(call.model, req.region.w, req.region.h);
  throwIfAborted(signal);
  const json = await postJson(EDIT_ROUTE, {
    headers: { [KEY_HEADER]: call.key },
    body: {
      provider: call.provider,
      ...(call.baseUrl ? { baseUrl: call.baseUrl } : {}),
      model: call.model,
      prompt: withNegative(req.prompt, req.negativePrompt),
      ...(image ? { image } : {}),
      ...(mask ? { mask } : {}),
      size,
      ...(typeof req.seed === 'number' ? { seed: req.seed } : {}),
    },
    signal,
    secret: call.key,
    label: call.label,
  });
  return { json, maskSent: !!mask };
}

export const OPENAI_DEFAULT_MODEL = 'gpt-image-1';

const openaiAdapter: GenAdapter = {
  id: 'openai',
  label: 'OpenAI Images (gpt-image-1 / dall-e-2)',
  provider: 'openai',
  supports: { textToImage: true, edit: true, inpaint: true },
  keyStatus: () => (readKey('OPENAI_DALLE') ? 'set' : 'missing'),
  async run(req, signal) {
    const key = requireKey('OPENAI_DALLE', 'OpenAI');
    const model = req.model.model && req.model.model !== 'auto' ? req.model.model : OPENAI_DEFAULT_MODEL;
    const { json, maskSent } = await runEdit({ provider: 'openai', model, key, label: 'OpenAI', sendMask: true, freeSize: false }, req, signal);
    // dall-e-2 honours the mask exactly; gpt-image-1 treats it as guidance → the client mask is what guarantees the edge.
    const exact = maskSent && /^dall-e-2/i.test(model);
    return { dataUrl: resultDataUrl(json, 'OpenAI'), model: `openai/${typeof json.model === 'string' ? json.model : model}`, clientMasked: !exact, meta: { maskSent } };
  },
};

// ───────────────────────────── custom (user-added OpenAI-compatible) ─────────────────────────────

export interface CustomModelConfig { id: string; label: string; kind: 'openai-compatible-images'; baseUrl: string; model: string; supportsMask: boolean }

export const CUSTOM_MODELS_KEY = 'ars-draw-models';

function storage(): Storage | null {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
}

function sanitizeConfig(c: CustomModelConfig): CustomModelConfig {
  // Pick only the known fields: a key pasted into the config object is never persisted.
  return {
    id: String(c.id).trim(),
    label: String(c.label ?? c.model).trim().slice(0, 80),
    kind: 'openai-compatible-images',
    baseUrl: String(c.baseUrl).trim(),
    model: String(c.model).trim(),
    supportsMask: !!c.supportsMask,
  };
}

function validBaseUrl(u: string): boolean {
  try { const p = new URL(u); return p.protocol === 'https:' || p.protocol === 'http:'; } catch { return false; }
}

export function listCustomModels(): CustomModelConfig[] {
  const s = storage();
  if (!s) return [];
  try {
    const raw = JSON.parse(s.getItem(CUSTOM_MODELS_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((c) => c && c.id && c.baseUrl && c.model).map(sanitizeConfig) : [];
  } catch {
    return [];
  }
}

export function saveCustomModel(c: CustomModelConfig): void {
  const clean = sanitizeConfig(c);
  if (!clean.id || !clean.model) throw new GenError('UNSUPPORTED', 'A custom model needs an id and a model name.');
  if (!validBaseUrl(clean.baseUrl)) throw new GenError('UNSUPPORTED', 'Base URL must start with http:// or https://');
  const s = storage();
  if (!s) return;
  const list = listCustomModels().filter((m) => m.id !== clean.id);
  list.push(clean);
  s.setItem(CUSTOM_MODELS_KEY, JSON.stringify(list));
}

export function removeCustomModel(id: string): void {
  const s = storage();
  if (!s) return;
  s.setItem(CUSTOM_MODELS_KEY, JSON.stringify(listCustomModels().filter((m) => m.id !== id)));
}

export function customAdapterId(configId: string): string {
  return `custom:${configId}`;
}

function customAdapter(c: CustomModelConfig): GenAdapter {
  return {
    id: customAdapterId(c.id),
    label: c.label || c.model,
    provider: 'custom',
    supports: { textToImage: true, edit: true, inpaint: c.supportsMask },
    keyStatus: () => (readKey(c.id) ? 'set' : 'missing'),
    async run(req, signal) {
      const key = requireKey(c.id, c.label || c.model);
      const model = req.model.model && req.model.model !== 'auto' ? req.model.model : c.model;
      const { json, maskSent } = await runEdit({ provider: 'openai-compatible', baseUrl: c.baseUrl, model, key, label: c.label || c.model, sendMask: c.supportsMask, freeSize: true }, req, signal);
      return { dataUrl: resultDataUrl(json, c.label || c.model), model: `custom/${model}`, clientMasked: true, meta: { maskSent } };
    },
  };
}

// ───────────────────────────── stubs ─────────────────────────────

function stubAdapter(provider: 'stability' | 'replicate' | 'fal', label: string, slot: KeySlot): GenAdapter {
  return {
    id: provider,
    label: `${label} (not wired yet)`,
    provider,
    supports: { textToImage: false, edit: false, inpaint: false },
    keyStatus: () => (readKey(slot) ? 'set' : 'missing'),
    async run() {
      throw new GenError('UNSUPPORTED', `${label} is not wired yet for drawing. Use Google Gemini, OpenAI, or add an OpenAI-compatible model in Settings › AI Models.`);
    },
  };
}

const STUBS: GenAdapter[] = [
  stubAdapter('stability', 'Stability AI', 'STABILITY'),
  stubAdapter('replicate', 'Replicate', 'REPLICATE'),
  stubAdapter('fal', 'fal.ai', 'FAL'),
];

// ───────────────────────────── registry ─────────────────────────────

export function listAdapters(): GenAdapter[] {
  return [geminiAdapter, openaiAdapter, ...listCustomModels().map(customAdapter), ...STUBS];
}

export function getAdapter(id: string): GenAdapter | undefined {
  return listAdapters().find((a) => a.id === id);
}

/** Default model per adapter, used when the caller does not pick one. */
export function defaultModelFor(adapter: GenAdapter): ModelRef {
  if (adapter.provider === 'google-gemini') return { provider: 'google-gemini', model: BANANA_IMAGE_MODELS[0], label: 'Nano Banana 2' };
  if (adapter.provider === 'openai') return { provider: 'openai', model: OPENAI_DEFAULT_MODEL };
  if (adapter.provider === 'custom') {
    const c = listCustomModels().find((m) => customAdapterId(m.id) === adapter.id);
    return { provider: 'custom', model: c?.model ?? 'auto', label: c?.label };
  }
  return { provider: adapter.provider, model: 'auto' };
}
