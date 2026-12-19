// R17 lane OPTIONS — GX-9 (every documented Google image model + option, docs/r17-generate-node/GOOGLE-OPTIONS.md),
// GX-6 / L6 (new cards: NB3 · PNG · 1K · thinking medium), L11 (no existing card's batch/item key changes).
// Every Google call is FAKED (injected fetch). No key is sent anywhere; nothing is paid.
//
// GOLDEN keys below were computed by the HEAD (e973cd8) copies of the lane files on the SAME fixtures
// (~/.hermes/cache/scratch/r17/options/golden.mjs → vitest.head.mjs, `git show HEAD:<file>`, no git write).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextApiRequest, NextApiResponse } from 'next';

vi.mock('@/lib/auth/requestAuth', () => ({
  withPrincipal: (handler: (req: unknown, res: unknown, p: unknown) => unknown) =>
    (req: unknown, res: unknown) => handler(req, res, { kind: 'local' }),
}));
vi.mock('@/lib/usage/ledger', () => ({ recordUsage: vi.fn(async () => undefined) }));

import { PIPELINE_NODE_DEFS, defaultParams } from '@/lib/pipeline/catalog';
import {
  FALLBACK_MODEL, GENERATE_MODEL_IDS, LEGACY_MODEL, MODEL_OPTIONS, NEW_CARD_ORDER, groundingFor, modelIdOf, ratioFor, sizeFor,
  thinkingFor, thinkingOptionsFor,
} from '@/lib/pipeline/generateModels';
import { GENERATE_MODELS, callBodyExtras, generatePlan, r16CallOf, runInputsFromGraph, runUsd, type PlanCall } from '@/lib/pipeline/generatePlan';
import { batchKeyOf, itemKey, pendingRun } from '@/lib/pipeline/runners/generate';
import { nodeFingerprint, quoteRun } from '@/lib/pipeline/runQuote';
import { GEMINI_ALL_ASPECT_RATIOS, normalizeImageSize, requestAspectRatio } from '@/lib/pipeline/bananaModels';
import { buildInteraction, parseInteraction, validateOp } from '@/lib/nb3/ops';
import { MODEL_PRICES, SEARCH_PRICE_USD } from '@/lib/usage/pricing';
import handler, { imageCallOptions, noPictureMessage } from '@/pages/api/pipeline/generate';
import { usePipelineStore } from '@/stores/pipelineStore';
import { clearKeyModels } from '@/lib/ai/keyModels';
import type { AssetLayer, PipelineEdge, PipelineNode } from '@/types/pipeline';

// <fixtures> (golden.mjs copies this block verbatim into the HEAD probe — keep it self-contained)
const FX_PNG = 'data:image/png;base64,iVBORw0KGgo=';
const fxNode = (type: string, id: string, p: Partial<PipelineNode> = {}): PipelineNode =>
  ({ id, type, title: id, params: {}, variants: [], status: 'idle', ...p } as PipelineNode);
/** The user's card as stored (CARTO "The user's card today"): NB3 · PNG · Same shape · 1K · stale seed · portrait = Reference. */
const USER_PARAMS: Record<string, unknown> = {
  mode: 'image', model: 'nb3', aspectRatio: 'source', imageSize: '1K', variantCount: 1, seed: -1, seedLock: false, sketchStrength: 0.7,
  textModel: 'gemini-3.8-flash', textPreset: 'describe', textFormat: 'plain', roles: { portrait: 'reference' },
  nameTemplate: '{project}_{node}_{n}', saveTo: 'project', format: 'png', confirmAbove: 1,
};
/** What an R16 card stored at creation (def defaults of e973cd8). */
const R16_DEFAULTS: Record<string, unknown> = {
  mode: 'image', model: 'nb2', aspectRatio: 'source', imageSize: '1K', thinking: 'minimal', background: 'auto', variantCount: 1,
  sketchStrength: 0.7, textModel: 'gemini-3.8-flash', textPreset: 'describe', textFormat: 'plain', roles: {},
  nameTemplate: '{project}_{node}_{n}', saveTo: 'project', format: 'webp', confirmAbove: 1,
};
const FX_LAYERS = [
  { id: 'r1', name: '1', kind: 'mask', visible: true, locked: false, opacity: 1, blendMode: 'normal', x: 0.1, y: 0.2, w: 0.3, h: 0.3, createdAt: 0, updatedAt: 0, prompt: 'make her cry', region: { n: 1, kind: 'change', strength: 1, shape: 'box' } },
];
type FxOpts = { picture?: boolean; character?: boolean; list?: boolean; annotated?: boolean };
function fixtureGraph(params: Record<string, unknown>, o: FxOpts): { nodes: PipelineNode[]; edges: PipelineEdge[] } {
  const text = o.list ? 'A kite on a {bg} sky' : 'A Renault 1910 car in the street of Paris in a realistic colour style';
  const nodes = [
    fxNode('prompt', 'p1', { params: { text }, variants: [{ id: 'pv1', label: 'v1', createdAt: 1, text, ...(o.list ? { meta: { lists: { bg: ['red', 'blue'] } } } : {}) } as never] }),
    fxNode('image-import', 'portrait', { title: 'Portrait_Louis_Robert', variants: [{ id: 'iv1', label: 'iv1', createdAt: 1, image: FX_PNG, meta: { name: 'portrait.webp', width: 158, height: 210 } } as never] }),
    fxNode('character-profile', 'c1', { title: 'Character', params: { name: 'Louis-Robert' }, variants: [{ id: 'cv1', label: 'cv1', createdAt: 1, text: 'Louis-Robert, 35 years old; brown eyes.' } as never] }),
    fxNode('annotate', 'a1', { title: 'Annotate', variants: [{ id: 'av1', label: 'av1', createdAt: 1, image: FX_PNG, layers: FX_LAYERS, meta: { width: 1024, height: 768 } } as never] }),
    fxNode('generate', 'g1', { title: 'Generate', params }),
  ];
  const edges = [{ id: 'e1', from: 'p1', fromPort: 'text', to: 'g1', toPort: 'prompt', type: 'text' } as PipelineEdge];
  if (o.picture) edges.push({ id: 'e2', from: 'portrait', fromPort: 'out', to: 'g1', toPort: 'pictures', type: 'image' } as PipelineEdge);
  if (o.character) edges.push({ id: 'e3', from: 'c1', fromPort: 'out', to: 'g1', toPort: 'characters', type: 'character' } as PipelineEdge);
  if (o.annotated) edges.push({ id: 'e4', from: 'a1', fromPort: 'out', to: 'g1', toPort: 'annotated', type: 'image' } as PipelineEdge);
  return { nodes, edges };
}
const FIXTURES: [string, Record<string, unknown>, FxOpts][] = [
  ['user card · NB3 · PNG · portrait + prompt + character', USER_PARAMS, { picture: true, character: true }],
  ['user restore card · NB3 · 2K · annotated', { ...USER_PARAMS, imageSize: '2K', roles: {}, nameTemplate: '{name}_restored_v{v}' }, { annotated: true }],
  ['R16 NB2 defaults · words', R16_DEFAULTS, {}],
  ['R16 NB2 defaults · picture', R16_DEFAULTS, { picture: true }],
  ['R16 NB2 · 4K · 16:9 · list × 2', { ...R16_DEFAULTS, imageSize: '4K', aspectRatio: '16:9', variantCount: 2 }, { picture: true, list: true }],
  ['R16 NB3 defaults · picture', { ...R16_DEFAULTS, model: 'nb3' }, { picture: true }],
  ['R16 NB3 · high · transparent · 8K · 1:8', { ...R16_DEFAULTS, model: 'nb3', thinking: 'high', background: 'transparent', imageSize: '8K', aspectRatio: '1:8' }, {}],
  ['R16 NB3 · medium · PNG · masked 4K', { ...R16_DEFAULTS, model: 'nb3', thinking: 'medium', format: 'png', imageSize: '4K' }, { annotated: true }],
  ['W10 card · no model, no thinking', { mode: 'image', instruction: 'a car' }, {}],
  ['W10 card · NB3 · 2K only', { mode: 'image', model: 'nb3', instruction: 'a car', imageSize: '2K' }, { picture: true }],
  ['text mode', { ...R16_DEFAULTS, mode: 'text', textPreset: 'describe' }, { picture: true }],
];
/** NB2 values R16 IGNORED and R17 sends: their keys change by design (see r16CallOf). */
const EDGE_FIXTURES: [string, Record<string, unknown>, FxOpts][] = [
  ['edge · NB2 stored 1:8', { ...R16_DEFAULTS, aspectRatio: '1:8' }, {}],
  ['edge · NB2 stored thinking high', { ...R16_DEFAULTS, thinking: 'high' }, {}],
  ['edge · NB2 stored 512', { ...R16_DEFAULTS, imageSize: '512' }, {}],
];
// </fixtures>

type Golden = Record<string, { items: string[]; batch: string; call: Record<string, unknown> }>;
// GOLDEN: generated by HEAD e973cd8 code (see header). Do not edit by hand.
const GOLDEN: Golden = {
  "user card \u00b7 NB3 \u00b7 PNG \u00b7 portrait + prompt + character": {
    "items": [
      "vpljoiiqe00"
    ],
    "batch": "1hlxvs01teem",
    "call": {
      "route": "nb3",
      "kind": "edit",
      "model": "gemini-nano-banana-3",
      "imageSize": "1K",
      "masked": false
    }
  },
  "user restore card \u00b7 NB3 \u00b7 2K \u00b7 annotated": {
    "items": [
      "ygeniz1r80nfb"
    ],
    "batch": "ke2rwfydy1tj",
    "call": {
      "route": "nb3",
      "kind": "edit",
      "model": "gemini-nano-banana-3",
      "imageSize": "2K",
      "masked": true
    }
  },
  "R16 NB2 defaults \u00b7 words": {
    "items": [
      "1mbhgz21a25hma"
    ],
    "batch": "ef38ci1fcz9xm",
    "call": {
      "route": "generate",
      "kind": "image",
      "model": "gemini-3.1-flash-image",
      "imageSize": "1K",
      "masked": false
    }
  },
  "R16 NB2 defaults \u00b7 picture": {
    "items": [
      "1tmydj1u6vk95"
    ],
    "batch": "1638obs1rafmd8",
    "call": {
      "route": "generate",
      "kind": "image-edit",
      "model": "gemini-3.1-flash-image",
      "imageSize": "1K",
      "masked": false
    }
  },
  "R16 NB2 \u00b7 4K \u00b7 16:9 \u00b7 list \u00d7 2": {
    "items": [
      "1hwubowbcmg6",
      "st9cexouieg5",
      "15xmfge1321ds6",
      "oh9p1pra2w5"
    ],
    "batch": "1h194r616dsixe",
    "call": {
      "route": "generate",
      "kind": "image-edit",
      "model": "gemini-3.1-flash-image",
      "aspectRatio": "16:9",
      "imageSize": "4K",
      "masked": false
    }
  },
  "R16 NB3 defaults \u00b7 picture": {
    "items": [
      "14wg4nwxxdl02"
    ],
    "batch": "spj46f13jfh03",
    "call": {
      "route": "nb3",
      "kind": "edit",
      "model": "gemini-nano-banana-3",
      "imageSize": "1K",
      "masked": false
    }
  },
  "R16 NB3 \u00b7 high \u00b7 transparent \u00b7 8K \u00b7 1:8": {
    "items": [
      "1mh342v1dmdx5f"
    ],
    "batch": "9g3jr21yi3kv6",
    "call": {
      "route": "nb3",
      "kind": "edit",
      "model": "gemini-nano-banana-3",
      "aspectRatio": "1:8",
      "imageSize": "8K",
      "masked": false,
      "thinking": "high",
      "background": "transparent"
    }
  },
  "R16 NB3 \u00b7 medium \u00b7 PNG \u00b7 masked 4K": {
    "items": [
      "1jz1f9m1086gx6"
    ],
    "batch": "1dxzamauhqdku",
    "call": {
      "route": "nb3",
      "kind": "edit",
      "model": "gemini-nano-banana-3",
      "imageSize": "4K",
      "masked": true,
      "thinking": "medium"
    }
  },
  "W10 card \u00b7 no model, no thinking": {
    "items": [
      "ruk5etm4rs9d"
    ],
    "batch": "ichnew4ycm0e",
    "call": {
      "route": "generate",
      "kind": "image",
      "model": "gemini-3.1-flash-image",
      "imageSize": "1K",
      "masked": false
    }
  },
  "W10 card \u00b7 NB3 \u00b7 2K only": {
    "items": [
      "vpqt8anykm42"
    ],
    "batch": "7iwgmpf409hh",
    "call": {
      "route": "nb3",
      "kind": "edit",
      "model": "gemini-nano-banana-3",
      "imageSize": "2K",
      "masked": false
    }
  },
  "text mode": {
    "items": [
      "1d3nld715vpy4p"
    ],
    "batch": "rf8xy0kgc0k2",
    "call": {
      "route": "generate",
      "kind": "text",
      "model": "gemini-3.8-flash",
      "masked": false
    }
  },
  "edge \u00b7 NB2 stored 1:8": {
    "items": [
      "1ggkfn7141prch"
    ],
    "batch": "aacve4zzhpsm",
    "call": {
      "route": "generate",
      "kind": "image",
      "model": "gemini-3.1-flash-image",
      "aspectRatio": "9:16",
      "imageSize": "1K",
      "masked": false
    }
  },
  "edge \u00b7 NB2 stored thinking high": {
    "items": [
      "1mbhgz21a25hma"
    ],
    "batch": "1xd1urrdhqlzb",
    "call": {
      "route": "generate",
      "kind": "image",
      "model": "gemini-3.1-flash-image",
      "imageSize": "1K",
      "masked": false
    }
  },
  "edge \u00b7 NB2 stored 512": {
    "items": [
      "1mbhgz21a25hma"
    ],
    "batch": "1ut69usiwd5pi",
    "call": {
      "route": "generate",
      "kind": "image",
      "model": "gemini-3.1-flash-image",
      "imageSize": "1K",
      "masked": false
    }
  }
};

const planOf = (params: Record<string, unknown>, o: FxOpts) => {
  const { nodes, edges } = fixtureGraph(params, o);
  const node = nodes.find((n) => n.id === 'g1')!;
  return { node, nodes, edges, plan: generatePlan(node, runInputsFromGraph('g1', nodes, edges), { project: 'R17', hasKey: true, graph: { nodes, edges } }) };
};

describe('L11 · no existing card changes its batch or item key (HEAD e973cd8 golden)', () => {
  for (const [name, params, o] of FIXTURES) {
    it(name, () => {
      const { plan, node } = planOf(params, o);
      expect(plan.items.map((it) => itemKey(plan, it))).toEqual(GOLDEN[name].items);
      expect(batchKeyOf(plan, 'all', node.params)).toBe(GOLDEN[name].batch);
      expect(JSON.stringify(plan.call)).toBe(JSON.stringify(GOLDEN[name].call));
    });
  }
  it('the user\'s card with its 2 versions stays up to date: 0 runs to pay', () => {
    const { plan, node, nodes, edges } = planOf(USER_PARAMS, { picture: true, character: true });
    const key = GOLDEN[FIXTURES[0][0]].items[0];
    const made = {
      ...node,
      params: { ...node.params, __made: { of: 'g1', keys: ['older-batch-key', key] } },
      variants: [
        { id: 'v2', label: 'New-character---Asset-Graph_generate_1.png', createdAt: 2, image: '/generated/a.png', meta: { itemKey: key, batchKey: GOLDEN[FIXTURES[0][0]].batch, batchRun: 'g1-b2', batchTotal: 1, doneItems: [key], width: 1344, height: 756 } },
        { id: 'v1', label: 'New-character---Asset-Graph_generate_1_2.webp', createdAt: 1, image: '/generated/b.webp', meta: { itemKey: 'older-batch-key', batchRun: 'g1-b1', batchTotal: 1, width: 1152, height: 864 } },
      ],
    } as PipelineNode;
    expect(pendingRun(made, plan, 'all')).toMatchObject({ upToDate: true, again: 0 });
    expect(pendingRun(made, plan, 'all').saved).toBe(1);
    // The toolbar quote: upstream cards marked as run (their fingerprint stamped), so only g1's own freshness decides.
    const stamped = nodes.map((n) => (n.id === 'g1' ? made : n.variants.length
      ? { ...n, variants: n.variants.map((v) => ({ ...v, meta: { ...(v.meta ?? {}), runKey: nodeFingerprint(n, nodes, edges) } })) } : n));
    const q = quoteRun(stamped, edges, { project: 'R17', hasKey: true, only: ['g1'] } as never);
    expect(q.nodes.g1).toMatchObject({ action: 'skip' });
    expect(q.runs).toBe(0);
  });
  it('edge shapes: R17 sends what R16 ignored; r16CallOf gives back the exact R16 call (runner can accept the old key)', () => {
    for (const [name, params, o] of EDGE_FIXTURES) {
      const { plan } = planOf(params, o);
      expect(JSON.stringify(r16CallOf(plan.call)), name).toBe(JSON.stringify(GOLDEN[name].call));
    }
    // Unchanged calls come back as the same object (nothing to do for every other card).
    const { plan } = planOf(USER_PARAMS, { picture: true });
    expect(r16CallOf(plan.call)).toBe(plan.call);
  });
  it('R17 integrate (OPTIONS P3): an NB2 edge card made under R16 stays made — its R16 keys count, 0 runs to pay', () => {
    for (const [name, params, o] of EDGE_FIXTURES) {
      const { plan, node } = planOf(params, o);
      const keys = GOLDEN[name].items;
      // The key itself changed (R17 now sends the stored value) …
      expect(plan.items.map((it) => itemKey(plan, it)), name).not.toEqual(keys);
      const made = {
        ...node,
        variants: keys.map((k, i) => ({ id: `v${i}`, label: `v${i}`, createdAt: i + 1, image: '/generated/a.png', meta: { itemKey: k, batchKey: GOLDEN[name].batch, batchRun: 'g1-b1', batchTotal: keys.length, doneItems: keys } })),
      } as PipelineNode;
      // … but the picture R16 made for it still counts: nothing to pay, nothing marked "again".
      expect(pendingRun(made, plan, 'all'), name).toMatchObject({ upToDate: true, again: 0 });
    }
  });
});

describe('GX-9 · every documented Google image model is selectable (GOOGLE-OPTIONS §1–2)', () => {
  it('six models with their API ids, NB3 first, legacy last', () => {
    expect(GENERATE_MODEL_IDS).toEqual(['nb3', 'nb21', 'nb2', 'lite', 'pro', 'nb25']);
    expect(GENERATE_MODEL_IDS.map((id) => MODEL_OPTIONS[id].apiModel)).toEqual([
      'gemini-nano-banana-3', 'gemini-nano-banana-2.1', 'gemini-3.1-flash-image', 'gemini-3.1-flash-lite-image', 'gemini-3-pro-image', 'gemini-2.5-flash-image',
    ]);
    const def = PIPELINE_NODE_DEFS.generate;
    expect(def.params.find((p) => p.id === 'model')!.options!.map((o) => o.value)).toEqual(GENERATE_MODEL_IDS);
    for (const id of GENERATE_MODEL_IDS) {
      expect(GENERATE_MODELS[id].apiModel).toBe(MODEL_OPTIONS[id].apiModel);
      expect(MODEL_PRICES[MODEL_OPTIONS[id].apiModel], id).toBeTruthy(); // every model has a list price (pricing.ts)
      expect(MODEL_OPTIONS[id].route).toBe(id === 'nb3' ? 'nb3' : 'generate');
      expect(MODEL_OPTIONS[id].seed).toBe(false);
      expect(MODEL_OPTIONS[id].does).not.toMatch(/\$|≈/); // L1: no price in the words
    }
    expect(NEW_CARD_ORDER[0]).toBe('nb3');
    expect([...NEW_CARD_ORDER].sort()).toEqual([...GENERATE_MODEL_IDS].sort());
  });
  it('shapes, sizes, thinking, background, grounding per model', () => {
    const o = MODEL_OPTIONS;
    for (const id of ['nb3', 'nb21', 'nb2', 'lite'] as const) expect([...o[id].ratios].sort(), id).toEqual([...GEMINI_ALL_ASPECT_RATIOS].sort());
    expect(o.pro.ratios).toHaveLength(10);
    expect(o.nb25.ratios).toHaveLength(10);
    expect(o.nb3.sizes).toEqual(['1K', '2K', '4K', '8K']);
    expect(o.nb2.sizes).toEqual(['512', '1K', '2K', '4K']);
    expect(o.nb21.sizes).toEqual(['1K', '2K', '4K']);
    expect(o.lite.sizes).toEqual(['1K']);
    expect(GENERATE_MODEL_IDS.filter((id) => o[id].sizes.includes('8K'))).toEqual(['nb3']);
    expect(GENERATE_MODEL_IDS.filter((id) => o[id].background)).toEqual(['nb3']);
    expect(GENERATE_MODEL_IDS.filter((id) => o[id].hardMask)).toEqual(['nb3']);
    expect([o.nb3.thinking, o.nb21.thinking, o.nb2.thinking, o.lite.thinking, o.pro.thinking, o.nb25.thinking]).toEqual([
      ['minimal', 'medium', 'high'], ['minimal', 'medium', 'high'], ['minimal', 'high'], ['minimal', 'high'], undefined, undefined,
    ]);
    expect([o.nb3.thinkingDefault, o.nb21.thinkingDefault, o.nb2.thinkingDefault]).toEqual(['medium', 'medium', 'minimal']);
    expect(thinkingOptionsFor('nb3').find((t) => t.isDefault)?.value).toBe('medium');
    expect(GENERATE_MODEL_IDS.map((id) => o[id].grounding.join('+'))).toEqual([
      'off+web+web-image', 'off+web+web-image', 'off+web+web-image', 'off', 'off+web', 'off',
    ]);
    // References in people / objects words (L9).
    expect(o.nb3.refs).toMatchObject({ objects: 10, characters: 4 });
    expect(o.pro.refs).toMatchObject({ objects: 6, characters: 5, style: 3 });
  });
  it('do-not-add list: no seed, temperature, max tokens or picture-count field', () => {
    const ids = PIPELINE_NODE_DEFS.generate.params.map((p) => p.id);
    for (const banned of ['seed', 'seedLock', 'temperature', 'maxOutputTokens', 'max_output_tokens', 'candidateCount', 'imageCount']) expect(ids).not.toContain(banned);
    expect(ids).toEqual(expect.arrayContaining(['grounding', 'safety', 'thinking', 'background']));
  });
  it('a value the model refuses moves to the nearest one it takes, and says so', () => {
    expect(sizeFor('nb3', '512')).toEqual({ size: '1K', changed: true });
    expect(sizeFor('nb2', '0.5K')).toEqual({ size: '512', changed: false });
    expect(sizeFor('lite', '4K')).toEqual({ size: '1K', changed: true });
    expect(ratioFor('pro', '8:1')).toEqual({ ratio: '21:9', changed: true });
    expect(thinkingFor('nb2', 'medium')).toBe('minimal'); // NB2 has no medium → its own default
    expect(groundingFor('pro', 'web-image')).toEqual({ grounding: 'web', changed: true });
    expect(groundingFor('lite', 'web')).toEqual({ grounding: 'off', changed: true });
    const { plan } = planOf({ ...USER_PARAMS, model: 'lite', grounding: 'web' }, {});
    expect(plan.call).not.toHaveProperty('grounding');
    expect(plan.warnings.join(' ')).toMatch(/Nano Banana 2 Lite cannot search Google/);
  });
  it('an unknown or missing stored model keeps running NB2 (what R16 ran) — never the new-card default', () => {
    expect(FALLBACK_MODEL).toBe('nb3');
    expect(LEGACY_MODEL).toBe('nb2');
    expect(modelIdOf({})).toBe('nb2');
    expect(modelIdOf({ model: 'banana2' })).toBe('nb2');
    expect(modelIdOf({ model: 'pro' })).toBe('pro');
  });
});

describe('L6 / GX-6 · new cards: NB3 · PNG · 1K · thinking medium (all stored on creation)', () => {
  beforeEach(() => { clearKeyModels(); usePipelineStore.getState().clearAll(); });
  afterEach(() => { usePipelineStore.getState().clearAll(); });
  it('def defaults + option order', () => {
    const def = PIPELINE_NODE_DEFS.generate;
    expect(defaultParams(def)).toMatchObject({ model: 'nb3', format: 'png', imageSize: '1K', thinking: 'medium', grounding: 'off', safety: 'default' });
    expect(def.params.find((p) => p.id === 'format')!.options!.map((o) => o.value)).toEqual(['png', 'webp', 'jpg']);
    expect(def.params.find((p) => p.id === 'format')!.help).toMatch(/PNG keeps every pixel/);
  });
  it('a card added with no key knowledge stores NB3 · PNG · 1K · medium; its plan asks NB3 to think medium', () => {
    const g = usePipelineStore.getState().addNode('generate')!;
    expect(g.params).toMatchObject({ model: 'nb3', format: 'png', imageSize: '1K', thinking: 'medium' });
    const plan = generatePlan({ ...g, params: { ...g.params, instruction: 'a kite' } }, [], { project: 'R17' });
    expect(plan.call).toMatchObject({ route: 'nb3', model: 'gemini-nano-banana-3', imageSize: '1K', thinking: 'medium' });
    expect(plan.items[0].ext).toBe('png');
  });
  it('PNG default never re-pays: a done card that stores WebP → PNG stays up to date (format is not sent)', () => {
    const { plan, node } = planOf(R16_DEFAULTS, { picture: true });
    const key = itemKey(plan, plan.items[0]);
    const done = { ...node, variants: [{ id: 'v1', label: 'x.webp', createdAt: 1, image: '/generated/x.webp', meta: { itemKey: key } }] } as PipelineNode;
    expect(pendingRun(done, plan, 'all').upToDate).toBe(true);
    const asPng = planOf({ ...R16_DEFAULTS, format: 'png' }, { picture: true });
    expect(itemKey(asPng.plan, asPng.plan.items[0])).toBe(key);
    expect(pendingRun({ ...done, params: { ...done.params, format: 'png' } }, asPng.plan, 'all').upToDate).toBe(true);
  });
});

describe('GX-9 · NB2 fixes (14 shapes, 512, thinking) + the generateContent body', () => {
  const realFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = realFetch; });
  const run = (body: Record<string, unknown>) => {
    const req = { method: 'POST', body, headers: {}, socket: {} } as unknown as NextApiRequest;
    let status = 0;
    let payload: any;
    const res = { status: (code: number) => { status = code; return { json: (b: unknown) => { payload = b; } }; } } as unknown as NextApiResponse;
    return Promise.resolve(handler(req, res)).then(() => ({ status, payload }));
  };
  it('the plan sends 1:8, 512 and thinking high for NB2; body extras carry them', () => {
    const { plan } = planOf({ ...R16_DEFAULTS, aspectRatio: '1:8', imageSize: '512', thinking: 'high', grounding: 'web-image', safety: 'low' }, {});
    expect(plan.call).toMatchObject({ route: 'generate', model: 'gemini-3.1-flash-image', aspectRatio: '1:8', imageSize: '512', thinking: 'high', grounding: 'web-image', safety: 'low' });
    expect(plan.warnings.join(' ')).not.toMatch(/shape|size/);
    expect(callBodyExtras(plan.call)).toEqual({ thinking: 'high', grounding: 'web-image', safety: 'low' });
    expect(callBodyExtras({ ...plan.call, kind: 'text' })).toEqual({});
  });
  it('the route forwards 1:8 + 512 + thinking + grounding + safety to generateContent (captured body); unknown values dropped', async () => {
    const bodies: any[] = [];
    globalThis.fetch = vi.fn(async (_u: unknown, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: 'iVBORw0KGgo=' } }] }, groundingMetadata: { searchEntryPoint: { renderedContent: '<div>chips</div>' } } }], usageMetadata: {} }) } as Response;
    }) as unknown as typeof fetch;
    const r = await run({ kind: 'image', prompt: 'a lighthouse', apiKey: 'fake-not-a-key', model: 'gemini-3.1-flash-image', aspectRatio: '1:8', imageSize: '512', thinking: 'high', grounding: 'web-image', safety: 'medium' });
    expect(r.status).toBe(200);
    expect(r.payload.searchSuggestions).toBe('<div>chips</div>');
    expect(bodies).toHaveLength(1);
    const b = bodies[0];
    expect(b.generationConfig.imageConfig).toEqual({ aspectRatio: '1:8', imageSize: '512' });
    expect(b.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'HIGH' });
    expect(b.tools).toEqual([{ googleSearch: { searchTypes: { webSearch: {}, imageSearch: {} } } }]);
    expect(b.safetySettings).toHaveLength(4);
    expect(b.safetySettings[0]).toEqual({ category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_MEDIUM_AND_ABOVE' });
    for (const banned of ['seed', 'temperature', 'maxOutputTokens', 'candidateCount']) expect(b.generationConfig).not.toHaveProperty(banned);
    expect(imageCallOptions({ thinking: 'bogus', grounding: 'maps', safety: 'nope' })).toEqual({});
  });
  it('an R16 body is unchanged: no thinkingConfig, tools or safetySettings when nothing is set', async () => {
    const bodies: any[] = [];
    globalThis.fetch = vi.fn(async (_u: unknown, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: 'iVBORw0KGgo=' } }] } }] }) } as Response;
    }) as unknown as typeof fetch;
    await run({ kind: 'image', prompt: 'a lighthouse', apiKey: 'fake-not-a-key', model: 'gemini-3.1-flash-image', aspectRatio: '16:9', imageSize: '1K' });
    expect(Object.keys(bodies[0]).sort()).toEqual(['contents', 'generationConfig']);
    expect(Object.keys(bodies[0].generationConfig).sort()).toEqual(['imageConfig', 'responseModalities']);
    // Snapped as before for odd stored values; the 14 documented shapes pass.
    expect(requestAspectRatio('2.39:1')).toBe('21:9');
    expect(requestAspectRatio('8:1')).toBe('8:1');
    expect(normalizeImageSize('0.5k')).toBe('512');
    expect(normalizeImageSize(600)).toBe('1K');
  });
  it('NB2 route failure names the model the card asked for (not Nano Banana 3)', async () => {
    globalThis.fetch = vi.fn(async (input: unknown) => {
      const url = String(input);
      if (url.includes(':generateContent')) return { ok: false, status: 404, json: async () => ({ error: { message: 'model not found' } }) } as Response;
      return { ok: true, status: 200, json: async () => ({ models: [] }) } as Response;
    }) as unknown as typeof fetch;
    const r = await run({ kind: 'image', prompt: 'a lighthouse', apiKey: 'fake-not-a-key', model: 'gemini-3.1-flash-image' });
    expect(r.status).toBe(502);
    expect(r.payload.error).toMatch(/key that can call Nano Banana 2\.$/);
    expect(r.payload.error).not.toMatch(/Nano Banana 3/);
  });
  it('a safety refusal reads as one plain sentence', () => {
    expect(noPictureMessage({ candidates: [{ finishReason: 'IMAGE_SAFETY' }] })).toBe("Google's safety filter refused this picture (IMAGE_SAFETY). Change the prompt or the pictures and run again.");
    expect(noPictureMessage({ candidates: [{ finishReason: 'STOP' }] }, 'I cannot')).toBe('The model made no picture: I cannot');
  });
});

describe('GX-9 · NB3 Interactions body: grounding + safety; mask notice', () => {
  it('grounding and safety reach the NB3 op body only when asked', () => {
    const plain = buildInteraction({ kind: 'edit', prompt: 'a car', size: '1K' }) as any;
    expect(plain).not.toHaveProperty('tools');
    expect(plain).not.toHaveProperty('safety_settings');
    const rich = buildInteraction({ kind: 'edit', prompt: 'a car', size: '1K', grounding: 'web-image', safety: 'high' }) as any;
    expect(rich.tools).toEqual([{ type: 'google_search', search_types: ['web_search', 'image_search'] }]);
    expect(rich.safety_settings).toEqual(['hate_speech', 'dangerous_content', 'harassment', 'sexually_explicit'].map((type) => ({ type, threshold: 'block_only_high' })));
    expect((buildInteraction({ kind: 'edit', prompt: 'a car', grounding: 'web' }) as any).tools[0].search_types).toEqual(['web_search']);
    expect(validateOp({ kind: 'upscale', image: { mime: 'image/png', data: 'x' }, size: '2K', grounding: 'web' })).toMatchObject({ ok: false });
    expect(validateOp({ kind: 'edit', prompt: 'x', safety: 'loud' as never })).toMatchObject({ ok: false });
    expect(parseInteraction({ steps: [{ type: 'model_output', content: [{ type: 'google_search_result', search_suggestions: '<b>s</b>' }] }] }).searchSuggestions).toBe('<b>s</b>');
  });
  it('an NB3 plan with grounding + safety puts them in the call (and the op extras), priced with one search', () => {
    const base = planOf({ ...USER_PARAMS, thinking: 'medium' }, {});
    const { plan } = planOf({ ...USER_PARAMS, thinking: 'medium', grounding: 'web', safety: 'off' }, {});
    expect(plan.call).toMatchObject({ route: 'nb3', thinking: 'medium', grounding: 'web', safety: 'off' });
    expect(callBodyExtras(plan.call)).toEqual({ grounding: 'web', safety: 'off' });
    expect(plan.usdPerRun - base.plan.usdPerRun).toBeCloseTo(SEARCH_PRICE_USD, 9);
  });
  it('masked edits at 4K/8K say "Masked edits run at 2K" (no silent clamp)', () => {
    const { plan } = planOf({ ...USER_PARAMS, imageSize: '4K' }, { annotated: true });
    expect(plan.call.masked).toBe(true);
    expect(plan.warnings.join(' ')).toMatch(/Masked edits run at 2K — 4K is asked/);
    const at1K = planOf(USER_PARAMS, { annotated: true });
    expect(at1K.plan.warnings.join(' ')).not.toMatch(/Masked edits run at 2K/);
  });
  it('JPEG + transparent background warns (JPEG drops the cut-out)', () => {
    const { plan } = planOf({ ...USER_PARAMS, background: 'transparent', format: 'jpg' }, {});
    expect(plan.warnings.join(' ')).toMatch(/JPEG has no transparency/);
  });
});

describe('Prices per model (GOOGLE-OPTIONS §2 price table, gap 10)', () => {
  const call = (model: string, imageSize: PlanCall['imageSize'], extra: Partial<PlanCall> = {}): PlanCall =>
    ({ route: 'generate', kind: 'image', model, imageSize, masked: false, ...extra });
  // 50 prompt tokens minimum, no picture: the output picture dominates.
  const outUsd = (model: string, size: PlanCall['imageSize'], extra: Partial<PlanCall> = {}) => runUsd(call(model, size, extra), 0, 0);
  const inUsd = (model: string) => (50 * MODEL_PRICES[model].input) / 1e6;
  it('NB2 4K = 2,520 tokens ($0.151), 512 = 747 ($0.045) — R16 quoted 4K at $0.227', () => {
    expect(outUsd('gemini-3.1-flash-image', '4K') - inUsd('gemini-3.1-flash-image')).toBeCloseTo(0.1512, 6);
    expect(outUsd('gemini-3.1-flash-image', '512') - inUsd('gemini-3.1-flash-image')).toBeCloseTo(0.04482, 6);
    expect(outUsd('gemini-3.1-flash-image', '1K') - inUsd('gemini-3.1-flash-image')).toBeCloseTo(0.0672, 6);
  });
  it('Pro 1K = 2K = 1,120, 4K = 2,000 tokens (+ thinking it always does); NB 2.5 = $0.039 per picture', () => {
    const pro = 'gemini-3-pro-image';
    expect(outUsd(pro, '1K')).toBeCloseTo(outUsd(pro, '2K'), 9);
    expect(outUsd(pro, '4K') - outUsd(pro, '1K')).toBeCloseTo((880 * 120) / 1e6, 9);
    expect(outUsd('gemini-2.5-flash-image', '1K') - inUsd('gemini-2.5-flash-image')).toBeCloseTo(0.039 + (1290 * 0) / 1e6, 6);
  });
  it('thinking is priced at the text-output rate; NB2 with nothing sent is priced as before', () => {
    const nb2 = 'gemini-3.1-flash-image';
    expect(outUsd(nb2, '1K', { thinking: 'high' })).toBeGreaterThan(outUsd(nb2, '1K'));
    expect(outUsd('gemini-nano-banana-2.1', '1K')).toBeGreaterThan(outUsd('gemini-nano-banana-2.1', '1K', { thinking: 'minimal' }));
  });
});
