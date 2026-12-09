// ─────────────────────────────────────────────────────────────────────────────
// Light Room → Nano Banana 3 relight prompt (pure). P-dp-1 §1.5 word tables.
// The op is an `edit` without mask; Image 1 = the source, then the refs in
// order (light plan, then optional light reference). lib/nb3/ops.buildInteraction
// prefixes "Image 1 is the source picture… Reference pictures: Image 2 (light
// plan)…" — this text names the same indices.
// No sentence is emitted for an empty value; whitespace is collapsed.
// ─────────────────────────────────────────────────────────────────────────────

import {
  HAS_SPREAD, LIGHT_TYPE_LABEL, MAX_LIGHTS, VISIBLE_BY_DEFAULT,
  type ExistingLight, type LightHeight, type LightPlace, type LightSource, type LightSpread,
} from './lights';
import { hexColorName, kelvinWords } from './color';
import { buildRetouchInstructionLoose, retouchOp } from '@/lib/pipeline/retouch';

export const GUIDE_LABEL = 'light plan';
export const REFERENCE_LABEL = 'lighting reference';

export function xWords(x: number): string {
  if (x < 0) return 'outside the frame on the camera-left';
  if (x > 1) return 'outside the frame on the camera-right';
  if (x < 1 / 3) return 'camera-left';
  if (x <= 2 / 3) return 'centre';
  return 'camera-right';
}

export function yWords(y: number): string {
  if (y < 0) return 'above the frame';
  if (y > 1) return 'below the frame';
  if (y < 1 / 3) return 'upper';
  if (y > 2 / 3) return 'lower';
  return '';
}

/** "at the camera-left, upper part of the frame" / "outside the frame on the camera-left, upper". */
export function positionWords(x: number, y: number): string {
  const xs = xWords(x); const ys = yWords(y);
  if (x < 0 || x > 1) return ys ? `${xs}, ${ys}` : xs;
  if (y < 0 || y > 1) return `${ys}, ${xs === 'centre' ? 'centred' : `on the ${xs}`}`;
  return `at the ${xs}${ys ? `, ${ys}` : ''} part of the frame`;
}

export const HEIGHT_WORDS: Record<LightHeight, string> = {
  floor: 'at floor level, lighting from below (under-light)',
  low: 'low, about hip height',
  eye: 'at eye level',
  high: 'high, about 45° above the subject',
  overhead: 'directly overhead',
};

export const PLACE_WORDS: Record<LightPlace, string> = {
  front: 'on the camera side of the subject',
  side: 'beside the subject, about 90° to the camera axis (side light)',
  behind: 'behind the subject, facing the camera (rim / back light)',
};

export function powerWords(p: number): string {
  if (p <= 2) return 'faint accent';
  if (p <= 4) return 'low fill';
  if (p <= 6) return 'medium';
  if (p <= 8) return 'strong';
  return 'dominant, the brightest source';
}

export function softnessWords(s: number): string {
  if (s < 0.2) return 'Hard light with crisp, sharp-edged shadows (bare bulb / direct sun).';
  if (s < 0.5) return 'Medium-hard, slightly diffused light.';
  if (s < 0.8) return 'Soft light from a large diffused source, gentle shadow edges.';
  return 'Very soft wrapping light, almost shadowless.';
}

export const SPREAD_WORDS: Record<LightSpread, string> = {
  narrow: 'a tight pool of light', medium: 'a medium beam', wide: 'a wide flood',
};

export function aimWords(aimX: number, aimY: number): string {
  const cx = Math.abs(aimX - 0.5) < 0.12; const cy = Math.abs(aimY - 0.5) < 0.12;
  if (cx && cy) return 'aimed at the subject in the centre of the frame';
  const h = aimX < 1 / 3 ? 'left' : aimX > 2 / 3 ? 'right' : 'centre';
  const v = aimY < 1 / 3 ? 'upper ' : aimY > 2 / 3 ? 'lower ' : '';
  return `aimed at the ${v}${h === 'centre' ? 'middle' : `${h} side`} of the frame`;
}

export const EXISTING_WORDS: Record<ExistingLight, string> = {
  keep: 'Existing light: keep the existing light and add the sources below.',
  reduce: 'Existing light: dim the existing light by about one stop so the sources below dominate.',
  kill: 'Existing light: remove the existing light; the scene is lit only by the sources below.',
};

export function colorWords(l: LightSource): string {
  return l.color.mode === 'hex'
    ? `Colour: ${l.color.hex.toUpperCase()} ${hexColorName(l.color.hex)}.`
    : `Colour: ${kelvinWords(l.color.k)} (${Math.round(l.color.k)} K).`;
}

function isVisible(l: LightSource): boolean {
  return l.visible ?? VISIBLE_BY_DEFAULT.has(l.type);
}

/** One numbered sentence group per light. */
export function lightSentence(l: LightSource, n: number): string {
  const name = l.label ? `${LIGHT_TYPE_LABEL[l.type]} "${l.label}"` : LIGHT_TYPE_LABEL[l.type];
  const beam = HAS_SPREAD.has(l.type) && l.spread ? ` It throws ${SPREAD_WORDS[l.spread]}.` : '';
  return `(${n}) ${name} ${positionWords(l.x, l.y)}, ${HEIGHT_WORDS[l.height]}, ${PLACE_WORDS[l.place]}, `
    + `${aimWords(l.aimX, l.aimY)}. ${colorWords(l)} Intensity: ${powerWords(l.power)}. ${softnessWords(l.softness)}${beam}`
    + (isVisible(l) ? ' The fixture itself is visible in the shot and glows.' : ' The fixture is out of shot.');
}

export interface RelightPromptInput {
  lights: LightSource[];
  existing?: ExistingLight;
  notes?: string;
  /** The light-plan picture is sent (as Image 2). */
  guide?: boolean;
  /** A lighting reference picture is wired (after the guide). */
  reference?: boolean;
}

export type RelightPrompt = { ok: true; prompt: string; lights: LightSource[] } | { ok: false; error: string };

export const tidy = (s: string) => s.replace(/\s+/g, ' ').replace(/\s+([.,])/g, '$1').replace(/\.(\s*\.)+/g, '.').trim();

export function buildRelightPrompt(input: RelightPromptInput): RelightPrompt {
  const on = input.lights.filter((l) => l.on);
  if (input.lights.length > MAX_LIGHTS) return { ok: false, error: `A rig holds max ${MAX_LIGHTS} lights` };
  if (on.length === 0) return { ok: false, error: 'Add at least one light' };
  const guideIdx = input.guide ? 2 : 0;
  const refIdx = input.reference ? (input.guide ? 3 : 2) : 0;
  const parts: string[] = ['Relight this photograph. Image 1 is the original.'];
  if (guideIdx) {
    parts.push(`Image ${guideIdx} is a lighting plan drawn over a darkened copy of Image 1: each numbered coloured disc is where a light source stands, `
      + 'its arrow shows where it points and the dashed ring shows how soft it is. The discs, numbers, arrows and rings are instructions only — never draw them.');
  }
  if (refIdx) parts.push(`Image ${refIdx} is a lighting reference: match its light quality, contrast and colour palette, not its content.`);
  parts.push('Keep everything that is not light exactly as in Image 1: the subjects, identity, face, pose, expression, wardrobe, props, '
    + 'composition, framing, camera angle and lens. Change only the light — its direction, colour, intensity and softness, the shadows it casts, '
    + 'highlights, speculars, reflections and bounce light.');
  parts.push(EXISTING_WORDS[input.existing ?? 'reduce'] ?? EXISTING_WORDS.reduce);
  parts.push(`Light sources (${on.length}):`);
  on.forEach((l, i) => parts.push(lightSentence(l, i + 1)));
  parts.push('Shadows fall away from each source and agree with each other; where two colours meet they mix naturally. Physically plausible falloff.');
  const notes = (input.notes ?? '').trim();
  if (notes) parts.push(/[.!?]$/.test(notes) ? notes : `${notes}.`);
  return { ok: true, prompt: tidy(parts.join(' ')), lights: on };
}

// ── W9: Quick setup (Retouch "Lighting" merged into Light Room) ─────────────

export type QuickSetupPrompt = { ok: true; prompt: string; setup: string } | { ok: false; error: string };

/**
 * No light switched on + a Quick setup picked → today's Retouch Lighting prompt
 * ("Relight the scene with {setup} lighting. {notes}. …"); a wired lighting reference is Image 2.
 */
export function buildQuickSetupPrompt(input: { setup?: string; notes?: string; reference?: boolean }): QuickSetupPrompt {
  const setup = (input.setup ?? '').trim();
  if (!setup) return { ok: false, error: 'Add at least one light, or pick a quick setup' };
  const notes = (input.notes ?? '').trim().replace(/[.!?]+$/, '');
  const base = buildRetouchInstructionLoose(retouchOp('lighting'), { setup, notes });
  const ref = input.reference ? ' Image 2 is a lighting reference: match its light quality, contrast and colour palette, not its content.' : '';
  return { ok: true, prompt: tidy(`${base}${ref}`), setup };
}

/** Which prompt a Light Room run uses: the rig as soon as one light is on, else the quick setup. */
export function lightRoomUsesQuickSetup(lights: LightSource[], setup: unknown): boolean {
  return !lights.some((l) => l.on) && typeof setup === 'string' && setup.trim() !== '';
}
