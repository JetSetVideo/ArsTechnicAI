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
 * `basePictures` (default 1): source pictures sent before the mask/refs.
 */
export function estimateUsd(kind: Nb3Kind, size: Nb3Size, outputs: number, thinking: Nb3Thinking, masked: boolean, basePictures = 1): number {
  const p = MODEL_PRICES['gemini-nano-banana-3'];
  // R16 (H1): `basePictures` 0 = a picture made from words (Generate with no Subject) — no source picture is billed.
  const input = kind === 'svg' ? 400 : 1120 * (Math.max(0, basePictures) + (masked ? 1 : 0)) + 200;
  const tier: Nb3Size = masked && size === '1K' ? '2K' : size;
  const think = kind === 'upscale' ? 0 : THINKING_TOKENS[thinking];
  return (input * p.input + think * p.outputText + outputs * NB3_IMAGE_TOKENS[tier] * (p.outputImage ?? 0)) / 1e6;
}
