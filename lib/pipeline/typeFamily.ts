// ─────────────────────────────────────────────────────────────────────────────
// R16 GN-5 / H8 — data families (lane COLOUR, CONTRACT in docs/r16-generate/SPEC.md).
//
// ONE colour per data FAMILY (not per port type, not per stage): ports, wires, group sockets, connector dots,
// Add-input chips, @tag chips and the card accent all read it from here. Each family also has a port SHAPE
// (colour-blind cue: rose vs emerald is weak for deuteranopes). Picture vs picture set = same amber; the set is
// told apart by its count/multi, never by a hue (DIG-02). Stage colours stay only on stage/lane labels.
//
// Contrast (WCAG 2.x, as text/stroke): every family colour ≥ 4.5:1 on canvas #0A0A0B, card #131121, inspector
// #171723 and menu #222228 (tests/lib/r16-colour.test.ts computes them). Text ON a family fill uses FAMILY_INK.
//
// Pure + client-safe: no React, no store. Imports only nodePorts (catalog values); catalog must never import this.
// ─────────────────────────────────────────────────────────────────────────────

import type { PipelinePortType } from '@/types/pipeline';
import { nodeOutputs, type PortNode } from '@/lib/pipeline/nodePorts';

export type TypeFamily = 'picture' | 'text' | 'character' | 'audio' | 'video' | 'other';
export type FamilyShape = 'square' | 'circle' | 'diamond' | 'bar' | 'triangle' | 'ring';

export const TYPE_FAMILIES: readonly TypeFamily[] = ['picture', 'text', 'character', 'audio', 'video', 'other'];

/** Port type → family. Unknown types (future/legacy) → 'other'. */
export const FAMILY_OF_TYPE: Readonly<Record<PipelinePortType, TypeFamily>> = {
  image: 'picture', 'image-set': 'picture', palette: 'picture', style: 'picture', mask: 'picture', storyboard: 'picture',
  text: 'text', script: 'text', shotlist: 'text', subtitle: 'text',
  character: 'character', location: 'character',
  audio: 'audio',
  video: 'video', media: 'video', timeline: 'video',
  data: 'other', any: 'other', '3d': 'other', format: 'other',
};

/** Family hues (NODE-SENTENCE §4). Lowercase hex. */
export const FAMILY_COLORS: Readonly<Record<TypeFamily, string>> = {
  picture: '#fbbf24',
  text: '#38bdf8',
  character: '#fb7185',
  audio: '#34d399',
  video: '#a78bfa',
  other: '#a1a1aa',
};

export const FAMILY_SHAPES: Readonly<Record<TypeFamily, FamilyShape>> = {
  picture: 'square',
  text: 'circle',
  character: 'diamond',
  audio: 'bar',
  video: 'triangle',
  other: 'ring',
};

/** Plain words for the family (legends, titles). */
export const FAMILY_LABELS: Readonly<Record<TypeFamily, string>> = {
  picture: 'Pictures',
  text: 'Text',
  character: 'Characters & places',
  audio: 'Audio',
  video: 'Video',
  other: 'Other',
};

/** Dark ink for text drawn ON a family fill (≥ 7:1 on every family colour; white fails at 1.7–2.7). */
export const FAMILY_INK = '#0a0a0b';

/** Generate = makes pictures from words: amber → sky gradient (every stop ≥ 4.5:1 on the dark surfaces). */
export const GENERATE_GRADIENT = `linear-gradient(90deg, ${FAMILY_COLORS.picture}, ${FAMILY_COLORS.text})`;

/** Node types whose card accent is the picture→text mix (they take words + pictures and make either). */
const MIX_TYPES = new Set(['generate']);

export function familyOf(portType: string | undefined | null): TypeFamily {
  if (!portType) return 'other';
  return (FAMILY_OF_TYPE as Record<string, TypeFamily>)[portType] ?? 'other';
}

export function familyColor(f: TypeFamily): string {
  return FAMILY_COLORS[f] ?? FAMILY_COLORS.other;
}

export function familyShape(f: TypeFamily): FamilyShape {
  return FAMILY_SHAPES[f] ?? FAMILY_SHAPES.other;
}

/** Shortcut: the colour of a port type (what PORT_COLORS returns). */
export function typeColor(portType: string | undefined | null): string {
  return familyColor(familyOf(portType));
}

export interface CardFamilies {
  /** The card's accent family = the family of its first output (inputs when it has none; 'other' when neither). */
  accent: TypeFamily;
  /** Distinct families of the card's outputs, in port order. */
  outputs: TypeFamily[];
  /** Solid accent colour (gradient cards: the colour of their resolved output). */
  color: string;
  /** Set only for mix cards (Generate): the CSS gradient for the accent strip/icon. */
  gradient?: string;
}

const CARD_CACHE = new WeakMap<object, { type: string; params: unknown; value: CardFamilies }>();

/**
 * A card's families (CONTRACT). Reads ports through `nodeOutputs` so Import `kind` / Generate `mode` are followed.
 * Memoised per node object + params reference (cheap to call from render).
 */
export function cardFamilies(node: PortNode & { type: string }): CardFamilies {
  const hit = CARD_CACHE.get(node);
  if (hit && hit.type === node.type && hit.params === node.params) return hit.value;
  const outputs: TypeFamily[] = [];
  for (const p of nodeOutputs(node)) {
    const f = familyOf(p.type);
    if (!outputs.includes(f)) outputs.push(f);
  }
  const accent = outputs[0] ?? 'other';
  const value: CardFamilies = {
    accent,
    outputs,
    color: familyColor(accent),
    gradient: MIX_TYPES.has(node.type) ? GENERATE_GRADIENT : undefined,
  };
  CARD_CACHE.set(node, { type: node.type, params: node.params, value });
  return value;
}

/** CSS custom properties for a card root: `--family-color` (+ `--family-gradient`), `data-family` value. */
export function cardFamilyStyle(node: PortNode & { type: string }): { style: Record<string, string>; family: TypeFamily; mix: boolean } {
  const c = cardFamilies(node);
  const style: Record<string, string> = { '--family-color': c.color };
  if (c.gradient) style['--family-gradient'] = c.gradient;
  return { style, family: c.accent, mix: !!c.gradient };
}

/**
 * Inline style for a small FILLED family dot (chips, connector rows, input lists): colour + shape. Plain object, usable
 * as a React `style`. Square = picture, circle = text, diamond = character, bar = audio, triangle = video, ring = other.
 */
export function familyDotStyle(f: TypeFamily): Record<string, string> {
  const color = familyColor(f);
  switch (familyShape(f)) {
    case 'square': return { background: color, borderRadius: '2px' };
    case 'diamond': return { background: color, borderRadius: '1px', clipPath: 'polygon(50% 0, 100% 50%, 50% 100%, 0 50%)' };
    case 'bar': return { background: color, borderRadius: '2px', height: '5px', width: '10px' };
    case 'triangle': return { background: color, borderRadius: '0', clipPath: 'polygon(8% 0, 100% 50%, 8% 100%)' };
    case 'ring': return { background: 'transparent', border: `2px solid ${color}`, borderRadius: '50%', boxSizing: 'border-box' };
    default: return { background: color, borderRadius: '50%' };
  }
}

// ── R16 FIX LOOK · K9: stage colour leftovers (ADV-04) ─────────────────────
// Stage hues collided with family hues (MOODBOARD amber = Pictures, WORLD green = Audio, inspector/minimap purple).
// Rule: a colour means a data family; a stage is only a NAME. Surfaces that show a card (inspector, minimap mark,
// Add-menu item icon) take that card's family colour; surfaces that show a stage (Add-menu group, minimap lane or
// plate) take a neutral.

/** Neutral workshop greys for stage chrome (group headers, lane boxes). ≥ 4.5:1 on the menu #222228 as text. */
export const NEUTRAL_UI = {
  /** Group name text. */
  text: '#e4e4ec',
  /** Group icon / secondary label. */
  icon: '#b9b9c9',
  /** A stage's box tint in the minimap (lines, not text). */
  lane: '#8a8aa0',
} as const;

/** The family colour of what a card of this TYPE makes with its default params (Add-menu item icons). */
export function typeFamilyColor(type: string): string {
  return cardFamilies({ type, params: {} }).color;
}

/** The family colour + gradient of a card as CSS custom properties for a panel that shows it (inspector). */
export function inspectorFamilyStyle(node: PortNode & { type: string }): Record<string, string> {
  const c = cardFamilies(node);
  // `--stage-color` is what the inspector's CSS (and the panels inside it) already read: it now carries the family.
  const style: Record<string, string> = { '--stage-color': c.color, '--family-color': c.color };
  if (c.gradient) style['--family-gradient'] = c.gradient;
  return style;
}

// ── contrast helpers (tests + audits) ──────────────────────────────────────

function channel(v: number): number {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
}

export function relativeLuminance([r, g, b]: readonly [number, number, number]): number {
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG 2.x contrast ratio between two colours (hex or rgb triples). */
export function contrastRatio(a: string | readonly [number, number, number], b: string | readonly [number, number, number]): number {
  const la = relativeLuminance(typeof a === 'string' ? hexToRgb(a) : a);
  const lb = relativeLuminance(typeof b === 'string' ? hexToRgb(b) : b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/** Measured workshop surfaces (DIG-06 pixel samples). */
export const WORKSHOP_SURFACES = { canvas: '#0a0a0b', card: '#131121', inspector: '#171723', menu: '#222228' } as const;
