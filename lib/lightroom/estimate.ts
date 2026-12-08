// Light Room cost estimate (same model as the Banana 3 tab: input pictures + thinking + output tier).
import { MODEL_PRICES, NB3_IMAGE_TOKENS } from '@/lib/usage/pricing';

export type RelightSize = '1K' | '2K' | '4K';
export type RelightThinking = 'medium' | 'high';

const THINKING_TOKENS: Record<RelightThinking, number> = { medium: 2000, high: 4500 };
/** Tokens per input picture (base, light plan, reference) + the ~600-token prompt. */
const PICTURE_TOKENS = 1120;
const PROMPT_TOKENS = 600;

/** USD for `versions` relights (one call each). */
export function estimateRelightUsd(opts: { size: RelightSize; thinking: RelightThinking; versions: number; guide: boolean; reference: boolean }): number {
  const p = MODEL_PRICES['gemini-nano-banana-3'];
  const pictures = 1 + (opts.guide ? 1 : 0) + (opts.reference ? 1 : 0);
  const perCall = ((pictures * PICTURE_TOKENS + PROMPT_TOKENS) * p.input
    + THINKING_TOKENS[opts.thinking] * p.outputText
    + NB3_IMAGE_TOKENS[opts.size] * (p.outputImage ?? 0)) / 1e6;
  return perCall * Math.max(1, Math.round(opts.versions));
}
