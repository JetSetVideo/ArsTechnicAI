// R18 lane PRICE — N4 honest toolbar price for Resize + per-item made ledger, N3 card model text (no false fallback).
// fetch is faked (no network, no spend); every /api/expand/run call is counted and priced with the SAME call recipe.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePipelineStore } from '../../stores/pipelineStore';
import { useToastStore } from '../../stores/toastStore';
import {
  isPaidNode, isSaveOnlyParam, isUpToDate, MADE_GONE, modelMenuPrices, nodeFingerprint, nodeRunEstimate, quoteRun,
  RAN_BEFORE, RAN_KEY_META, resizeCallOf, resizeItemPrice, resizeQuote, RUN_AGAIN, RUN_AGAIN_FREE, RUN_KEY_META,
  runButtonState, nothingToRunReason,
} from '../../lib/pipeline/runQuote';
import { answeredBy, cardModel } from '../../lib/pipeline/runState';
import { runUsd } from '../../lib/pipeline/generatePlan';
import { MODEL_OPTIONS, resizeModelSwitchPatch } from '../../lib/pipeline/generateModels';
import { MODEL_PRICES } from '../../lib/usage/pricing';
import { THINKING_TOKENS } from '../../lib/nb3/estimate';
import { resizePlan } from '../../lib/expand/plan';
import { noteFolderCount } from '../../lib/expand/client';
import { hashKey, MADE_PARAM } from '../../lib/pipeline/runners/generate';
import { registerRunner, type RunContext } from '../../lib/pipeline/runners';
import { runResize } from '../../lib/pipeline/runners/resize';
import { PIPELINE_NODE_DEFS, defaultParams } from '../../lib/pipeline/catalog';
import type { NodeVariant, PipelineEdge, PipelineNode } from '../../types/pipeline';
import { PNG } from './bible-fixtures';

const NB3 = 'gemini-nano-banana-3';
const PRO = 'gemini-3-pro-image';
const NB2 = 'gemini-3.1-flash-image';
const LITE = 'gemini-3.1-flash-lite-image';
const S = () => usePipelineStore.getState();

const pic = (id: string, i: number, w = 1000, h = 1000): NodeVariant =>
  ({ id: `${id}-p${i}`, label: `p${i}`, createdAt: i, image: `${PNG}#${id}${i}`, meta: { imported: true, name: `p${i}.png`, width: w, height: h } } as NodeVariant);
const importNode = (id: string, n: number, size?: { w: number; h: number }): PipelineNode => ({
  id, type: 'import', stage: 'visual', title: 'Import', slot: 0, x: 0, y: 0, status: 'idle',
  params: { kind: n > 1 ? 'pictures' : 'picture' }, variants: Array.from({ length: n }, (_, i) => pic(id, i + 1, size?.w, size?.h)),
} as PipelineNode);
const resize = (id: string, params: Record<string, unknown>, variants: NodeVariant[] = []): PipelineNode => ({
  id, type: 'image-expand', stage: 'visual', title: 'Resize', slot: 1, x: 300, y: 0, status: 'idle',
  params: { ...defaultParams(PIPELINE_NODE_DEFS['image-expand']), ...params }, variants,
} as PipelineNode);
const wire = (from: string, to: string): PipelineEdge => ({ id: `e-${from}-${to}`, from, fromPort: 'out', to, toPort: 'image', type: 'image-set' } as PipelineEdge);

/** The user's real card (CARTO RS-1): Pro · 2K · 16:9 · Extend · free placement · saved to a chosen folder. */
const USER_CARD = {
  saveTo: 'folder', folder: '/Users/x/Library/CloudStorage/OneDrive-Personnel/AI-Generated/', model: PRO, outputSize: '2K',
  ratio: '16:9', fit: 'extend', anchor: 'free', placement: { x: 0.5, y: 0.5, scale: 0.8988 }, temperature: 1, seed: -1, variantCount: 1,
};
const FREE_MODES: Record<string, Record<string, unknown>> = {
  'Fit (cut)': { fit: 'crop' }, 'Fit (bands)': { fit: 'fit' }, Zoom: { fit: 'zoom', zoom: 2 }, Scale: { fit: 'scale', ratio: 'keep' },
};

/** One Extend picture priced from the published price table — independent of runQuote's code path. */
function tableUsd(model: string, tier: '1K' | '2K' | '4K', promptChars: number): number {
  const promptTokens = Math.max(50, Math.round(promptChars * 0.25));
  if (model === NB3 && tier === '4K') {
    // R18 FIX O2: above 2K Nano Banana 3 gets NO mask — a plain edit at 4K (one input picture, medium thinking).
    const p = MODEL_PRICES[NB3];
    return ((1120 + 200) * p.input + THINKING_TOKENS.medium * p.outputText + 3780 * (p.outputImage ?? 0)) / 1e6 + (promptTokens * p.input) / 1e6;
  }
  if (model === NB3) {
    const p = MODEL_PRICES[NB3];
    // Hard-mask edit: base + mask pictures (1120 each) + 200; medium thinking; masked bills 2K (1,680 tokens).
    return ((1120 * 2 + 200) * p.input + THINKING_TOKENS.medium * p.outputText + 1680 * (p.outputImage ?? 0)) / 1e6 + (promptTokens * p.input) / 1e6;
  }
  const m = Object.values(MODEL_OPTIONS).find((o) => o.apiModel === model)!;
  const p = MODEL_PRICES[model];
  const size = m.outTokens[tier] !== undefined ? tier : m.defaultSize;
  const think = m.id === 'pro' ? THINKING_TOKENS.medium : m.thinkingUnset ? THINKING_TOKENS[m.thinkingUnset] : 0;
  return ((promptTokens + m.inputImageTokens) * p.input + think * p.outputText + (m.outTokens[size] ?? 0) * (p.outputImage ?? 0)) / 1e6 + (p.perImage ?? 0);
}

// ── fake /api/expand/run (the real runner, the real store) ─────────────────────────────────────────────────────
let runs: Record<string, unknown>[] = [];
beforeEach(() => {
  S().clearAll();
  usePipelineStore.setState({ runningNodeIds: [], isRunning: false } as never);
  useToastStore.setState({ toasts: [] } as never);
  registerRunner('image-expand', (ctx) => runResize(ctx, { run: (b) => fakeExpand(b as never), list: async () => ({ files: [], skippedOutputs: 0, errors: [], truncated: false }) }));
  runs = [];
});
afterEach(() => { S().clearAll(); vi.unstubAllGlobals(); });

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

describe('free modes: $0, never a model, never "paid again", never a confirm', () => {
  it.each(Object.keys(FREE_MODES))('%s over an Import of 3: $0 · 0 model calls · not paid · no model on the card', (mode) => {
    const imp = importNode('imp', 3);
    const r = resize('rz', { ...FREE_MODES[mode], outputSize: '2K', variantCount: 3 });
    const q = quoteRun([imp, r], [wire('imp', 'rz')]);
    expect(isPaidNode(r)).toBe(false);
    expect(q.nodes.rz).toMatchObject({ paid: false, action: 'run', usd: 0, runs: 0 });
    expect([q.usd, q.runs, q.needsConfirm]).toEqual([0, 0, false]);
    expect(nodeRunEstimate(r, [imp, r], [wire('imp', 'rz')])).toEqual({ usd: 0, runs: 0 });
    expect(cardModel(r)).toBeUndefined();
    expect(modelMenuPrices(r, [imp, r], [wire('imp', 'rz')])[NB3]).toBe(0);
  });

  it('a free card that already ran: Run again is free and never asks; ranKey / ledger never make it "paid again"', () => {
    const imp = importNode('imp', 3);
    const edges = [wire('imp', 'rz')];
    const r0 = resize('rz', { fit: 'zoom' });
    const key = nodeFingerprint(r0, [imp, r0], edges);
    const v: NodeVariant = { id: 'v1', label: 'v', createdAt: 1, image: PNG, meta: { [RUN_KEY_META]: key, [RAN_KEY_META]: key } } as NodeVariant;
    const r = { ...r0, params: { ...r0.params, [MADE_PARAM]: { of: 'rz', keys: ['gone-1', 'gone-2'] } }, variants: [v] };
    const plain = quoteRun([imp, r], edges);
    expect(plain.nodes.rz.action).toBe('skip');
    const again = quoteRun([imp, r], edges, { again: true });
    expect(again.nodes.rz).toMatchObject({ again: true, why: RUN_AGAIN_FREE, usd: 0 });
    expect(again.needsConfirm).toBe(false);
    expect([RUN_AGAIN, RAN_BEFORE, MADE_GONE]).not.toContain(again.nodes.rz.why);
    // Stopped half-way (ranKey only): runs again for free, no "ran before — paid again".
    const stopped = { ...r, variants: [{ ...v, meta: { [RAN_KEY_META]: key } }] };
    const q2 = quoteRun([imp, stopped], edges);
    expect(q2.nodes.rz.why).toBeUndefined();
    expect(q2.needsConfirm).toBe(false);
    const nothing = nothingToRunReason(plain, [imp, r], []);
    expect(runButtonState({ nodeCount: 2, anyRunning: false, quote: plain, nothing, againQuote: again })).not.toBe('confirm');
  });

  it('real runner + store: a free Fit over 3 pictures makes 3 files, 0 model calls; Run pipeline again = 0 calls', async () => {
    usePipelineStore.setState({ nodes: [importNode('imp', 3), resize('rz', { fit: 'crop', variantCount: 4 })], edges: [wire('imp', 'rz')] });
    const q = quoteRun(S().nodes, S().edges);
    expect(q.usd).toBe(0);
    expect((await S().runAll('k')).status).toBe('ran');
    expect([runs.length, modelCalls()]).toEqual([3, 0]);
    expect((await S().runAll('k')).status).not.toBe('needs-confirm');
    expect(runs.length).toBe(3);
  });
});

describe('Extend price = what the runner charges (model · size · pictures · alternatives)', () => {
  const MODELS: [string, '1K' | '2K' | '4K'][] = [[NB3, '2K'], [NB3, '4K'], [PRO, '1K'], [PRO, '2K'], [PRO, '4K'], [NB2, '2K'], [NB2, '4K'], ['gemini-nano-banana-2.1', '2K'], [LITE, '1K'], ['gemini-2.5-flash-image', '1K']];
  it.each(MODELS)('%s at %s: one picture = the price table', (model, size) => {
    const imp = importNode('imp', 1);
    const r = resize('rz', { fit: 'extend', ratio: '16:9', model, outputSize: size });
    const q = resizeQuote(r, [imp, r], [wire('imp', 'rz')]);
    expect(q.runs).toBe(1);
    expect(q.usd).toBeCloseTo(tableUsd(model, size, q.promptChars), 10);
    expect(q.items[0]).toMatchObject({ model, needsModel: true, known: true });
  });

  it('the old bug is gone: a Pro 2K card is priced as Pro, not as Nano Banana 2 2K (HEAD under-quoted it)', () => {
    const imp = importNode('imp', 1);
    const r = resize('rz', USER_CARD);
    const e = nodeRunEstimate(r, [imp, r], [wire('imp', 'rz')]);
    const headNb2 = runUsd({ route: 'generate', kind: 'image', model: 'nb2', imageSize: '2K', masked: false }, 400, 1);
    expect(e.usd).toBeGreaterThan(headNb2 * 1.5);
    expect(e.usd).toBeCloseTo(runUsd(resizeCallOf(PRO, '2K'), resizeQuote(r, [imp, r], [wire('imp', 'rz')]).promptChars, 1), 12);
  });

  it.each([[NB3, '2K'], [PRO, '2K'], [NB2, '4K'], [LITE, '1K']] as const)('real runner, %s %s: Import of 3 × 2 alternatives → model calls = quoted runs, Σ call prices = quoted usd', async (model, size) => {
    usePipelineStore.setState({ nodes: [importNode('imp', 3), resize('rz', { fit: 'extend', ratio: '16:9', model, outputSize: size, variantCount: 2 })], edges: [wire('imp', 'rz')] });
    const q = quoteRun(S().nodes, S().edges);
    const rq = resizeQuote(S().nodes[1], S().nodes, S().edges);
    expect(q.nodes.rz).toMatchObject({ paid: true, runs: 6 });
    expect((await S().runAll('k', { approvedUsd: q.usd })).status).toBe('ran');
    expect(modelCalls()).toBe(q.runs);
    // What the runner sent, priced call by call with the same recipe (model from the body, tier from the plan).
    const charged = runs.reduce((sum, b) => sum + runUsd(resizeCallOf(String(b.model), resizePlan({ w: 1000, h: 1000 }, S().nodes.find((n) => n.id === 'rz')!.params).layout.tier), rq.promptChars, 1), 0);
    expect(charged).toBeCloseTo(q.usd, 10);
    expect(runs.every((b) => b.model === model)).toBe(true);
  });

  it('an Extend the picture already covers calls no model: $0 for it', () => {
    const imp = importNode('imp', 1, { w: 1600, h: 900 });
    const r = resize('rz', { fit: 'extend', ratio: '16:9', outputSize: 'source', model: PRO, anchor: 'c' });
    const q = resizeQuote(r, [imp, r], [wire('imp', 'rz')]);
    expect([q.runs, q.usd]).toEqual([0, 0]);
  });

  it('unknown picture size (Source lines / a picture still to come) is priced as a model call at the largest tier — never under', () => {
    const r = resize('rz', { fit: 'extend', model: PRO, outputSize: 'source', sources: '/a.png\n/b.png' });
    // R18 FIX O1: a Source box is priced by the pictures the server counted (here 2).
    noteFolderCount(['/a.png', '/b.png'], { recursive: false, nameTemplate: r.params.nameTemplate }, 2);
    const q = resizeQuote(r, [r], []);
    expect(q.runs).toBe(2);
    expect(q.items[0].tier).toBe('4K');
    const gen: PipelineNode = { ...importNode('g', 0), id: 'g', type: 'generate', params: {}, variants: [] } as PipelineNode;
    const r2 = resize('r2', { fit: 'extend', model: NB2, outputSize: '2K' });
    expect(resizeQuote(r2, [gen, r2], [wire('g', 'r2')]).runs).toBe(1);
  });

  it('menu price = toolbar price for one picture, for the current model and after a switch', () => {
    const imp = importNode('imp', 2);
    const edges = [wire('imp', 'rz')];
    const r = resize('rz', { fit: 'extend', ratio: '16:9', model: PRO, outputSize: '2K' });
    const menu = modelMenuPrices(r, [imp, r], edges);
    const e = nodeRunEstimate(r, [imp, r], edges);
    expect(menu[PRO]).toBeCloseTo(e.usd / e.runs, 12);
    for (const id of ['nb3', 'nb2', 'lite'] as const) {
      const switched = { ...r, params: { ...r.params, ...resizeModelSwitchPatch(r.params, id, PRO).patch } };
      const after = nodeRunEstimate(switched, [imp, switched], edges);
      expect(menu[MODEL_OPTIONS[id].apiModel]).toBeCloseTo(after.runs ? after.usd / after.runs : 0, 12);
    }
  });
});

describe('per-item made ledger: running again over N pictures never pays twice', () => {
  /** A runner that keeps the PRICE contract (PLAN proposal P-1): makes only `resizeQuote().send`, stamps item keys. */
  function contractRunner() {
    registerRunner('image-expand', async (ctx: RunContext) => {
      const st = ctx.graph!;
      const q = resizeQuote(st.nodes.find((n) => n.id === ctx.node.id)!, st.nodes, st.edges);
      const done = q.items.filter((it) => !q.send.includes(it)).map((it) => it.key);
      for (const it of q.send) {
        await fakeExpand({ model: it.needsModel ? it.model : undefined });
        done.push(it.key);
        ctx.addVersion({ label: it.key, image: PNG, meta: { itemKey: it.key, doneItems: [...done] } });
      }
    });
  }

  it('3 pictures made → Run = 0 calls; 1 picture added → exactly that picture is priced and made', async () => {
    contractRunner();
    usePipelineStore.setState({ nodes: [importNode('imp', 3), resize('rz', { fit: 'extend', ratio: '16:9', model: NB3, outputSize: '2K' })], edges: [wire('imp', 'rz')] });
    const q1 = quoteRun(S().nodes, S().edges);
    await S().runAll('k', { approvedUsd: q1.usd });
    expect(modelCalls()).toBe(3);
    expect(isUpToDate(S().nodes[1], S().nodes, S().edges)).toBe(true);
    const q2 = quoteRun(S().nodes, S().edges);
    expect([q2.nodes.rz.action, q2.usd]).toEqual(['skip', 0]);
    await S().runAll('k');
    expect(modelCalls()).toBe(3);
    // Add a 4th picture: the stamp no longer matches, the items do — only the new one is priced and sent.
    usePipelineStore.setState({ nodes: S().nodes.map((n) => (n.id === 'imp' ? { ...n, variants: [...n.variants, pic('imp', 4)] } : n)) });
    const q3 = quoteRun(S().nodes, S().edges);
    expect(q3.nodes.rz).toMatchObject({ action: 'run', runs: 1 });
    expect(q3.usd).toBeCloseTo(q1.usd / 3, 12);
    expect(q3.needsConfirm).toBe(false);
    await S().runAll('k', { approvedUsd: q3.usd });
    expect(modelCalls()).toBe(4);
  });

  it('a setting changed and changed back, or fewer alternatives = 0 calls (keys, not the last stamp)', () => {
    const imp = importNode('imp', 2);
    const edges = [wire('imp', 'rz')];
    let r = resize('rz', { fit: 'extend', model: PRO, outputSize: '2K', variantCount: 2 });
    const made = resizeQuote(r, [imp, r], edges).items.map((it) => it.key);
    const v: NodeVariant = { id: 'v', label: 'v', createdAt: 1, image: PNG, meta: { itemKey: made[3], doneItems: made } } as NodeVariant;
    r = { ...r, variants: [v] };
    expect(isUpToDate(r, [imp, r], edges)).toBe(true);
    const b = { ...r, params: { ...r.params, ratio: '9:16' } };
    expect(resizeQuote(b, [imp, b], edges).runs).toBe(4); // a real change: 4 new pictures
    const back = { ...b, params: { ...b.params, ratio: r.params.ratio } };
    expect(quoteRun([imp, back], edges).nodes.rz.action).toBe('skip');
    const fewer = { ...r, params: { ...r.params, variantCount: 1 } };
    expect(quoteRun([imp, fewer], edges).nodes.rz.action).toBe('skip');
    // Creativity / Seed are not sent any more: they never make a new item.
    const knob = { ...r, params: { ...r.params, temperature: 0.3, seed: 7 } };
    expect(resizeQuote(knob, [imp, knob], edges).pending).toHaveLength(0);
    // A rename / another folder never re-pays an Extend.
    const moved = { ...r, params: { ...r.params, nameTemplate: '{name}_x', folder: '/elsewhere', saveTo: 'folder' } };
    expect(resizeQuote(moved, [imp, moved], edges).pending).toHaveLength(0);
  });

  it('made before and taken off the card (undo / delete) = paid again: listed, always confirmed', () => {
    const imp = importNode('imp', 2);
    const edges = [wire('imp', 'rz')];
    const r0 = resize('rz', { fit: 'extend', model: NB3, outputSize: '2K' });
    const keys = resizeQuote(r0, [imp, r0], edges).items.map((it) => it.key);
    const r = { ...r0, params: { ...r0.params, [MADE_PARAM]: { of: 'rz', keys } } };
    const q = quoteRun([imp, r], edges);
    expect(q.nodes.rz).toMatchObject({ again: true, why: MADE_GONE, againRuns: 2, runs: 2 });
    expect(q.usd).toBeLessThan(q.limit);
    expect(q.needsConfirm).toBe(true);
    // A pasted copy (ledger written for another card) starts clean: not "again".
    const copy = { ...r, id: 'rz2' };
    expect(resizeQuote(copy, [imp, copy], [wire('imp', 'rz2')]).again).toBe(0);
  });

  it('Run again on a done Extend confirms and prices every picture again', () => {
    const imp = importNode('imp', 3);
    const edges = [wire('imp', 'rz')];
    const r0 = resize('rz', { fit: 'extend', model: PRO, outputSize: '2K' });
    const key = nodeFingerprint(r0, [imp, r0], edges);
    const r = { ...r0, variants: [{ id: 'v', label: 'v', createdAt: 1, image: PNG, meta: { [RUN_KEY_META]: key, [RAN_KEY_META]: key } } as NodeVariant] };
    expect(quoteRun([imp, r], edges).nodes.rz.action).toBe('skip');
    const again = quoteRun([imp, r], edges, { again: true });
    expect(again.nodes.rz).toMatchObject({ again: true, why: RUN_AGAIN, runs: 3 });
    expect(again.needsConfirm).toBe(true);
    expect(again.againUsd).toBeCloseTo(resizeQuote(r0, [imp, r0], edges).usd, 12);
  });

  // R18 integrate: P-PLAN-1 landed — the REAL runner now makes only the priced items and stamps item keys (was: the whole
  // batch again, 3 calls for 1 new picture; this test pinned that pre-P-PLAN-1 state).
  it('with the real runner: adding 1 picture to a done batch of 2 = exactly 1 call, quoted as 1', async () => {
    usePipelineStore.setState({ nodes: [importNode('imp', 2), resize('rz', { fit: 'extend', model: NB3, outputSize: '2K' })], edges: [wire('imp', 'rz')] });
    const q1 = quoteRun(S().nodes, S().edges);
    await S().runAll('k', { approvedUsd: q1.usd });
    expect(modelCalls()).toBe(2);
    expect(S().nodes.find((n) => n.id === 'rz')!.variants.every((v) => typeof v.meta?.itemKey === 'string')).toBe(true);
    expect((await S().runAll('k')).status).not.toBe('needs-confirm');
    expect(modelCalls()).toBe(2); // up to date: 0 calls
    usePipelineStore.setState({ nodes: S().nodes.map((n) => (n.id === 'imp' ? { ...n, variants: [...n.variants, pic('imp', 3)] } : n)) });
    const q3 = quoteRun(S().nodes, S().edges);
    expect(q3.nodes.rz.runs).toBe(1);
    await S().runAll('k', { approvedUsd: q3.usd });
    expect(modelCalls()).toBe(3);
    expect(isUpToDate(S().nodes.find((n) => n.id === 'rz')!, S().nodes, S().edges)).toBe(true);
  });
});

describe("existing cards: freshness and run keys unchanged", () => {
  const HEAD_SAVE_IDS = ['saveTo', 'subfolder', 'folder', 'nameTemplate', 'format', 'quality'];
  const headFingerprint = (n: PipelineNode, edges: string[] = []) => hashKey(JSON.stringify([n.type,
    Object.keys(n.params).sort().filter((k) => k !== 'confirmAbove' && !k.startsWith('__') && !HEAD_SAVE_IDS.includes(k)).map((k) => [k, n.params[k]]), edges]));
  const OLD: Record<string, Record<string, unknown>> = {
    user: USER_CARD,
    crop: { ...USER_CARD, fit: 'crop', model: undefined },
    letterbox: { ...USER_CARD, fit: 'fit' },
    legacy: { size: '16:9', resolution: '2K', placement: { x: 0.5, y: 0.5, scale: 1 }, model: PRO, temperature: 1, seed: -1, saveTo: 'library' },
  };

  it.each(Object.keys(OLD))('%s: fingerprint = HEAD formula (Save params out, also in the free modes); stamped = up to date, 0 runs', (name) => {
    const params = Object.fromEntries(Object.entries(OLD[name]).filter(([, v]) => v !== undefined));
    const n = { ...resize('old', {}), params } as PipelineNode;
    expect(nodeFingerprint(n, [n], [])).toBe(headFingerprint(n));
    for (const k of HEAD_SAVE_IDS) if (k in params) expect(isSaveOnlyParam(n, k)).toBe(true);
    const stamped = { ...n, variants: [{ id: 'v', label: 'v', createdAt: 1, image: PNG, meta: { [RUN_KEY_META]: nodeFingerprint(n, [n], []) } } as NodeVariant] };
    expect(isUpToDate(stamped, [stamped], [])).toBe(true);
    const q = quoteRun([stamped], []);
    expect([q.nodes.old.action, q.runs, q.usd]).toEqual(['skip', 0, 0]);
    // Not stamped (an edit since the run, no item keys on its versions): runs, as at HEAD.
    const stale = { ...stamped, variants: [{ ...stamped.variants[0], meta: { [RUN_KEY_META]: 'old-stamp' } }] };
    expect(isUpToDate(stale, [stale], [])).toBe(false);
  });
});

describe('N3: the card names the model that really runs — no false fallback', () => {
  const version = (model: string, snapshot: Record<string, unknown>): NodeVariant =>
    ({ id: 'v', label: 'v', createdAt: 1, image: PNG, paramsSnapshot: snapshot, meta: { model } } as NodeVariant);

  it('the user card (Pro) says Nano Banana Pro and its Pro version is not a "fallback"', () => {
    const n = resize('rz', USER_CARD, [version(PRO, USER_CARD)]);
    expect(cardModel(n)?.apiModel).toBe(PRO);
    expect(cardModel(n)?.short).toMatch(/Pro/);
    expect(answeredBy(n, cardModel(n))).toBeUndefined();
  });
  it('NB3 card → Nano Banana 3; a card with no stored model ran on Pro → Pro; free → no model', () => {
    expect(cardModel(resize('a', { fit: 'extend', model: NB3 }))?.apiModel).toBe(NB3);
    const unset = resize('b', { fit: 'extend' });
    delete unset.params.model;
    expect(cardModel(unset)?.apiModel).toBe(PRO);
    expect(cardModel(resize('c', { fit: 'crop', model: PRO }))).toBeUndefined();
  });
  it('a REAL fallback (asked Pro, Nano Banana 2 answered) is still reported', () => {
    const n = resize('rz', USER_CARD, [version(NB2, USER_CARD)]);
    expect(answeredBy(n, cardModel(n))?.apiModel).toBe(NB2);
  });
  it('a version made before a model switch is not a fallback', () => {
    const n = resize('rz', { ...USER_CARD, model: NB3 }, [version(PRO, USER_CARD)]);
    expect(answeredBy(n, cardModel(n))).toBeUndefined();
  });
});

describe('item price helper', () => {
  it('free params → $0 whatever the size; NB3 masked is billed at 2K even for a 1K output', () => {
    expect(resizeItemPrice({ fit: 'scale' }, { w: 10, h: 10 }).usd).toBe(0);
    expect(runUsd(resizeCallOf(NB3, '1K'), 1200, 1)).toBeCloseTo(runUsd(resizeCallOf(NB3, '2K'), 1200, 1), 12);
    expect(resizeCallOf('some-unknown-model', '2K').model).toBe(PRO);
  });
});
