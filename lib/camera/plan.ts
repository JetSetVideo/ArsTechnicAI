// ─────────────────────────────────────────────────────────────────────────────
// Camera Angle node — run planning: reference budget + cost estimate. Pure.
// ─────────────────────────────────────────────────────────────────────────────

import { MODEL_PRICES, NB3_IMAGE_TOKENS } from '@/lib/usage/pricing';
import type { CameraShot } from './shots';

/** API: 14 images per request = source + up to 12 refs (lib/nb3/ops.ts validateOp) — keep one spare. */
export const MAX_REFS = 12;

export type Consistency = 'chain' | 'parallel';
export type OutputSize = '1K' | '2K' | '4K';

/**
 * Which pictures go with angle k. Wired subject refs are kept first (identity),
 * then the MOST RECENT earlier angles fill what is left of the budget.
 * Returned in send order: chained angles (oldest→newest), then subject refs.
 */
export function refBudget<A, R>(earlierAngles: A[], subjectRefs: R[], cap = MAX_REFS): { angles: A[]; subjects: R[] } {
  const subjects = subjectRefs.slice(0, cap);
  const room = Math.max(0, cap - subjects.length);
  const angles = room > 0 ? earlierAngles.slice(-room) : [];
  return { angles, subjects };
}

/** Typical thinking tokens for `high` (Nb3Panel THINKING_TOKENS). */
export const HIGH_THINKING_TOKENS = 4500;
const INPUT_IMAGE_TOKENS = 1120;
const PROMPT_TOKENS = 450;

/** USD for one angle call with `refCount` extra pictures. */
export function estimateAngleUsd(size: OutputSize, refCount: number): number {
  const p = MODEL_PRICES['gemini-nano-banana-3'];
  const input = INPUT_IMAGE_TOKENS * (1 + refCount) + PROMPT_TOKENS;
  return (input * p.input + HIGH_THINKING_TOKENS * p.outputText + NB3_IMAGE_TOKENS[size] * (p.outputImage ?? 0)) / 1e6;
}

/** Ref counts per call for a run of n angles. */
export function refCountsFor(n: number, consistency: Consistency, subjectRefs: number): number[] {
  return Array.from({ length: n }, (_, i) => {
    const earlier = consistency === 'chain' ? i : 0;
    const subjects = Math.min(subjectRefs, MAX_REFS);
    return subjects + Math.min(earlier, MAX_REFS - subjects);
  });
}

export function estimateRunUsd(n: number, size: OutputSize, consistency: Consistency, subjectRefs: number): number {
  return refCountsFor(n, consistency, subjectRefs).reduce((sum, r) => sum + estimateAngleUsd(size, r), 0);
}

export const formatUsd = (usd: number) => (usd < 0.01 ? '< $0.01' : `$${usd.toFixed(2)}`);

/** "Generate 3 angles · ≈ $0.27" */
export function generateLabel(shots: CameraShot[], size: OutputSize, consistency: Consistency, subjectRefs: number): string {
  const n = shots.length;
  if (n === 0) return 'Add an angle to generate';
  return `Generate ${n} angle${n === 1 ? '' : 's'} · ≈ ${formatUsd(estimateRunUsd(n, size, consistency, subjectRefs))}`;
}

/** Breakdown line under the button: "3 × 2K image + high thinking · refs 0/1/2". */
export function estimateBreakdown(n: number, size: OutputSize, consistency: Consistency, subjectRefs: number): string {
  if (n === 0) return '';
  const refs = refCountsFor(n, consistency, subjectRefs);
  return `${n} × ${size} image + high thinking · reference pictures per call ${refs.join('/')}`;
}

export function readSize(v: unknown): OutputSize {
  return v === '1K' || v === '4K' ? v : '2K';
}

export function readConsistency(v: unknown): Consistency {
  return v === 'parallel' ? 'parallel' : 'chain';
}
