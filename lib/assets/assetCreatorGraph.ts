/**
 * Asset Creator Node Graph — pure domain model, non-destructive recipe merger,
 * prompt compiler, and Workshop Blueprint compiler.
 *
 * Designed around a ComfyUI-style 5-stage asset creation pipeline:
 *   01 Sources & Clean-Up → 02 Asset Identity → 03 Multi-Asset Proportions
 *   → 04 Reference Boards & Time/Space Evolution → 05 Render & Output
 *
 * Pure TypeScript (no DOM/React/Node dependencies) for deterministic unit testing.
 */
import type { Blueprint, BlueprintConnection, BlueprintNode } from '@/types/blueprint';
import {
  BIBLE_NODE_TYPE, BUILDS, EXPRESSIONS, LIGHT_SETUPS, VIEWS, emptyBible, lightPhrase, viewOf,
  type CharacterBible, type Look, type RefTags, type ViewId,
} from '@/lib/bible';
import { wrapYaw, type CameraShot } from '@/lib/camera/shots';
import { classifyFile } from '@/lib/import/importKinds';
import { nextCharacterName } from '@/lib/bible/names';

export type AssetKind = 'character' | 'object' | 'place' | 'action';

export type BoardLayoutId =
  | 'hd-portrait'
  | 'turnaround'
  | 'expressions'
  | 'style-board'
  | 'time-evolution'
  | 'proportion-lineup';

export type AspectPresetId = '16:9' | '3:2' | '1:1' | '4:5' | '21:9' | '9:16';

export interface AspectPreset {
  id: AspectPresetId;
  label: string;
  hint: string;
  width: number;
  height: number;
}

export const ASSET_ASPECT_PRESETS: AspectPreset[] = [
  { id: '16:9', label: '16:9', hint: 'Reference board', width: 1536, height: 864 },
  { id: '3:2', label: '3:2', hint: 'Character sheet', width: 1536, height: 1024 },
  { id: '1:1', label: '1:1', hint: 'Portrait / study', width: 1024, height: 1024 },
  { id: '4:5', label: '4:5', hint: 'Full-body card', width: 1024, height: 1280 },
  { id: '21:9', label: '21:9', hint: 'Scale lineup', width: 1792, height: 768 },
  { id: '9:16', label: '9:16', hint: 'Vertical plate', width: 864, height: 1536 },
];

export const BOARD_LAYOUTS: {
  id: BoardLayoutId;
  label: string;
  shortDesc: string;
  defaultAspect: AspectPresetId;
}[] = [
  {
    id: 'hd-portrait',
    label: 'HD Clean Hero',
    shortDesc: 'Single ultra-detailed master reference from source photo or text',
    defaultAspect: '4:5',
  },
  {
    id: 'turnaround',
    label: 'Multi-Angle Turnaround',
    shortDesc: 'Consistent model sheet across front, 3/4, side profile & back views',
    defaultAspect: '16:9',
  },
  {
    id: 'expressions',
    label: 'Expression & Emotion Grid',
    shortDesc: 'Consistent facial likeness across selected emotional states',
    defaultAspect: '3:2',
  },
  {
    id: 'style-board',
    label: 'Multi-Style Board',
    shortDesc: 'Same subject rendered across multiple art & photographic styles side-by-side',
    defaultAspect: '16:9',
  },
  {
    id: 'time-evolution',
    label: 'Time & Space Evolution',
    shortDesc: 'Track aging, wardrobe, wear, or era progression across panels',
    defaultAspect: '16:9',
  },
  {
    id: 'proportion-lineup',
    label: 'Scale & Proportion Lineup',
    shortDesc: 'Multiple assets together on one baseline showing exact relative heights',
    defaultAspect: '21:9',
  },
];

export const ANGLE_OPTIONS = [
  'Front view',
  '3/4 left',
  '3/4 right',
  'Side profile',
  'Back view',
  'Close-up face',
  'Full body',
] as const;

/** The 8 core expressions of the bible (lib/bible EXPRESSIONS) — ONE list for the studio and the workshop. */
export const EMOTION_OPTIONS: readonly string[] = EXPRESSIONS.map((e) => e[0].toUpperCase() + e.slice(1));

/** Angle presets (bible views). More than one view → a Camera Angle board in the workshop. */
export const ANGLE_PRESETS: { id: string; label: string; views: ViewId[] }[] = [
  { id: 'front', label: 'Front only', views: ['front'] },
  { id: 'face-5', label: 'Face sheet ×5', views: ['front', 'front-left', 'left', 'front-right', 'right'] },
  { id: 'turnaround-5', label: 'Turnaround ×5', views: ['front', 'front-left', 'left', 'back', 'right'] },
  { id: 'turnaround-8', label: 'Turnaround ×8', views: VIEWS.map((v) => v.id) },
];

/** Bible light set-ups offered as a multi-pick (one Light Room board per set-up). */
export const LIGHT_SETUP_OPTIONS = LIGHT_SETUPS.map((l) => ({ id: l.id, label: l.label[0].toUpperCase() + l.label.slice(1) }));

export const BOARD_STYLE_OPTIONS = [
  'Archival Photo HD',
  'Cinematic Film Still',
  'Historical Oil Painting',
  'Ligne Claire',
  'Ink & Wash',
  'Watercolor Study',
  'Charcoal Portrait',
  'Photorealistic Studio',
  '3D Sculpt Maquette',
] as const;

export const LIGHTING_OPTIONS = [
  { id: 'neutral-studio', label: 'Neutral reference studio' },
  { id: 'natural-window', label: 'Soft window daylight' },
  { id: 'rembrandt', label: 'Rembrandt chiaroscuro' },
  { id: 'golden-hour', label: 'Golden hour' },
  { id: 'overcast-archival', label: 'Overcast archival' },
  { id: 'dramatic-rim', label: 'Dramatic rim light' },
] as const;

export const CAMERA_OPTIONS = [
  { id: 'ortho-sheet', label: 'Orthographic / minimal distortion' },
  { id: '85mm-portrait', label: '85mm portrait lens' },
  { id: '50mm-natural', label: '50mm natural eye' },
  { id: '35mm-documentary', label: '35mm documentary' },
  { id: '24mm-wide', label: '24mm establishing wide' },
] as const;

export interface RestoreConfig {
  enabled: boolean;
  removeScratches: boolean;
  recoverFace: boolean;
  colorize: boolean;
  lockIdentity: boolean;
  upscaleHD: boolean;
}

export interface CharacterTraits {
  age: string;
  genderBuild: string;
  proportions: string;
  clothes: string;
  voice: string;
  emotions: string[];
  distinguishingMarks: string;
}

export interface ObjectTraits {
  eraOrigin: string;
  materials: string;
  condition: 'pristine' | 'used' | 'weathered' | 'relic';
  dimensions: string;
  details: string;
}

export interface PlaceTraits {
  locationEra: string;
  architecture: string;
  weather: string;
  timeOfDay: string;
  spatialScale: string;
}

export interface ActionTraits {
  performers: string;
  motionArc: string;
  framing: string;
  energy: string;
}

export interface EvolutionStage {
  id: string;
  label: string;
  eraOrSpace: string;
  notes: string;
}

export interface ProportionCastItem {
  id: string;
  name: string;
  kind: AssetKind;
  heightCm: number;
  note: string;
  refAssetId?: string;
}

/** A file the studio already stored in the library (picture route / file route) — never a data URL. */
export interface StudioFile {
  url: string;
  name: string;
  width?: number;
  height?: number;
  durationSec?: number;
  format?: string;
  tags?: RefTags;
}

export interface AssetCreatorData {
  assetKind: AssetKind;
  assetName: string;
  /** User's own creative direction — never overwritten silently by presets/controls. */
  prompt: string;
  /** Historical biographies, archival text, or source notes kept separate from prompt. */
  sourceText: string;
  negativePrompt: string;
  referenceAssetIds: string[];
  /** Optional inline data URLs (e.g. "Use as Reference" from a fresh generation). */
  inlineReferenceUrls: { id: string; name: string; dataUrl: string }[];

  // Node 01: Restoration / Clean-up
  restore: RestoreConfig;

  // Node 02: Structured traits by asset kind
  character: CharacterTraits;
  object: ObjectTraits;
  place: PlaceTraits;
  action: ActionTraits;

  // Node 03: Multi-asset combination & relative proportions
  proportionsEnabled: boolean;
  proportionCast: ProportionCastItem[];

  // Node 04: Reference boards, angles, styles, space/time evolution
  boardLayout: BoardLayoutId;
  selectedAngles: string[];
  selectedStyles: string[];
  evolutionEnabled: boolean;
  evolutionStages: EvolutionStage[];

  // Node 05: Output / Render
  aspectPreset: AspectPresetId;
  lighting: string;
  camera: string;
  imageCount: number;

  // R14 Character Bible fields (lib/bible) — the studio is the bible's front door.
  /** Pictures stored through /api/import/picture (order kept; the first is the hero master). */
  refFiles: StudioFile[];
  /** Voice samples stored through /api/import/file. */
  voiceFiles: StudioFile[];
  /** cm; null = not set (nothing is sent). */
  heightCm: number | null;
  /** '' or one of lib/bible BUILDS. */
  build: string;
  /** "20, 45, 70" → age stages (the first is the bible age). */
  ages: string;
  /** "Natural, Smoky" → looks (Look A wears `character.clothes`). */
  looks: string;
  /** ANGLE_PRESETS id. */
  anglePreset: string;
  /** LIGHT_SETUPS ids — one Light Room board each. */
  lightSetups: string[];
}

export interface WorkflowRecipe {
  id: string;
  label: string;
  badge: string;
  description: string;
  patch: Partial<AssetCreatorData>;
}

export const ASSET_CREATOR_DEFAULTS: AssetCreatorData = {
  assetKind: 'character',
  assetName: '',
  prompt: '',
  sourceText: '',
  negativePrompt: 'blurry, low resolution, artifacts, watermark, modern anachronisms, deformed anatomy, inconsistent face',
  referenceAssetIds: [],
  inlineReferenceUrls: [],
  restore: {
    enabled: false,
    removeScratches: true,
    recoverFace: true,
    colorize: false,
    lockIdentity: true,
    upscaleHD: true,
  },
  character: {
    age: '',
    genderBuild: '',
    proportions: '',
    clothes: '',
    voice: '',
    emotions: ['Neutral'],
    distinguishingMarks: '',
  },
  object: {
    eraOrigin: '',
    materials: '',
    condition: 'used',
    dimensions: '',
    details: '',
  },
  place: {
    locationEra: '',
    architecture: '',
    weather: '',
    timeOfDay: 'Soft daylight',
    spatialScale: '',
  },
  action: {
    performers: '',
    motionArc: '',
    framing: '',
    energy: '',
  },
  proportionsEnabled: false,
  proportionCast: [
    { id: 'cast-1', name: 'Primary Figure', kind: 'character', heightCm: 176, note: 'Main subject' },
    { id: 'cast-2', name: 'Companion / Reference', kind: 'character', heightCm: 164, note: 'Standing beside' },
  ],
  boardLayout: 'turnaround',
  selectedAngles: ['Front view', '3/4 left', 'Side profile', 'Back view'],
  selectedStyles: ['Archival Photo HD'],
  evolutionEnabled: false,
  evolutionStages: [
    { id: 'stage-1', label: 'Early era', eraOrSpace: 'Youth / 1914', notes: '' },
    { id: 'stage-2', label: 'Mid era', eraOrSpace: 'Prime / 1928', notes: '' },
    { id: 'stage-3', label: 'Late era', eraOrSpace: 'Elder / 1945', notes: '' },
  ],
  aspectPreset: '16:9',
  lighting: 'neutral-studio',
  camera: 'ortho-sheet',
  imageCount: 1,
  refFiles: [],
  voiceFiles: [],
  heightCm: null,
  build: '',
  ages: '',
  looks: '',
  anglePreset: 'front',
  lightSetups: [],
};

/**
 * Recipes are bible PRESETS: every key they set is a studio field (board, aspect, angle preset, light set-ups,
 * styles…). In Safe mode a preset only fills what the user left empty (`applyRecipe`).
 */
export const WORKFLOW_RECIPES: WorkflowRecipe[] = [
  {
    id: 'historical-restore',
    label: 'Historical Photo → HD Master',
    badge: 'Restore',
    description: 'Clean old archival photos, recover high-definition skin & fabric detail, and lock historical likeness.',
    patch: {
      assetKind: 'character',
      boardLayout: 'hd-portrait',
      aspectPreset: '4:5',
      anglePreset: 'front',
      selectedAngles: ['Front view', 'Close-up face'],
      selectedStyles: ['Archival Photo HD'],
      lighting: 'overcast-archival',
      lightSetups: ['flat'],
      camera: '85mm-portrait',
      restore: {
        enabled: true,
        removeScratches: true,
        recoverFace: true,
        colorize: true,
        lockIdentity: true,
        upscaleHD: true,
      },
    },
  },
  {
    id: 'character-turnaround',
    label: 'Character Multi-Angle Sheet',
    badge: 'Turnaround',
    description: 'Consistent turnaround (8 views, orthographic) on a neutral reference background.',
    patch: {
      assetKind: 'character',
      boardLayout: 'turnaround',
      aspectPreset: '16:9',
      anglePreset: 'turnaround-8',
      selectedAngles: ['Front view', '3/4 left', 'Side profile', 'Back view'],
      selectedStyles: ['Photorealistic Studio'],
      lighting: 'neutral-studio',
      lightSetups: ['flat'],
      camera: 'ortho-sheet',
    },
  },
  {
    id: 'time-style-board',
    label: 'Time & Multi-Style Evolution',
    badge: 'Evolution',
    description: 'The same figure at several ages (age stages) and in several visual styles.',
    patch: {
      assetKind: 'character',
      boardLayout: 'time-evolution',
      aspectPreset: '16:9',
      evolutionEnabled: true,
      ages: '20, 45, 70',
      selectedStyles: ['Archival Photo HD', 'Historical Oil Painting', 'Ligne Claire'],
      lighting: 'natural-window',
      camera: '50mm-natural',
    },
  },
  {
    id: 'multi-asset-scale',
    label: 'Multi-Asset Proportion Lineup',
    badge: 'Scale',
    description: 'Several characters on one baseline, heights proportional (free lineup picture from their own pictures).',
    patch: {
      boardLayout: 'proportion-lineup',
      aspectPreset: '21:9',
      proportionsEnabled: true,
      anglePreset: 'front',
      selectedAngles: ['Front view', 'Full body'],
      lighting: 'neutral-studio',
      camera: 'ortho-sheet',
    },
  },
  {
    id: 'lighting-matrix',
    label: 'Lighting Matrix',
    badge: 'Light',
    description: 'The hero master under several light set-ups (one Light Room board per set-up).',
    patch: {
      assetKind: 'character',
      boardLayout: 'hd-portrait',
      aspectPreset: '4:5',
      lightSetups: ['three-point', 'rembrandt', 'low-key'],
    },
  },
  {
    id: 'prop-study',
    label: 'Historical Object / Prop Sheet',
    badge: 'Object',
    description: 'Multi-angle orthographic material & wear study of an artifact or prop.',
    patch: {
      assetKind: 'object',
      boardLayout: 'turnaround',
      aspectPreset: '16:9',
      selectedAngles: ['Front view', '3/4 left', 'Side profile', 'Back view'],
      lighting: 'neutral-studio',
      camera: 'ortho-sheet',
    },
  },
  {
    id: 'place-plates',
    label: 'Historical Place Plates',
    badge: 'Place',
    description: 'Establishing architectural and geographic reference views across time of day.',
    patch: {
      assetKind: 'place',
      boardLayout: 'hd-portrait',
      aspectPreset: '16:9',
      lighting: 'natural-window',
      camera: '24mm-wide',
    },
  },
];

// ── Recipes: Safe mode (fill what the user left empty) and Replace ─────────────────────────────────────────────

/** Studio fields a recipe can set: top-level keys, `restore.<flag>` for the Restore switches. */
export type StudioField = string;

/** Plain-words names of the fields (the recipe report says exactly which changed and which were kept). */
export const FIELD_LABELS: Record<string, string> = {
  assetKind: 'Asset kind', assetName: 'Name', prompt: 'Creative direction', sourceText: 'Source notes', negativePrompt: 'Avoid',
  boardLayout: 'Board', aspectPreset: 'Aspect', anglePreset: 'Angles preset', selectedAngles: 'Angles', selectedStyles: 'Styles',
  lighting: 'Lighting', lightSetups: 'Light set-ups', camera: 'Camera', evolutionEnabled: 'Age timeline', proportionsEnabled: 'Lineup',
  ages: 'Ages', looks: 'Looks', heightCm: 'Height', build: 'Build', imageCount: 'Boards per run',
  'restore.enabled': 'Restore', 'restore.removeScratches': 'Remove scratches', 'restore.recoverFace': 'Recover face',
  'restore.colorize': 'Colorize', 'restore.lockIdentity': 'Identity lock', 'restore.upscaleHD': 'Upscale',
};

export const fieldLabel = (field: StudioField) => FIELD_LABELS[field] ?? field;

/** Flat read of a field (`restore.enabled` → data.restore.enabled). */
export function fieldValue(data: AssetCreatorData, field: StudioField): unknown {
  if (field.startsWith('restore.')) return data.restore[field.slice(8) as keyof RestoreConfig];
  return (data as unknown as Record<string, unknown>)[field];
}

/** The fields a recipe patch sets (restore flags one by one). */
export function recipeFields(recipe: WorkflowRecipe): StudioField[] {
  const out: StudioField[] = [];
  for (const [key, value] of Object.entries(recipe.patch)) {
    if (key === 'restore' && value && typeof value === 'object') out.push(...Object.keys(value).map((k) => `restore.${k}`));
    else out.push(key);
  }
  return out;
}

/**
 * Empty = nothing the user set: a blank text / empty list / null, or any field the user never touched
 * (defaults and earlier recipes are not the user's choices). `touched` = fields the user edited by hand.
 */
export function isFieldEmpty(data: AssetCreatorData, field: StudioField, touched: ReadonlySet<StudioField>): boolean {
  const v = fieldValue(data, field);
  if (v === null || v === undefined) return true;
  if (typeof v === 'string' && !v.trim()) return true;
  if (Array.isArray(v) && v.length === 0) return true;
  return !touched.has(field);
}

const sameValue = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export interface RecipeResult {
  next: AssetCreatorData;
  /** Fields whose value changed. */
  changed: StudioField[];
  /** Fields the recipe wanted but the user had set (Safe mode). */
  kept: StudioField[];
}

/**
 * Apply a recipe preset. `fill-empty` (Safe): only fields the user left empty change; `replace`: every field the
 * recipe sets (the caller keeps an Undo snapshot). Pure; `changed`/`kept` are measured, not promised.
 */
export function applyRecipe(
  current: AssetCreatorData,
  recipe: WorkflowRecipe,
  mode: 'fill-empty' | 'replace',
  touched: ReadonlySet<StudioField> = new Set(),
): RecipeResult {
  const next: AssetCreatorData = { ...current, restore: { ...current.restore } };
  const changed: StudioField[] = [];
  const kept: StudioField[] = [];
  for (const field of recipeFields(recipe)) {
    const incoming = field.startsWith('restore.')
      ? (recipe.patch.restore as Record<string, unknown> | undefined)?.[field.slice(8)]
      : (recipe.patch as Record<string, unknown>)[field];
    const before = fieldValue(current, field);
    if (sameValue(before, incoming)) continue;
    if (mode === 'fill-empty' && !isFieldEmpty(current, field, touched)) { kept.push(field); continue; }
    const value = Array.isArray(incoming) ? [...incoming] : incoming;
    if (field.startsWith('restore.')) (next.restore as unknown as Record<string, unknown>)[field.slice(8)] = value;
    else (next as unknown as Record<string, unknown>)[field] = value;
    changed.push(field);
  }
  return { next, changed, kept };
}

/** Fields whose values differ between two states (the measured before/after diff). */
export function changedFields(before: AssetCreatorData, after: AssetCreatorData): StudioField[] {
  const keys = new Set<string>([...Object.keys(before), ...Object.keys(after)]);
  const out: StudioField[] = [];
  for (const key of keys) {
    if (key === 'restore') {
      for (const flag of Object.keys({ ...before.restore, ...after.restore })) {
        if (!sameValue(fieldValue(before, `restore.${flag}`), fieldValue(after, `restore.${flag}`))) out.push(`restore.${flag}`);
      }
    } else if (!sameValue((before as unknown as Record<string, unknown>)[key], (after as unknown as Record<string, unknown>)[key])) out.push(key);
  }
  return out;
}

/** Stage 04 framing — board/sheet layout lead-in so image models obey the layout. */
function buildBoardLayoutSection(state: AssetCreatorData): string | null {
  switch (state.boardLayout) {
    case 'hd-portrait':
      return `High-definition master reference sheet of ${state.assetKind}`;
    case 'turnaround': {
      const views = state.selectedAngles.length > 0
        ? state.selectedAngles.join(', ')
        : 'front view, 3/4 view, side profile, back view';
      return `Professional multi-angle ${state.assetKind} turnaround reference board showing ${views} arranged cleanly side-by-side on a neutral studio ground, identical subject and consistent proportions across every panel`;
    }
    case 'expressions': {
      const exprs = state.character.emotions.length > 0
        ? state.character.emotions.join(', ')
        : 'neutral, determined, calm, melancholic, warm, stern';
      return `Consistent facial expression reference grid showing the exact same character displaying: ${exprs}, uniform framing and lighting across panels`;
    }
    case 'style-board': {
      const styles = state.selectedStyles.length > 0
        ? state.selectedStyles.join(', ')
        : 'archival photograph, cinematic film still, oil painting, ligne claire illustration';
      return `Multi-style visual reference board showing the exact same ${state.assetKind} rendered across distinct panels in these styles: ${styles}, keeping identical facial structure, likeness, and silhouette`;
    }
    case 'time-evolution': {
      const stages = state.evolutionStages
        .filter((s) => s.label.trim() || s.eraOrSpace.trim() || s.notes.trim())
        .map((s) => [s.label, s.eraOrSpace, s.notes].filter(Boolean).join(' — '));
      const stageDesc = stages.length > 0
        ? stages.join(' | ')
        : 'younger era, prime era, elder era';
      return `Chronological space-and-time evolution reference board showing the exact same ${state.assetKind} progressing across panels: ${stageDesc}, preserving recognizable core identity and bone structure across time`;
    }
    case 'proportion-lineup':
      return `Calibrated multi-asset scale and proportion lineup chart, full-body figures and objects standing on a single flat horizontal baseline with subtle metric height grid lines behind them`;
    default:
      return null;
  }
}

/** Stage 01: Archival restoration / clean-up directives. */
function buildRestoreSection(restore: RestoreConfig): string | null {
  if (!restore.enabled) return null;
  const restoreDirectives: string[] = [];
  if (restore.lockIdentity) restoreDirectives.push('strictly preserve historical facial likeness, bone structure, and authentic identity from the reference photo');
  if (restore.removeScratches) restoreDirectives.push('clean archival dust, scratches, film damage, and compression artifacts');
  if (restore.recoverFace) restoreDirectives.push('reconstruct ultra-fine skin texture, eyes, hair strands, and period fabric weave');
  if (restore.colorize) restoreDirectives.push('restore historically accurate natural color tones');
  if (restore.upscaleHD) restoreDirectives.push('high-definition museum-grade photographic clarity');
  if (restoreDirectives.length === 0) return null;
  return `Restoration & enhancement: ${restoreDirectives.join(', ')}`;
}

/** Stage 02: Asset identity & kind-specific traits. */
function buildIdentityTraitBits(state: AssetCreatorData): string | null {
  if (state.assetKind === 'character') {
    const c = state.character;
    const cBits = [
      c.age.trim() ? `age/era ${c.age.trim()}` : '',
      c.genderBuild.trim() ? `build: ${c.genderBuild.trim()}` : '',
      c.proportions.trim() ? `proportions: ${c.proportions.trim()}` : '',
      c.clothes.trim() ? `wearing ${c.clothes.trim()}` : '',
      c.distinguishingMarks.trim() ? `distinguishing features: ${c.distinguishingMarks.trim()}` : '',
      c.emotions.length > 0 && state.boardLayout !== 'expressions' ? `expression/mood: ${c.emotions.join(', ')}` : '',
    ].filter(Boolean);
    return cBits.length > 0 ? cBits.join(', ') : null;
  }
  if (state.assetKind === 'object') {
    const o = state.object;
    const oBits = [
      o.eraOrigin.trim() ? `era/origin: ${o.eraOrigin.trim()}` : '',
      o.materials.trim() ? `materials: ${o.materials.trim()}` : '',
      `condition: ${o.condition}`,
      o.dimensions.trim() ? `dimensions/scale: ${o.dimensions.trim()}` : '',
      o.details.trim(),
    ].filter(Boolean);
    return oBits.length > 0 ? oBits.join(', ') : null;
  }
  if (state.assetKind === 'place') {
    const pl = state.place;
    const plBits = [
      pl.locationEra.trim() ? `setting: ${pl.locationEra.trim()}` : '',
      pl.architecture.trim() ? `architecture & landmarks: ${pl.architecture.trim()}` : '',
      pl.timeOfDay.trim() ? `time of day: ${pl.timeOfDay.trim()}` : '',
      pl.weather.trim() ? `weather: ${pl.weather.trim()}` : '',
      pl.spatialScale.trim() ? `spatial scale: ${pl.spatialScale.trim()}` : '',
    ].filter(Boolean);
    return plBits.length > 0 ? plBits.join(', ') : null;
  }
  if (state.assetKind === 'action') {
    const a = state.action;
    const aBits = [
      a.performers.trim() ? `performers: ${a.performers.trim()}` : '',
      a.motionArc.trim() ? `motion sequence: ${a.motionArc.trim()}` : '',
      a.framing.trim() ? `framing: ${a.framing.trim()}` : '',
      a.energy.trim() ? `energy/mood: ${a.energy.trim()}` : '',
    ].filter(Boolean);
    return aBits.length > 0 ? aBits.join(', ') : null;
  }
  return null;
}

function buildIdentitySection(state: AssetCreatorData): string[] {
  const parts: string[] = [];
  const name = state.assetName.trim();
  if (name) parts.push(`Subject: ${name}`);
  const traits = buildIdentityTraitBits(state);
  if (traits) parts.push(traits);
  if (state.sourceText.trim()) parts.push(`Historical / source notes: ${state.sourceText.trim()}`);
  if (state.prompt.trim()) parts.push(state.prompt.trim());
  return parts;
}

/** Stage 03: Multi-asset combination & relative proportions. */
function buildProportionsSection(state: AssetCreatorData): string | null {
  if (!state.proportionsEnabled || state.proportionCast.length < 2) return null;
  const valid = state.proportionCast.filter((item) => item.name.trim() && item.heightCm > 0);
  if (valid.length < 2) return null;
  const tallest = Math.max(...valid.map((item) => item.heightCm));
  const lineup = valid.map((item) => {
    const pct = Math.round((item.heightCm / tallest) * 100);
    return `${item.name.trim()} (${item.kind}, ${item.heightCm} cm / ${pct}% scale${item.note.trim() ? `, ${item.note.trim()}` : ''})`;
  });
  return `Combined multi-asset scale lineup from left to right showing accurate relative proportions: ${lineup.join('; ')}`;
}

/** Stage 04 extras — angles / evolution when not already the primary layout. */
function buildAnglesEvolutionSection(state: AssetCreatorData): string[] {
  const parts: string[] = [];
  if (state.boardLayout !== 'turnaround' && state.selectedAngles.length > 0) {
    parts.push(`Angles: ${state.selectedAngles.join(', ')}`);
  }
  if (state.evolutionEnabled && state.boardLayout !== 'time-evolution') {
    const stages = state.evolutionStages
      .filter((s) => s.label.trim() || s.eraOrSpace.trim())
      .map((s) => [s.label, s.eraOrSpace, s.notes].filter(Boolean).join(' — '));
    if (stages.length > 0) parts.push(`Time/space context: ${stages.join('; ')}`);
  }
  return parts;
}

/** Stage 05: Visual styles, lighting, camera. */
function buildStyleTechSection(state: AssetCreatorData): string[] {
  const parts: string[] = [];
  if (state.boardLayout !== 'style-board' && state.selectedStyles.length > 0) {
    parts.push(`Visual style: ${state.selectedStyles.join(', ')}`);
  }
  const lightLabel = LIGHTING_OPTIONS.find((l) => l.id === state.lighting)?.label;
  const camLabel = CAMERA_OPTIONS.find((c) => c.id === state.camera)?.label;
  const tech = [lightLabel, camLabel, 'crisp reference detail, clean presentation'].filter(Boolean);
  parts.push(tech.join(', '));
  return parts;
}

/**
 * Compile all active nodes in the Asset Creator pipeline into a rich, structured generation prompt.
 * Never mutates user fields; purely derives the model prompt from the current node graph.
 */
export function compileAssetPrompt(state: AssetCreatorData): string {
  const parts: Array<string | null> = [
    buildBoardLayoutSection(state),
    buildRestoreSection(state.restore),
    ...buildIdentitySection(state),
    buildProportionsSection(state),
    ...buildAnglesEvolutionSection(state),
    ...buildStyleTechSection(state),
  ];
  return parts.filter((p): p is string => Boolean(p)).join('. ');
}

export function resolveAspectDimensions(presetId: AspectPresetId): { width: number; height: number; label: string } {
  const found = ASSET_ASPECT_PRESETS.find((p) => p.id === presetId) ?? ASSET_ASPECT_PRESETS[0];
  return { width: found.width, height: found.height, label: found.label };
}

/** sessionStorage: how the pending blueprint lands — 'insert' (Create character: the CURRENT project) or 'replace'. */
export const PENDING_BLUEPRINT_MODE_KEY = 'ars:pending-blueprint-mode';

/** Studio / cast blueprints are one-off carriers (removed after insert, cards get their versions). */
export const isStudioBlueprint = (bp: Pick<Blueprint, 'id'>) => bp.id.startsWith('bp-asset-creator-') || bp.id.startsWith('bp-cast-');

/**
 * R14 FIX STUDIO (STW-13): a studio / cast carrier travels to the workshop in sessionStorage under this key — never
 * in the saved-graphs store, so an aborted navigation cannot leave a one-off \"bp-cast-…\" in Saved graphs.
 */
export const PENDING_STUDIO_BLUEPRINT_KEY = 'ars:pending-studio-blueprint';
type SessionLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function stashStudioBlueprint(storage: SessionLike, bp: Blueprint): void {
  storage.setItem(PENDING_STUDIO_BLUEPRINT_KEY, JSON.stringify(bp));
}

/** The carrier stashed for `id` (read once: removed whatever it holds), else null. */
export function takeStudioBlueprint(storage: SessionLike, id: string): Blueprint | null {
  const raw = storage.getItem(PENDING_STUDIO_BLUEPRINT_KEY);
  storage.removeItem(PENDING_STUDIO_BLUEPRINT_KEY);
  if (!raw) return null;
  try {
    const bp = JSON.parse(raw) as Blueprint;
    return bp && bp.id === id && Array.isArray(bp.nodes) ? bp : null;
  } catch {
    return null;
  }
}

/**
 * R14 FIX STUDIO (STW-12): the history label of a studio / cast insert — \"Added cast: Mara, Tom, Ada\",
 * \"Added character Ada Quill\", \"Added the lineup picture\" — instead of the generic \"Added 5 cards\".
 */
export function studioInsertLabel(bp: Pick<Blueprint, 'id' | 'name' | 'nodes'>): string {
  const names = bp.nodes
    .filter((n) => n.moduleId === BIBLE_NODE_TYPE)
    .map((n) => {
      const bible = n.parameters?.bible as { name?: unknown } | undefined;
      return String((typeof bible?.name === 'string' && bible.name.trim()) || n.parameters?.name || n.title || '').trim();
    })
    .filter(Boolean);
  if (bp.id.startsWith('bp-cast-lineup-')) return 'Added the lineup picture';
  if (bp.id.startsWith('bp-cast-')) return names.length ? `Added cast: ${names.join(', ')}` : `Added ${bp.name}`;
  if (names.length === 1) return `Added character ${names[0]}`;
  return names.length ? `Added characters: ${names.join(', ')}` : `Added ${bp.name}`;
}

/** A dropped / picked file as the studio sees it (a DOM File fits). */
export interface StudioDropFile { name: string; type?: string; size?: number }
export interface StudioDropPlan<F extends StudioDropFile> { pictures: F[]; voices: F[]; rejected: { name: string; reason: string }[] }

/**
 * R14 FIX STUDIO (ADVOCATE-04, §5 \"drop 5 files in one zone\"): sort ONE drop / pick into pictures and voice samples;
 * every other file is named with the reason it was not added (nothing dropped silently). Kind by extension first
 * (lib/import/importKinds `classifyFile`), voices only for characters and up to `voiceRoom`.
 */
export function sortStudioDrop<F extends StudioDropFile>(files: readonly F[], opts: { character: boolean; voiceRoom: number }): StudioDropPlan<F> {
  const plan: StudioDropPlan<F> = { pictures: [], voices: [], rejected: [] };
  for (const file of files) {
    const c = classifyFile(file);
    if ('skip' in c) { plan.rejected.push({ name: file.name, reason: c.skip }); continue; }
    if (c.kind === 'picture') { plan.pictures.push(file); continue; }
    if (c.kind !== 'audio') { plan.rejected.push({ name: file.name, reason: `${c.kind} — only pictures and voice samples` }); continue; }
    if (!opts.character) { plan.rejected.push({ name: file.name, reason: 'voice samples are for characters' }); continue; }
    if (plan.voices.length >= opts.voiceRoom) { plan.rejected.push({ name: file.name, reason: 'over the limit of 5 voice samples' }); continue; }
    plan.voices.push(file);
  }
  return plan;
}

// ── Studio → Character Bible → workshop graph (CB-06) ──────────────────────────────────────────────────────────

/** "20, 45, 70" → [20, 45, 70] (integers 0-110, order kept, duplicates dropped, at most 8). */
export function parseAges(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(/\d+(?:\.\d+)?/g)) {
    const n = Math.round(Number(m[0]));
    if (n >= 0 && n <= 110 && !out.includes(n)) out.push(n);
  }
  return out.slice(0, 8);
}

/** "Natural, Smoky" → ['Natural', 'Smoky'] (commas, semicolons or new lines). */
export function parseList(text: string): string[] {
  return text.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
}

/** Identity lock from the distinguishing marks: "a; b; c" (or a comma list), 12 at most. */
export function identityLockOf(marks: string): string[] {
  const parts = marks.split(/[;\n]/).map((x) => x.trim()).filter(Boolean);
  const list = parts.length === 1 && parts[0].includes(',') ? parseList(parts[0]) : parts;
  return list.slice(0, 12);
}

const lookIdAt = (i: number) => `look-${String.fromCharCode(97 + (i % 26))}`;

/** How an unnamed asset is named: `existing` = names it must differ from, `seed` overrides the content seed. */
export interface AssetNaming { existing?: readonly string[]; seed?: number }

/** FNV-1a of what the user described: the same description always gets the same default name (bible save and
 *  workshop insert agree without passing anything), two different ones usually differ. */
function studioNameSeed(state: AssetCreatorData): number {
  const text = JSON.stringify([state.prompt, state.sourceText, state.character, (state.refFiles ?? []).map((f) => f.url), state.heightCm, state.ages, state.looks]);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}

/**
 * R15 CH-6 (D9): the typed name, else — for a character — a generated first name (lib/bible/names.ts; never
 * "New character"), else `New object` / `New place` / `New action`. Pure.
 */
export function defaultAssetName(state: AssetCreatorData, naming: AssetNaming = {}): string {
  const typed = state.assetName.trim().slice(0, 60);
  if (typed) return typed;
  if (state.assetKind !== 'character') return `New ${state.assetKind}`;
  return nextCharacterName(naming.existing ?? [], naming.seed ?? studioNameSeed(state));
}

/** The studio record as ONE Character Bible (no second data model: what the workshop card holds). Pure. */
export function studioToBible(state: AssetCreatorData, extraRefUrls: string[] = [], naming: AssetNaming = {}): CharacterBible {
  const c = state.character;
  const bible = emptyBible();
  bible.name = defaultAssetName(state, naming);
  const lock = identityLockOf(c.distinguishingMarks);
  if (lock.length) bible.identityLock = lock;
  if (state.heightCm && state.heightCm > 0) bible.heightCm = Math.round(state.heightCm);
  if ((BUILDS as readonly string[]).includes(state.build)) bible.build = state.build;
  const ages = parseAges(state.ages);
  const firstAge = ages[0] ?? parseAges(c.age)[0];
  if (firstAge !== undefined) bible.ageYears = firstAge;
  if (ages.length > 1) bible.ageStages = ages.map((years, i) => ({ id: `age-${i + 1}`, years }));
  const appearance = [c.proportions.trim(), state.prompt.trim()].filter(Boolean).join('. ');
  if (appearance) bible.appearance = appearance;
  const lookNames = parseList(state.looks);
  const looks: Look[] = (lookNames.length ? lookNames : c.clothes.trim() ? ['Natural'] : [])
    .map((name, i) => ({ id: lookIdAt(i), name, ...(i === 0 && c.clothes.trim() ? { wardrobe: c.clothes.trim() } : {}) }));
  if (looks.length) { bible.looks = looks; bible.activeLookId = looks[0].id; }
  if (c.voice.trim()) bible.voice = { ...bible.voice, style: c.voice.trim() };
  bible.voice = {
    ...bible.voice,
    samples: state.voiceFiles.slice(0, 5).map((f, i) => ({
      id: `voice-${i + 1}`, url: f.url, label: f.name,
      ...(f.durationSec ? { durationSec: f.durationSec } : {}), ...(f.format ? { format: f.format } : {}),
    })),
  };
  const seen = new Set<string>();
  const pictures = [
    ...state.refFiles.map((f) => ({ url: f.url, name: f.name, width: f.width, height: f.height, tags: f.tags })),
    ...extraRefUrls.map((url) => ({ url, name: undefined, width: undefined, height: undefined, tags: undefined })),
  ].filter((p) => p.url && !p.url.startsWith('data:') && !seen.has(p.url) && seen.add(p.url));
  bible.refs = pictures.map((p, i) => ({
    id: `studio-ref-${i + 1}`, url: p.url, tags: { ...(p.tags ?? {}) }, source: 'studio' as const,
    ...(i === 0 ? { approved: true } : {}), ...(p.name ? { name: p.name } : {}),
    ...(p.width ? { width: p.width } : {}), ...(p.height ? { height: p.height } : {}),
  }));
  if (bible.refs[0]) bible.heroRefId = bible.refs[0].id;
  return bible;
}

/**
 * A saved bible back into the studio (CB-12 load when the file holds no studio record). Only the bible's own
 * fields are restored; the rest of the studio keeps its defaults. Pure; `studioToBible(bibleToStudio(b))` keeps
 * name, height, build, ages, looks (+ first wardrobe), identity lock, voice samples and every picture.
 */
export function bibleToStudio(bible: CharacterBible): AssetCreatorData {
  const firstLook = bible.looks[0];
  const ages = bible.ageStages.length ? bible.ageStages.map((a) => a.years) : bible.ageYears !== undefined ? [bible.ageYears] : [];
  const hero = bible.refs.find((r) => r.id === bible.heroRefId);
  const refs = hero ? [hero, ...bible.refs.filter((r) => r !== hero)] : bible.refs;
  return {
    ...ASSET_CREATOR_DEFAULTS,
    assetKind: 'character',
    assetName: bible.name,
    prompt: bible.appearance ?? '',
    character: {
      ...ASSET_CREATOR_DEFAULTS.character,
      clothes: firstLook?.wardrobe ?? '',
      voice: bible.voice.style ?? '',
      distinguishingMarks: bible.identityLock.join('; '),
    },
    refFiles: refs.map((r) => ({
      url: r.url, name: r.name ?? r.url.split('/').pop() ?? 'picture', tags: { ...r.tags },
      ...(r.width ? { width: r.width } : {}), ...(r.height ? { height: r.height } : {}),
    })),
    voiceFiles: bible.voice.samples.map((s) => ({
      url: s.url, name: s.label ?? s.url.split('/').pop() ?? 'voice',
      ...(s.durationSec ? { durationSec: s.durationSec } : {}), ...(s.format ? { format: s.format } : {}),
    })),
    heightCm: bible.heightCm ?? null,
    build: bible.build ?? '',
    ages: ages.join(', '),
    looks: bible.looks.map((l) => l.name).join(', '),
  };
}

/** The studio record as stored inside a saved bible: no data URLs (pictures are already the bible's files). */
export function studioRecordForSave(state: AssetCreatorData): Record<string, unknown> {
  return { ...state, inlineReferenceUrls: [], referenceAssetIds: [] };
}

/** A stored studio record (saved bible) read back tolerantly over the defaults. */
export function studioFromRecord(record: Record<string, unknown>): AssetCreatorData {
  const r = record as Partial<AssetCreatorData>;
  return {
    ...ASSET_CREATOR_DEFAULTS, ...r,
    restore: { ...ASSET_CREATOR_DEFAULTS.restore, ...(r.restore ?? {}) },
    character: { ...ASSET_CREATOR_DEFAULTS.character, ...(r.character ?? {}) },
    object: { ...ASSET_CREATOR_DEFAULTS.object, ...(r.object ?? {}) },
    place: { ...ASSET_CREATOR_DEFAULTS.place, ...(r.place ?? {}) },
    action: { ...ASSET_CREATOR_DEFAULTS.action, ...(r.action ?? {}) },
    inlineReferenceUrls: [], referenceAssetIds: [],
    refFiles: Array.isArray(r.refFiles) ? r.refFiles.filter((f) => f && typeof f.url === 'string' && !f.url.startsWith('data:')) : [],
    voiceFiles: Array.isArray(r.voiceFiles) ? r.voiceFiles.filter((f) => f && typeof f.url === 'string' && !f.url.startsWith('data:')) : [],
  };
}

/** Sheet layout for a studio board. */
const SHEET_LAYOUT: Record<BoardLayoutId, string> = {
  'hd-portrait': 'closeup', turnaround: 'turnaround', expressions: 'expressions',
  'style-board': 'turnaround', 'time-evolution': 'turnaround', 'proportion-lineup': 'turnaround',
};

/** Bible light set-up → Light Room quick setup (catalog LIGHTING ids). */
const LIGHT_ROOM_SETUP: Record<string, string> = {
  flat: 'overcast', 'three-point': 'three-point', rembrandt: 'rembrandt', butterfly: 'three-point',
  split: 'low-key', 'high-key': 'high-key', 'low-key': 'low-key', rim: 'rim',
};

/** Camera Angle shots for bible views (Camera Angle's own turnaround convention: yaw −180…180, 50 mm). */
export function viewShots(views: ViewId[]): CameraShot[] {
  return views.map((id) => {
    const v = viewOf(id)!;
    return { id: `view-${id}`, label: v.label[0].toUpperCase() + v.label.slice(1), yaw: wrapYaw(v.yaw), pitch: 0, roll: 0, distance: 1, lens: '50mm', shot: 'auto', preset: 'turnaround' };
  });
}

const capital = (t: string) => (t ? t[0].toUpperCase() + t.slice(1) : t);

function styleDnaParams(state: AssetCreatorData): Record<string, unknown> {
  const first = state.selectedStyles[0]?.toLowerCase() ?? '';
  return {
    artStyle: first.includes('oil') ? 'oil-painting' : first.includes('ink') ? 'ink' : first.includes('water') ? 'watercolor' : 'photorealistic',
    keywords: state.selectedStyles.join(', '),
    avoid: state.negativePrompt,
  };
}

/** Wire ids/ports in one place (the blueprint's connections). */
const wire = (from: string, fromPort: string, to: string, toPort: string): BlueprintConnection =>
  ({ id: `ac-e-${from}-${fromPort}-${to}-${toPort}`, fromNodeId: from, fromPort, toNodeId: to, toPort });

/** Does the catalog give `type` an input `port`? (Light Room gains `character` from lane CONSUMERS.) */
export type HasInput = (type: string, port: string) => boolean;

/**
 * Compile the studio into a Workshop Blueprint. Character: ONE bible card (`params.bible`: every ref, height,
 * ages, looks, voice samples) wired to its boards — Character Sheet (layout, aspect, count), Camera Angle (angle
 * preset of more than one view), one Light Room per light set-up, Upscale when Restore is on. Style lives only in
 * Style DNA. No legacy image-import: pictures are refs of the bible (stored files, never data URLs).
 */
export function compileAssetCreatorToBlueprint(
  state: AssetCreatorData,
  opts: { extraRefUrls?: string[]; hasInput?: HasInput; now?: number; naming?: AssetNaming } = {},
): Blueprint {
  const now = opts.now ?? Date.now();
  const nodes: BlueprintNode[] = [];
  const connections: BlueprintConnection[] = [];
  const name = defaultAssetName(state, opts.naming);
  const compiledPrompt = compileAssetPrompt(state);
  const hasInput = opts.hasInput ?? (() => false);

  const styleId = 'ac-style';
  nodes.push({ id: styleId, moduleId: 'style-dna', x: 40, y: 420, parameters: styleDnaParams(state) });

  if (state.assetKind === 'character') {
    const bible = studioToBible(state, opts.extraRefUrls, opts.naming);
    const charId = 'ac-character';
    nodes.push({
      id: charId, moduleId: BIBLE_NODE_TYPE, x: 40, y: 80, title: bible.name,
      parameters: { name: bible.name, bible, refs: bible.refs.map((r) => r.url) },
    });
    const emotion = (state.character.emotions[0] ?? '').toLowerCase();
    const sheetId = 'ac-sheet';
    nodes.push({
      id: sheetId, moduleId: 'character-sheet-gen', x: 420, y: 80, title: `${bible.name} · sheet`,
      parameters: {
        layout: SHEET_LAYOUT[state.boardLayout] ?? 'turnaround',
        ...((EXPRESSIONS as readonly string[]).includes(emotion) ? { emotion } : {}),
        aspectRatio: state.aspectPreset,
        variantCount: Math.max(1, Math.min(6, state.imageCount)),
      },
    });
    connections.push(wire(charId, 'character', sheetId, 'character'), wire(styleId, 'style', sheetId, 'style'));

    const preset = ANGLE_PRESETS.find((p) => p.id === state.anglePreset);
    if (preset && preset.views.length > 1) {
      const camId = 'ac-angles';
      nodes.push({
        id: camId, moduleId: 'camera-angle', x: 800, y: 80, title: `${bible.name} · ${preset.label}`,
        parameters: { angles: viewShots(preset.views), subject: bible.name, aspect: 'same' },
      });
      connections.push(wire(sheetId, 'sheet', camId, 'image'));
      if (hasInput('camera-angle', 'character')) connections.push(wire(charId, 'character', camId, 'character'));
    }

    state.lightSetups.filter((id) => LIGHT_ROOM_SETUP[id]).forEach((id, i) => {
      const lightId = `ac-light-${id}`;
      const label = LIGHT_SETUP_OPTIONS.find((l) => l.id === id)?.label ?? id;
      nodes.push({
        id: lightId, moduleId: 'light-room', x: 800, y: 340 + i * 260, title: `${bible.name} · ${label} light`,
        parameters: { setup: LIGHT_ROOM_SETUP[id], notes: capital(lightPhrase({ light: id })) },
      });
      connections.push(wire(sheetId, 'sheet', lightId, 'image'));
      if (hasInput('light-room', 'character')) connections.push(wire(charId, 'character', lightId, 'character'));
    });

    if (state.restore.enabled) {
      const restoreId = 'ac-restore';
      nodes.push({
        id: restoreId, moduleId: 'upscale', x: 1180, y: 80, title: `${bible.name} · HD master`,
        parameters: { mode: state.restore.recoverFace ? 'enhance' : 'upscale', target: state.restore.upscaleHD ? '4K' : '2K', strength: state.restore.removeScratches ? 0.7 : 0.5 },
      });
      connections.push(wire(sheetId, 'sheet', restoreId, 'image'));
    }
  } else if (state.assetKind === 'object') {
    const propId = 'ac-prop';
    nodes.push({
      id: propId,
      moduleId: 'prop-design',
      x: 840,
      y: 180,
      parameters: {
        name,
        description: compiledPrompt,
        material: state.object.materials,
        condition: state.object.condition === 'relic' ? 'ancient' : state.object.condition === 'weathered' ? 'damaged' : state.object.condition,
        extra: state.prompt,
      },
    });
    connections.push({
      id: 'ac-e-style-prop',
      fromNodeId: styleId,
      fromPort: 'style',
      toNodeId: propId,
      toPort: 'style',
    });
  } else if (state.assetKind === 'place') {
    const placeId = 'ac-place';
    nodes.push({
      id: placeId,
      moduleId: 'location-plate-gen',
      x: 840,
      y: 180,
      parameters: {
        name,
        description: compiledPrompt,
        extra: state.prompt,
      },
    });
    connections.push({
      id: 'ac-e-style-place',
      fromNodeId: styleId,
      fromPort: 'style',
      toNodeId: placeId,
      toPort: 'style',
    });
  } else {
    const keyId = 'ac-action';
    nodes.push({
      id: keyId,
      moduleId: 'keyframe-gen',
      x: 840,
      y: 180,
      parameters: {
        subject: compiledPrompt,
      },
    });
    connections.push({
      id: 'ac-e-style-action',
      fromNodeId: styleId,
      fromPort: 'style',
      toNodeId: keyId,
      toPort: 'style',
    });
  }

  return {
    id: `bp-asset-creator-${now}`,
    name: `${name} — Character Bible`,
    description: `Generated from Asset Creator (${state.assetKind}, ${state.boardLayout}).`,
    category: 'image',
    nodes,
    connections,
    parameters: [],
    version: '1.0.0',
    createdAt: now,
    updatedAt: now,
  };
}
