import { withPrincipal } from '@/lib/auth/requestAuth';
import type { NextApiRequest, NextApiResponse } from 'next';
import {
  BANANA_IMAGE_MODELS,
  BANANA_TEXT_MODELS,
  isUnavailableModelError,
  normalizeImageSize,
  requestAspectRatio,
  rankDiscoveredImageModels,
  rankDiscoveredTextModels,
} from '@/lib/pipeline/bananaModels';
import { recordUsage } from '@/lib/usage/ledger';
import { costOf, tokensFromGenerateContent } from '@/lib/usage/pricing';
import {
  SAFETY_CATEGORIES, SAFETY_THRESHOLDS, groundingFor, isModelMissingMessage, modelByApiId, optionRefusalSentence, ratioFor,
  refusedOptionOf, sentExtras, sizeFor, type ModelSafety, type ModelThinking, type SentOptions,
} from '@/lib/pipeline/generateModels';

// Workshop pipeline generation — Nano Banana 2 (Gemini image) + Gemini text.
// Uses the user's own Google API key. Other model providers plug in later.

export const config = {
  api: { bodyParser: { sizeLimit: '25mb' } },
};

const GL_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

const IMAGE_MODELS: readonly string[] = BANANA_IMAGE_MODELS;
const TEXT_MODELS: readonly string[] = BANANA_TEXT_MODELS;

interface GeminiPart {
  text?: string;
  inlineData?: { mimeType: string; data: string };
  inline_data?: { mime_type: string; data: string };
}

function dataUrlToPart(dataUrl: string): GeminiPart | null {
  const match = /^data:([\w/+.-]+);base64,(.+)$/.exec(dataUrl);
  if (!match) return null;
  return { inline_data: { mime_type: match[1], data: match[2] } };
}

async function callGemini(
  model: string,
  apiKey: string,
  body: Record<string, unknown>,
): Promise<{ ok: boolean; status: number; json: any }> {
  // W7 D13: the key travels in a header, never in the URL (URLs end up in proxy/server logs).
  const resp = await fetch(`${GL_BASE}/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify(body),
  });
  const json = await resp.json().catch(() => ({}));
  return { ok: resp.ok, status: resp.status, json };
}

async function discoverModelIds(apiKey: string): Promise<string[]> {
  const found: string[] = [];
  let pageToken = '';
  for (let page = 0; page < 3; page += 1) {
    const url = new URL(GL_BASE);
    url.searchParams.set('pageSize', '100');
    if (pageToken) url.searchParams.set('pageToken', pageToken);
    const resp = await fetch(url, { headers: { 'x-goog-api-key': apiKey } });
    if (!resp.ok) break;
    const json = await resp.json().catch(() => ({}));
    for (const model of json.models ?? []) {
      const methods: string[] = model.supportedGenerationMethods ?? [];
      if (!methods.includes('generateContent')) continue;
      const id = String(model.name ?? '').replace(/^models\//, '');
      if (id) found.push(id);
    }
    pageToken = typeof json.nextPageToken === 'string' ? json.nextPageToken : '';
    if (!pageToken) break;
  }
  return found;
}

/**
 * R17 (GX-9) — the documented generateContent options beyond shape/size, for IMAGE calls only (source of truth:
 * docs/r17-generate-node/GOOGLE-OPTIONS.md): `generationConfig.thinkingConfig.thinkingLevel` [REF-GC][IGgc],
 * `tools: [{ googleSearch: { searchTypes: { webSearch, imageSearch } } }]` [IGgc], `safetySettings[{category,
 * threshold}]` [REF-GC]. Unknown values are dropped (never forwarded raw). Exported for tests.
 */
export function imageCallOptions(raw: { thinking?: unknown; grounding?: unknown; safety?: unknown }): {
  thinkingConfig?: { thinkingLevel: string }; tools?: unknown[]; safetySettings?: { category: string; threshold: string }[];
} {
  const out: ReturnType<typeof imageCallOptions> = {};
  if (raw.thinking === 'minimal' || raw.thinking === 'medium' || raw.thinking === 'high') {
    out.thinkingConfig = { thinkingLevel: (raw.thinking as ModelThinking).toUpperCase() };
  }
  if (raw.grounding === 'web' || raw.grounding === 'web-image') {
    out.tools = [{ googleSearch: { searchTypes: raw.grounding === 'web-image' ? { webSearch: {}, imageSearch: {} } : { webSearch: {} } } }];
  }
  if (typeof raw.safety === 'string' && raw.safety in SAFETY_THRESHOLDS) {
    const threshold = SAFETY_THRESHOLDS[raw.safety as Exclude<ModelSafety, 'default'>].toUpperCase();
    out.safetySettings = SAFETY_CATEGORIES.map((c) => ({ category: `HARM_CATEGORY_${c.toUpperCase()}`, threshold }));
  }
  return out;
}

/** R17 (GOOGLE-OPTIONS §5.5): a billed answer with no picture → one plain sentence by `finishReason` [REF-GC]. */
export function noPictureMessage(json: any, text?: string): string {
  const reason = String(json?.candidates?.[0]?.finishReason ?? json?.promptFeedback?.blockReason ?? '');
  if (/IMAGE_SAFETY|SAFETY|PROHIBITED|BLOCKLIST|SPII/i.test(reason)) {
    return `Google's safety filter refused this picture (${reason}). Change the prompt or the pictures and run again.`;
  }
  if (/RECITATION/i.test(reason)) return `Google refused this picture because it is too close to existing work (${reason}).`;
  return text ? `The model made no picture: ${text.slice(0, 300)}` : `The model made no picture for this prompt${reason ? ` (${reason})` : ''}.`;
}

function extractParts(json: any): { text?: string; dataUrl?: string } {
  const parts: GeminiPart[] = json?.candidates?.[0]?.content?.parts ?? [];
  let text: string | undefined;
  let dataUrl: string | undefined;
  for (const part of parts) {
    if (part.text) text = (text ? text + '\n' : '') + part.text;
    const inline = part.inlineData ?? part.inline_data;
    if (inline && !dataUrl) {
      const mime = (inline as any).mimeType ?? (inline as any).mime_type ?? 'image/png';
      dataUrl = `data:${mime};base64,${inline.data}`;
    }
  }
  return { text, dataUrl };
}

async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { kind, prompt, system, images, aspectRatio: rawAspect, imageSize: rawSize, model, temperature, apiKey, negative, thinking, grounding, safety } =
    (req.body ?? {}) as {
      kind?: string; prompt?: string; system?: string; images?: string[];
      aspectRatio?: string; imageSize?: string; model?: string; temperature?: number; apiKey?: string;
      /** R14: negative channel (Style DNA "Always avoid"), sent as its own "Avoid:" part after the prompt. */
      negative?: string;
      /** R17 (GX-9): image calls only — see `imageCallOptions`. */
      thinking?: string; grounding?: string; safety?: string;
    };
  // W7 D12: saved projects may hold ratios Gemini refuses ('2.39:1') — send the closest real one. R17: the 4 strips
  // (1:4 4:1 1:8 8:1) pass as they are [REF-GC] — the plan only sends a shape the card's model takes.
  const aspectRatio = requestAspectRatio(rawAspect);
  // W7 D13: output quality. Only image calls carry it; unknown values are left out (the model's default, 1K).
  const imageSize = normalizeImageSize(rawSize);

  if (!kind || !['text', 'image', 'image-edit'].includes(kind)) {
    return res.status(400).json({ error: 'kind must be text | image | image-edit' });
  }
  if (!prompt || typeof prompt !== 'string' || prompt.trim().length === 0) {
    return res.status(400).json({ error: 'prompt is required' });
  }
  if (prompt.length > 30000) {
    return res.status(400).json({ error: 'prompt too long (max 30000 chars)' });
  }
  if (!apiKey || typeof apiKey !== 'string') {
    return res.status(400).json({
      error: 'Google API key required — add it in Settings → AI Provider (used for banana2 image + Gemini text).',
    });
  }

  const parts: GeminiPart[] = [];
  // R14: up to 14 references (Gemini 3 image models; callers cap per model with lib/bible refCap).
  const refImages = Array.isArray(images) ? images.slice(0, 14) : [];
  for (const img of refImages) {
    if (typeof img !== 'string') continue;
    const part = dataUrlToPart(img);
    if (part) parts.push(part);
  }
  parts.push({ text: prompt.trim() });
  if (typeof negative === 'string' && negative.trim()) parts.push({ text: `Avoid: ${negative.trim().slice(0, 2000)}.` });

  const isImage = kind === 'image' || kind === 'image-edit';
  const candidates = model
    ? [model, ...(isImage ? IMAGE_MODELS : TEXT_MODELS)]
    : isImage ? IMAGE_MODELS : TEXT_MODELS;

  const imageConfig: Record<string, string> = {};
  if (isImage && aspectRatio) imageConfig.aspectRatio = aspectRatio;
  if (isImage && imageSize) imageConfig.imageSize = imageSize;
  const requestedId = (model ?? '') || (isImage ? IMAGE_MODELS[0] : TEXT_MODELS[0]);
  // R17 FIX M1 (BRK-01): what the request carried — a 400 naming one of these is the REQUEST's fault, never a missing model.
  const sent: SentOptions = isImage ? { thinking, grounding, safety, imageSize: imageConfig.imageSize, aspectRatio: imageConfig.aspectRatio } : {};
  /**
   * The body for ONE candidate. The requested model gets exactly what the card asked; a fallback model gets only the
   * options IT takes (`thinkingFor`/`groundingFor`/`ratioFor`/`sizeFor` of its own table) — never a refused level.
   */
  const bodyFor = (candidate: string): { body: Record<string, unknown>; imageConfig: Record<string, string> } => {
    const m = candidate === requestedId ? undefined : modelByApiId(candidate);
    const own = candidate === requestedId || !isImage;
    const cfgImage: Record<string, string> = { ...imageConfig };
    if (!own && m && cfgImage.aspectRatio) { const r = ratioFor(m.id, cfgImage.aspectRatio); if (r.ratio) cfgImage.aspectRatio = r.ratio; }
    if (!own && m && cfgImage.imageSize) { if (m.sendsSize) cfgImage.imageSize = sizeFor(m.id, cfgImage.imageSize).size; else delete cfgImage.imageSize; }
    const ex = !isImage ? {} : own ? imageCallOptions({ thinking, grounding, safety }) : imageCallOptions({
      thinking: m?.thinking?.includes(thinking as ModelThinking) ? thinking : undefined,
      grounding: m ? groundingFor(m.id, grounding).grounding : undefined,
      safety,
    });
    return {
      imageConfig: cfgImage,
      body: {
        contents: [{ role: 'user', parts }],
        generationConfig: {
          ...(isImage ? { responseModalities: ['TEXT', 'IMAGE'] } : {}),
          ...(typeof temperature === 'number' ? { temperature: Math.max(0, Math.min(2, temperature)) } : {}),
          ...(Object.keys(cfgImage).length ? { imageConfig: cfgImage } : {}),
          ...(ex.thinkingConfig ? { thinkingConfig: ex.thinkingConfig } : {}),
        },
        ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
        ...(ex.tools ? { tools: ex.tools } : {}),
        ...(ex.safetySettings ? { safetySettings: ex.safetySettings } : {}),
      },
    };
  };

  const tried: string[] = [];
  /** At least one model answered but could not serve the call (missing, refused). */
  let unavailableSeen = false;
  let lastError = 'No image model is available for this key';
  // R16 SEC-02: one quoted item = at most ONE billed call. Google bills every 200 answer; after one, the route
  // never calls another model (a refusal / text-only answer is returned as it is). Unbilled failures (model not
  // found, no permission, bad request) may move on, but never past MAX_MODELS models / MAX_UPSTREAM requests.
  let upstream = 0;
  const requested = candidates[0];
  // R16 SEC-03: never a silent pricier model. A fallback must have a known price that is not above the requested
  // model's price for the same call; an unknown (unpriced) model is never called as a fallback.
  const refUsd = requestCostUsd(requested, isImage, refImages.length, prompt.length);
  const priceOk = (candidate: string): boolean => {
    if (candidate === requested) return true;
    if (refUsd === null) return false;
    const usd = requestCostUsd(candidate, isImage, refImages.length, prompt.length);
    return usd !== null && usd <= refUsd + 1e-9;
  };
  type Outcome = { done: true; payload: unknown; status?: number } | { done: false; fatal?: { status: number; error: string; body?: Record<string, unknown> } };

  const call = async (candidate: string, b: Record<string, unknown>) => {
    upstream += 1;
    return callGemini(candidate, apiKey, b);
  };

  const attempt = async (candidate: string): Promise<Outcome> => {
    tried.push(candidate);
    const { body, imageConfig } = bodyFor(candidate);
    let result = await call(candidate, body);
    let sentImageSize: string | undefined = imageConfig.imageSize;
    const firstMessage = String(result.json?.error?.message || '');
    // R17 FIX M1: a 400 naming thinking / search / safety / background is refused AS SENT — stripping the size would
    // not change Google's answer (BRK-01 made 2 useless calls). Only a size/shape/unnamed 400 keeps R16's retry.
    const namedFirst = isImage && !result.ok ? refusedOptionOf(result.status, firstMessage, sent) : null;
    const retrySize = !namedFirst || namedFirst === 'imageSize' || namedFirst === 'aspectRatio';

    if (!result.ok && result.status === 400 && upstream < MAX_UPSTREAM && retrySize) {
      // Older image models refuse imageSize (and some refuse temperature): retry without them,
      // keeping the aspect ratio; only then drop imageConfig entirely. A 400 is not billed.
      const cfg = { ...((body.generationConfig ?? {}) as Record<string, unknown>) };
      delete cfg.temperature;
      if (imageConfig.imageSize && imageConfig.aspectRatio) {
        cfg.imageConfig = { aspectRatio: imageConfig.aspectRatio };
        sentImageSize = undefined;
        result = await call(candidate, { ...body, generationConfig: cfg });
      }
      if (!result.ok && result.status === 400 && upstream < MAX_UPSTREAM) {
        delete cfg.imageConfig;
        sentImageSize = undefined;
        result = await call(candidate, { ...body, generationConfig: cfg });
      }
    }

    if (result.ok) {
      const { text, dataUrl } = extractParts(result.json);
      // R17: Google requires showing the search suggestions with grounded image results [IG] — hand them back.
      const sug = result.json?.candidates?.[0]?.groundingMetadata?.searchEntryPoint?.renderedContent;
      const suggestions = typeof sug === 'string' && sug ? { searchSuggestions: sug } : {};
      const served = String(result.json?.modelVersion || candidate).replace(/^models\//, '');
      const tokens = tokensFromGenerateContent(result.json?.usageMetadata);
      // Google bills every successful call, picture or not: log it for the Spend panel.
      await recordUsage({
        model: served,
        provider: 'google',
        feature: isImage ? `pipeline-${kind}` : 'pipeline-text',
        tokens,
        images: dataUrl ? 1 : 0,
      });
      const usd = costOf(served, tokens, { images: dataUrl ? 1 : 0 });
      const switched = candidate !== requested ? { fellBackFrom: requested } : {};
      if (isImage && !dataUrl) {
        // R16 SEC-02: billed, no picture (usually a safety refusal). Stop here — another model would bill again.
        return {
          done: true,
          status: 422,
          payload: {
            error: noPictureMessage(result.json, text),
            code: 'no-picture', model: candidate, billed: true, ...(usd !== null ? { usd } : {}), ...switched,
          },
        };
      }
      return {
        done: true,
        payload: {
          text, dataUrl, model: candidate, ...(usd !== null ? { usd } : {}), ...switched, ...suggestions,
          ...(isImage && sentImageSize ? { imageSize: sentImageSize } : {}),
          ...(isImage && aspectRatio ? { aspectRatio } : {}),
        },
      };
    }

    const message = result.json?.error?.message || `HTTP ${result.status}`;
    lastError = message;
    const lower = message.toLowerCase();
    if (result.status === 401 || lower.includes('api key') || lower.includes('permission denied')) {
      return { done: false, fatal: { status: result.status === 401 ? 401 : 403, error: message } };
    }
    if (result.status === 429 || lower.includes('quota') || lower.includes('rate limit')) {
      return { done: false, fatal: { status: 429, error: message } };
    }
    // R17 FIX M1 (BRK-01): a 400 that names an option (or any 400 when the card sent R17 options) is the request's
    // fault: stop on the REQUESTED model, say which option it refused and how to reset it. No fallback (another model
    // would make a picture the user did not pick), no model marked failed (no `model-unavailable` code).
    if (isImage && result.status === 400 && !isModelMissingMessage(message)) {
      const option = refusedOptionOf(400, message, sent) ?? (namedFirst && namedFirst !== 'imageSize' && namedFirst !== 'aspectRatio' ? namedFirst : null);
      if (option || sentExtras(sent).length) {
        const card = modelByApiId(candidate) ?? modelByApiId(requested);
        const error = card
          ? optionRefusalSentence(card.id, option, sent)
          : `${candidate} refused this request — reset the options you changed and run again; nothing was made or paid.`;
        return { done: false, fatal: { status: 400, error, body: { code: 'option-refused', ...(option ? { option } : {}), model: candidate, google: message.slice(0, 500) } } };
      }
    }
    if (isUnavailableModelError(result.status, message) || result.status === 400 || result.status === 403) {
      unavailableSeen = true;
      return { done: false };
    }
    return { done: false, fatal: { status: result.status, error: message } };
  };

  const answer = (o: Outcome & { done: true }) => res.status(o.status ?? 200).json(o.payload);
  const budgetLeft = () => upstream < MAX_UPSTREAM && [...new Set(tried)].length < MAX_MODELS;
  const skippedPricier: string[] = [];

  for (const candidate of [...new Set(candidates)]) {
    if (!budgetLeft()) break;
    if (!priceOk(candidate)) { skippedPricier.push(candidate); continue; }
    try {
      const outcome = await attempt(candidate);
      if (outcome.done) return answer(outcome);
      if (outcome.fatal) return res.status(outcome.fatal.status).json({ error: outcome.fatal.error, model: candidate, ...(outcome.fatal.body ?? {}) });
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  if (budgetLeft()) {
    try {
      const listed = await discoverModelIds(apiKey);
      const discovered = isImage
        ? rankDiscoveredImageModels(listed, tried)
        : rankDiscoveredTextModels(listed, tried);
      for (const candidate of discovered) {
        if (!budgetLeft()) break;
        if (!priceOk(candidate)) { skippedPricier.push(candidate); continue; }
        const outcome = await attempt(candidate);
        if (outcome.done) return answer(outcome);
        if (outcome.fatal) return res.status(outcome.fatal.status).json({ error: outcome.fatal.error, model: candidate, ...(outcome.fatal.body ?? {}) });
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  const triedOnce = tried.filter((name, index) => tried.indexOf(name) === index);
  const names = triedOnce.slice(0, 4).join(', ');
  // R17 (GOOGLE-OPTIONS §4.8): name the model the card ASKED for (R16 told an NB2 user to find a key for Nano Banana 3).
  const kindLabel = isImage ? (modelByApiId(requested)?.short ?? requested) : 'Gemini 3.8 Flash';
  // Nothing answered (network down): say what happened, not "model unavailable".
  if (!names || !unavailableSeen) return res.status(502).json({ error: lastError });
  // R12 R4: structured, so the workshop shows "Fix model" without parsing the sentence (`error` stays for old clients).
  const pricier = skippedPricier.length
    ? ` Not tried because they cost more than the price you were shown: ${[...new Set(skippedPricier)].slice(0, 3).join(', ')}.`
    : '';
  return res.status(502).json({
    error: `Model unavailable (${names}). Use a Google AI Studio key that can call ${kindLabel}.`,
    code: 'model-unavailable',
    tried: triedOnce,
    suggestion: `Your key could not call any of the ${triedOnce.length} ${isImage ? 'picture' : 'text'} models tried. `
      + `Pick another model on the card, or use a Google AI Studio key that can call ${kindLabel}.${pricier}`,
  });
}

/** R16 SEC-02: at most this many models and upstream requests for ONE item (400 retries included). */
const MAX_MODELS = 3;
const MAX_UPSTREAM = 6;

/**
 * R16 SEC-03: comparable price of one call on `model` (same prompt, same pictures, one 1K picture out), or null
 * when the model has no price row. Only used to compare a fallback with the requested model.
 */
export function requestCostUsd(model: string, isImage: boolean, pictures: number, promptChars: number): number | null {
  const tokens = {
    input: Math.ceil(promptChars / 4) + pictures * 1290,
    outputText: isImage ? 0 : 1000, outputImage: isImage ? 1290 : 0, thoughts: 0, searches: 0,
  };
  return costOf(model, tokens, { images: isImage ? 1 : 0 });
}

// Owner over trusted loopback, or a signed-in user (lib/auth/requestAuth).
export default withPrincipal(handler, { allowLocal: true });
