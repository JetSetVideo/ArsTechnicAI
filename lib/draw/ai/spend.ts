/**
 * R19 FIX SPEND (Q1, BRK-02) — Drawing Studio "AI fill" spends like the toolbar:
 *   • a price before the call (the same per-picture estimate the workshop uses for Nano Banana; OpenAI by its list
 *     price; a custom model has no known price → it always asks),
 *   • asks above the project limit (the lowest Generate "Ask before spending more than", $1 by default — the toolbar's
 *     `projectLimit`), with a deliberate press (isDeliberateConfirm, Enter never spends),
 *   • ONE call in flight: the gate is taken synchronously before the first await, so ⌘↵ twice (or the button + ⌘↵)
 *     sends exactly one request; the second press says "already running".
 * Pure + a module gate (shared by every open studio in the tab). No key is ever read or stored here.
 */
import type { GenAdapter } from '../types';
import { runUsd } from '@/lib/pipeline/generatePlan';
import { BANANA_IMAGE_MODELS } from '@/lib/pipeline/bananaModels';

export interface AiFillQuote {
  /** ≈ USD of one fill, or null when the model's price is unknown (custom). */
  usd: number | null;
  limit: number;
  /** Over the limit or unknown price → the panel asks first. */
  needsConfirm: boolean;
  /** "≈ $0.04 per fill" / "price unknown — asks first". */
  line: string;
}

export const formatAiUsd = (usd: number) => (usd > 0 && usd < 0.01 ? '< $0.01' : `$${usd.toFixed(2)}`);

/** OpenAI list prices per edit at the sizes the studio sends (gpt-image-1 medium ≈ 1 056 output tokens × $40/M). */
const OPENAI_USD: Record<string, number> = { 'gpt-image-1': 0.042, 'gpt-image-1-mini': 0.011, 'dall-e-2': 0.02, 'dall-e-3': 0.04 };

/**
 * The price of one AI fill. Gemini = the workshop's own `runUsd` for the picture model the adapter calls (prompt +
 * system text, source + mask pictures, one 1K picture out) — the same number the Generate card would show.
 */
export function aiFillUsd(adapter: Pick<GenAdapter, 'provider' | 'id'> | undefined, o: { prompt: string; negative?: string; pictures: number; model?: string }): number | null {
  if (!adapter) return null;
  const chars = o.prompt.trim().length + (o.negative?.trim() ? o.negative.trim().length + 8 : 0) + 600;  // + the studio's system wrapper
  if (adapter.provider === 'google-gemini') {
    const model = o.model && o.model !== 'auto' ? o.model : BANANA_IMAGE_MODELS[0];
    // The adapter sends this API model id to /api/pipeline/generate (defaultModelFor → BANANA_IMAGE_MODELS[0]).
    return runUsd({ route: 'generate', kind: 'image', model, imageSize: '1K', masked: false }, chars, o.pictures);
  }
  if (adapter.provider === 'openai') {
    const m = (o.model && o.model !== 'auto' ? o.model : 'gpt-image-1').toLowerCase();
    return OPENAI_USD[m] ?? OPENAI_USD['gpt-image-1'];
  }
  return null;
}

export function aiFillQuote(usd: number | null, limit: number): AiFillQuote {
  const lim = Number.isFinite(limit) && limit >= 0 ? limit : 1;
  if (usd === null) return { usd: null, limit: lim, needsConfirm: true, line: 'price unknown — asks first' };
  const over = usd > lim;
  return { usd, limit: lim, needsConfirm: over, line: `≈ ${formatAiUsd(usd)} per fill${over ? ` · over your ${formatAiUsd(lim)} limit — asks first` : ''}` };
}

// ── one call in flight ───────────────────────────────────────────────────────────────────────────────────────
let inFlight: symbol | null = null;

/** Take the gate (synchronously, before any await). null = a fill is already running: send nothing. */
export function beginAiFill(): symbol | null {
  if (inFlight) return null;
  inFlight = Symbol('ai-fill');
  return inFlight;
}
/** Give the gate back (only its holder can). */
export function endAiFill(token: symbol | null): void {
  if (token && inFlight === token) inFlight = null;
}
export const aiFillRunning = (): boolean => inFlight !== null;
/** Tests only. */
export function __resetAiFillGate(): void { inFlight = null; }

export const AI_FILL_BUSY = 'An AI fill is already running — one at a time, so nothing is paid twice. Wait for it or press Cancel.';
