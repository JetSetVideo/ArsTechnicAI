/**
 * generateOnto — orchestration of one AI generation onto a layer or selection (lane `genfill`).
 * adapter lookup → support/key checks (no network on failure) → prepareRegion → adapter.run (abortable)
 * → placeResult (client mask) → telemetry. Every failure is a typed GenError
 * { code: NO_KEY | UNSUPPORTED | PROVIDER | NETWORK | ABORTED | TOO_LARGE, message, settingsPath }.
 * Telemetry (w5h): draw.ai.request / draw.ai.result / draw.ai.error — never pixels, never the key;
 * the prompt only as length + first 60 chars.
 * Returns the contract shape plus `pixels` (PixelPatch[] for History.push, so undo/redo restores pixels).
 */
import type { DrawDoc, GenRequest, GenResult, GenTarget, SurfaceStore } from '../types';
import type { TextRenderer } from '../doc/composite';
import type { PixelPatch } from '../doc/history';
import { w5h } from '@/lib/telemetry/w5h';
import { defaultModelFor, getAdapter } from './adapters';
import { GenError, throwIfAborted, toGenError } from './errors';
import { prepareRegion } from './region';
import { placeResult } from './place';

export interface GenerateOntoOptions {
  prompt: string;
  negativePrompt?: string;
  adapterId: string;
  model?: string;
  target: GenTarget;
  strength?: number;
  context?: 'layer' | 'composite';
  text: TextRenderer;
  signal?: AbortSignal;
}

function now(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
}

/** Reject as soon as the signal aborts, even if the adapter ignores it. */
function abortable<T>(p: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return p;
  if (signal.aborted) return Promise.reject(new GenError('ABORTED', 'Generation cancelled.'));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new GenError('ABORTED', 'Generation cancelled.'));
    signal.addEventListener('abort', onAbort, { once: true });
    p.then(
      (v) => { signal.removeEventListener('abort', onAbort); resolve(v); },
      (e) => { signal.removeEventListener('abort', onAbort); reject(e); },
    );
  });
}

function safeTrack(p: Parameters<typeof w5h.track>[0]): void {
  try { w5h.track(p); } catch { /* telemetry never breaks generation */ }
}

export async function generateOnto(
  doc: DrawDoc,
  surfaces: SurfaceStore,
  o: GenerateOntoOptions,
): Promise<{ doc: DrawDoc; layerId: string; result: GenResult; pixels?: PixelPatch[] }> {
  const t0 = now();
  const adapter = getAdapter(o.adapterId);
  const prompt = (o.prompt ?? '').trim();
  const base = {
    adapter: o.adapterId,
    provider: adapter?.provider ?? 'unknown',
    mode: o.target.mode,
    promptLength: prompt.length,
    promptHead: prompt.slice(0, 60),
  };
  let model = o.model;
  try {
    if (!adapter) throw new GenError('UNSUPPORTED', `Unknown model "${o.adapterId}". Pick or add one in Settings › AI Models.`);
    if (!adapter.supports.textToImage && !adapter.supports.edit) {
      throw new GenError('UNSUPPORTED', `${adapter.label} cannot generate images in the Drawing Studio yet. Pick another model in Settings › AI Models.`);
    }
    if (!prompt) throw new GenError('UNSUPPORTED', 'Write a prompt first.');
    if (adapter.keyStatus() === 'missing') {
      throw new GenError('NO_KEY', `No API key for ${adapter.label}. Add it in Settings › AI Models.`);
    }
    throwIfAborted(o.signal);

    const modelRef = o.model ? { provider: adapter.provider, model: o.model } : defaultModelFor(adapter);
    model = modelRef.model;
    const prep = await abortable(prepareRegion(doc, surfaces, o.target, { text: o.text, context: o.context }), o.signal);
    throwIfAborted(o.signal);

    const req: GenRequest = {
      prompt,
      ...(o.negativePrompt ? { negativePrompt: o.negativePrompt } : {}),
      model: modelRef,
      target: o.target,
      sourcePng: prep.sourcePng,
      ...(prep.maskPng ? { maskPng: prep.maskPng } : {}),
      region: prep.region,
      ...(typeof o.strength === 'number' ? { strength: Math.max(0, Math.min(1, o.strength)) } : {}),
    };
    safeTrack({
      action: 'draw.ai.request', surface: 'draw', intent: 'generate', input: 'programmatic',
      detail: { ...base, model, region: `${prep.region.w}x${prep.region.h}`, masked: !!prep.maskPng },
    });

    const raw = await abortable(adapter.run(req, o.signal), o.signal);
    throwIfAborted(o.signal);
    const result: GenResult = { ...raw, clientMasked: raw.clientMasked ?? (!!req.maskPng && !adapter.supports.inpaint) };
    const placed = await placeResult(doc, surfaces, req, result);

    safeTrack({
      action: 'draw.ai.result', surface: 'draw', intent: 'generate', input: 'programmatic', outcome: 'ok',
      durationMs: Math.round(now() - t0),
      detail: { ...base, model: result.model, clientMasked: !!result.clientMasked, layerId: placed.layerId },
    });
    return { doc: placed.doc, layerId: placed.layerId, result, ...(placed.pixels ? { pixels: placed.pixels } : {}) };
  } catch (e) {
    const err = toGenError(e);
    safeTrack({
      action: 'draw.ai.error', surface: 'draw', intent: 'generate', input: 'programmatic',
      stream: 'error', outcome: err.code === 'ABORTED' ? 'cancel' : 'error', error: err.code,
      durationMs: Math.round(now() - t0),
      detail: { ...base, model: model ?? null, code: err.code, message: err.message.slice(0, 200) },
    });
    throw err;
  }
}
