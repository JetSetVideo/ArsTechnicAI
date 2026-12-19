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

/**
 * R18 N3: new Extend cards use Nano Banana 3 (hard mask keeps the original pixels exact; 1/3 the Pro price). Cards made
 * before R18 stored their model (Pro by default) and keep it; a card with NO stored model ran on Pro, so it stays Pro.
 */
export const DEFAULT_EXPAND_MODEL = 'gemini-nano-banana-3';
export const LEGACY_EXPAND_MODEL = 'gemini-3-pro-image';

/** The sentence that makes the model continue a cropped subject (W7 D2 / P-photo-2). `{FRAMING}` is filled from `framing`. */
export const SUBJECT_SENTENCE = 'The original is a crop of a larger photograph. Anything its edges cut through — a person\u2019s neck, shoulders, chest, arms, hands, clothing, hair, or an object — must continue naturally into the new area as the same subject: same identity, same clothing (cut, fabric, colour, pattern, collar, tie, buttons), same pose and body proportions implied by the head and shoulders, lit by the same light. {FRAMING} Only after the subject is complete, continue the background behind it exactly as it looks around the original (same tone, gradient, texture and blur).';

export const EXPAND_FILL_MODES = [
  { value: 'subject', label: 'Extend the subject (person, animal, object continues)', sentence: SUBJECT_SENTENCE },
  { value: 'background', label: 'Background only — continue the scene', sentence: 'Continue exactly what the edges suggest: the same ground, walls, sky, foliage, furniture or backdrop, with nothing new drawing attention.' },
  { value: 'environment', label: 'Reveal more of the surroundings', sentence: 'Reveal more of the wider environment around the subject, as if the camera had pulled back, keeping the subject the clear focus.' },
  { value: 'backdrop', label: 'Plain studio backdrop', sentence: 'Extend the existing background as a clean, uncluttered backdrop with the same colour, gradient and lighting falloff; add no objects.' },
  { value: 'landscape', label: 'Sky and landscape', sentence: 'Extend sky, horizon and landscape with consistent clouds, atmosphere and distance haze.' },
  { value: 'architecture', label: 'Architecture and interiors', sentence: 'Continue walls, floors, ceilings, windows and structures with straight, consistent perspective lines and vanishing points.' },
  { value: 'pattern', label: 'Texture or pattern', sentence: 'Continue the surface texture or repeating pattern seamlessly, matching scale and orientation.' },
  { value: 'creative', label: 'Creative — follow my prompt', sentence: 'Invent the new areas freely from the prompt while staying physically consistent with the original.' },
] as const;

export const DEFAULT_FILL_MODE = 'subject';

/**
 * Saved value → current mode. Old projects stored `continue` as the default though the user never picked it;
 * `subject` is its superset (it continues the background once the subject is done), so it maps there.
 */
export function normalizeFillMode(v: unknown): string {
  if (v === 'continue' || v === undefined || v === null || v === '') return DEFAULT_FILL_MODE;
  return EXPAND_FILL_MODES.some((m) => m.value === v) ? String(v) : DEFAULT_FILL_MODE;
}

export const FRAMINGS = [
  { value: 'auto', label: 'Auto — as much as the canvas allows', sentence: 'Show as much of the body as the new canvas allows, cut naturally by the frame edge.' },
  { value: 'bust', label: 'Bust — head and shoulders', sentence: 'Frame it as a head-and-shoulders portrait: continue down to mid-chest.' },
  { value: 'half', label: 'Half body — to the waist', sentence: 'Frame it as a half-length portrait: continue the torso and arms down to the waist.' },
  { value: 'three-quarter', label: '¾ — to the knees', sentence: 'Frame it as a three-quarter portrait: continue the body down to the knees.' },
  { value: 'full', label: 'Full body — to the feet', sentence: 'Frame it as a full-length portrait: continue the body to the feet, standing on a floor that matches the light.' },
] as const;

export const NEUTRAL_FILL = { r: 128, g: 128, b: 128 } as const;

export interface ExpandPromptInput {
  prompt?: string;
  negative?: string;
  fillMode?: string;
  /** subject mode only: auto | bust | half | three-quarter | full */
  framing?: string;
  /** subject mode only: "man in a dark wool suit, white shirt, purple tie" */
  subjectNote?: string;
  lighting?: string;
  artStyle?: string;
  coverage: Coverage;
  /** Where the original sits ('t' = top centre…); omitted = legacy wording. */
  anchor?: string;
  /** The model redraws the original area too (Resize › Original pixels = re-detail). */
  redetail?: boolean;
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

/** "below and on the left and right sides" — where the grey is, in reading words. */
export function whereNew(c: Coverage): string {
  const parts: string[] = [];
  if (c.pads.top > 0) parts.push('above');
  if (c.pads.bottom > 0) parts.push('below');
  const lr = [c.pads.left > 0 ? 'left' : '', c.pads.right > 0 ? 'right' : ''].filter(Boolean);
  if (lr.length === 2) parts.push('on the left and right sides');
  else if (lr.length === 1) parts.push(`on the ${lr[0]} side`);
  if (parts.length === 0) return 'around the picture';
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

const ANCHOR_PHRASE: Record<string, string> = {
  tl: 'top left', t: 'top centre', tr: 'top right', l: 'middle left', c: 'centre', r: 'middle right',
  bl: 'bottom left', b: 'bottom centre', br: 'bottom right',
};

export function buildExpandPrompt(input: ExpandPromptInput): string {
  const mode = normalizeFillMode(input.fillMode);
  const fill = EXPAND_FILL_MODES.find((m) => m.value === mode) ?? EXPAND_FILL_MODES[0];
  const anchorPhrase = input.anchor ? ANCHOR_PHRASE[input.anchor] : undefined;
  const lines: string[] = [
    'Outpaint this photograph.',
    anchorPhrase
      ? `The original sits at the ${anchorPhrase} of a larger canvas; the flat mid-grey (#808080) areas ${whereNew(input.coverage)} are empty canvas to fill, not part of the scene.`
      : `It sits on a larger canvas; the flat mid-grey (#808080) areas ${sides(input.coverage)} are empty canvas to fill, not part of the scene.`,
    'Replace every grey pixel with new content so the whole canvas reads as one uncropped photograph or artwork.',
    'Match the original exactly where they meet: perspective and horizon, lens and depth of field, light direction and colour temperature, colour grade, contrast, grain or noise, and level of detail. Lines and shapes that cross an edge must continue without a break.',
    'It must read as one continuous photograph from one camera: same lens and perspective, same photographic process (film grain, softness, hand-colouring, print tone).',
    input.redetail
      ? 'Redraw the original area at full sharpness without changing the face, expression or likeness; keep its content, position and scale.'
      : 'Keep the original area\u2019s content, position and scale; you may only re-detail it when asked.',
    'No borders, frames, seams, grey patches, text, logos or watermarks; no second person, no duplicated head. Fill to the very edges of the canvas.',
  ];
  if (fill.value === 'subject') {
    const framing = FRAMINGS.find((f) => f.value === input.framing) ?? FRAMINGS[0];
    lines.push(fill.sentence.replace('{FRAMING}', framing.sentence));
    const note = input.subjectNote?.trim().replace(/[.\s]+$/, '');
    if (note) lines.push(`The subject: ${note}.`);
  } else {
    lines.push(fill.sentence);
  }
  if (input.lighting && input.lighting !== 'match') lines.push(`Lighting in the new areas: ${input.lighting.replace(/-/g, ' ')}, blended so it stays believable with the original.`);
  if (input.artStyle && input.artStyle !== 'match') lines.push(`Render the new areas in a ${input.artStyle.replace(/-/g, ' ')} style that matches the original.`);
  const prompt = input.prompt?.trim();
  if (prompt) lines.push(`What the new areas should show: ${prompt}`);
  const negative = input.negative?.trim();
  if (negative) lines.push(`Avoid: ${negative}.`);
  return lines.join(' ');
}
