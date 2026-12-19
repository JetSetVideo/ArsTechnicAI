// ─────────────────────────────────────────────────────────────────────────────
// Expand Image — Gemini image call (server only).
//
// Same key and same fall-through rules as /api/pipeline/generate, plus the
// output-resolution tier (1K / 2K / 4K) that outpainting needs. The key is
// passed through, never logged, and scrubbed from any error text.
// ─────────────────────────────────────────────────────────────────────────────

import { EXPAND_MODELS } from './prompt';
import { isUnavailableModelError } from '@/lib/pipeline/bananaModels';
import { costOf, tokensFromGenerateContent, type UsageTokens } from '@/lib/usage/pricing';

const GL_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

export interface ModelCall {
  apiKey: string;
  model?: string;
  prompt: string;
  image: { mime: string; data: Buffer };
  aspectRatio: string;
  imageSize?: '1K' | '2K' | '4K';
  temperature?: number;
  seed?: number;
}

export interface ModelResult {
  image: Buffer;
  mime: string;
  model: string;
  text?: string;
  /** R18: the asked model was not available and a model of the same price or less answered (a real fallback). */
  fellBackFrom?: string;
}

export type ModelCaller = (call: ModelCall) => Promise<ModelResult>;

export class ModelError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly model?: string,
    /** 'model-unavailable' (no model could serve it, nothing billed) | 'no-picture' (billed, no picture). */
    readonly code?: 'model-unavailable' | 'no-picture',
    /** Models asked, in order (structured failures: the card's noteModelFailure reads it). */
    readonly tried: string[] = [],
    readonly billed = false,
  ) { super(message); }
}

/** R16 SEC-02 for Resize: at most this many models and upstream requests for ONE picture (400 retries included). */
export const MAX_EXPAND_MODELS = 3;
export const MAX_EXPAND_UPSTREAM = 6;

/**
 * R16 SEC-03 for Resize: comparable price of one Extend call on `model` (same prompt, one picture in, one picture
 * out), or null when the model has no price row. Only used to compare a fallback with the asked model.
 */
export function expandCallUsd(model: string, promptChars: number): number | null {
  return costOf(model, {
    input: Math.ceil(promptChars / 4) + 1290, outputText: 0, outputImage: 1290, thoughts: 0, searches: 0,
  }, { images: 1 });
}

/**
 * The models one Extend call may use, in order: the asked one, then (only when it is missing for the key) EXPAND_MODELS
 * priced at or below it — never a pricier or unpriced model, at most MAX_EXPAND_MODELS in all.
 */
export function expandCandidates(asked: string | undefined, promptChars: number): string[] {
  const requested = asked || EXPAND_MODELS[0].value;
  const ref = expandCallUsd(requested, promptChars);
  const out = [requested];
  if (ref === null) return out;
  for (const m of EXPAND_MODELS) {
    if (out.length >= MAX_EXPAND_MODELS) break;
    if (out.includes(m.value)) continue;
    const usd = expandCallUsd(m.value, promptChars);
    if (usd !== null && usd <= ref + 1e-9) out.push(m.value);
  }
  return out;
}

export function scrub(message: string, key: string): string {
  return key ? message.split(key).join('***') : message;
}

type Fetch = typeof fetch;

/** Called once per billed (successful) Google response, picture or not. */
export type UsageSink = (u: { model: string; tokens: UsageTokens; images: number }) => void | Promise<void>;

export function makeGeminiCaller(fetchImpl: Fetch = fetch, onUsage?: UsageSink): ModelCaller {
  return async (call) => {
    // R18 (SEC-03 cap): never a silent pricier model — fallbacks only to models priced at or below the asked one.
    const candidates = expandCandidates(call.model, call.prompt.length);
    const requested = candidates[0];
    const tried: string[] = [];
    let upstream = 0;
    let unavailableOnly = true;
    const parts = [
      { inline_data: { mime_type: call.image.mime, data: call.image.data.toString('base64') } },
      { text: call.prompt },
    ];
    const fullConfig: Record<string, unknown> = {
      responseModalities: ['TEXT', 'IMAGE'],
      imageConfig: { aspectRatio: call.aspectRatio, ...(call.imageSize ? { imageSize: call.imageSize } : {}) },
      ...(typeof call.temperature === 'number' ? { temperature: Math.max(0, Math.min(2, call.temperature)) } : {}),
      ...(typeof call.seed === 'number' && call.seed >= 0 ? { seed: Math.floor(call.seed) % 2147483647 } : {}),
    };
    // Older models reject imageSize / seed: retry with the ratio alone, then bare.
    const configs = [
      fullConfig,
      { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio: call.aspectRatio } },
      { responseModalities: ['TEXT', 'IMAGE'] },
    ];

    let lastError = 'No image model is available for this key';
    for (const model of candidates) {
      if (upstream >= MAX_EXPAND_UPSTREAM) break;
      tried.push(model);
      for (const generationConfig of configs) {
        if (upstream >= MAX_EXPAND_UPSTREAM) break;
        upstream += 1;
        let resp: Response;
        try {
          resp = await fetchImpl(`${GL_BASE}/${model}:generateContent`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': call.apiKey },
            body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig }),
          });
        } catch (err) {
          throw new ModelError(`Google API unreachable: ${scrub(err instanceof Error ? err.message : String(err), call.apiKey)}`, 502, model);
        }
        const json: any = await resp.json().catch(() => ({}));
        if (resp.ok) {
          const outParts: any[] = json?.candidates?.[0]?.content?.parts ?? [];
          if (onUsage) {
            const images = outParts.some((p) => (p.inlineData ?? p.inline_data)?.data) ? 1 : 0;
            try { await onUsage({ model, tokens: tokensFromGenerateContent(json?.usageMetadata), images }); } catch { /* never fail the call */ }
          }
          let text: string | undefined;
          for (const part of outParts) {
            if (part.text) text = (text ? `${text}\n` : '') + part.text;
            const inline = part.inlineData ?? part.inline_data;
            if (inline?.data) {
              return {
                image: Buffer.from(inline.data, 'base64'),
                mime: inline.mimeType ?? inline.mime_type ?? 'image/png',
                model,
                text,
                ...(model !== requested ? { fellBackFrom: requested } : {}),
              };
            }
          }
          const reason = json?.candidates?.[0]?.finishReason ?? json?.promptFeedback?.blockReason;
          // R16 SEC-02: a 200 is billed, picture or not — stop here; another model would bill again.
          throw new ModelError(
            `${model} returned no image${reason ? ` (${reason})` : ''}${text ? `: ${text.slice(0, 160)}` : ''}`,
            422, model, 'no-picture', tried, true,
          );
        }
        const message = scrub(String(json?.error?.message ?? `HTTP ${resp.status}`), call.apiKey);
        lastError = `${model}: ${message}`;
        const lower = message.toLowerCase();
        if (resp.status === 401 || lower.includes('api key not valid') || lower.includes('permission denied')) {
          throw new ModelError(message, resp.status === 401 ? 401 : 403, model);
        }
        if (resp.status === 429 || lower.includes('quota') || lower.includes('rate limit')) {
          throw new ModelError(`Google quota or rate limit: ${message}`, 429, model);
        }
        if (resp.status === 400 && !isUnavailableModelError(resp.status, message)) { unavailableOnly = false; continue; } // simpler config
        if (isUnavailableModelError(resp.status, message) || resp.status === 403) break; // next model
        unavailableOnly = false;
        if (resp.status >= 500) break;
        throw new ModelError(message, resp.status, model, undefined, tried);
      }
    }
    throw new ModelError(lastError, 502, undefined, unavailableOnly ? 'model-unavailable' : undefined, tried);
  };
}
