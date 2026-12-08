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

export const EMOTION_OPTIONS = [
  'Neutral',
  'Determined',
  'Calm',
  'Melancholic',
  'Stern',
  'Warm',
  'Tense',
  'Joyful',
  'Weary',
  'Alert',
] as const;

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
};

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
      selectedAngles: ['Front view', 'Close-up face'],
      selectedStyles: ['Archival Photo HD'],
      lighting: 'overcast-archival',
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
    description: 'Consistent front, 3/4, profile & back turnaround board on a neutral reference background.',
    patch: {
      assetKind: 'character',
      boardLayout: 'turnaround',
      aspectPreset: '16:9',
      selectedAngles: ['Front view', '3/4 left', 'Side profile', 'Back view'],
      selectedStyles: ['Photorealistic Studio'],
      lighting: 'neutral-studio',
      camera: 'ortho-sheet',
    },
  },
  {
    id: 'time-style-board',
    label: 'Time & Multi-Style Evolution',
    badge: 'Evolution',
    description: 'Generate the same figure evolving across decades and visual styles for reusable project references.',
    patch: {
      assetKind: 'character',
      boardLayout: 'time-evolution',
      aspectPreset: '16:9',
      evolutionEnabled: true,
      selectedStyles: ['Archival Photo HD', 'Historical Oil Painting', 'Ligne Claire'],
      lighting: 'natural-window',
      camera: '50mm-natural',
    },
  },
  {
    id: 'multi-asset-scale',
    label: 'Multi-Asset Proportion Lineup',
    badge: 'Scale',
    description: 'Combine multiple characters & objects on one calibrated height chart to lock relative proportions.',
    patch: {
      boardLayout: 'proportion-lineup',
      aspectPreset: '21:9',
      proportionsEnabled: true,
      selectedAngles: ['Front view', 'Full body'],
      lighting: 'neutral-studio',
      camera: 'ortho-sheet',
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

function fillString(current: string, incoming: string | undefined, mode: 'fill-empty' | 'replace'): string {
  if (incoming === undefined) return current;
  if (mode === 'replace') return incoming;
  return current.trim() ? current : incoming;
}

/**
 * Apply a workflow recipe safely.
 * - `fill-empty` (default): NEVER overwrites non-empty text fields or user prompt!
 *   Updates structural pipeline controls (boardLayout, restore flags, enabled switches)
 *   while preserving every character of text the user already wrote.
 * - `replace`: replaces recipe-supplied fields explicitly (caller saves an Undo snapshot first).
 */
export function applyRecipeNonDestructive(
  current: AssetCreatorData,
  recipe: WorkflowRecipe,
  mode: 'fill-empty' | 'replace' = 'fill-empty',
): AssetCreatorData {
  const p = recipe.patch;
  return {
    ...current,
    assetKind: p.assetKind ?? current.assetKind,
    assetName: fillString(current.assetName, p.assetName, mode),
    prompt: fillString(current.prompt, p.prompt, mode),
    sourceText: fillString(current.sourceText, p.sourceText, mode),
    negativePrompt: fillString(current.negativePrompt, p.negativePrompt, mode),
    restore: p.restore ? { ...current.restore, ...p.restore } : current.restore,
    proportionsEnabled: p.proportionsEnabled !== undefined ? p.proportionsEnabled : current.proportionsEnabled,
    boardLayout: p.boardLayout ?? current.boardLayout,
    aspectPreset: p.aspectPreset ?? current.aspectPreset,
    selectedAngles: p.selectedAngles ? [...p.selectedAngles] : current.selectedAngles,
    selectedStyles: p.selectedStyles
      ? (mode === 'replace' || current.selectedStyles.length === 0 ? [...p.selectedStyles] : Array.from(new Set([...current.selectedStyles, ...p.selectedStyles])))
      : current.selectedStyles,
    evolutionEnabled: p.evolutionEnabled !== undefined ? p.evolutionEnabled : current.evolutionEnabled,
    lighting: p.lighting ?? current.lighting,
    camera: p.camera ?? current.camera,
  };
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

/**
 * Compile the Asset Creator configuration into a real connected Workshop Blueprint
 * so users can continue refining their asset graph on the infinite node canvas.
 */
export function compileAssetCreatorToBlueprint(
  state: AssetCreatorData,
  referenceUrl?: string,
): Blueprint {
  const now = Date.now();
  const nodes: BlueprintNode[] = [];
  const connections: BlueprintConnection[] = [];
  const name = state.assetName.trim() || `New ${state.assetKind}`;
  const compiledPrompt = compileAssetPrompt(state);

  // 1. Source image import node (if user has a reference or enabled restoration)
  let sourceNodeId: string | null = null;
  if (referenceUrl || state.restore.enabled) {
    sourceNodeId = 'ac-import';
    nodes.push({
      id: sourceNodeId,
      moduleId: 'image-import',
      x: 40,
      y: 80,
      parameters: referenceUrl ? { file: referenceUrl } : {},
    });
  }

  // 2. Optional restoration / upscale node
  let upstreamImageId = sourceNodeId;
  if (state.restore.enabled && sourceNodeId) {
    const restoreId = 'ac-restore';
    nodes.push({
      id: restoreId,
      moduleId: 'upscale',
      x: 420,
      y: 80,
      parameters: {
        factor: '2',
        detailBoost: state.restore.upscaleHD ? 0.75 : 0.45,
        sharpen: 0.35,
        denoise: state.restore.removeScratches ? 0.45 : 0.15,
        faceRestore: state.restore.recoverFace,
      },
    });
    connections.push({
      id: 'ac-e-import-restore',
      fromNodeId: sourceNodeId,
      fromPort: 'image',
      toNodeId: restoreId,
      toPort: 'image',
    });
    upstreamImageId = restoreId;
  }

  // 3. Style DNA node
  const styleId = 'ac-style';
  nodes.push({
    id: styleId,
    moduleId: 'style-dna',
    x: 420,
    y: 340,
    parameters: {
      artStyle: state.selectedStyles[0]?.toLowerCase().includes('oil')
        ? 'oil-painting'
        : state.selectedStyles[0]?.toLowerCase().includes('ink')
          ? 'ink'
          : state.selectedStyles[0]?.toLowerCase().includes('water')
            ? 'watercolor'
            : 'photorealistic',
      keywords: state.selectedStyles.join(', '),
      avoid: state.negativePrompt,
    },
  });

  // 4. Asset identity & sheet generation nodes based on assetKind
  if (state.assetKind === 'character') {
    const charId = 'ac-character';
    nodes.push({
      id: charId,
      moduleId: 'character-profile',
      x: 40,
      y: 340,
      parameters: {
        name,
        age: Number.parseInt(state.character.age, 10) || 35,
        gender: state.character.genderBuild,
        appearance: [state.character.proportions, state.character.distinguishingMarks, state.sourceText].filter(Boolean).join('. '),
        wardrobe: state.character.clothes,
        accent: state.character.voice,
      },
    });

    const sheetId = 'ac-sheet';
    nodes.push({
      id: sheetId,
      moduleId: 'character-sheet-gen',
      x: 840,
      y: 180,
      parameters: {
        name,
        appearance: compiledPrompt,
        layout: state.boardLayout === 'expressions' ? 'expressions' : state.boardLayout === 'hd-portrait' ? 'closeup' : 'turnaround',
        emotion: (state.character.emotions[0] || 'neutral').toLowerCase(),
        extra: state.prompt,
      },
    });

    connections.push({
      id: 'ac-e-char-sheet',
      fromNodeId: charId,
      fromPort: 'character',
      toNodeId: sheetId,
      toPort: 'character',
    });
    connections.push({
      id: 'ac-e-style-sheet',
      fromNodeId: styleId,
      fromPort: 'style',
      toNodeId: sheetId,
      toPort: 'style',
    });
    if (upstreamImageId) {
      connections.push({
        id: 'ac-e-ref-sheet',
        fromNodeId: upstreamImageId,
        fromPort: 'image',
        toNodeId: sheetId,
        toPort: 'ref',
      });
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
    name: `${name} — Asset Graph`,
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
