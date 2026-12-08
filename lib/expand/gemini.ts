// ─────────────────────────────────────────────────────────────────────────────
// Expand Image — Gemini image call (server only).
//
// Same key and same fall-through rules as /api/pipeline/generate, plus the
// output-resolution tier (1K / 2K / 4K) that outpainting needs. The key is
// passed through, never logged, and scrubbed from any error text.
// ─────────────────────────────────────────────────────────────────────────────

import { EXPAND_MODELS } from './prompt';
import { isUnavailableModelError } from '@/lib/pipeline/bananaModels';
import { tokensFromGenerateContent, type UsageTokens } from '@/lib/usage/pricing';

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
}

export type ModelCaller = (call: ModelCall) => Promise<ModelResult>;

export class ModelError extends Error {
  constructor(message: string, readonly status: number, readonly model?: string) { super(message); }
}

export function scrub(message: string, key: string): string {
  return key ? message.split(key).join('***') : message;
}

type Fetch = typeof fetch;

/** Called once per billed (successful) Google response, picture or not. */
export type UsageSink = (u: { model: string; tokens: UsageTokens; images: number }) => void | Promise<void>;

export function makeGeminiCaller(fetchImpl: Fetch = fetch, onUsage?: UsageSink): ModelCaller {
  return async (call) => {
    const candidates = [...new Set([call.model, ...EXPAND_MODELS.map((m) => m.value)].filter(Boolean) as string[])];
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
      for (const generationConfig of configs) {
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
              };
            }
          }
          const reason = json?.candidates?.[0]?.finishReason ?? json?.promptFeedback?.blockReason;
          lastError = `${model} returned no image${reason ? ` (${reason})` : ''}${text ? `: ${text.slice(0, 160)}` : ''}`;
          break; // next model; a different config will not change a refusal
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
        if (resp.status === 400 && !isUnavailableModelError(resp.status, message)) continue; // simpler config
        if (isUnavailableModelError(resp.status, message) || resp.status === 403) break; // next model
        if (resp.status >= 500) break;
        throw new ModelError(message, resp.status, model);
      }
    }
    throw new ModelError(lastError, 502);
  };
}
