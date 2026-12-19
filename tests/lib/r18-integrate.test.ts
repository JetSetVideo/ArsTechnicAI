// R18 INTEGRATE — the lane proposals applied together: the Resize made-ledger with the REAL runner + store (P-PLAN-1 +
// P-PARENT-1), the save preflight / project id / honest model words (SAVE P1–P3), toolbar Stop (P-PANEL-1), the new-card
// model (MODEL), the server's model frame (P-SAVE-1). fetch is faked; every /api/expand/run call is counted.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePipelineStore } from '../../stores/pipelineStore';
import { useToastStore } from '../../stores/toastStore';
import { isUpToDate, MADE_GONE, quoteRun, resizeQuote } from '../../lib/pipeline/runQuote';
import { clearModelFailure, modelFailureFor, ModelUnavailableError, modelFailureOf } from '../../lib/pipeline/runState';
import { madeKeys } from '../../lib/pipeline/runners/generate';
import { registerRunner } from '../../lib/pipeline/runners';
import { runResize, type ResizeRunDeps } from '../../lib/pipeline/runners/resize';
import { checkExpandTarget, runExpandOne } from '../../lib/expand/client';
import { planExpand } from '../../lib/expand/server';
import { PIPELINE_NODE_DEFS, defaultParams } from '../../lib/pipeline/catalog';
import { MODEL_OPTIONS } from '../../lib/pipeline/generateModels';
import type { NodeVariant, PipelineEdge, PipelineNode } from '../../types/pipeline';
import { PNG } from './bible-fixtures';

const NB3 = 'gemini-nano-banana-3';
const PRO = 'gemini-3-pro-image';
const S = () => usePipelineStore.getState();
const pic = (id: string, i: number): NodeVariant =>
  ({ id: `${id}-p${i}`, label: `p${i}`, createdAt: i, image: `${PNG}#${id}${i}`, meta: { imported: true, name: `p${i}.png`, width: 1000, height: 1000 } } as NodeVariant);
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

let runs: Record<string, unknown>[] = [];
let checks: Record<string, unknown>[] = [];
let delay = 0;
let answer: (body: Record<string, unknown>, i: number) => Record<string, unknown> | Promise<never> = () => ({});
async function fakeExpand(body: Record<string, unknown>) {
  runs.push(body);
  const i = runs.length;
  if (delay) await new Promise((r) => setTimeout(r, delay));
  const extra = await answer(body, i);
  return {
    outputPath: `/scratch/out-${i}.png`, fileName: `out-${i}.png`, folder: '/scratch', canvas: { w: 2048, h: 1152 }, rect: { x: 0, y: 0, w: 1, h: 1 },
    source: { name: 'p', width: 1000, height: 1000 }, frame: { ratio: '16:9', width: 2048, height: 1152 }, imageSize: '2K',
    model: typeof body.model === 'string' ? body.model : undefined, generated: typeof body.model === 'string', url: `/generated/out-${i}.png`, thumb: PNG, bytes: 1, ms: 1,
    ...extra,
  };
}
const modelCalls = () => runs.filter((b) => typeof b.model === 'string').length;
function useRunner(extra: Partial<ResizeRunDeps> = {}) {
  registerRunner('image-expand', (ctx) => runResize(ctx, {
    run: (b) => fakeExpand(b as never) as never,
    list: async () => ({ files: [], skippedOutputs: 0, errors: [], truncated: false }),
    ...extra,
  }));
}

beforeEach(() => {
  S().clearAll();
  usePipelineStore.setState({ runningNodeIds: [], isRunning: false } as never);
  useToastStore.setState({ toasts: [] } as never);
  runs = []; checks = []; delay = 0; answer = () => ({});
  clearModelFailure('rz'); // in-memory failure record from an earlier test would block the card
  useRunner();
});
afterEach(() => { S().clearAll(); vi.unstubAllGlobals(); });

describe('N4 made ledger with the REAL runner + store (P-PLAN-1 + P-PARENT-1)', () => {
  it('Import of 3 → 3 calls; Run again = 0; add 1 picture = exactly 1 call (quoted 1); every version keyed + in __made', async () => {
    usePipelineStore.setState({ nodes: [importNode('imp', 3), resize('rz', EXTEND)], edges: [wire('imp', 'rz')] });
    const q1 = quoteRun(S().nodes, S().edges);
    expect(q1.nodes.rz.runs).toBe(3);
    await S().runAll('k', { approvedUsd: q1.usd });
    expect(modelCalls()).toBe(3);
    const rz = () => S().nodes.find((n) => n.id === 'rz')!;
    expect(rz().variants.map((v) => typeof v.meta?.itemKey)).toEqual(['string', 'string', 'string']);
    expect(madeKeys(rz()).sort()).toEqual(resizeQuote(rz(), S().nodes, S().edges).items.map((it) => it.key).sort());
    await S().runAll('k');
    expect(modelCalls()).toBe(3);
    usePipelineStore.setState({ nodes: S().nodes.map((n) => (n.id === 'imp' ? { ...n, variants: [pic('imp', 4), ...n.variants] } : n)) });
    const q2 = quoteRun(S().nodes, S().edges);
    expect(q2.nodes.rz).toMatchObject({ action: 'run', runs: 1 });
    expect(q2.usd).toBeCloseTo(q1.usd / 3, 12);
    await S().runAll('k', { approvedUsd: q2.usd });
    expect(modelCalls()).toBe(4);
    expect((runs[3].source as { name?: string }).name).toBe('p4');
    expect(isUpToDate(rz(), S().nodes, S().edges)).toBe(true);
  });

  it('a made version taken off the card (delete) is MADE_GONE: priced again and always confirmed', async () => {
    usePipelineStore.setState({ nodes: [importNode('imp', 2), resize('rz', EXTEND)], edges: [wire('imp', 'rz')] });
    await S().runAll('k', { approvedUsd: quoteRun(S().nodes, S().edges).usd });
    expect(modelCalls()).toBe(2);
    usePipelineStore.setState({ nodes: S().nodes.map((n) => (n.id === 'rz' ? { ...n, variants: n.variants.slice(1) } : n)) });
    const q = quoteRun(S().nodes, S().edges);
    expect(q.nodes.rz).toMatchObject({ again: true, why: MADE_GONE, runs: 1 });
    expect(q.needsConfirm).toBe(true);
  });

  it('a free Fit over 3 pictures: 3 files, 0 model calls, keyed; +1 picture = 1 file', async () => {
    usePipelineStore.setState({ nodes: [importNode('imp', 3), resize('rz', { fit: 'crop', ratio: '1:1', outputSize: '1K' })], edges: [wire('imp', 'rz')] });
    await S().runAll('k');
    expect([runs.length, modelCalls()]).toEqual([3, 0]);
    usePipelineStore.setState({ nodes: S().nodes.map((n) => (n.id === 'imp' ? { ...n, variants: [pic('imp', 4), ...n.variants] } : n)) });
    await S().runAll('k');
    expect([runs.length, modelCalls()]).toEqual([4, 0]);
  });
});

describe('SAVE P1–P3 in the runner', () => {
  it('a refused folder stops a PAID batch before the first picture: 0 calls, one plain sentence', async () => {
    useRunner({ check: async (b) => { checks.push(b as never); throw new Error('System folders are off limits.'); } });
    usePipelineStore.setState({ nodes: [importNode('imp', 2), resize('rz', { ...EXTEND, saveTo: 'folder', folder: '/Users/x/Library/LaunchAgents' })], edges: [wire('imp', 'rz')] });
    await S().runAll('k', { approvedUsd: quoteRun(S().nodes, S().edges).usd });
    expect(checks).toHaveLength(1);
    expect(runs).toHaveLength(0);
    expect(S().nodes.find((n) => n.id === 'rz')!.error).toMatch(/^Save to: System folders are off limits\. Nothing was sent/);
  });
  it('no preflight for a free mode or a Project-folder save (the server refuses per request at $0 anyway)', async () => {
    useRunner({ check: async (b) => { checks.push(b as never); return { ok: true }; } });
    usePipelineStore.setState({ nodes: [importNode('imp', 1), resize('rz', { fit: 'crop', saveTo: 'folder', folder: '/x' }), importNode('imp2', 1), resize('rz2', { ...EXTEND, saveTo: 'library' })], edges: [wire('imp', 'rz'), wire('imp2', 'rz2')] });
    await S().runAll('k', { approvedUsd: 5 });
    expect(checks).toHaveLength(0);
    expect(runs).toHaveLength(2);
  });
  it('the project id travels with every picture', async () => {
    useRunner({ project: () => ({ id: 'proj-1' }) });
    usePipelineStore.setState({ nodes: [importNode('imp', 2), resize('rz', EXTEND)], edges: [wire('imp', 'rz')] });
    await S().runAll('k', { approvedUsd: 5 });
    expect(runs.map((b) => b.projectId)).toEqual(['proj-1', 'proj-1']);
  });
  it('a real fallback is recorded on the version; none otherwise', async () => {
    answer = (_b, i) => (i === 1 ? { model: 'gemini-3.1-flash-image', fellBackFrom: PRO } : {});
    usePipelineStore.setState({ nodes: [importNode('imp', 2), resize('rz', { ...EXTEND, model: PRO })], edges: [wire('imp', 'rz')] });
    await S().runAll('k', { approvedUsd: 5 });
    const vs = S().nodes.find((n) => n.id === 'rz')!.variants;
    expect(vs.map((v) => v.meta?.fellBackFrom ?? null).sort()).toEqual([PRO, null].sort());
  });
  it('model unavailable: the batch stops at the first picture and the card records the failure', async () => {
    answer = () => Promise.reject(new ModelUnavailableError({ code: 'model-unavailable', message: 'Nano Banana 3 is not on this key', tried: [NB3] }));
    usePipelineStore.setState({ nodes: [importNode('imp', 3), resize('rz', EXTEND)], edges: [wire('imp', 'rz')] });
    await S().runAll('k-without-nb3', { approvedUsd: 5 });
    expect(runs).toHaveLength(1);
    expect(modelFailureFor('rz')?.tried).toEqual([NB3]);
  });
  it('billed but no picture: stop (never pay for the next one)', async () => {
    answer = () => Promise.reject(Object.assign(new Error('No picture came back'), { code: 'no-picture', billed: true }));
    usePipelineStore.setState({ nodes: [importNode('imp', 3), resize('rz', EXTEND)], edges: [wire('imp', 'rz')] });
    await S().runAll('k', { approvedUsd: 5 });
    expect(runs).toHaveLength(1);
  });
});

describe('client: structured errors + header (SAVE P1/P3)', () => {
  it('502 model-unavailable → ModelUnavailableError; 422 no-picture → code; x-ars-project header; checkOnly body', async () => {
    const seen: { url: string; init: RequestInit }[] = [];
    let reply: { status: number; body: unknown } = { status: 502, body: { error: 'gone', code: 'model-unavailable', tried: [NB3] } };
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => { seen.push({ url, init }); return new Response(JSON.stringify(reply.body), { status: reply.status }); });
    const e1 = await runExpandOne({ source: { dataUrl: PNG }, apiKey: 'k', model: NB3, projectId: 'p 1' }).catch((e) => e);
    expect(modelFailureOf(e1)?.tried).toEqual([NB3]);
    expect((seen[0].init.headers as Record<string, string>)['x-ars-project']).toBe('p%201');
    reply = { status: 422, body: { error: 'no picture', code: 'no-picture', billed: true } };
    const e2 = await runExpandOne({ source: { dataUrl: PNG }, apiKey: 'k', model: NB3 }).catch((e) => e);
    expect((e2 as { code?: string }).code).toBe('no-picture');
    reply = { status: 400, body: { error: 'System folders are off limits' } };
    await expect(checkExpandTarget({ saveTo: 'folder', folder: '/x', source: {} })).rejects.toThrow('System folders are off limits');
    expect(JSON.parse(String(seen[2].init.body)).checkOnly).toBe(true);
  });
});

describe('P-PANEL-1: toolbar Stop stops a Resize batch', () => {
  it('stopRun mid-batch → the runner stops after the current picture', async () => {
    delay = 60;
    usePipelineStore.setState({ nodes: [importNode('imp', 4), resize('rz', EXTEND)], edges: [wire('imp', 'rz')] });
    const p = S().runAll('k', { approvedUsd: 5 });
    await vi.waitFor(() => expect(runs.length).toBe(1), { timeout: 2000, interval: 5 });
    S().stopRun();
    await p;
    expect(runs.length).toBe(1); // the picture in flight finishes; nothing more is sent
    expect(S().nodes.find((n) => n.id === 'rz')!.error ?? '').toBe('1 saved · Stopped after 1 of 4.');
  });
});

describe('MODEL: a new Resize card stores the Extend model', () => {
  it('addNode(image-expand) → params.model is an API id the menu knows (NB3 unless the key does not serve it)', () => {
    const n = S().addNode('image-expand')!;
    expect(Object.values(MODEL_OPTIONS).map((m) => m.apiModel)).toContain(n.params.model);
    expect(n.params.fit).toBe('crop');
  });
});

describe('P-SAVE-1: the server frames Extend with the model\'s own ratios', () => {
  it('a 4:1 banner on NB3 frames as 4:1; on Pro it stays 21:9 (10 ratios); no model = old 10', async () => {
    const source = { buffer: Buffer.alloc(0), width: 1600, height: 400, name: 'banner', ext: 'png' };
    const base = { fit: 'extend', ratio: '4:1', outputSize: '1K', saveTo: 'library', source: { dataUrl: PNG } };
    const nb3 = await planExpand({ ...base, model: NB3 } as never, source as never);
    const pro = await planExpand({ ...base, model: PRO } as never, source as never);
    const none = await planExpand({ ...base } as never, source as never);
    expect(nb3.frame.ratio).toBe('4:1');
    expect(pro.frame.ratio).toBe('21:9');
    expect(none.frame.ratio).toBe('21:9');
  });
});
