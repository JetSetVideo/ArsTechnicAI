// R17 FIX lane MONEY — M1 a refused option is not a missing model, M2 settings survive a model round trip, M3 R16
// compatibility keys only for versions made before R17, M4 the model menu's price = the price the toolbar charges.
// Repros: ~/.hermes/cache/scratch/r17/breaker/{route,switch,edge}.test.ts (BRK-01..04), after-shots INDEX (menu $0.034
// vs toolbar $0.05). Every fetch is faked and counted (no network, no key). L11: the fixtures include the user's card.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NextApiRequest, NextApiResponse } from 'next';
vi.mock('@/lib/auth/requestAuth', () => ({ withPrincipal: (h: any) => (req: unknown, res: unknown) => h(req, res, { kind: 'local' }) }));
vi.mock('@/lib/usage/ledger', () => ({ recordUsage: vi.fn(async () => undefined) }));
import handler from '@/pages/api/pipeline/generate';
import { optionRefusal } from '@/pages/api/nb3/run';
import { generatePlan, runInputsFromGraph, r16CallOf } from '@/lib/pipeline/generatePlan';
import {
  KEY_V17_META, OptionRefusedError, clearGenerateApprovals, hashKey, itemKey, madeKeysBefore17, pendingRun, runGenerate, withMade,
  type GenerateDeps,
} from '@/lib/pipeline/runners/generate';
import {
  MODEL_OPTIONS, PER_MODEL_PARAM, modelIdOf, modelSwitchPatch, optionRefusalOf, optionRefusalSentence, refusedOptionOf, type GenerateModelId,
} from '@/lib/pipeline/generateModels';
import { modelMenuPrices, quoteRun } from '@/lib/pipeline/runQuote';
import { modelFailureFor } from '@/lib/pipeline/runState';
import type { PipelineEdge, PipelineNode } from '@/types/pipeline';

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


const MODELS: GenerateModelId[] = ['nb3', 'nb21', 'nb2', 'lite', 'pro', 'nb25'];
function planOf(params: Record<string, unknown>, o: FxOpts, extra: Partial<PipelineNode> = {}) {
  const { nodes, edges } = fixtureGraph(params, o);
  const g = { ...nodes.find((n) => n.id === 'g1')!, ...extra };
  return generatePlan(g as never, runInputsFromGraph('g1', nodes, edges), { project: 'P', now: new Date(0) } as never);
}
const keysOf = (params: Record<string, unknown>, o: FxOpts) => { const p = planOf(params, o); return p.items.map((it) => itemKey(p, it)); };

// ── M1 · route ───────────────────────────────────────────────────────────────────────────────────────────────────
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; clearGenerateApprovals(); });
const reply = (status: number, json: unknown) => ({ ok: status < 400, status, json: async () => json }) as Response;
const IMG = { candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: 'iVBORw0KGgo=' } }] } }], usageMetadata: {} };
function route(body: Record<string, unknown>, google: (m: string, b: any) => Response) {
  const calls: { m: string; b: any }[] = [];
  globalThis.fetch = vi.fn(async (input: unknown, init: any) => {
    const url = String(input);
    if (!url.includes(':generateContent')) return reply(200, { models: [] });
    const m = decodeURIComponent(url.split('/models/')[1]!.split(':')[0]);
    const b = JSON.parse(init.body);
    calls.push({ m, b });
    return google(m, b);
  }) as unknown as typeof fetch;
  const req = { method: 'POST', body: { kind: 'image', prompt: 'a cat', apiKey: 'k', ...body }, headers: {}, socket: {} } as unknown as NextApiRequest;
  let status = 0; let payload: any;
  const res = { status: (c: number) => { status = c; return { json: (j: unknown) => { payload = j; } }; } } as unknown as NextApiResponse;
  return Promise.resolve(handler(req, res)).then(() => ({ status, payload, calls }));
}

describe('M1 · a refused option is not a missing model (BRK-01)', () => {
  it('NB2 + image search refused → 400 on NB2, ONE call, no fallback, the sentence names the option and its reset', async () => {
    const r = await route({ model: 'gemini-3.1-flash-image', thinking: 'high', grounding: 'web-image' },
      (m, b) => (/imageSearch/.test(JSON.stringify(b.tools ?? '')) && m !== 'gemini-nano-banana-3' ? reply(400, { error: { message: 'Invalid JSON payload: imageSearch not supported' } }) : reply(200, IMG)));
    expect(r.status).toBe(400);
    expect(r.payload.code).toBe('option-refused');
    expect(r.payload.option).toBe('grounding');
    expect(r.payload.fellBackFrom).toBeUndefined();
    expect(r.calls.map((c) => c.m)).toEqual(['gemini-3.1-flash-image']);
    expect(r.payload.error).toBe('Nano Banana 2 refused the option Search Google “Search the web and Google Images” — set Search Google back to “Off” and run again; nothing was made or paid.');
  });
  it('safety OFF refused by the model → 400 after 1 call (was 502 model-unavailable after 6 calls on 3 models)', async () => {
    const r = await route({ model: 'gemini-3.1-flash-image', grounding: 'web', safety: 'off' },
      (_m, b) => (b.safetySettings ? reply(400, { error: { message: 'Invalid value at safety_settings[0].threshold (OFF)' } }) : reply(200, IMG)));
    expect([r.status, r.payload.code, r.payload.option, r.calls.length]).toEqual([400, 'option-refused', 'safety', 1]);
    expect(r.payload.error).toContain('Safety filter “Off (Google’s fixed filters stay)”');
    expect(r.payload.tried).toBeUndefined();
  });
  it('a generic 400 when R17 options were sent = the request refused (no fallback), listing what was sent', async () => {
    const r = await route({ model: 'gemini-3.1-flash-image', thinking: 'high' }, () => reply(400, { error: { message: 'Request contains an invalid argument.' } }));
    expect(r.status).toBe(400);
    expect(new Set(r.calls.map((c) => c.m))).toEqual(new Set(['gemini-3.1-flash-image']));
    expect(r.payload.error).toBe('Nano Banana 2 refused the settings Thinking “Think hard (slowest)” — set it back to the default and run again; nothing was made or paid.');
  });
  it('controls: a missing model still falls back — and the fallback gets only the options IT takes', async () => {
    const r = await route({ model: 'gemini-nano-banana-2.1', thinking: 'medium', grounding: 'web-image', aspectRatio: '1:8' },
      (m) => (m === 'gemini-nano-banana-2.1' ? reply(404, { error: { message: `models/${m} is not found` } }) : reply(200, IMG)));
    expect(r.status).toBe(200);
    expect(r.payload.fellBackFrom).toBe('gemini-nano-banana-2.1');
    for (const c of r.calls.slice(1)) {
      const m = Object.values(MODEL_OPTIONS).find((x) => x.apiModel === c.m)!;
      const level = c.b.generationConfig?.thinkingConfig?.thinkingLevel?.toLowerCase();
      if (level) expect(m.thinking).toContain(level);
      if (/imageSearch/.test(JSON.stringify(c.b.tools ?? ''))) expect(m.grounding).toContain('web-image');
      expect(m.ratios).toContain(c.b.generationConfig.imageConfig.aspectRatio);
    }
    // R16 card, no R17 options: a generic 400 everywhere is still \"model unavailable\" (R16 behaviour kept).
    const r16 = await route({ model: 'gemini-3.1-flash-image' }, () => reply(400, { error: { message: 'Request contains an invalid argument.' } }));
    expect([r16.status, r16.payload.code]).toEqual([502, 'model-unavailable']);
  });
  it('a size the model refuses keeps the R16 retry (same model, without imageSize)', async () => {
    const r = await route({ model: 'gemini-3.1-flash-image', imageSize: '2K', aspectRatio: '16:9' },
      (_m, b) => (b.generationConfig.imageConfig?.imageSize ? reply(400, { error: { message: 'image_size is not supported' } }) : reply(200, IMG)));
    expect([r.status, r.calls.length, r.calls[1].m]).toEqual([200, 2, 'gemini-3.1-flash-image']);
  });
  it('NB3 route: a refused option answers option-refused (never \"Model unavailable (Nano Banana 3)\")', () => {
    const op = { kind: 'edit', prompt: 'x', size: '1K', thinking: 'minimal', grounding: 'web-image' } as never;
    expect(optionRefusal(op, 400, 'gemini-nano-banana-3: imageSearch not supported')?.option).toBe('grounding');
    expect(optionRefusal(op, 404, 'models/gemini-nano-banana-3 is not found')).toBeNull();
    expect(optionRefusal({ kind: 'edit', prompt: 'x', thinking: 'minimal' } as never, 400, 'bad')).toBeNull();
  });
  it('classifier: model-missing words never read as an option', () => {
    expect(refusedOptionOf(400, 'models/gemini-x is not found for API version v1beta, or is not supported for generateContent', { thinking: 'high' })).toBeNull();
    expect(refusedOptionOf(404, 'thinking not supported', { thinking: 'high' })).toBeNull();
    expect(refusedOptionOf(400, 'Thinking level MEDIUM is not supported for this model.', { thinking: 'medium' })).toBe('thinking');
  });
});

describe('M1 · runner: the card gets one sentence, no model is marked failed', () => {
  it('option-refused answer stops the batch at item 1, throws the sentence, notes no model failure', async () => {
    const sentence = optionRefusalSentence('nb2', 'grounding', { grounding: 'web-image' });
    let paid = 0;
    const deps: GenerateDeps = {
      fetch: (async (url: string) => {
        if (url === '/api/pipeline/generate') { paid += 1; return reply(400, { error: sentence, code: 'option-refused', option: 'grounding', model: 'gemini-3.1-flash-image' }); }
        return reply(200, {});
      }) as never,
      toDataUrl: async () => 'data:image/png;base64,iVBORw0KGgo=', project: () => ({ name: 'P' }),
    };
    const node = { id: 'gR', type: 'generate', title: 'G', params: { ...R16_DEFAULTS, grounding: 'web-image', variantCount: 3, instruction: 'a cat' }, variants: [], status: 'idle' };
    const ctx: any = { node, inputs: [], apiKey: 'k', addVersion: () => ({}), progress: () => {}, stopped: () => false, warn: () => {} };
    const err = await runGenerate(ctx, deps).catch((e) => e);
    expect(err).toBeInstanceOf(OptionRefusedError);
    expect(err.message).toBe(sentence);
    expect(paid).toBe(1);
    expect(modelFailureFor('gR')).toBeUndefined();
    expect(optionRefusalOf(err.message)).toEqual({ option: 'grounding', sentence });
    expect(optionRefusalOf('Model unavailable (x)')).toBeNull();
  });
});

// ── M2 · per-model memory ────────────────────────────────────────────────────────────────────────────────────────
const NEW_CARD = { ...R16_DEFAULTS, model: 'nb3', format: 'png', imageSize: '1K', thinking: 'medium', grounding: 'off', safety: 'default' };
const EXTRA: [string, Record<string, unknown>, FxOpts][] = [
  ['new card default', NEW_CARD, {}],
  ['new card 8K 1:8 transparent web-image high', { ...NEW_CARD, imageSize: '8K', aspectRatio: '1:8', background: 'transparent', grounding: 'web-image', thinking: 'high' }, { picture: true }],
  ['NB2 512 21:9 web-image high', { ...R16_DEFAULTS, imageSize: '512', aspectRatio: '21:9', grounding: 'web-image', thinking: 'high' }, {}],
  ['NB2 odd 2.39:1', { ...R16_DEFAULTS, aspectRatio: '2.39:1' }, {}],
];
describe('M2 · settings survive a model round trip (BRK-02)', () => {
  it('A → B → A restores the exact options and item keys for every fixture × model (was 33 of 86 changed)', () => {
    let trips = 0;
    for (const [name, p0, o] of [...FIXTURES, ...EDGE_FIXTURES, ...EXTRA]) {
      if (p0.mode === 'text') continue;
      const k0 = keysOf(p0, o);
      const from = (p0.model as GenerateModelId) ?? 'nb2';
      for (const to of MODELS) {
        if (to === from) continue;
        const p1 = { ...p0, ...modelSwitchPatch(p0, to).patch };
        const back = modelSwitchPatch(p1, from);
        expect(back.restored).toBe(true);
        const p2 = { ...p1, ...back.patch };
        for (const f of ['aspectRatio', 'imageSize', 'thinking', 'grounding', 'background', 'safety']) expect([name, to, f, p2[f]]).toEqual([name, to, f, p0[f]]);
        expect(modelIdOf(p2)).toBe(modelIdOf(p0));  // an unset model comes back as its meaning ('nb2'), same keys
        expect([name, to, keysOf(p2, o)]).toEqual([name, to, k0]);
        trips += 1;
      }
    }
    expect(trips).toBe(85);
  });
  it('the memory is out of every key, and B keeps its own choices on the next visit', () => {
    const p1 = { ...NEW_CARD, ...modelSwitchPatch(NEW_CARD, 'nb2').patch };
    expect(p1.thinking).toBe('minimal');
    expect(keysOf({ ...p1, [PER_MODEL_PARAM]: { junk: 1 } }, {})).toEqual(keysOf(p1, {}));
    const p1b = { ...p1, imageSize: '512', thinking: 'high' };  // the user's own NB2 choices
    const p2 = { ...p1b, ...modelSwitchPatch(p1b, 'nb3').patch };
    expect([p2.imageSize, p2.thinking]).toEqual(['1K', 'medium']);
    const p3 = { ...p2, ...modelSwitchPatch(p2, 'nb2').patch };
    expect([p3.imageSize, p3.thinking]).toEqual(['512', 'high']);
  });
  it('a value that comes back is announced; a first visit announces the snap', () => {
    const p0 = { ...NEW_CARD, imageSize: '8K' };
    const first = modelSwitchPatch(p0, 'nb2');
    expect(first.notices).toEqual(['Size 8K → 4K — Nano Banana 2 has no 8K', 'Thinking “Think more” → “Quick (no extra thinking)” — Nano Banana 2 has no such level']);
    const back = modelSwitchPatch({ ...p0, ...first.patch }, 'nb3');
    expect(back.notices).toEqual(['Size back to 8K (Nano Banana 3\'s own setting on this card)', 'Thinking back to “Think more” (Nano Banana 3\'s own setting on this card)']);
  });
  it('restoring an unset field keeps the batch key (undefined = absent)', () => {
    const p0 = { ...R16_DEFAULTS } as Record<string, unknown>;
    delete p0.imageSize;
    const p1 = { ...p0, ...modelSwitchPatch(p0, 'nb3').patch, imageSize: '4K' };
    const p2: Record<string, unknown> = { ...p1, ...modelSwitchPatch(p1, 'nb2').patch };
    expect('imageSize' in p2 && p2.imageSize === undefined).toBe(true);
    const a = planOf(p0, {}); const b = planOf(p2, {});
    expect(pendingRun({ id: 'g1', params: p2 }, b, 'all').batchKey).toBe(pendingRun({ id: 'g1', params: { ...p0, [PER_MODEL_PARAM]: p2[PER_MODEL_PARAM] } }, a, 'all').batchKey);
  });
});

// ── M3 · compatibility keys only for what R16 made ──────────────────────────────────────────────────────────────
const verOf = (key: string, v17: boolean) => ({ id: 'v1', label: 'v1', createdAt: 1, image: '/generated/x.png', meta: { itemKey: key, batchKey: 'b', batchRun: 'r', doneItems: [key], ...(v17 ? { [KEY_V17_META]: true } : {}) } });
describe('M3 · R16 compatibility keys only for versions made before R17 (BRK-03/04)', () => {
  const base = { ...R16_DEFAULTS, format: 'png', grounding: 'off', safety: 'default' };
  for (const [what, change] of [['thinking high', { thinking: 'high' }], ['512', { imageSize: '512' }], ['1:8 strip', { aspectRatio: '1:8' }]] as const) {
    it(`an R17 NB2 card made at defaults, then ${what}: a NEW item (was \"Nothing to make\")`, () => {
      const p0 = planOf(base, {}); const k0 = itemKey(p0, p0.items[0]);
      const plan = planOf({ ...base, ...change }, {});
      expect(itemKey(plan, plan.items[0])).not.toBe(k0);
      const r17 = pendingRun({ id: 'g1', params: base, variants: [verOf(k0, true)] as never }, plan, 'all');
      expect([r17.upToDate, r17.items.length, r17.again]).toEqual([false, 1, 0]);
      // The same change on a version made BEFORE R17 (no marker): the R16 key still counts — 0 calls (L11).
      const r16 = pendingRun({ id: 'g1', params: base, variants: [verOf(k0, false)] as never }, plan, 'all');
      if (JSON.stringify(r16CallOf(plan.call)) === JSON.stringify(p0.call)) expect(r16.upToDate).toBe(true);
      else expect(r16.upToDate).toBe(false);  // 1:8 → R16 sent 9:16, not the card's source shape: a different call
    });
  }
  it('BRK-04: an R16-made edge card whose picture is gone asks first (again = 1, was 0 → paid without a confirm)', () => {
    for (const [name, p, o] of EDGE_FIXTURES) {
      const plan = planOf(p, o);
      const it0 = plan.items[0];
      const old = hashKey(JSON.stringify([it0.setLabel ?? '', it0.vars, it0.copy, it0.prompt, it0.pictures.map((q) => `${q.nodeId}:${q.variantId}:${q.role}`), r16CallOf(plan.call)]));
      const gone = pendingRun({ id: 'g1', params: { ...p, __made: { of: 'g1', keys: [old] } }, variants: [] }, plan, 'all', 0);
      expect([name, gone.again]).toEqual([name, 1]);
      const onCard = pendingRun({ id: 'g1', params: { ...p, __made: { of: 'g1', keys: [old] } }, variants: [verOf(old, false)] as never }, plan, 'all', 0);
      expect([name, onCard.upToDate]).toEqual([name, true]);
    }
  });
  it('the older key families (pre-R16 file-name keys, d807c11 run-number keys) stay recognised on any version (H6)', () => {
    const plan = planOf(R16_DEFAULTS, {});
    const it0 = plan.items[0];
    const pics = it0.pictures.map((q) => `${q.nodeId}:${q.variantId}:${q.role}`);
    const legacy = hashKey(JSON.stringify([it0.n, it0.setLabel ?? '', it0.vars, it0.copy, it0.prompt, pics, it0.seed ?? null, it0.stem, it0.ext, plan.call]));
    const v1 = hashKey(JSON.stringify([it0.n, it0.setLabel ?? '', it0.vars, it0.copy, it0.prompt, pics, plan.call]));
    for (const k of [legacy, v1]) {
      for (const marked of [false, true]) expect(pendingRun({ id: 'g1', params: R16_DEFAULTS, variants: [verOf(k, marked)] as never }, plan, 'all').upToDate).toBe(true);
      expect(pendingRun({ id: 'g1', params: withMade({ id: 'g1', params: R16_DEFAULTS }, [k]), variants: [] }, plan, 'all').again).toBe(1);
    }
  });
  it('the ledger marks where R17 keys start; an R17 key never matches as an R16 key', () => {
    const node = { id: 'g1', params: { __made: { of: 'g1', keys: ['r16a', 'r16b'] } } as Record<string, unknown> };
    const p1 = withMade(node, ['k17']);
    expect(p1.__made).toEqual({ of: 'g1', keys: ['r16a', 'r16b', 'k17'], r17: 'k17' });
    expect(madeKeysBefore17({ id: 'g1', params: p1 })).toEqual(['r16a', 'r16b']);
    const p2 = withMade({ id: 'g1', params: p1 }, ['k18']);
    expect((p2.__made as any).r17).toBe('k17');
    expect(madeKeysBefore17({ id: 'g1', params: withMade({ id: 'new', params: {} }, ['a']) })).toEqual([]);
    // An R17 default key in the ledger, picture deleted, then thinking high: a new picture (no \"made before\" confirm).
    const base = { ...R16_DEFAULTS };
    const p0 = planOf(base, {}); const k0 = itemKey(p0, p0.items[0]);
    const high = planOf({ ...base, thinking: 'high' }, {});
    const led = withMade({ id: 'g1', params: base }, [k0]);
    expect(pendingRun({ id: 'g1', params: led, variants: [] }, high, 'all').again).toBe(0);
    expect(pendingRun({ id: 'g1', params: led, variants: [] }, p0, 'all').again).toBe(1);
  });
  it('L11: every fixture (incl. the user\'s card) keeps its item keys and stays done on its own R16 version', () => {
    for (const [name, p, o] of FIXTURES) {
      const plan = planOf(p, o);
      const keys = plan.items.map((it) => itemKey(plan, it));
      const variants = keys.map((k, i) => ({ ...verOf(k, false), id: `v${i}` }));
      expect([name, pendingRun({ id: 'g1', params: p, variants } as never, plan, 'all').upToDate]).toEqual([name, true]);
    }
  });
});

// ── M4 · menu price = toolbar price ─────────────────────────────────────────────────────────────────────────────
describe('M4 · the model menu price is the price charged (menu $0.034 vs toolbar $0.05)', () => {
  it('for 1 picture, at every model × size × the card\'s settings: menu row = toolbar quote once on that model', () => {
    let checked = 0;
    for (const [, base, o] of [['user card', USER_PARAMS, { picture: true, character: true }], ['new card', NEW_CARD, {}], ['thinking high + web', { ...NEW_CARD, thinking: 'high', grounding: 'web' }, {}]] as [string, Record<string, unknown>, FxOpts][]) {
      for (const to of MODELS) {
        for (const size of MODEL_OPTIONS[to].sizes) {
          const sw = modelSwitchPatch(base, to);
          const params = { ...base, ...sw.patch, imageSize: size, variantCount: 1 };
          const { nodes, edges } = fixtureGraph(params, o);
          const g = nodes.find((n) => n.id === 'g1')!;
          const menu = modelMenuPrices(g, nodes, edges, { project: 'P' });
          const q = quoteRun(nodes, edges, { only: ['g1'], project: 'P', hasKey: true } as never);
          expect([to, size, menu[MODEL_OPTIONS[to].apiModel]]).toEqual([to, size, q.nodes.g1.usd]);
          checked += 1;
        }
      }
    }
    expect(checked).toBe(3 * 16);  // nb3 4 + nb21 3 + nb2 4 + lite 1 + pro 3 + nb25 1 sizes
  });
  it('another model\'s row = what the toolbar asks right after switching to it (NB3 medium ≠ the bare 1K price)', () => {
    const { nodes, edges } = fixtureGraph(NEW_CARD, {});
    const g = nodes.find((n) => n.id === 'g1')!;
    const menu = modelMenuPrices(g, nodes, edges, { project: 'P' });
    for (const to of MODELS) {
      const params = { ...NEW_CARD, ...modelSwitchPatch(NEW_CARD, to).patch };
      const after = fixtureGraph(params, {});
      const q = quoteRun(after.nodes, after.edges, { only: ['g1'], project: 'P', hasKey: true } as never);
      expect([to, menu[MODEL_OPTIONS[to].apiModel]]).toEqual([to, q.nodes.g1.usd]);
    }
    expect(menu['gemini-nano-banana-3']).toBeGreaterThan(0.0336 + 0.001);  // medium thinking is billed
  });
});
