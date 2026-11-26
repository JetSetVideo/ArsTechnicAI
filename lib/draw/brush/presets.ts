/**
 * Brush presets (library) + parameter specs (the UI builds the brush panel from BRUSH_PARAM_SPECS).
 * Each preset names the famous brush it emulates in `inspiredBy` (research: docs/swarm/draw/BRUSH_RESEARCH.md).
 * PURE.
 */
import type { BlendMode, BrushCategory, BrushParams, Curve } from '../types';
import { CURVES, LINEAR } from './curves';

// ───────────── clone / get / set ─────────────

function deepClone<T>(v: T): T {
  if (Array.isArray(v)) return v.map((x) => deepClone(x)) as unknown as T;
  if (v && typeof v === 'object') {
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) o[k] = deepClone(x);
    return o as T;
  }
  return v;
}

const NESTED = ['tip', 'dynamics', 'jitter', 'taper', 'smoothing', 'grain', 'wet'] as const;

/** Deep copy of a brush, with an optional patch (nested groups are merged one level deep). */
export function cloneBrush(b: BrushParams, patch?: Partial<BrushParams>): BrushParams {
  const out = deepClone(b);
  if (!patch) return out;
  const p = deepClone(patch) as Record<string, unknown>;
  const o = out as unknown as Record<string, unknown>;
  for (const [k, v] of Object.entries(p)) {
    if ((NESTED as readonly string[]).includes(k) && v && typeof v === 'object' && !Array.isArray(v)) o[k] = { ...(o[k] as object), ...(v as object) };
    else if (v !== undefined) o[k] = v;
  }
  return out;
}

export function getParam(b: BrushParams, path: string): unknown {
  let cur: unknown = b;
  for (const key of path.split('.')) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[key];
  }
  return cur;
}

/** Immutable set by dotted path: returns a new brush; untouched groups keep their identity (structural sharing). */
export function setParam(b: BrushParams, path: string, value: unknown): BrushParams {
  const keys = path.split('.');
  const rec = (obj: unknown, i: number): unknown => {
    const base = (obj && typeof obj === 'object' ? obj : {}) as Record<string, unknown>;
    const copy: Record<string, unknown> = Array.isArray(base) ? ([...(base as unknown[])] as unknown as Record<string, unknown>) : { ...base };
    copy[keys[i]] = i === keys.length - 1 ? value : rec(base[keys[i]], i + 1);
    return copy;
  };
  return rec(b, 0) as BrushParams;
}

// ───────────── base + presets ─────────────

type Patch = {
  [K in keyof BrushParams]?: BrushParams[K] extends object ? Partial<BrushParams[K]> : BrushParams[K];
};

const BASE: BrushParams = {
  id: 'base', name: 'Base', category: 'paint',
  size: 12, minSize: 0.2, opacity: 1, flow: 1, hardness: 1, spacing: 0.1,
  tip: { shape: 'round', roundness: 1, angle: 0, followStroke: false },
  dynamics: { pressureSize: LINEAR, pressureOpacity: CURVES.constant, pressureFlow: CURVES.constant, velocitySize: 0, tiltAngle: false },
  jitter: { size: 0, opacity: 0, angle: 0, roundness: 0, scatter: 0, count: 1, hue: 0, saturation: 0, brightness: 0 },
  taper: { start: 0, end: 0, pressureLinked: true },
  smoothing: { streamline: 0.2, window: 0, pullString: false },
  grain: { id: 'none', scale: 1, depth: 0, mode: 'texturized' },
  wet: { mix: 0, dilution: 0, persistence: 0.5 },
  blend: 'normal', eraser: false, pixelPerfect: false, antialias: true,
};

function make(id: string, name: string, category: BrushCategory, inspiredBy: string, patch: Patch): BrushParams {
  return cloneBrush(BASE, { id, name, category, inspiredBy, ...(patch as Partial<BrushParams>) });
}

const c = (...pts: [number, number][]): Curve => ({ points: pts });

export const BRUSH_PRESETS: BrushParams[] = [
  // pencil
  make('pencil-6b', '6B Pencil', 'pencil', 'Procreate · 6B Pencil', {
    size: 8, minSize: 0.35, opacity: 0.95, flow: 0.55, hardness: 0.75, spacing: 0.08,
    dynamics: { pressureOpacity: CURVES.soft, pressureFlow: LINEAR },
    jitter: { angle: 1, size: 0.1 }, taper: { start: 0.05, end: 0.05 },
    grain: { id: 'paper', scale: 1, depth: 0.7, mode: 'texturized' }, smoothing: { streamline: 0.1 },
  }),
  make('pencil-hb', 'HB Technical Pencil', 'pencil', 'Procreate · HB Pencil / Krita · Pencil-2', {
    size: 3, minSize: 0.6, opacity: 0.85, flow: 0.7, hardness: 0.9, spacing: 0.06,
    dynamics: { pressureOpacity: LINEAR }, grain: { id: 'paper', scale: 0.8, depth: 0.45, mode: 'texturized' }, smoothing: { streamline: 0.15 },
  }),
  make('pencil-real', 'Real Pencil', 'pencil', 'Clip Studio · Real pencil', {
    size: 5, minSize: 0.25, opacity: 0.9, flow: 0.45, hardness: 0.6, spacing: 0.07,
    dynamics: { pressureOpacity: CURVES.firm, pressureFlow: LINEAR }, jitter: { angle: 1, opacity: 0.2 },
    grain: { id: 'noise', scale: 1, depth: 0.55, mode: 'texturized' }, taper: { start: 0.08, end: 0.1 },
  }),
  // ink
  make('ink-studio-pen', 'Studio Pen', 'ink', 'Procreate · Studio Pen', {
    size: 6, minSize: 0.15, hardness: 1, spacing: 0.05, dynamics: { pressureSize: CURVES.soft, velocitySize: -0.15 },
    taper: { start: 0.15, end: 0.2, pressureLinked: false }, smoothing: { streamline: 0.45 },
  }),
  make('ink-gpen', 'G-pen', 'ink', 'Clip Studio · G-pen', {
    size: 5, minSize: 0.05, hardness: 1, spacing: 0.04, dynamics: { pressureSize: CURVES.firm },
    taper: { start: 0.1, end: 0.1 }, smoothing: { streamline: 0.3, window: 4 },
  }),
  make('ink-technical', 'Technical Pen', 'ink', 'Procreate · Technical Pen', {
    size: 3, minSize: 1, hardness: 1, spacing: 0.05, dynamics: { pressureSize: CURVES.constant }, smoothing: { streamline: 0.35 },
  }),
  make('ink-mapping', 'Mapping Pen', 'ink', 'Clip Studio · Mapping pen', {
    size: 2, minSize: 0.2, hardness: 1, spacing: 0.04, dynamics: { pressureSize: LINEAR }, taper: { start: 0.05, end: 0.08 }, smoothing: { streamline: 0.4, window: 3 },
  }),
  // marker
  make('marker-felt', 'Felt Marker', 'marker', 'Procreate · Marker / Copic-style alcohol marker', {
    size: 18, minSize: 0.8, opacity: 0.7, flow: 0.9, hardness: 0.85, spacing: 0.05,
    tip: { shape: 'round', roundness: 0.75, angle: 35 }, blend: 'multiply', dynamics: { pressureSize: CURVES.half },
  }),
  make('marker-highlighter', 'Highlighter', 'marker', 'Photoshop · Hard Round, Multiply 50%', {
    size: 22, minSize: 1, opacity: 0.5, flow: 1, hardness: 0.95, spacing: 0.05,
    tip: { shape: 'flat', roundness: 1, angle: 0 }, blend: 'multiply', dynamics: { pressureSize: CURVES.constant }, smoothing: { streamline: 0.5 },
  }),
  // paint
  make('paint-hard-round', 'Hard Round', 'paint', 'Photoshop · Hard Round (pressure size)', {
    size: 24, minSize: 0.2, hardness: 0.95, spacing: 0.1, dynamics: { pressureSize: LINEAR },
  }),
  make('paint-wet-bristles', 'Wet Bristles', 'paint', 'Krita · Wet bristles (color smudge engine)', {
    size: 36, minSize: 0.5, opacity: 1, flow: 0.8, hardness: 0.7, spacing: 0.05,
    tip: { shape: 'texture', roundness: 0.6, angle: 0, followStroke: true },
    dynamics: { pressureFlow: LINEAR }, wet: { mix: 0.55, dilution: 0, persistence: 0.7 },
    grain: { id: 'canvas', scale: 1, depth: 0.3, mode: 'moving' },
  }),
  make('paint-gouache', 'Gouache', 'paint', 'Procreate · Gouache', {
    size: 30, minSize: 0.4, opacity: 1, flow: 0.65, hardness: 0.8, spacing: 0.06,
    dynamics: { pressureFlow: CURVES.soft }, wet: { mix: 0.25, dilution: 0.05, persistence: 0.5 },
    grain: { id: 'paper', scale: 1.4, depth: 0.35, mode: 'texturized' }, jitter: { angle: 0.2 },
  }),
  // watercolor
  make('wc-round', 'Watercolor Round', 'watercolor', 'Rebelle · Watercolor (round, medium water)', {
    size: 40, minSize: 0.3, opacity: 0.55, flow: 0.35, hardness: 0.35, spacing: 0.08,
    dynamics: { pressureSize: LINEAR, pressureFlow: LINEAR }, wet: { mix: 0.3, dilution: 0.5, persistence: 0.6 },
    grain: { id: 'paper', scale: 1.6, depth: 0.45, mode: 'texturized' }, jitter: { size: 0.08, brightness: 0.03 },
  }),
  make('wc-wash', 'Watercolor Wash', 'watercolor', "Photoshop · Kyle T. Webster's Watercolor Wash", {
    size: 90, minSize: 0.6, opacity: 0.4, flow: 0.45, hardness: 0.15, spacing: 0.1,
    tip: { shape: 'texture', roundness: 0.85, angle: 0 }, jitter: { angle: 1, size: 0.15 },
    wet: { mix: 0.2, dilution: 0.6, persistence: 0.5 }, grain: { id: 'paper', scale: 2, depth: 0.5, mode: 'texturized' }, smoothing: { streamline: 0.3 },
  }),
  // airbrush
  make('air-soft-round', 'Soft Round Airbrush', 'airbrush', 'Photoshop · Soft Round Airbrush', {
    size: 80, minSize: 0.3, opacity: 1, flow: 0.12, hardness: 0, spacing: 0.08,
    dynamics: { pressureSize: CURVES.constant, pressureFlow: LINEAR }, smoothing: { streamline: 0.1 },
  }),
  make('air-spray', 'Spray Nozzle', 'airbrush', 'Procreate · Medium Nozzle (spray paints)', {
    size: 6, minSize: 0.6, opacity: 1, flow: 0.6, hardness: 0.8, spacing: 0.25,
    jitter: { scatter: 2, count: 8, size: 0.6, opacity: 0.5 }, dynamics: { pressureFlow: LINEAR, pressureSize: CURVES.constant },
  }),
  // charcoal
  make('charcoal-vine', 'Vine Charcoal', 'charcoal', 'Procreate · Vine Charcoal', {
    size: 20, minSize: 0.5, opacity: 0.9, flow: 0.5, hardness: 0.55, spacing: 0.06,
    tip: { shape: 'texture', roundness: 0.5, angle: 20 }, jitter: { angle: 0.15, opacity: 0.3 },
    dynamics: { pressureFlow: LINEAR, tiltAngle: true }, grain: { id: 'charcoal', scale: 1, depth: 0.8, mode: 'texturized' },
  }),
  make('charcoal-pencil', 'Charcoal Pencil', 'charcoal', 'Krita · Charcoal pencil', {
    size: 9, minSize: 0.4, opacity: 1, flow: 0.7, hardness: 0.7, spacing: 0.05,
    dynamics: { pressureFlow: CURVES.soft, pressureOpacity: LINEAR }, grain: { id: 'charcoal', scale: 0.7, depth: 0.65, mode: 'texturized' },
  }),
  // texture
  make('texture-dry-canvas', 'Dry Brush on Canvas', 'texture', 'Procreate · Dry Ink / dry brush on canvas', {
    size: 34, minSize: 0.6, opacity: 1, flow: 0.7, hardness: 0.9, spacing: 0.05,
    tip: { shape: 'texture', roundness: 0.7, angle: 0, followStroke: true }, grain: { id: 'canvas', scale: 1.2, depth: 0.85, mode: 'moving' },
  }),
  make('texture-spatter', 'Spatter', 'texture', 'Photoshop · Spatter (scattering + count)', {
    size: 10, minSize: 0.5, opacity: 1, flow: 0.9, hardness: 0.9, spacing: 0.6,
    jitter: { scatter: 1.6, count: 4, size: 0.8, angle: 1, roundness: 0.5 }, dynamics: { pressureSize: LINEAR },
  }),
  // comic
  make('comic-halftone', 'Halftone Screen', 'comic', 'Halftone screen (comic tone, Clip Studio tone brush)', {
    size: 60, minSize: 1, opacity: 1, flow: 1, hardness: 0.95, spacing: 0.08, dynamics: { pressureSize: CURVES.constant },
    grain: { id: 'halftone', scale: 1, depth: 1, mode: 'texturized' }, antialias: true,
  }),
  make('comic-hatch', 'Hatching', 'comic', 'Hatching (cross-hatch pattern brush)', {
    size: 50, minSize: 1, opacity: 1, flow: 1, hardness: 0.9, spacing: 0.08, dynamics: { pressureSize: CURVES.constant },
    grain: { id: 'hatch', scale: 1, depth: 1, mode: 'texturized' },
  }),
  make('comic-brush-pen', 'Brush Pen Inker', 'comic', "Brush pen inker (Kyle T. Webster's Brush Pen, Pentel Pocket Brush)", {
    size: 14, minSize: 0.05, hardness: 1, spacing: 0.04, tip: { shape: 'round', roundness: 0.85, angle: 30 },
    dynamics: { pressureSize: CURVES.sCurve, velocitySize: -0.35 }, taper: { start: 0.25, end: 0.35, pressureLinked: false }, smoothing: { streamline: 0.5, window: 4 },
  }),
  make('comic-speed-lines', 'Speed Lines', 'comic', 'Speed lines (manga action lines, CSP "Speed lines" ruler look)', {
    size: 5, minSize: 0.2, hardness: 1, spacing: 0.04, dynamics: { pressureSize: CURVES.constant },
    taper: { start: 0.6, end: 0.9, pressureLinked: false }, smoothing: { streamline: 0.85, window: 8 },
  }),
  // calligraphy
  make('calli-flat', 'Calligraphy Flat', 'calligraphy', 'Calligraphy flat nib (broad-edge, fixed 45°)', {
    size: 22, minSize: 0.7, hardness: 1, spacing: 0.03, tip: { shape: 'flat', roundness: 1, angle: 45 },
    dynamics: { pressureSize: CURVES.half }, smoothing: { streamline: 0.35 },
  }),
  make('calli-script', 'Script Brush', 'calligraphy', 'Procreate · Script / Clip Studio · Calligraphy pen', {
    size: 16, minSize: 0.1, hardness: 1, spacing: 0.03, tip: { shape: 'round', roundness: 0.3, angle: 90, followStroke: true },
    dynamics: { pressureSize: CURVES.firm }, taper: { start: 0.15, end: 0.2 }, smoothing: { streamline: 0.5, window: 3 },
  }),
  // pixel
  make('pixel-1', 'Pixel 1px', 'pixel', 'Aseprite · Pixel (pencil, pixel-perfect)', {
    size: 1, minSize: 1, hardness: 1, spacing: 1, tip: { shape: 'square', roundness: 1, angle: 0 },
    dynamics: { pressureSize: CURVES.constant }, smoothing: { streamline: 0, window: 0 }, pixelPerfect: true, antialias: false,
  }),
  make('pixel-3', 'Pixel 3px Square', 'pixel', 'Aseprite · Pixel (3 px square brush)', {
    size: 3, minSize: 1, hardness: 1, spacing: 1, tip: { shape: 'square', roundness: 1, angle: 0 },
    dynamics: { pressureSize: CURVES.constant }, smoothing: { streamline: 0, window: 0 }, pixelPerfect: true, antialias: false,
  }),
  // smudge
  make('smudge-soft-blend', 'Soft Blend', 'smudge', 'Procreate · Soft Airbrush used with Smudge', {
    size: 40, minSize: 0.5, opacity: 1, flow: 0.6, hardness: 0.2, spacing: 0.04,
    wet: { mix: 1, dilution: 0, persistence: 0.85 }, dynamics: { pressureFlow: LINEAR },
  }),
  make('smudge-dulling', 'Color Smudge (dulling)', 'smudge', 'Krita · Color smudge, Dulling mode / MyPaint smudge', {
    size: 28, minSize: 0.6, opacity: 1, flow: 0.8, hardness: 0.6, spacing: 0.05,
    tip: { shape: 'texture', roundness: 0.8, angle: 0, followStroke: true }, wet: { mix: 0.85, dilution: 0, persistence: 0.4 },
  }),
  // eraser
  make('eraser-hard', 'Hard Eraser', 'eraser', 'Photoshop · Eraser (Hard Round)', {
    size: 20, minSize: 0.5, hardness: 1, spacing: 0.08, eraser: true, dynamics: { pressureSize: CURVES.half },
  }),
  make('eraser-soft', 'Soft Eraser', 'eraser', 'Procreate · Soft Airbrush eraser', {
    size: 60, minSize: 0.5, opacity: 1, flow: 0.25, hardness: 0, spacing: 0.08, eraser: true, dynamics: { pressureFlow: LINEAR, pressureSize: CURVES.constant },
  }),
];

export const DEFAULT_BRUSH_ID = 'ink-studio-pen';

export function getPreset(id: string): BrushParams | undefined {
  const p = BRUSH_PRESETS.find((b) => b.id === id);
  return p ? cloneBrush(p) : undefined;
}

// ───────────── parameter specs ─────────────

type L = { en: string; fr: string };
export interface BrushParamSpec {
  path: string;
  label: L;
  group: 'tip' | 'dynamics' | 'jitter' | 'taper' | 'smoothing' | 'grain' | 'wet' | 'render';
  kind: 'range' | 'toggle' | 'select' | 'curve';
  min?: number; max?: number; step?: number;
  options?: { value: string; label: L }[];
  help: L;
}

const r = (path: string, group: BrushParamSpec['group'], min: number, max: number, step: number, en: string, fr: string, hen: string, hfr: string): BrushParamSpec =>
  ({ path, group, kind: 'range', min, max, step, label: { en, fr }, help: { en: hen, fr: hfr } });
const tg = (path: string, group: BrushParamSpec['group'], en: string, fr: string, hen: string, hfr: string): BrushParamSpec =>
  ({ path, group, kind: 'toggle', label: { en, fr }, help: { en: hen, fr: hfr } });
const cv = (path: string, en: string, fr: string, hen: string, hfr: string): BrushParamSpec =>
  ({ path, group: 'dynamics', kind: 'curve', min: 0, max: 1, label: { en, fr }, help: { en: hen, fr: hfr } });

const BLENDS: [BlendMode, string, string][] = [
  ['normal', 'Normal', 'Normal'], ['multiply', 'Multiply', 'Produit'], ['screen', 'Screen', 'Superposition'], ['overlay', 'Overlay', 'Incrustation'],
  ['darken', 'Darken', 'Obscurcir'], ['lighten', 'Lighten', 'Éclaircir'], ['color-dodge', 'Color Dodge', 'Densité couleur −'], ['color-burn', 'Color Burn', 'Densité couleur +'],
  ['hard-light', 'Hard Light', 'Lumière crue'], ['soft-light', 'Soft Light', 'Lumière tamisée'], ['difference', 'Difference', 'Différence'], ['exclusion', 'Exclusion', 'Exclusion'],
  ['hue', 'Hue', 'Teinte'], ['saturation', 'Saturation', 'Saturation'], ['color', 'Color', 'Couleur'], ['luminosity', 'Luminosity', 'Luminosité'],
];

export const BRUSH_PARAM_SPECS: BrushParamSpec[] = [
  // tip
  r('size', 'tip', 1, 1000, 1, 'Size', 'Taille', 'Diameter of the brush in pixels.', 'Diamètre de la brosse en pixels.'),
  r('minSize', 'tip', 0, 1, 0.01, 'Minimum size', 'Taille minimale', 'Fraction of the size reached at zero pressure (Photoshop “Minimum Diameter”).', 'Fraction de la taille atteinte à pression nulle (« Diamètre minimal » de Photoshop).'),
  r('hardness', 'tip', 0, 1, 0.01, 'Hardness', 'Dureté', 'Edge falloff: 1 is a crisp edge, 0 a soft airbrush.', 'Atténuation du bord : 1 = bord net, 0 = aérographe doux.'),
  r('spacing', 'tip', 0.01, 2, 0.01, 'Spacing', 'Espacement', 'Distance between dabs as a fraction of the diameter. Low = smooth line, high = dotted.', 'Distance entre les empreintes, en fraction du diamètre. Faible = trait continu, élevé = pointillé.'),
  { path: 'tip.shape', group: 'tip', kind: 'select', label: { en: 'Tip shape', fr: 'Forme de la pointe' }, help: { en: 'Round, square, flat nib or a bristly texture tip.', fr: 'Ronde, carrée, plume plate ou pointe texturée (poils).' },
    options: [{ value: 'round', label: { en: 'Round', fr: 'Ronde' } }, { value: 'square', label: { en: 'Square', fr: 'Carrée' } }, { value: 'flat', label: { en: 'Flat nib', fr: 'Plume plate' } }, { value: 'texture', label: { en: 'Texture (bristles)', fr: 'Texture (poils)' } }] },
  r('tip.roundness', 'tip', 0.05, 1, 0.01, 'Roundness', 'Rondeur', 'Squashes the tip into an ellipse (1 = circle).', 'Écrase la pointe en ellipse (1 = cercle).'),
  r('tip.angle', 'tip', 0, 360, 1, 'Angle', 'Angle', 'Rotation of the tip in degrees.', 'Rotation de la pointe en degrés.'),
  tg('tip.followStroke', 'tip', 'Follow stroke direction', 'Suivre la direction du trait', 'Rotates the tip with the direction of the stroke (Photoshop angle control “Direction”).', 'Fait tourner la pointe selon la direction du trait (contrôle « Direction » de Photoshop).'),
  // render
  r('opacity', 'render', 0, 1, 0.01, 'Opacity', 'Opacité', 'Ceiling for the whole stroke: overlapping dabs inside one stroke never exceed it.', 'Plafond pour tout le trait : les empreintes qui se chevauchent dans un même trait ne le dépassent jamais.'),
  r('flow', 'render', 0, 1, 0.01, 'Flow', 'Flux', 'Paint per dab; low flow builds up gradually within the opacity ceiling.', 'Peinture par empreinte ; un flux faible s’accumule progressivement sous le plafond d’opacité.'),
  { path: 'blend', group: 'render', kind: 'select', label: { en: 'Blend mode', fr: 'Mode de fusion' }, help: { en: 'How the stroke mixes with the pixels already on the layer.', fr: 'Comment le trait se mélange aux pixels déjà présents sur le calque.' },
    options: BLENDS.map(([value, en, fr]) => ({ value, label: { en, fr } })) },
  tg('eraser', 'render', 'Eraser', 'Gomme', 'Removes pixels instead of painting (destination-out).', 'Efface les pixels au lieu de peindre.'),
  tg('antialias', 'render', 'Anti-aliasing', 'Anticrénelage', 'Smooth edges. Off gives hard pixel edges.', 'Bords lissés. Désactivé : bords pixelisés nets.'),
  tg('pixelPerfect', 'render', 'Pixel-perfect', 'Pixel parfait', '1-pixel steps, no anti-aliasing, removes L-shaped corners (Aseprite).', 'Pas de 1 pixel, sans anticrénelage, supprime les coins en L (Aseprite).'),
  // dynamics
  cv('dynamics.pressureSize', 'Pressure → size', 'Pression → taille', 'Response curve from pen pressure to size (between minimum size and size).', 'Courbe de réponse de la pression du stylet vers la taille (entre taille minimale et taille).'),
  cv('dynamics.pressureOpacity', 'Pressure → opacity', 'Pression → opacité', 'Response curve from pen pressure to dab opacity.', 'Courbe de réponse de la pression vers l’opacité de l’empreinte.'),
  cv('dynamics.pressureFlow', 'Pressure → flow', 'Pression → flux', 'Response curve from pen pressure to flow (how fast paint builds up).', 'Courbe de réponse de la pression vers le flux (vitesse d’accumulation).'),
  r('dynamics.velocitySize', 'dynamics', -1, 1, 0.01, 'Speed → size', 'Vitesse → taille', 'Negative: fast strokes get thinner (ink); positive: fast strokes get thicker.', 'Négatif : un trait rapide s’amincit (encre) ; positif : il s’épaissit.'),
  tg('dynamics.tiltAngle', 'dynamics', 'Tilt → angle', 'Inclinaison → angle', 'Pen tilt direction drives the tip angle (pen only).', 'L’inclinaison du stylet oriente la pointe (stylet uniquement).'),
  // jitter
  r('jitter.size', 'jitter', 0, 1, 0.01, 'Size jitter', 'Variation de taille', 'Random shrink of each dab.', 'Réduction aléatoire de chaque empreinte.'),
  r('jitter.opacity', 'jitter', 0, 1, 0.01, 'Opacity jitter', 'Variation d’opacité', 'Random fade of each dab.', 'Atténuation aléatoire de chaque empreinte.'),
  r('jitter.angle', 'jitter', 0, 1, 0.01, 'Angle jitter', 'Variation d’angle', 'Random rotation, 1 = ±180°.', 'Rotation aléatoire, 1 = ±180°.'),
  r('jitter.roundness', 'jitter', 0, 1, 0.01, 'Roundness jitter', 'Variation de rondeur', 'Random squash of each dab.', 'Écrasement aléatoire de chaque empreinte.'),
  r('jitter.scatter', 'jitter', 0, 2, 0.01, 'Scatter', 'Dispersion', 'Random offset across the stroke, in diameters (Procreate “Jitter lateral”).', 'Décalage aléatoire perpendiculaire au trait, en diamètres (« Jitter latéral » de Procreate).'),
  r('jitter.count', 'jitter', 1, 16, 1, 'Count', 'Nombre', 'Dabs stamped at each step (use with scatter).', 'Empreintes posées à chaque pas (avec la dispersion).'),
  r('jitter.hue', 'jitter', 0, 1, 0.01, 'Hue jitter', 'Variation de teinte', 'Random hue shift per dab, 1 = ±180°.', 'Décalage aléatoire de teinte par empreinte, 1 = ±180°.'),
  r('jitter.saturation', 'jitter', 0, 1, 0.01, 'Saturation jitter', 'Variation de saturation', 'Random saturation shift per dab.', 'Décalage aléatoire de saturation par empreinte.'),
  r('jitter.brightness', 'jitter', 0, 1, 0.01, 'Brightness jitter', 'Variation de luminosité', 'Random brightness shift per dab.', 'Décalage aléatoire de luminosité par empreinte.'),
  // taper
  r('taper.start', 'taper', 0, 1, 0.01, 'Taper start', 'Effilement au début', 'Length of the thin entry of the stroke (Procreate taper).', 'Longueur de l’attaque fine du trait (effilement Procreate).'),
  r('taper.end', 'taper', 0, 1, 0.01, 'Taper end', 'Effilement à la fin', 'Length of the thin exit of the stroke.', 'Longueur de la sortie fine du trait.'),
  tg('taper.pressureLinked', 'taper', 'Pen uses pressure instead', 'Le stylet utilise la pression', 'On: taper applies to mouse/touch only, a pen tapers with its pressure. Off: always taper.', 'Activé : l’effilement ne s’applique qu’à la souris/au doigt, le stylet s’effile par la pression. Désactivé : toujours.'),
  // smoothing
  r('smoothing.streamline', 'smoothing', 0, 1, 0.01, 'StreamLine', 'Lissage (StreamLine)', 'Lags the line behind the pen to remove wobble (Procreate StreamLine, CSP stabilisation).', 'Fait suivre le trait avec retard pour gommer les tremblements (StreamLine de Procreate).'),
  r('smoothing.window', 'smoothing', 0, 32, 1, 'Stabilisation window', 'Fenêtre de stabilisation', 'Number of recent samples averaged.', 'Nombre d’échantillons récents moyennés.'),
  tg('smoothing.pullString', 'smoothing', 'Pull string (lazy mouse)', 'Fil tendu (souris paresseuse)', 'Paints only once an invisible string to the pen is taut: very steady lines.', 'Ne peint que lorsque le fil invisible vers le stylet est tendu : lignes très stables.'),
  // grain
  { path: 'grain.id', group: 'grain', kind: 'select', label: { en: 'Grain', fr: 'Grain' }, help: { en: 'Texture inside the stroke (generated, no files).', fr: 'Texture à l’intérieur du trait (générée, sans fichier).' },
    options: [
      { value: 'none', label: { en: 'None', fr: 'Aucun' } }, { value: 'paper', label: { en: 'Paper', fr: 'Papier' } }, { value: 'canvas', label: { en: 'Canvas', fr: 'Toile' } },
      { value: 'charcoal', label: { en: 'Charcoal', fr: 'Fusain' } }, { value: 'noise', label: { en: 'Noise', fr: 'Bruit' } }, { value: 'halftone', label: { en: 'Halftone dots', fr: 'Trame de points' } },
      { value: 'hatch', label: { en: 'Hatching', fr: 'Hachures' } },
    ] },
  r('grain.scale', 'grain', 0.1, 4, 0.05, 'Grain scale', 'Échelle du grain', 'Size of the texture pattern.', 'Taille du motif de texture.'),
  r('grain.depth', 'grain', 0, 1, 0.01, 'Grain depth', 'Profondeur du grain', 'How strongly the texture breaks up the paint.', 'Intensité avec laquelle la texture fragmente la peinture.'),
  { path: 'grain.mode', group: 'grain', kind: 'select', label: { en: 'Grain behaviour', fr: 'Comportement du grain' }, help: { en: 'Texturized: fixed to the paper (pencil). Moving: travels with each dab (streaky, painterly).', fr: 'Texturé : fixé au papier (crayon). Mobile : suit chaque empreinte (traînées, pictural).' },
    options: [{ value: 'texturized', label: { en: 'Texturized', fr: 'Texturé' } }, { value: 'moving', label: { en: 'Moving', fr: 'Mobile' } }] },
  // wet
  r('wet.mix', 'wet', 0, 1, 0.01, 'Wet mix', 'Mélange humide', 'How much colour is picked up from the layer (1 = pure smudge).', 'Quantité de couleur reprise sur le calque (1 = estompe pure).'),
  r('wet.dilution', 'wet', 0, 1, 0.01, 'Dilution', 'Dilution', 'Water: thinner pigment and softer edges.', 'Eau : pigment plus léger et bords plus doux.'),
  r('wet.persistence', 'wet', 0, 1, 0.01, 'Persistence', 'Persistance', 'How long picked-up colour stays on the brush (MyPaint smudge length).', 'Durée pendant laquelle la couleur reprise reste sur la brosse.'),
];
