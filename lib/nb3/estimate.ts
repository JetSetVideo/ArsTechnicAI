// ─────────────────────────────────────────────────────────────────────────────
// Nano Banana 3 — cost estimate before a run (P-dp-9). Shared by the inspector
// "Banana 3" tab (Nb3Panel) and every NB3 node panel. Pure.
// ─────────────────────────────────────────────────────────────────────────────

import { MODEL_PRICES, NB3_IMAGE_TOKENS } from '@/lib/usage/pricing';
import type { Nb3Kind, Nb3Size, Nb3Thinking } from './ops';

/** Typical thinking tokens per level (measured: a medium masked edit used ~2,000). Upscale does not think. */
export const THINKING_TOKENS: Record<Nb3Thinking, number> = { minimal: 0, medium: 2000, high: 4500 };

/**
 * USD estimate of ONE call. `outputs` = pictures returned (layers, cutouts). A mask is a
 * second input picture, and masked outputs bill at 2K even when 1K is asked.
 */
export function estimateUsd(kind: Nb3Kind, size: Nb3Size, outputs: number, thinking: Nb3Thinking, masked: boolean): number {
  const p = MODEL_PRICES['gemini-nano-banana-3'];
  const input = kind === 'svg' ? 400 : 1120 * (masked ? 2 : 1) + 200;
  const tier: Nb3Size = masked && size === '1K' ? '2K' : size;
  const think = kind === 'upscale' ? 0 : THINKING_TOKENS[thinking];
  return (input * p.input + think * p.outputText + outputs * NB3_IMAGE_TOKENS[tier] * (p.outputImage ?? 0)) / 1e6;
}
