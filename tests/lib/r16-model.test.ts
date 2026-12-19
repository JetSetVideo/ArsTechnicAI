// R16 lane MODEL — GN-2 (model follows the key), GN-9 (every real option), H1 (NB3 from words), H5 (no Seed).
// Every Google call is FAKED (injected fetch); no key is printed.
import { beforeEach, describe, expect, it } from 'vitest';
import { PIPELINE_NODE_DEFS, defaultParams } from '@/lib/pipeline/catalog';
import { MODEL_OPTIONS, backgroundFor, ratioFor, sizeFor, thinkingFor } from '@/lib/pipeline/generateModels';
import { generatePlan, runUsd, GENERATE_MODELS } from '@/lib/pipeline/generatePlan';
import { GEMINI_ALL_ASPECT_RATIOS } from '@/lib/pipeline/bananaModels';
import { NB3_ASPECT_RATIOS, buildInteraction, validateOp } from '@/lib/nb3/ops';
import { estimateUsd } from '@/lib/nb3/estimate';
import { apiErrorFrom, modelFailureOf, ModelUnavailableError } from '@/lib/pipeline/modelError';
import {
  clearKeyModels, clearServerModelCache, defaultImageModel, idsFromListModels, keyModelsFor, listServedModels,
  newGenerateModel, noteModelOutcome, probeKeyModels, servedImageModels, setActiveKey, type FetchLike,
} from '@/lib/ai/keyModels';
import { modelsHandler } from '@/pages/api/providers/google/models';
import type { RunInput } from '@/lib/pipeline/runners';
import type { NodeVariant, PipelineEdge, PipelineNode } from '@/types/pipeline';

const KEY = 'test-key-not-real-123';
const PNG = 'data:image/png;base64,iVBORw0KGgo=';
let seq = 0;
const variant = (p: Partial<NodeVariant> = {}): NodeVariant => ({ id: `v${++seq}`, label: `v${seq}`, createdAt: 1, ...p });
const mk = (type: string, id: string, p: Partial<PipelineNode> = {}): PipelineNode => ({
  id, type, title: id, params: {}, variants: [], status: 'idle', ...p,
} as PipelineNode);
const gen = (params: Record<string, unknown> = {}) => mk('generate', 'gen1', { title: 'Car', params });
const wire = (from: PipelineNode, fromPort: string, toPort: string): RunInput => {
  const edge = { id: `e${++seq}`, from: from.id, fromPort, to: 'gen1', toPort, type: 'image' } as PipelineEdge;
  return { edge, port: toPort, type: 'image', source: from, variant: from.variants[0], variants: from.variants.slice(0, 1) } as RunInput;
};
const promptOf = (text: string) => mk('prompt', 'p1', { variants: [variant({ text })], params: { text } });
const picture = (id = 'imp1') => mk('import', id, { title: 'Renault', variants: [variant({ image: PNG, meta: { name: 'renault.png' } })] });

/** ListModels fake: records every request (url + headers) and answers pages. */
function fakeGoogle(pages: unknown[][], status = 200) {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const f: FetchLike = async (url, init) => {
    calls.push({ url, headers: init?.headers ?? {} });
    const i = calls.length - 1;
    const models = (pages[i] ?? []).map((name) => ({ name: `models/${name}`, supportedGenerationMethods: ['generateContent'] }));
    return { ok: status < 400, status, json: async () => (status < 400 ? { models, ...(i < pages.length - 1 ? { nextPageToken: `t${i}` } : {}) } : { error: { message: 'API key not valid' } }) };
  };
  return { f, calls };
}

describe('MODEL_OPTIONS (GN-9 / H5)', () => {
  it('lists exactly what each route takes and never a seed', () => {
    // R17 OPTIONS (GX-9/L6): NB2 takes the 4 strips and 512, and thinks minimal/high [IG] — R16 pinned the old, undocumented subset.
    expect([...MODEL_OPTIONS.nb2.ratios].sort()).toEqual([...GEMINI_ALL_ASPECT_RATIOS].sort());
    expect([...MODEL_OPTIONS.nb3.ratios].sort()).toEqual([...NB3_ASPECT_RATIOS].sort());
    expect(MODEL_OPTIONS.nb2.sizes).toEqual(['512', '1K', '2K', '4K']);
    expect(MODEL_OPTIONS.nb3.sizes).toEqual(['1K', '2K', '4K', '8K']);
    expect(MODEL_OPTIONS.nb3.thinking).toEqual(['minimal', 'medium', 'high']);
    expect(MODEL_OPTIONS.nb3.background).toEqual(['auto', 'transparent', 'opaque']);
    expect(MODEL_OPTIONS.nb2.thinking).toEqual(['minimal', 'high']);
    expect(MODEL_OPTIONS.pro.thinking).toBeUndefined();
    for (const m of Object.values(MODEL_OPTIONS)) {
      expect(m.seed).toBe(false);
      expect(m.makesFromWords).toBe(true);
      expect(m.apiModel).toBe(GENERATE_MODELS[m.id].apiModel);
    }
  });
  it('the Generate card has no Seed fields; it has every NB3 option', () => {
    const def = PIPELINE_NODE_DEFS.generate;
    const ids = def.params.map((p) => p.id);
    expect(ids).not.toContain('seed');
    expect(ids).not.toContain('seedLock');
    expect(ids).toEqual(expect.arrayContaining(['thinking', 'background']));
    const opts = (id: string) => def.params.find((p) => p.id === id)!.options!.map((o) => o.value);
    expect(opts('aspectRatio')).toEqual(expect.arrayContaining(['source', '1:4', '4:1', '1:8', '8:1', '16:9']));
    // R17 OPTIONS (GX-9/L6): 512 (NB2) joins; thinking shows for every model with a level.
    expect(opts('imageSize')).toEqual(['512', '1K', '2K', '4K', '8K']);
    expect(def.params.find((p) => p.id === 'thinking')!.visibleWhen).toEqual({ param: 'model', in: ['nb3', 'nb21', 'nb2', 'lite'] });
    const labels = def.params.find((p) => p.id === 'model')!.options!.map((o) => o.label).join(' | ');
    expect(labels).not.toMatch(/needs a picture/);
    expect(defaultParams(def).model).toBe('nb3'); // R17 OPTIONS (GX-9/L6) L6: new cards = NB3
  });
  it('normalises a stored value to what the model takes', () => {
    expect(sizeFor('nb2', '8K')).toEqual({ size: '4K', changed: true });
    expect(sizeFor('nb3', '8K')).toEqual({ size: '8K', changed: false });
    expect(sizeFor('nb2', undefined)).toEqual({ size: '1K', changed: false });
    expect(ratioFor('nb3', '1:8')).toEqual({ ratio: '1:8', changed: false });
    // R17 OPTIONS (GX-9/L6): NB2 takes 1:8 [IG]; Pro (10 shapes) moves it.
    expect(ratioFor('nb2', '1:8')).toEqual({ ratio: '1:8', changed: false });
    expect(ratioFor('pro', '1:8')).toMatchObject({ changed: true });
    expect(ratioFor('pro', '1:8').ratio).toBe('9:16');
    expect(ratioFor('nb2', 'source')).toEqual({ changed: false });
    expect(thinkingFor('nb2', 'high')).toBe('high');
    expect(thinkingFor('pro', 'high')).toBeUndefined();
    expect(thinkingFor('nb3', 'bogus')).toBe('minimal');
    expect(backgroundFor('nb3', 'transparent')).toBe('transparent');
  });
});

describe('generatePlan — H1 NB3 from words, any picture role', () => {
  it('NB3 + prompt only runs as a picture from words (no edit base)', () => {
    const plan = generatePlan(gen({ model: 'nb3' }), [wire(promptOf('A Renault 1910 in Paris'), 'text', 'prompt')]);
    expect(plan.ok).toBe(true);
    expect(plan.blockers).toEqual([]);
    expect(plan.call).toMatchObject({ route: 'nb3', kind: 'edit', model: 'gemini-nano-banana-3' });
    expect(plan.items[0]).toMatchObject({ editsBase: false, pictures: [] });
    expect(plan.items[0].seed).toBeUndefined();
  });
  it('NB3 + picture on Sketch (the user scene) runs: the sketch is a labelled extra, never the edit base', () => {
    const plan = generatePlan(gen({ model: 'nb3', aspectRatio: 'source', seed: 42, seedLock: true }), [
      wire(promptOf('A Renault 1910 in Paris'), 'text', 'prompt'), wire(picture(), 'out', 'sketch'),
    ]);
    expect(plan.ok).toBe(true);
    expect(plan.items[0].editsBase).toBe(false);
    expect(plan.items[0].pictures.map((p) => p.role)).toEqual(['sketch']);
    expect(plan.items[0].prompt).toMatch(/composition sketch/);
    expect(plan.items[0].seed).toBeUndefined();
  });
  it('NB3 + picture on Pictures (Subject) edits it', () => {
    const plan = generatePlan(gen({ model: 'nb3' }), [wire(promptOf('repaint it red'), 'text', 'prompt'), wire(picture(), 'out', 'pictures')]);
    expect(plan.ok).toBe(true);
    expect(plan.items[0].editsBase).toBe(true);
    expect(plan.items[0].pictures[0].role).toBe('subject');
  });
  it('NB3 options reach the call only when not the default (old item keys stay)', () => {
    const p = promptOf('x');
    const base = generatePlan(gen({ model: 'nb3' }), [wire(p, 'text', 'prompt')]);
    expect(base.call).not.toHaveProperty('thinking');
    expect(base.call).not.toHaveProperty('background');
    const rich = generatePlan(gen({ model: 'nb3', thinking: 'high', background: 'transparent', imageSize: '8K', aspectRatio: '1:8' }), [wire(p, 'text', 'prompt')]);
    expect(rich.call).toMatchObject({ thinking: 'high', background: 'transparent', imageSize: '8K', aspectRatio: '1:8' });
    expect(rich.usdPerRun).toBeGreaterThan(base.usdPerRun);
    const nb2 = generatePlan(gen({ model: 'nb2', thinking: 'high', imageSize: '8K', aspectRatio: '1:8' }), [wire(p, 'text', 'prompt')]);
    // R17 OPTIONS (GX-9/L6): NB2 now sends its documented thinking level and the 1:8 strip; 8K stays NB3-only.
    expect(nb2.call).toMatchObject({ thinking: 'high', imageSize: '4K', aspectRatio: '1:8' });
    expect(nb2.warnings.join(' ')).toMatch(/no 8K size — 4K is sent/);
    const pro = generatePlan(gen({ model: 'pro', aspectRatio: '1:8' }), [wire(p, 'text', 'prompt')]);
    expect(pro.call).toMatchObject({ aspectRatio: '9:16' });
    expect(pro.warnings.join(' ')).toMatch(/no 1:8 shape — the closest, 9:16, is sent/);
  });
  it('from words is priced without a source picture', () => {
    const call = { route: 'nb3', kind: 'edit', model: '', imageSize: '1K', masked: false } as const;
    expect(runUsd(call, 200, 0, false)).toBeLessThan(runUsd(call, 200, 1, true));
    expect(estimateUsd('edit', '1K', 1, 'minimal', false, 0)).toBeLessThan(estimateUsd('edit', '1K', 1, 'minimal', false));
  });
  it('blockerShort (CONTRACT): one short fix for the toolbar + card; none when ready', () => {
    const bare = generatePlan(gen(), []);
    expect(bare.ok).toBe(false);
    expect(bare.blockerShort).toBe('Wire a prompt or a picture');
    expect(bare.blockerShorts).toHaveLength(bare.blockers.length);
    expect(generatePlan(gen(), [], { hasKey: false }).blockerShorts).toContain('Add your Google key in Settings');
    expect(generatePlan(gen(), [wire(promptOf('x'), 'text', 'prompt')]).blockerShort).toBeUndefined();
    const empty = generatePlan(gen(), [wire(mk('import', 'e1', { title: 'Shots' }), 'out', 'pictures')]);
    expect(empty.blockerShort).toBe('Give “Shots” (Pictures is empty)');
  });
  it('folder label says Project folder (H9 → R17 FIX M7)', () => {
    expect(generatePlan(gen(), [wire(promptOf('x'), 'text', 'prompt')], { project: 'Paris' }).folderLabel).toBe('Project folder');
  });
});

describe('lib/nb3/ops — edit from words', () => {
  it('validates and builds a text(+refs) interaction with no source picture', () => {
    const img = { mime: 'image/png', data: 'iVBORw0KGgo=' };
    expect(validateOp({ kind: 'edit', prompt: 'a car', refs: [{ ...img, label: 'sketch' }] }).ok).toBe(true);
    const body = buildInteraction({ kind: 'edit', prompt: 'a car', size: '8K', aspectRatio: '1:8', thinking: 'high', background: 'transparent', refs: [{ ...img, label: 'sketch' }] }) as any;
    expect(body.input.filter((x: any) => x.type === 'image')).toHaveLength(1);
    const text = body.input.find((x: any) => x.type === 'text').text as string;
    expect(text).not.toMatch(/source picture to edit/);
    expect(text).toMatch(/Image 1 \(sketch\)/);
    expect(body.response_format).toMatchObject({ image_size: '8K', aspect_ratio: '1:8', background: 'transparent' });
    expect(body.generation_config.thinking_level).toBe('high');
  });
});

describe('keyModels (H2 — default follows the key)', () => {
  beforeEach(() => { clearKeyModels(); clearServerModelCache(); });

  it('defaultImageModel: cheapest served picture model; unknown → today’s default', () => {
    // R17 OPTIONS (GX-9/L6) L6: unknown key → NB3 (Google's recommendation); a key that serves only NB2 still gets NB2.
    expect(defaultImageModel(null)).toBe('nb3');
    expect(defaultImageModel([])).toBe('nb3');
    expect(defaultImageModel(['gemini-3.1-flash-image'])).toBe('nb2');
    expect(defaultImageModel(['gemini-nano-banana-3'])).toBe('nb3');
    // Both listed: Nano Banana 3 is cheaper per 1K picture (pricing.ts list prices).
    expect(servedImageModels(['models/gemini-3.1-flash-image', 'gemini-nano-banana-3'])).toEqual(['nb3', 'nb2']);
    expect(defaultImageModel(['gemini-3.1-flash-image', 'gemini-nano-banana-3'], { failed: ['gemini-nano-banana-3'] })).toBe('nb2');
    expect(defaultImageModel(null, { worked: ['gemini-nano-banana-3'] })).toBe('nb3');
  });
  it('idsFromListModels keeps generation-capable ids only', () => {
    const r = idsFromListModels({ models: [
      { name: 'models/gemini-nano-banana-3', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/text-embedding-9', supportedGenerationMethods: ['embedContent'] },
    ], nextPageToken: 'n' });
    expect(r).toEqual({ ids: ['gemini-nano-banana-3'], next: 'n' });
  });
  it('listServedModels: key only in the header, pages followed, cached per key', async () => {
    const g = fakeGoogle([['gemini-3.1-flash-image'], ['gemini-nano-banana-3']]);
    const r = await listServedModels(KEY, g.f, 1000);
    expect(r).toEqual({ ids: ['gemini-3.1-flash-image', 'gemini-nano-banana-3'], cached: false });
    expect(g.calls).toHaveLength(2);
    for (const c of g.calls) {
      expect(c.url).not.toContain(KEY);
      expect(c.headers['x-goog-api-key']).toBe(KEY);
      expect(c.url).toMatch(/^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\?pageSize=100/);
    }
    expect((await listServedModels(KEY, g.f, 2000)).cached).toBe(true);
    expect(g.calls).toHaveLength(2);
  });
  it('route: no key → 400; refusal → 403 without the key; ok → ids + default', async () => {
    const res = () => {
      const r: any = { code: 0, body: undefined, headers: {} as Record<string, string> };
      r.setHeader = (k: string, v: string) => { r.headers[k] = v; };
      r.status = (c: number) => { r.code = c; return r; };
      r.json = (b: unknown) => { r.body = b; return r; };
      return r;
    };
    const r1 = res();
    await modelsHandler({ method: 'GET', headers: {} } as never, r1, fakeGoogle([]).f);
    expect(r1.code).toBe(400);
    const r2 = res();
    await modelsHandler({ method: 'GET', headers: { 'x-goog-api-key': KEY } } as never, r2, fakeGoogle([[]], 403).f);
    expect(r2.code).toBe(403);
    expect(JSON.stringify(r2.body)).not.toContain(KEY);
    clearServerModelCache();
    const r3 = res();
    await modelsHandler({ method: 'GET', headers: { 'x-goog-api-key': KEY } } as never, r3, fakeGoogle([['gemini-nano-banana-3', 'gemini-3.1-flash-image']]).f);
    expect(r3.code).toBe(200);
    expect(r3.body).toMatchObject({ image: ['nb3', 'nb2'], defaultModel: 'nb3' });
    expect(r3.headers['Cache-Control']).toBe('no-store');
    const r4 = res();
    await modelsHandler({ method: 'POST', headers: {} } as never, r4, fakeGoogle([]).f);
    expect(r4.code).toBe(405);
  });
  it('client probe: one call per key, header only; successes and failures remembered', async () => {
    const calls: { url: string; headers?: Record<string, string> }[] = [];
    const f: FetchLike = async (url, init) => { calls.push({ url, headers: init?.headers }); return { ok: true, status: 200, json: async () => ({ models: ['gemini-3.1-flash-image'] }) }; };
    // R17 OPTIONS (GX-9/L6) L6: nothing known about the key → NB3.
    expect(keyModelsFor(undefined)).toMatchObject({ status: 'no-key', defaultModel: 'nb3', fromKey: false });
    expect(keyModelsFor(KEY)).toMatchObject({ status: 'unknown', defaultModel: 'nb3', fromKey: false });
    await Promise.all([probeKeyModels(KEY, f), probeKeyModels(KEY, f)]);
    await probeKeyModels(KEY, f);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('/api/providers/google/models');
    expect(calls[0].url).not.toContain(KEY);
    expect(calls[0].headers?.['x-goog-api-key']).toBe(KEY);
    expect(keyModelsFor(KEY)).toMatchObject({ status: 'ready', defaultModel: 'nb2', fromKey: true });
    noteModelOutcome(KEY, 'gemini-nano-banana-3', true);
    expect(keyModelsFor(KEY)).toMatchObject({ defaultModel: 'nb3', worked: ['gemini-nano-banana-3'] });
    expect(newGenerateModel()).toBe('nb3'); // no active key yet → fallback (R17 L6: NB3)
    setActiveKey(KEY);
    expect(newGenerateModel()).toBe('nb3');
    noteModelOutcome(KEY, 'gemini-nano-banana-3', false);
    expect(keyModelsFor(KEY)).toMatchObject({ defaultModel: 'nb2', failed: ['gemini-nano-banana-3'], worked: [] });
    expect(newGenerateModel()).toBe('nb2');
  });
  it('client probe failure → error status, fallback default', async () => {
    const f: FetchLike = async () => ({ ok: false, status: 401, json: async () => ({ error: 'Google refused this key (check it in Settings → AI Provider).' }) });
    await probeKeyModels(KEY, f);
    expect(keyModelsFor(KEY)).toMatchObject({ status: 'error', defaultModel: 'nb3', fromKey: false }); // R17 L6 fallback
    expect(keyModelsFor(KEY).error).not.toContain(KEY);
  });
});

describe('modelError — STR-07 any "not found" is a model failure when the model is known', () => {
  it('unstructured 404 / not found → ModelUnavailableError tried [model]', () => {
    const e = apiErrorFrom('/api/nb3/run', 404, { error: 'gemini-nano-banana-3: models/gemini-nano-banana-3 is not found for API version v1beta' }, 'gemini-nano-banana-3');
    expect(e).toBeInstanceOf(ModelUnavailableError);
    expect(modelFailureOf(e)!.tried).toEqual(['gemini-nano-banana-3']);
    const e2 = apiErrorFrom('/api/pipeline/generate', 400, { error: 'model gemini-x is not supported for generateContent' }, 'gemini-x');
    expect(e2).toBeInstanceOf(ModelUnavailableError);
  });
  it('quota / key / other errors and calls without a model stay plain', () => {
    expect(apiErrorFrom('/api/nb3/run', 429, { error: 'quota exceeded' }, 'gemini-nano-banana-3')).not.toBeInstanceOf(ModelUnavailableError);
    expect(apiErrorFrom('/api/nb3/run', 403, { error: 'API key not valid' }, 'gemini-nano-banana-3')).not.toBeInstanceOf(ModelUnavailableError);
    expect(apiErrorFrom('/api/pipeline/save-output', 404, { error: 'File not found' })).not.toBeInstanceOf(ModelUnavailableError);
  });
});
