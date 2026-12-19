// R18 FIX lane MONEY — O1 a folder is priced by its files + the runner never pays past the quote · O2 price what is
// sent, claim "pixel-exact" only when the mask is sent · O3 keys per mode + picture identity = content · O4 a paid
// picture whose save fails is kept in the Library and stops the batch; a Google 5xx stops the batch.
// No network, no spend: every model call is a counting fake; filesystem work runs in a fake HOME under scratch with
// ARS_GENERATED_DIR / ARS_DATA_DIR pointing there (never public/generated, never the user's drafts).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import { usePipelineStore } from '@/stores/pipelineStore';
import { useToastStore } from '@/stores/toastStore';
import {
  COUNTING_FOLDER, isUpToDate, pictureIdentity, quoteRun, RESIZE_TYPE, resizeCallOf, resizeItemPrice, resizeQuote,
} from '@/lib/pipeline/runQuote';
import { runUsd, type PlanCall } from '@/lib/pipeline/generatePlan';
import { clearModelFailure } from '@/lib/pipeline/runState';
import { registerRunner } from '@/lib/pipeline/runners';
import { runResize, type ResizeRunDeps } from '@/lib/pipeline/runners/resize';
import { hashKey } from '@/lib/pipeline/runners/generate';
import { isSaveOnlyParam } from '@/lib/pipeline/runQuote';
import { PIPELINE_NODE_DEFS, defaultParams } from '@/lib/pipeline/catalog';
import { MODEL_OPTIONS } from '@/lib/pipeline/generateModels';
import { extendCall, extendClaim, focusFromRect, modePatch, resizeModel, resizePlan, RESIZE_UNSENT_PARAMS } from '@/lib/expand/plan';
import { forgetFolderCounts, folderCountsVersion, noteFolderCount, requestFolderCount, runExpandOne, subscribeFolderCounts } from '@/lib/expand/client';
import { countSourcePictures, forgetSourceCounts, makeNb3MaskCaller, runExpand, type ExpandResult, type ExtendModelCall } from '@/lib/expand/server';
import type { ModelCaller } from '@/lib/expand/gemini';
import { countHandler } from '@/pages/api/expand/count';
import type { NodeVariant, PipelineEdge, PipelineNode } from '@/types/pipeline';
import { PNG } from './bible-fixtures';

const NB3 = 'gemini-nano-banana-3';
const PRO = 'gemini-3-pro-image';
const S = () => usePipelineStore.getState();
const pic = (id: string, i: number, image = `${PNG}#${id}${i}`): NodeVariant =>
  ({ id: `${id}-p${i}`, label: `p${i}`, createdAt: i, image, meta: { imported: true, name: `p${i}.png`, width: 1000, height: 1000 } } as NodeVariant);
const importNode = (id: string, n: number): PipelineNode => ({
  id, type: 'import', stage: 'visual', title: 'Import', slot: 0, x: 0, y: 0, status: 'idle',
  params: { kind: n > 1 ? 'pictures' : 'picture' }, variants: Array.from({ length: n }, (_, i) => pic(id, i + 1)),
} as PipelineNode);
const resize = (id: string, params: Record<string, unknown>): PipelineNode => ({
  id, type: 'image-expand', stage: 'visual', title: 'Resize', slot: 1, x: 300, y: 0, status: 'idle',
  params: { ...defaultParams(PIPELINE_NODE_DEFS['image-expand']), ...params }, variants: [],
} as PipelineNode);
const wire = (from: string, to: string): PipelineEdge => ({ id: `e-${from}-${to}`, from, fromPort: 'out', to, toPort: 'image', type: 'image-set' } as PipelineEdge);
const EXTEND = { fit: 'extend', ratio: '16:9', model: NB3, outputSize: '2K' };
const rz = () => S().nodes.find((n) => n.id === 'rz')!;
const setParams = (patch: Record<string, unknown>) =>
  usePipelineStore.setState({ nodes: S().nodes.map((n) => (n.id === 'rz' ? { ...n, params: { ...n.params, ...patch } } : n)) });

const REAL_HOME = os.homedir();
const ROOT = path.join(REAL_HOME, '.hermes', 'cache', 'scratch', 'r18', 'fix-money', `vt-${process.pid}-${Date.now().toString(36)}`);
const HOME = path.join(ROOT, 'home');
const LIB = path.join(ROOT, 'generated');
const OUT = path.join(HOME, 'Library', 'CloudStorage', 'OneDrive-Test', 'Out');
const savedEnv = { HOME: process.env.HOME, ARS_DATA_DIR: process.env.ARS_DATA_DIR, ARS_GENERATED_DIR: process.env.ARS_GENERATED_DIR };
let carPath = '';
beforeAll(async () => {
  // Every file this suite writes lands under scratch: fake HOME, data folder and Library (never public/generated).
  process.env.HOME = HOME;
  process.env.ARS_DATA_DIR = path.join(ROOT, 'data');
  process.env.ARS_GENERATED_DIR = LIB;
  for (const d of [OUT, LIB, path.join(ROOT, 'data'), path.join(HOME, 'Pictures', 'trip')]) await fs.mkdir(d, { recursive: true });
  carPath = path.join(HOME, 'Pictures', 'car.png');
  await sharp({ create: { width: 320, height: 180, channels: 3, background: '#c85' } }).png().toFile(carPath);
});
afterAll(async () => {
  for (const [k, v] of Object.entries(savedEnv)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  await fs.chmod(OUT, 0o755).catch(() => {});
  await fs.rm(ROOT, { recursive: true, force: true });
});

// ── counting fakes ────────────────────────────────────────────────────────────────────────────────────────────
let runs: Record<string, unknown>[] = [];
let listed = 6;
async function fakeExpand(body: Record<string, unknown>) {
  runs.push(body);
  const i = runs.length;
  return {
    outputPath: `/scratch/out-${i}.png`, fileName: `out-${i}.png`, folder: '/scratch', canvas: { w: 2048, h: 1152 }, rect: { x: 0, y: 0, w: 1, h: 1 },
    source: { name: 'p', width: 1000, height: 1000 }, frame: { ratio: '16:9', width: 2048, height: 1152 }, imageSize: '2K',
    model: typeof body.model === 'string' ? body.model : undefined, generated: typeof body.model === 'string', url: `/generated/out-${i}.png`, thumb: PNG, bytes: 1, ms: 1,
  };
}
const modelCalls = () => runs.filter((b) => typeof b.model === 'string').length;
const listFake = async () => ({ files: Array.from({ length: listed }, (_, i) => ({ path: `/Users/me/Pictures/trip/f${i}.jpg`, name: `f${i}`, folder: '/Users/me/Pictures/trip', width: 1000, height: 1000, bytes: 1 })), skippedOutputs: 0, errors: [], truncated: false });
function useRunner(extra: Partial<ResizeRunDeps> = {}) {
  registerRunner('image-expand', (ctx) => runResize(ctx, { run: (b) => fakeExpand(b as never) as never, list: listFake as never, ...extra }));
}
const FOLDER = '~/Pictures/trip';
const countOf = (n: PipelineNode) => ({ recursive: n.params.recursive === true, nameTemplate: n.params.nameTemplate });

beforeEach(() => {
  S().clearAll();
  usePipelineStore.setState({ runningNodeIds: [], isRunning: false } as never);
  useToastStore.setState({ toasts: [] } as never);
  runs = []; listed = 6;
  forgetFolderCounts();
  clearModelFailure('rz');
  useRunner();
});

// ── O1 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
describe('O1 a Source folder is priced by its files; the runner never pays past the quote (BRK-01)', () => {
  it('not counted yet: the card is blocked "Counting the folder…" — never priced as 1 picture, Run sends nothing', async () => {
    usePipelineStore.setState({ nodes: [resize('rz', { ...EXTEND, sources: FOLDER })], edges: [] });
    const q = quoteRun(S().nodes, S().edges);
    expect(q.blocked.map((b) => b.blocker)).toEqual([COUNTING_FOLDER]);
    expect([q.usd, q.runs]).toEqual([0, 0]);
    await S().runAll('k', { approvedUsd: q.usd });
    expect(modelCalls()).toBe(0);
  });

  it('counted 6: priced 6 pictures; Run = 6 paid calls = the quote (HEAD: quoted 1, paid 6)', async () => {
    usePipelineStore.setState({ nodes: [resize('rz', { ...EXTEND, sources: FOLDER })], edges: [] });
    noteFolderCount([FOLDER], countOf(rz()), 6);
    const q = quoteRun(S().nodes, S().edges);
    const one = resizeItemPrice(rz().params, undefined, resizeQuote(rz(), S().nodes, S().edges).promptChars).usd;
    expect(q.nodes.rz).toMatchObject({ action: 'run', runs: 6 });
    expect(q.usd).toBeCloseTo(6 * one, 10);
    expect((await S().runAll('k', { approvedUsd: q.usd })).status).toBe('ran');
    expect(modelCalls()).toBe(6);
  });

  it('a folder of 40 is over the $1 limit: Run asks first (needs-confirm), 0 calls without the approval', async () => {
    listed = 40;
    usePipelineStore.setState({ nodes: [resize('rz', { ...EXTEND, sources: FOLDER })], edges: [] });
    noteFolderCount([FOLDER], countOf(rz()), 40);
    const q = quoteRun(S().nodes, S().edges);
    expect(q.runs).toBe(40);
    expect(q.usd).toBeGreaterThan(1);
    expect(q.needsConfirm).toBe(true);
    expect((await S().runAll('k')).status).toBe('needs-confirm');
    expect(modelCalls()).toBe(0);
    expect((await S().runAll('k', { approvedUsd: q.usd })).status).toBe('ran');
    expect(modelCalls()).toBe(40);
  });

  it('the folder grew between the quote and the run: nothing is sent, the next quote has the new count', async () => {
    usePipelineStore.setState({ nodes: [resize('rz', { ...EXTEND, sources: FOLDER })], edges: [] });
    noteFolderCount([FOLDER], countOf(rz()), 6);
    const q = quoteRun(S().nodes, S().edges);
    listed = 9; // 3 pictures dropped in after the quote
    await S().runAll('k', { approvedUsd: q.usd });
    expect(modelCalls()).toBe(0);
    expect(rz().error).toMatch(/now holds 9 pictures, the price was for 6 — nothing was sent/);
    expect(quoteRun(S().nodes, S().edges).nodes.rz.runs).toBe(9);
  });

  it('the runner pays only what the graph it was handed priced: 2 pictures priced, 4 handed over → 2 calls', async () => {
    const imp = importNode('imp', 2);
    const node = resize('rz', EXTEND);
    const more = [pic('imp', 3), pic('imp', 4), ...imp.variants];
    const ctx = {
      node, apiKey: 'k', texts: {}, pictures: [], warn: () => {}, progress: () => {}, stopped: () => false, addVersion: (v: unknown) => v,
      allPictures: more.map((v) => ({ src: v.image, nodeId: 'imp', variantId: v.id, port: 'image', title: v.label })),
      graph: { nodes: [imp, node], edges: [wire('imp', 'rz')] },
    };
    await runResize(ctx as never, { run: (b) => fakeExpand(b as never) as never, list: listFake as never });
    expect(resizeQuote(node, [imp, node], [wire('imp', 'rz')]).send).toHaveLength(2);
    expect(modelCalls()).toBe(2);
  });

  it('client: a counted folder notifies the toolbar (subscribe) and the count is deduped per Source box', async () => {
    let bumps = 0;
    const off = subscribeFolderCounts(() => { bumps += 1; });
    const v0 = folderCountsVersion();
    let fetches = 0;
    const fakeFetch = (async () => { fetches += 1; return new Response(JSON.stringify({ count: 12, truncated: false }), { status: 200 }); }) as typeof fetch;
    const [a, b] = await Promise.all([requestFolderCount([FOLDER], {}, fakeFetch), requestFolderCount([FOLDER], {}, fakeFetch)]);
    off();
    expect(fetches).toBe(1);
    expect(a?.count).toBe(12);
    expect(b?.count).toBe(12);
    expect(bumps).toBe(1);
    expect(folderCountsVersion()).toBeGreaterThan(v0);
  });
});

// ── O2 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
describe('O2 the price is the call the server sends; "pixel-exact" only with the mask (BRK-02)', () => {
  const sizes = ['1K', '2K', '4K'] as const;
  const models = Object.values(MODEL_OPTIONS).map((m) => m.apiModel);
  let src = '';
  beforeAll(async () => {
    src = `data:image/png;base64,${(await sharp({ create: { width: 1000, height: 1000, channels: 3, background: '#357' } }).png().toBuffer()).toString('base64')}`;
  });

  /** The call as the server made it, priced independently of runQuote (route from what was sent). */
  function pricedFromSent(call: ExtendModelCall, promptChars: number): number {
    const nb3 = call.model === NB3;
    const sent: PlanCall = call.mask
      ? { route: 'nb3', kind: 'edit', model: NB3, imageSize: '2K', masked: true, thinking: 'medium' }
      : nb3 ? { route: 'nb3', kind: 'edit', model: NB3, imageSize: call.imageSize, masked: false, thinking: 'medium' }
        : { route: 'generate', kind: 'image-edit', model: call.model!, imageSize: call.imageSize, masked: false };
    return runUsd(sent, promptChars, 1);
  }

  for (const model of models) {
    for (const size of sizes) {
      it(`${model} · ${size}: quoted usd = the priced request the server made (size, mask)`, async () => {
        const params = { ...defaultParams(PIPELINE_NODE_DEFS['image-expand']), fit: 'extend', ratio: '16:9', model, outputSize: size, saveTo: 'library' };
        const calls: ExtendModelCall[] = [];
        const callModel: ModelCaller = async (c) => {
          calls.push(c as ExtendModelCall);
          const m = (c as ExtendModelCall).mask ? await sharp((c as ExtendModelCall).image.data).metadata() : { width: 512, height: 288 };
          return { image: await sharp({ create: { width: m.width!, height: m.height!, channels: 3, background: '#a63' } }).png().toBuffer(), mime: 'image/png', model: c.model ?? model };
        };
        const r = await runExpand({ ...params, source: { dataUrl: src, name: 'p.png' }, dryRun: false } as never, { callModel, apiKey: 'k' }) as ExpandResult;
        expect(calls).toHaveLength(1);
        const quoted = resizeItemPrice(params, { w: 1000, h: 1000 }, 1200);
        const masked = !!calls[0].mask;
        expect(masked).toBe(model === NB3 && size !== '4K');
        expect(!!r.masked).toBe(masked);
        expect(calls[0].imageSize).toBe(masked ? '2K' : resizePlan({ w: 1000, h: 1000 }, params).layout.tier);
        expect(quoted.usd).toBeCloseTo(pricedFromSent(calls[0], 1200), 12);
        await fs.rm(r.outputPath, { force: true });
      });
    }
  }

  it('the mask is pixel-true: same size as the base, ≤ 2048², white = new area, black = the original', async () => {
    const params = { ...defaultParams(PIPELINE_NODE_DEFS['image-expand']), fit: 'extend', ratio: '16:9', model: NB3, outputSize: '2K', anchor: 'c', saveTo: 'library' };
    let call: ExtendModelCall | undefined;
    const r = await runExpand({ ...params, source: { dataUrl: src, name: 'p.png' } } as never, {
      apiKey: 'k',
      callModel: async (c) => { call = c as ExtendModelCall; const m = await sharp(call.image.data).metadata(); return { image: await sharp({ create: { width: m.width!, height: m.height!, channels: 3, background: '#fff' } }).png().toBuffer(), mime: 'image/png', model: NB3 }; },
    }) as ExpandResult;
    const base = await sharp(call!.image.data).metadata();
    const mask = await sharp(call!.mask!.data).raw().toBuffer({ resolveWithObject: true });
    expect([mask.info.width, mask.info.height]).toEqual([base.width, base.height]);
    expect(base.width! * base.height!).toBeLessThanOrEqual(2048 * 2048);
    const at = (x: number, y: number) => mask.data[(y * mask.info.width + x) * mask.info.channels];
    const lay = resizePlan({ w: 1000, h: 1000 }, params).layout;
    const k = base.width! / lay.canvas.w;
    expect(at(2, 2)).toBe(255); // corner = new area (the 1:1 picture sits in the middle of 16:9)
    expect(at(Math.round((lay.rect.x + lay.rect.w / 2) * k), Math.round((lay.rect.y + lay.rect.h / 2) * k))).toBe(0);
    await fs.rm(r.outputPath, { force: true });
  });

  it('extendCall / extendClaim: NB3 ≤ 2K masked + "pixel-exact"; NB3 4K plain at 4K + "repaints the original"', () => {
    expect(extendCall(NB3, '1K')).toMatchObject({ masked: true, imageSize: '2K' });
    expect(extendCall(NB3, '4K')).toMatchObject({ masked: false, imageSize: '4K' });
    expect(extendCall(PRO, '2K')).toMatchObject({ masked: false, imageSize: '2K' });
    expect(extendClaim({ fit: 'extend', model: NB3, outputSize: '2K' })?.words).toMatch(/pixel-exact/);
    expect(extendClaim({ fit: 'extend', model: NB3, outputSize: '4K' })?.words).toMatch(/repaints the original/);
    expect(extendClaim({ fit: 'extend', model: NB3, outputSize: '8K' })?.masked).toBe(false);
    expect(extendClaim({ fit: 'extend', model: NB3, outputSize: '2K' }, { w: 1000, h: 1000 })?.masked).toBe(true);
    expect(extendClaim({ fit: 'crop', model: NB3 })).toBeNull();
    // The quote's NB3 4K call is no longer the 2K masked edit (HEAD under-quoted 4K by ≈ 1.9×).
    expect(runUsd(resizeCallOf(NB3, '4K'), 1200, 1)).toBeGreaterThan(runUsd(resizeCallOf(NB3, '2K'), 1200, 1) * 1.5);
  });

  it('the NB3 mask caller: Interactions body with base + mask, 2K; errors stay structured', async () => {
    const bodies: Record<string, any>[] = [];
    const answer = (status: number, json: unknown) => (async (_u: unknown, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body))); return new Response(JSON.stringify(json), { status });
    }) as typeof fetch;
    const png = await sharp({ create: { width: 512, height: 512, channels: 3, background: '#777' } }).png().toBuffer();
    const call: ExtendModelCall = { apiKey: 'k', model: NB3, prompt: 'extend', image: { mime: 'image/png', data: png }, mask: { mime: 'image/png', data: png }, aspectRatio: '1:1', imageSize: '2K' };
    const ok = await makeNb3MaskCaller(answer(200, { steps: [{ type: 'model_output', content: [{ type: 'image', mime_type: 'image/png', data: png.toString('base64') }] }] }))(call);
    expect(ok.model).toBe(NB3);
    expect(bodies[0].model).toBe(NB3);
    expect(bodies[0].input.map((i: any) => i.annotations?.[0]?.reference_type)).toEqual(['base_image', 'mask', undefined]);
    expect(bodies[0].response_format.image_size).toBe('2K');
    const gone = await makeNb3MaskCaller(answer(404, { error: { message: 'models/gemini-nano-banana-3 is not found' } }))(call).catch((e) => e);
    expect([gone.status, gone.code]).toEqual([502, 'model-unavailable']);
    const five = await makeNb3MaskCaller(answer(500, { error: { message: 'INTERNAL' } }))(call).catch((e) => e);
    expect([five.status, five.code]).toEqual([502, undefined]);
    const empty = await makeNb3MaskCaller(answer(200, { steps: [] }))(call).catch((e) => e);
    expect([empty.code, empty.billed]).toEqual(['no-picture', true]);
  });
});

// ── O3 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
describe('O3 keys per mode + picture identity = content (BRK-03, BRK-08); old keys still count', () => {
  async function made(n = 3) {
    usePipelineStore.setState({ nodes: [importNode('imp', n), resize('rz', EXTEND)], edges: [wire('imp', 'rz')] });
    await S().runAll('k', { approvedUsd: quoteRun(S().nodes, S().edges).usd });
    expect(modelCalls()).toBe(n);
  }

  it('Extend → Zoom (drag a focus) → Extend = 0 calls (HEAD: 3 paid again, not asked)', async () => {
    await made();
    setParams(modePatch(rz().params, 'zoom'));
    setParams(focusFromRect({ w: 1000, h: 1000 }, rz().params, { x: 0, y: 0, w: 400, h: 225 }));
    setParams(modePatch(rz().params, 'extend'));
    const q = quoteRun(S().nodes, S().edges);
    expect(q.nodes.rz.action).toBe('skip');
    await S().runAll('k', { approvedUsd: q.usd });
    expect(modelCalls()).toBe(3);
  });

  it('Fit band colour / Scale % set while in Extend = 0 calls (M3b)', async () => {
    await made();
    setParams({ fitColour: '#ff0000', scalePct: 50 });
    expect(quoteRun(S().nodes, S().edges).nodes.rz.runs).toBe(0);
  });

  it('what Extend reads still re-makes: the shape changed = every picture again', async () => {
    await made(2);
    setParams({ ratio: '4:3' });
    expect(quoteRun(S().nodes, S().edges).nodes.rz.runs).toBe(2);
  });

  it('re-import of the same picture (new version id, same file) = 0 calls; a different picture = 1 (L4)', async () => {
    // Same bytes = same data URL (a canvas import) or the same imp-<sha> file name (an Import node file).
    const file = (h: string) => `/generated/imp-${h}-p.webp`;
    usePipelineStore.setState({ nodes: [importNode('imp', 2), resize('rz', EXTEND)], edges: [wire('imp', 'rz')] });
    await S().runAll('k', { approvedUsd: quoteRun(S().nodes, S().edges).usd });
    expect(modelCalls()).toBe(2);
    usePipelineStore.setState({ nodes: S().nodes.map((n) => (n.id === 'imp' ? { ...n, variants: [{ ...n.variants[0], id: 'imp-reimported' }, n.variants[1]] } : n)) });
    expect(quoteRun(S().nodes, S().edges).nodes.rz.action).toBe('skip');
    usePipelineStore.setState({ nodes: S().nodes.map((n) => (n.id === 'imp' ? { ...n, variants: [pic('imp', 9), n.variants[1]] } : n)) });
    expect(quoteRun(S().nodes, S().edges).nodes.rz.runs).toBe(1);
    expect(pictureIdentity(pic('a', 1, file('0123456789abcdef')))).toBe('imp:0123456789abcdef');
    expect(pictureIdentity(pic('b', 7, `${file('0123456789abcdef')}?v=2`))).toBe('imp:0123456789abcdef');
    expect(pictureIdentity(pic('a', 1, file('0123456789abcdef')))).not.toBe(pictureIdentity(pic('a', 1, file('fedcba9876543210'))));
  });

  it('a card made at 5fee2e5 (old keys: version id + every param) stays up to date — 0 calls, nothing asked', () => {
    const imp = importNode('imp', 3);
    const r = resize('rz', { ...EXTEND, zoom: 1.4, focusX: 0.3, focusY: 0.5, scalePct: 80, fitColour: '#000000' });
    const params = r.params;
    const SKIP = new Set(['confirmAbove', 'variantCount', 'sources', 'recursive', 'model', ...RESIZE_UNSENT_PARAMS]);
    const sent = JSON.stringify([
      Object.keys(params).sort().filter((k) => !k.startsWith('__') && !SKIP.has(k) && !isSaveOnlyParam(r, k) && params[k] !== undefined).map((k) => [k, params[k]]),
      resizeModel(params), '',
    ]);
    const oldKeys = imp.variants.map((v) => hashKey(JSON.stringify([`imp:${v.id}`, 1, sent])));
    const done: PipelineNode = { ...r, status: 'done', variants: oldKeys.map((k, i) => ({ id: `o${i}`, label: 'o', createdAt: i, image: PNG, meta: { itemKey: k } } as NodeVariant)) };
    expect(resizeQuote(done, [imp, done], [wire('imp', 'rz')]).upToDate).toBe(true);
    expect(isUpToDate(done, [imp, done], [wire('imp', 'rz')])).toBe(true);
    expect(quoteRun([imp, done], [wire('imp', 'rz')]).runs).toBe(0);
    // …and its NEW keys differ (they ignore the Zoom/Scale/band knobs), so both are read.
    expect(resizeQuote(done, [imp, done], [wire('imp', 'rz')]).items.map((it) => it.key)).not.toEqual(oldKeys);
  });

  it('the type is the Resize type (guards the helper import)', () => { expect(RESIZE_TYPE).toBe('image-expand'); });
});

// ── O4 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
describe('O4 a failed save after a paid picture stops the batch; a Google 5xx stops it (BRK-04, ADV-09)', () => {
  it('server: the folder refuses the file AFTER the paid call → kept in the Library, said so (1 call)', async () => {
    let calls = 0;
    const r = await runExpand({ source: { path: carPath }, fit: 'extend', ratio: '1:1', outputSize: '1K', model: PRO, saveTo: 'folder', folder: OUT, nameTemplate: '{name}_x', format: 'png' } as never, {
      apiKey: 'k',
      // The provider goes read-only while the model works (offline / disk full / dangling link all fail the same way).
      callModel: async () => { calls += 1; await fs.chmod(OUT, 0o555); return { image: await sharp({ create: { width: 64, height: 64, channels: 3, background: '#3a6' } }).png().toBuffer(), mime: 'image/png', model: PRO }; },
    }) as ExpandResult;
    await fs.chmod(OUT, 0o755);
    expect(calls).toBe(1);
    expect(r.keptInLibrary?.wanted).toBe(OUT);
    expect(path.resolve(r.folder)).toBe(path.resolve(LIB));
    expect((await fs.stat(r.outputPath)).isFile()).toBe(true);
    expect(await fs.readdir(OUT)).toEqual([]);
  });

  it('runner: kept-in-Library = stop after that picture (1 of 5 paid, not 5); the reason is on the card', async () => {
    useRunner({ run: async (b) => ({ ...(await fakeExpand(b as never)), keptInLibrary: { wanted: '~/Pictures/out', reason: 'EACCES: permission denied' } }) as never });
    usePipelineStore.setState({ nodes: [importNode('imp', 5), resize('rz', { ...EXTEND, saveTo: 'folder', folder: '~/Pictures/out' })], edges: [wire('imp', 'rz')] });
    await S().runAll('k', { approvedUsd: quoteRun(S().nodes, S().edges).usd });
    expect(modelCalls()).toBe(1);
    expect(rz().variants).toHaveLength(1);
  });

  it('runner: paid but not saved anywhere (save-failed) = stop at the first (HEAD paid 5 of 5, saved 0)', async () => {
    useRunner({ run: async (b) => { runs.push(b as never); throw Object.assign(new Error('Paid, but the picture could not be saved: EEXIST'), { code: 'save-failed', billed: true, status: 500 }); } });
    usePipelineStore.setState({ nodes: [importNode('imp', 5), resize('rz', { ...EXTEND, saveTo: 'folder', folder: '~/Pictures/out' })], edges: [wire('imp', 'rz')] });
    await S().runAll('k', { approvedUsd: quoteRun(S().nodes, S().edges).usd });
    expect(runs).toHaveLength(1);
    expect(rz().error).toMatch(/could not be saved.*stopped/);
  });

  it('runner: a Google 5xx stops the batch after the first failure; a 4xx picture problem does not (control)', async () => {
    useRunner({ run: async (b) => { runs.push(b as never); throw Object.assign(new Error('Gemini error 500: INTERNAL'), { status: 502 }); } });
    usePipelineStore.setState({ nodes: [importNode('imp', 3), resize('rz', EXTEND)], edges: [wire('imp', 'rz')] });
    await S().runAll('k', { approvedUsd: quoteRun(S().nodes, S().edges).usd });
    expect(runs).toHaveLength(1);
    expect(rz().error).toMatch(/Google had a server error — try again/);
    S().clearAll(); runs = [];
    useRunner({ run: async (b) => { runs.push(b as never); throw Object.assign(new Error('Could not decode the picture'), { status: 422 }); } });
    usePipelineStore.setState({ nodes: [importNode('imp', 3), resize('rz', EXTEND)], edges: [wire('imp', 'rz')] });
    await S().runAll('k2', { approvedUsd: quoteRun(S().nodes, S().edges).usd });
    expect(runs).toHaveLength(3);
  });

  it('client: 500 save-failed and a 5xx keep their code and status', async () => {
    const real = globalThis.fetch;
    try {
      globalThis.fetch = (async () => new Response(JSON.stringify({ error: 'Paid, but…', code: 'save-failed', billed: true }), { status: 500 })) as typeof fetch;
      const a = await runExpandOne({ source: { dataUrl: PNG }, apiKey: 'k', model: NB3 } as never).catch((e) => e);
      expect([a.code, a.status, a.billed]).toEqual(['save-failed', 500, true]);
      globalThis.fetch = (async () => new Response(JSON.stringify({ error: 'gemini: INTERNAL' }), { status: 502 })) as typeof fetch;
      const b = await runExpandOne({ source: { dataUrl: PNG }, apiKey: 'k', model: NB3 } as never).catch((e) => e);
      expect(b.status).toBe(502);
    } finally { globalThis.fetch = real; }
  });

  it('count route: owner only, the SAME listing as the runner, cached until a picture is added', async () => {
    const dir = path.join(HOME, 'Pictures', 'trip');
    for (let i = 0; i < 3; i += 1) await sharp({ create: { width: 40, height: 30, channels: 3, background: '#123' } }).png().toFile(path.join(dir, `f${i}.png`));
    forgetSourceCounts();
    const a = await countSourcePictures([dir]);
    const b = await countSourcePictures([dir]);
    expect([a.count, a.cached, b.count, b.cached]).toEqual([3, false, 3, true]);
    await new Promise((r) => setTimeout(r, 20));
    await sharp({ create: { width: 40, height: 30, channels: 3, background: '#123' } }).png().toFile(path.join(dir, 'f9.png'));
    expect((await countSourcePictures([dir])).count).toBe(4);
    const res = () => {
      const out: { status?: number; body?: unknown } = {};
      const r = { setHeader: () => r, status: (s: number) => { out.status = s; return r; }, json: (j: unknown) => { out.body = j; return r; } };
      return { r: r as never, out };
    };
    const owner = res();
    await countHandler({ method: 'POST', body: { paths: [dir] } } as never, owner.r, { kind: 'local' } as never);
    expect(owner.out).toEqual({ status: 200, body: { count: 4, truncated: false } });
    const other = res();
    await countHandler({ method: 'POST', body: { paths: [dir] } } as never, other.r, { kind: 'user', role: 'ADMIN' } as never);
    expect(other.out.status).toBe(403);
  });
});
