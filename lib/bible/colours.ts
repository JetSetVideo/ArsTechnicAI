// R15.2 lane MODEL — CH-10 colour data (pure). Swatches show the colour; prompts keep sending the WORDS (eyes/hair)
// and the Monk STEP (skinTone) — a hex is never sent (SPEC2 E2: prompts byte-identical).
//
// Monk Skin Tone (MST) scale — SOURCE: Monk, Ellis. "Monk Skin Tone Scale", 2019. https://skintone.google
// (Google Responsible AI; CC BY 4.0). The ten hex values below were VERIFIED on 2026-12-17 by reading the pixels of
// the official "MST Swatches" download linked from https://skintone.google/get-started
// (https://google-ai-skin-tone-research.imgix.net/documents/MST%20Swatches.zip → MST_1.png … MST_10.png, sRGB, each
// swatch one flat colour). Plain names are ours (the scale itself has only numbers).

export interface NamedColour { name: string; hex: string }
export interface MonkStep { step: number; hex: string; name: string }

export const MONK_SCALE: readonly MonkStep[] = [
  { step: 1, hex: '#f6ede4', name: '1 — lightest' },
  { step: 2, hex: '#f3e7db', name: '2 — very light' },
  { step: 3, hex: '#f7ead0', name: '3 — light' },
  { step: 4, hex: '#eadaba', name: '4 — light medium' },
  { step: 5, hex: '#d7bd96', name: '5 — medium' },
  { step: 6, hex: '#a07e56', name: '6 — medium tan' },
  { step: 7, hex: '#825c43', name: '7 — tan brown' },
  { step: 8, hex: '#604134', name: '8 — brown' },
  { step: 9, hex: '#3a312a', name: '9 — deep' },
  { step: 10, hex: '#292420', name: '10 — deepest' },
];

export const MONK_SOURCE = 'Monk Skin Tone Scale (Ellis Monk, 2019, skintone.google, CC BY 4.0)';

/** Curated eye colours (name = the word the prompt sends). */
export const EYE_COLOURS: readonly NamedColour[] = [
  { name: 'dark brown', hex: '#3b2314' },
  { name: 'brown', hex: '#6b4226' },
  { name: 'light brown', hex: '#8f6a3e' },
  { name: 'amber', hex: '#b5772a' },
  { name: 'hazel', hex: '#8e7540' },
  { name: 'green', hex: '#4f7a3a' },
  { name: 'grey-green', hex: '#7c8a6e' },
  { name: 'grey', hex: '#8a9198' },
  { name: 'blue-grey', hex: '#6f8597' },
  { name: 'light blue', hex: '#8fb4d6' },
  { name: 'blue', hex: '#3f6fa8' },
  { name: 'black', hex: '#1b1512' },
];

/** Curated hair colours (name = the word the prompt sends). */
export const HAIR_COLOURS: readonly NamedColour[] = [
  { name: 'black', hex: '#141110' },
  { name: 'dark brown', hex: '#3a2618' },
  { name: 'brown', hex: '#5e3e26' },
  { name: 'light brown', hex: '#8a6440' },
  { name: 'dark blonde', hex: '#a2814f' },
  { name: 'blonde', hex: '#d6b878' },
  { name: 'platinum blonde', hex: '#ece0c0' },
  { name: 'strawberry blonde', hex: '#c98d5c' },
  { name: 'auburn', hex: '#8a3b1e' },
  { name: 'red', hex: '#a8401c' },
  { name: 'grey', hex: '#9a9a96' },
  { name: 'white', hex: '#eeeeea' },
];

const rgb = (hex: string): [number, number, number] | undefined => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return undefined;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** Perceptual-ish RGB distance ("redmean"), cheap and stable. */
function distance(a: [number, number, number], b: [number, number, number]): number {
  const r = (a[0] + b[0]) / 2;
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt((2 + r / 256) * dr * dr + 4 * dg * dg + (2 + (255 - r) / 256) * db * db);
}

/** The named colour closest to `hex` (undefined for an invalid hex or an empty list). Ties → first in the list. */
export function nearestNamed<T extends { hex: string }>(hex: string, list: readonly T[]): T | undefined {
  const c = rgb(hex);
  if (!c) return undefined;
  let best: T | undefined;
  let bestD = Infinity;
  for (const item of list) {
    const o = rgb(item.hex);
    if (!o) continue;
    const d = distance(c, o);
    if (d < bestD) { bestD = d; best = item; }
  }
  return best;
}

/** The Monk step whose swatch is closest to `hex` (custom skin colour → nearest step). */
export const nearestMonk = (hex: string) => nearestNamed(hex, MONK_SCALE);
export const monkStep = (step: number | undefined) => MONK_SCALE.find((m) => m.step === step);

/** A named colour by its word (case/space-insensitive; trailing "eyes"/"hair" ignored). */
export function namedColour(word: string | undefined, list: readonly NamedColour[]): NamedColour | undefined {
  const w = (word ?? '').toLowerCase().replace(/\s+/g, ' ').trim().replace(/\s*(eyes|hair)$/, '');
  return w ? list.find((c) => c.name === w) : undefined;
}
