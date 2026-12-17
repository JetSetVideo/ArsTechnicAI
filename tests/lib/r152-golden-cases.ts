// R15.2 MODEL — golden cases (SPEC2 E2): every existing bible shape × request, the compact line, and the Sheet's
// `sheetPlan().prompt` (incl. the user-scene shape, read from the user's draft 2026-12-17, data URLs removed).
// The golden file `r152-model.golden.json` was captured from the code BEFORE the R15.2 compile changes.
import type { PipelineEdge, PipelineNode } from '../../types/pipeline';
import { compileBible, bibleLine } from '../../lib/bible/compile';
import { emptyBible, normalizeBible, type BibleRequest, type CharacterBible } from '../../lib/bible/model';
import { fromLegacy, withBible } from '../../lib/bible/legacy';
import { sheetPlan, SHEET_LAYOUTS } from '../../lib/pipeline/runners/characterSheet';
import { LEGACY_PARAMS, mara, node } from './bible-fixtures';

export const BIBLES: Record<string, () => CharacterBible> = {
  empty: () => emptyBible(),
  mara: () => mara(),
  maraColours: () => mara({ skinTone: 3, eyes: 'green', hair: 'short silver bob' }),
  maraColoursWords: () => mara({ skinTone: 10, eyes: 'dark brown eyes', hair: 'auburn hair', appearance: 'freckles.' }),
  maraAges: () => mara({ ageStages: [{ id: 'age-45', years: 45, delta: 'grey temples', heightCm: 170 }, { id: 'age-70', years: 70, delta: 'white hair, deep wrinkles' }] }),
  maraLooks: () => mara({ looks: [{ id: 'a', name: 'Natural', wardrobe: 'yellow raincoat' }, { id: 'b', name: 'Smoky', makeup: 'smoky eyes', hair: 'slicked back', wardrobe: 'Wearing black leather jacket.', dirt: 1 }], activeLookId: 'b' }),
  maraHeads: () => mara({ headsTall: 8, build: undefined }),
  maraNoHeight: () => mara({ heightCm: undefined }),
  child: () => mara({ name: 'Tom', ageYears: 8, heightCm: 128, gender: 'boy', identityLock: [], looks: [] }),
  legacy: () => fromLegacy(LEGACY_PARAMS),
  legacyTitle: () => fromLegacy({ appearance: 'tall, thin' }, 'Old Wizard'),
  noName: () => ({ ...emptyBible(), appearance: 'a hooded figure', looks: [{ id: 'l', name: 'L', wardrobe: 'grey cloak' }] }),
  userScene: () => normalizeBible({ v: 1, name: 'New characte', identityLock: [], ageStages: [], looks: [], voice: { style: 'natural', samples: [] }, refs: [], notes: { role: 'protagonist' }, ageYears: 35 }),
  full: () => mara({
    skinTone: 6, eyes: 'hazel', hair: 'black curly', headsTall: 7, appearance: 'tattoo on the right forearm',
    ageStages: [{ id: 's1', years: 12, delta: 'braces' }],
    refs: [{ id: 'r1', url: '/generated/r1.webp', tags: { view: 'front' }, source: 'import', approved: true }, { id: 'r2', url: '/generated/r2.webp', tags: { view: 'left', age: 12 }, source: 'board' }],
    heroRefId: 'r1',
  }),
};

export const REQUESTS: Record<string, BibleRequest> = {
  none: {},
  ...Object.fromEntries(Object.entries(SHEET_LAYOUTS).map(([k, v]) => [`sheet-${k}`, { ...v.request, layout: v.layout }])),
  camera: { view: 'left', pitch: -20, lens: 35 },
  high: { view: 'back-right', pitch: 30 },
  joy: { expression: 'joy' },
  anger3: { expression: { id: 'anger', intensity: 3 } },
  light: { light: { setup: 'rembrandt', azimuth: 45, elevation: 30, keyFill: 2, kelvin: 5600, time: 'golden hour' } },
  lightStr: { light: 'rim' },
  age45: { age: 45 },
  age70: { age: 70 },
  age12: { age: 12, view: 'front' },
  age20: { age: 20 },
  lookA: { look: 'a' },
  lookB: { look: 'b', view: 'front', lens: 85 },
};

const STYLE: PipelineNode = node('style', 'style-dna', [], { params: { artStyle: 'photorealistic', filmStock: 'none', grain: 0.2, contrast: 0.5, saturation: 0.5, keywords: 'Archival Photo HD', avoid: 'blurry, low resolution, artifacts, watermark, modern anachronisms, deformed anatomy, inconsistent face' } });

const USER_SHEET_PARAMS = {
  layout: 'turnaround', emotion: 'neutral', emotionIntensity: 'moderate', artStyle: 'cinematic', styleStrength: 0.8, mood: 'serene',
  aspectRatio: '16:9', imageSize: '1K', seed: -1, variantCount: 1, name: 'New character',
  appearance: 'Professional multi-angle character turnaround reference board showing Front view, 3/4 left, Side profile, Back view arranged cleanly side-by-side on a neutral studio ground, identical subject and consistent proportions across every panel. expression/mood: Neutral. Visual style: Archival Photo HD. Neutral reference studio, Orthographic / minimal distortion, crisp reference detail, clean presentation',
  extra: '',
};

/** The user's Character card params as stored (legacy flat keys + bible). */
export const USER_CHARACTER_PARAMS = {
  role: 'protagonist', age: 35, voiceStyle: 'natural', name: 'New character', gender: '', appearance: '', wardrobe: '', accent: '',
  bible: { v: 1, name: 'New characte', identityLock: [], ageStages: [], looks: [], voice: { style: 'natural', samples: [] }, refs: [], notes: { role: 'protagonist' }, ageYears: 35 },
};

export interface SheetCase { character?: PipelineNode; style?: PipelineNode | string; sheet: Record<string, unknown>; face?: { url: string; title: string } }

export function sheetCases(): Record<string, SheetCase> {
  const user = node('ebe74ef4', 'character-profile', [], { title: 'Character', params: JSON.parse(JSON.stringify(USER_CHARACTER_PARAMS)) });
  const out: Record<string, SheetCase> = {};
  for (const layout of Object.keys(SHEET_LAYOUTS)) out[`user-${layout}`] = { character: user, style: STYLE, sheet: { ...USER_SHEET_PARAMS, layout } };
  out['user-expressions-joy'] = { character: user, style: STYLE, sheet: { ...USER_SHEET_PARAMS, layout: 'expressions', emotion: 'joy', emotionIntensity: 'strong' } };
  out['user-pose'] = { character: user, style: STYLE, sheet: { ...USER_SHEET_PARAMS, layout: 'poses', pose: 'running' } };
  out['mara-full'] = { character: withBible(node('c', 'character-profile'), BIBLES.full()), style: STYLE, sheet: { layout: 'turnaround', model: 'gemini-3.1-flash-image' }, face: { url: '/generated/face.webp', title: 'Face' } };
  out['mara-looks-outfits'] = { character: withBible(node('c', 'character-profile'), BIBLES.maraLooks()), sheet: { layout: 'full-outfits', artStyle: 'anime' } };
  out['legacy-card'] = { character: node('c', 'character-profile', [], { title: 'Character', params: { ...LEGACY_PARAMS } }), style: 'Style: watercolour, soft edges.', sheet: { layout: 'closeup' } };
  out['no-character'] = { sheet: { layout: 'turnaround', name: 'Zed', appearance: 'robot butler' } };
  return out;
}

export function runSheet(c: SheetCase): string {
  const nodes: PipelineNode[] = [c.character, typeof c.style === 'object' ? c.style : undefined].filter((n): n is PipelineNode => !!n);
  const edges: PipelineEdge[] = [];
  return sheetPlan({ params: c.sheet }, { character: c.character, style: c.style, face: c.face, graph: { nodes, edges } }).prompt;
}

/** Every golden output keyed `<kind>:<bible>:<request>`. */
export function goldenNow(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [b, mk] of Object.entries(BIBLES)) {
    out[`line:${b}`] = bibleLine(mk());
    for (const [r, req] of Object.entries(REQUESTS)) out[`compile:${b}:${r}`] = compileBible(mk(), req).text;
  }
  for (const [k, c] of Object.entries(sheetCases())) out[`sheet:${k}`] = runSheet(c);
  return out;
}
