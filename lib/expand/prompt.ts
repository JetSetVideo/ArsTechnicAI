// ─────────────────────────────────────────────────────────────────────────────
// Expand Image — model choices and the outpainting prompt. Client-safe.
// ─────────────────────────────────────────────────────────────────────────────

import type { Coverage } from './geometry';

/**
 * Best first. Nano Banana Pro (Gemini 3 Pro Image) keeps perspective, light and
 * texture continuous across the seam better than the Flash models; it is also
 * the slowest and dearest. The server falls through this list when a model is
 * missing for the key.
 */
export const EXPAND_MODELS = [
  { value: 'gemini-3-pro-image', label: 'Nano Banana Pro — best quality (Gemini 3 Pro Image)' },
  { value: 'gemini-nano-banana-3', label: 'Nano Banana 3 — sharp, up to 8K, 1/3 the Pro price' },
  { value: 'gemini-3.1-flash-image', label: 'Nano Banana 2 — fast, cheaper (Gemini 3.1 Flash Image)' },
  { value: 'gemini-3.1-flash-lite-image', label: 'Nano Banana Lite — fastest drafts' },
  { value: 'gemini-2.5-flash-image', label: 'Nano Banana (Gemini 2.5 Flash Image) — legacy' },
] as const;

export const DEFAULT_EXPAND_MODEL = EXPAND_MODELS[0].value;

export const EXPAND_FILL_MODES = [
  { value: 'continue', label: 'Continue the scene naturally', sentence: 'Continue exactly what the edges suggest: the same ground, walls, sky, foliage, furniture or backdrop, with nothing new drawing attention.' },
  { value: 'environment', label: 'Reveal more of the surroundings', sentence: 'Reveal more of the wider environment around the subject, as if the camera had pulled back, keeping the subject the clear focus.' },
  { value: 'backdrop', label: 'Plain studio backdrop', sentence: 'Extend the existing background as a clean, uncluttered backdrop with the same colour, gradient and lighting falloff; add no objects.' },
  { value: 'landscape', label: 'Sky and landscape', sentence: 'Extend sky, horizon and landscape with consistent clouds, atmosphere and distance haze.' },
  { value: 'architecture', label: 'Architecture and interiors', sentence: 'Continue walls, floors, ceilings, windows and structures with straight, consistent perspective lines and vanishing points.' },
  { value: 'pattern', label: 'Texture or pattern', sentence: 'Continue the surface texture or repeating pattern seamlessly, matching scale and orientation.' },
  { value: 'creative', label: 'Creative — follow my prompt', sentence: 'Invent the new areas freely from the prompt while staying physically consistent with the original.' },
] as const;

export const NEUTRAL_FILL = { r: 128, g: 128, b: 128 } as const;

export interface ExpandPromptInput {
  prompt?: string;
  negative?: string;
  fillMode?: string;
  lighting?: string;
  artStyle?: string;
  coverage: Coverage;
  /** The frame sent to the model has extra strips beyond the user canvas. */
  frameHasExtra?: boolean;
}

function sides(c: Coverage): string {
  const out: string[] = [];
  if (c.pads.left > 0) out.push('left');
  if (c.pads.right > 0) out.push('right');
  if (c.pads.top > 0) out.push('top');
  if (c.pads.bottom > 0) out.push('bottom');
  if (out.length === 0) return 'around the picture';
  if (out.length === 4) return 'on every side';
  return `on the ${out.length === 1 ? out[0] : `${out.slice(0, -1).join(', ')} and ${out[out.length - 1]}`} side${out.length > 1 ? 's' : ''}`;
}

export function buildExpandPrompt(input: ExpandPromptInput): string {
  const fill = EXPAND_FILL_MODES.find((m) => m.value === input.fillMode) ?? EXPAND_FILL_MODES[0];
  const lines = [
    'Outpaint this picture.',
    `It sits on a larger canvas; the flat mid-grey (#808080) areas ${sides(input.coverage)} are empty canvas, not part of the scene.`,
    'Replace every grey pixel with new content so the whole canvas reads as one uncropped photograph or artwork.',
    'Match the original exactly where they meet: perspective and horizon, lens and depth of field, light direction and colour temperature, colour grade, contrast, grain or noise, and level of detail. Lines and shapes that cross an edge must continue without a break.',
    'Do not change, move, recrop, rescale or restyle the existing picture. No borders, frames, seams, grey patches, text, logos or watermarks. Fill to the very edges of the canvas.',
    fill.sentence,
  ];
  if (input.lighting && input.lighting !== 'match') lines.push(`Lighting in the new areas: ${input.lighting.replace(/-/g, ' ')}, blended so it stays believable with the original.`);
  if (input.artStyle && input.artStyle !== 'match') lines.push(`Render the new areas in a ${input.artStyle.replace(/-/g, ' ')} style that matches the original.`);
  const prompt = input.prompt?.trim();
  if (prompt) lines.push(`What the new areas should show: ${prompt}`);
  const negative = input.negative?.trim();
  if (negative) lines.push(`Avoid: ${negative}.`);
  return lines.join(' ');
}
