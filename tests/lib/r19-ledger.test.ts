// R19 lane LEDGER (P5, NODE-AUDIT fix 7 / M4) — the shared made ledger (lib/pipeline/madeLedger.ts) extracted from
// Generate/Resize with no behaviour change, and per-item keys for the Nano Banana 3 tools: a resume after Stop, a
// re-run with one changed picture or one more map pays only what is missing. The REAL runner + store run with a
// counting fake NB3 call (no fetch, no spend).
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { usePipelineStore, withRunApproval } from '../../stores/pipelineStore';
import * as ledger from '../../lib/pipeline/madeLedger';
import * as gen from '../../lib/pipeline/runners/generate';
import { registerRunner } from '../../lib/pipeline/runners';
import { makeNb3Runner, nb3Items, type Nb3RunnerDeps } from '../../lib/pipeline/runners/nb3';
import { isUpToDate, nodeFingerprint, quoteRun, RUN_KEY_META } from '../../lib/pipeline/runQuote';
import { requestExpandStop } from '../../lib/expand/client';
import { PIPELINE_NODE_DEFS, defaultParams } from '../../lib/pipeline/catalog';
import type { Nb3Result } from '../../lib/nb3/server';
import type { NodeVariant, PipelineEdge, PipelineNode } from '../../types/pipeline';
import { PNG } from './bible-fixtures';

const S = () => usePipelineStore.getState();
const pic = (id: string, i: number, image = `${PNG}#${id}${i}`): NodeVariant =>
  ({ id: `${id}-p${i}`, label: `p${i}`, createdAt: i, image, meta: { imported: true, name: `p${i}.png`, width: 1000, height: 1000 } } as NodeVariant);
const importNode = (id: string, n: number): PipelineNode => ({
  id, type: 'import', stage: 'visual', title: 'Import', slot: 0, x: 0, y: 0, status: 'idle', outputAll: n > 1,
  params: { kind: n > 1 ? 'pictures' : 'picture' }, variants: Array.from({ length: n }, (_, i) => pic(id, i + 1)),
} as PipelineNode);
const tool = (id: string, type: string, params: Record<string, unknown> = {}): PipelineNode => ({
  id, type, stage: 'visual', title: PIPELINE_NODE_DEFS[type].title, slot: 1, x: 300, y: 0, status: 'idle',
  params: { ...defaultParams(PIPELINE_NODE_DEFS[type]), ...params }, variants: [],
} as PipelineNode);
const wire = (from: string, to: string): PipelineEdge => ({ id: `e-${from}-${to}`, from, fromPort: 'out', to, toPort: 'image', type: 'image' } as PipelineEdge);

let calls: { op: { kind: string; perceive?: string; size?: string }; image?: string }[] = [];
let onCall: (i: number) => void = () => {};
const deps: Nb3RunnerDeps = {
  call: async (body) => {
    calls.push(body as never);
    onCall(calls.length);
    const op = (body as { op: { kind: string } }).op;
    return {
      kind: op.kind, model: 'gemini-nano-banana-3', cost: 0.05, estimated: false,
      images: [{ url: `/generated/nb3-r19-${calls.length}.png`, mime: 'image/png', width: 2048, height: 2048, bytes: 1 }],
      tokens: { input: 1, outputText: 0, outputImage: 1, thoughts: 0, searches: 0 },
    } as unknown as Nb3Result;
  },
  prepareMask: async () => null,
  toDataUrl: async (src) => src,
};
const TYPES = ['upscale', 'nb3-depth', 'edit-restyle'];
const card = (id: string) => S().nodes.find((n) => n.id === id)!;
const pending = (id: string) => ledger.madeState(card(id), nb3Items(card(id), S().nodes, S().edges).items).pending;

beforeEach(() => {
  S().clearAll();
  usePipelineStore.setState({ runningNodeIds: [], isRunning: false } as never);
  calls = []; onCall = () => {};
  for (const t of TYPES) registerRunner(t, makeNb3Runner(t, deps));
});
afterEach(() => { S().clearAll(); });

describe('P5 shared ledger: extracted from Generate with no behaviour change', () => {
  it('Generate re-exports THE shared functions (store, runQuote and tests keep their imports)', () => {
    expect(gen.hashKey).toBe(ledger.hashKey);
    expect(gen.madeKeys).toBe(ledger.madeKeys);
    expect(gen.withMade).toBe(ledger.withMade);
    expect(gen.madeKeysBefore17).toBe(ledger.madeKeysBefore17);
    expect(gen.MADE_PARAM).toBe('__made');
    expect(gen.MADE_CAP).toBe(2000);
  });
  it('hashKey is byte-identical to the R16 one (every stored item key keeps matching)', () => {
    // Golden values printed by `git show 360eed5:lib/pipeline/runners/generate.ts` hashKey (FNV-1a + djb2, base 36).
    expect(ledger.hashKey('')).toBe('ztntfp45h');
    expect(ledger.hashKey('abc')).toBe('7aigaz375fut');
    expect(ledger.hashKey('["a",1]')).toBe('931ltfz28bsv');
    expect(ledger.hashKey('x'.repeat(5000))).toBe('r0nrad10ye5fp');
  });
  it('withMade / madeKeys / madeKeysBefore17 behave as before (own card only, r17 mark, cap, same object when nothing new)', () => {
    const n = { id: 'g1', params: { a: 1 } as Record<string, unknown> };
    const p1 = ledger.withMade(n, ['k1', 'k2']);
    expect(p1.__made).toEqual({ of: 'g1', keys: ['k1', 'k2'], r17: 'k1' });
    expect(ledger.withMade({ id: 'g1', params: p1 }, ['k1'])).toBe(p1);
    expect(ledger.madeKeys({ id: 'copy', params: p1 })).toEqual([]);
    const old = { id: 'g1', params: { __made: { of: 'g1', keys: ['o1', 'o2', 'n1'], r17: 'n1' } } };
    expect(ledger.madeKeysBefore17(old)).toEqual(['o1', 'o2']);
    const big = ledger.withMade({ id: 'g1', params: {} }, Array.from({ length: 2005 }, (_, i) => `k${i}`));
    expect((big.__made as { keys: string[] }).keys).toHaveLength(2000);
  });
  it('keepsMadeLedger: Generate + Resize as before, plus every NB3 tool type a runner was made for', () => {
    expect(ledger.keepsMadeLedger('generate')).toBe(true);
    expect(ledger.keepsMadeLedger('image-expand')).toBe(true);
    for (const t of TYPES) expect(ledger.keepsMadeLedger(t)).toBe(true);
    expect(ledger.keepsMadeLedger('prompt')).toBe(false);
    expect(ledger.madeOfVersion('upscale', { meta: { itemKey: 'x' } })).toEqual(['x']);
    expect(ledger.madeOfVersion('prompt', { meta: { itemKey: 'x' } })).toBeNull();
  });
});

describe('P5 NB3 tools: per-item keys, resume pays only what is missing (REAL runner + store)', () => {
  it('Import of 3 → Upscale: 3 calls, every version keyed; Stop after 1 → resume = exactly 2 calls', async () => {
    usePipelineStore.setState({ nodes: [importNode('imp', 3), tool('up', 'upscale')], edges: [wire('imp', 'up')] });
    expect(pending('up')).toHaveLength(3);
    onCall = (i) => { if (i === 1) requestExpandStop('up'); };
    await S().runNode('up', 'k');
    expect(calls).toHaveLength(1);
    expect(pending('up')).toHaveLength(2);
    onCall = () => {};
    await S().runNode('up', 'k');
    expect(calls).toHaveLength(3); // only the 2 missing pictures
    expect(calls.slice(1).map((c) => c.image)).toEqual([`${PNG}#imp2`, `${PNG}#imp3`]);
    expect(card('up').variants.map((v) => typeof v.meta?.itemKey)).toEqual(['string', 'string', 'string']);
    expect(pending('up')).toHaveLength(0);
    expect(new Set(card('up').variants[0].meta?.doneItems as string[])).toEqual(new Set(nb3Items(card('up'), S().nodes, S().edges).items.map((it) => it.key)));
  });

  it('one changed picture in a done batch → 1 call (the others are made); a deliberate Run again re-makes all', async () => {
    usePipelineStore.setState({ nodes: [importNode('imp', 3), tool('up', 'upscale')], edges: [wire('imp', 'up')] });
    await S().runNode('up', 'k');
    expect(calls).toHaveLength(3);
    usePipelineStore.setState({ nodes: S().nodes.map((n) => (n.id === 'imp'
      ? { ...n, variants: n.variants.map((v) => (v.id === 'imp-p2' ? { ...v, image: `${PNG}#changed` } : v)) } : n)) });
    expect(pending('up')).toHaveLength(1);
    await S().runNode('up', 'k');
    expect(calls).toHaveLength(4);
    expect(calls[3].image).toBe(`${PNG}#changed`);
    // Every item on the card = a confirmed Run again from the toolbar: the whole batch is made again (3 calls).
    // R19 INTEGRATE: a bare runNode on a done card is refused by SPEND's store backstop; the toolbar's confirmed
    // Run again gives the approval (withRunApproval = the same RUN_APPROVALS entry runAll sets).
    await withRunApproval('up', () => S().runNode('up', 'k'));
    expect(calls).toHaveLength(7);
  });

  it('a re-import of the same picture (same content, new version id) is made already — 0 calls for it', async () => {
    usePipelineStore.setState({ nodes: [importNode('imp', 2), tool('up', 'upscale')], edges: [wire('imp', 'up')] });
    await S().runNode('up', 'k');
    usePipelineStore.setState({ nodes: S().nodes.map((n) => (n.id === 'imp'
      ? { ...n, variants: [pic('imp', 9, `${PNG}#imp1`), ...n.variants.filter((v) => v.id !== 'imp-p1'), pic('imp', 3)] } : n)) });
    expect(pending('up')).toHaveLength(1);
    await S().runNode('up', 'k');
    expect(calls).toHaveLength(3);
    expect(calls[2].image).toBe(`${PNG}#imp3`);
  });

  it('Depth & Maps: one more map on a done card = 1 call (per-call items)', async () => {
    usePipelineStore.setState({ nodes: [importNode('imp', 1), tool('dm', 'nb3-depth', { maps: ['depth'] })], edges: [wire('imp', 'dm')] });
    await S().runNode('dm', 'k');
    expect(calls.map((c) => c.op.perceive)).toEqual(['depth']);
    usePipelineStore.setState({ nodes: S().nodes.map((n) => (n.id === 'dm' ? { ...n, params: { ...n.params, maps: ['depth', 'normals'] } } : n)) });
    await S().runNode('dm', 'k');
    expect(calls.map((c) => c.op.perceive)).toEqual(['depth', 'normals']);
  });

  it('a title or name change is not in the key (no re-pay); a sent param is (pays)', async () => {
    usePipelineStore.setState({ nodes: [importNode('imp', 1), tool('rs', 'edit-restyle')], edges: [wire('imp', 'rs')] });
    await S().runNode('rs', 'k');
    const k1 = nb3Items(card('rs'), S().nodes, S().edges).items[0].key;
    usePipelineStore.setState({ nodes: S().nodes.map((n) => (n.id === 'rs' ? { ...n, title: 'Renamed' } : n.id === 'imp' ? { ...n, title: 'Other' } : n)) });
    expect(nb3Items(card('rs'), S().nodes, S().edges).items[0].key).toBe(k1);
    usePipelineStore.setState({ nodes: S().nodes.map((n) => (n.id === 'rs' ? { ...n, params: { ...n.params, size: '4K' } } : n)) });
    expect(nb3Items(card('rs'), S().nodes, S().edges).items[0].key).not.toBe(k1);
  });

  it('the same picture twice in one batch = two items (~2), both paid once, then made', async () => {
    const imp = importNode('imp', 2);
    imp.variants[1] = { ...imp.variants[1], image: imp.variants[0].image };
    usePipelineStore.setState({ nodes: [imp, tool('up', 'upscale')], edges: [wire('imp', 'up')] });
    const keys = nb3Items(card('up'), S().nodes, S().edges).items.map((it) => it.key);
    expect(keys[1]).toBe(`${keys[0]}~2`);
    onCall = (i) => { if (i === 1) requestExpandStop('up'); };
    await S().runNode('up', 'k');
    onCall = () => {};
    await S().runNode('up', 'k');
    expect(calls).toHaveLength(2);
    expect(pending('up')).toHaveLength(0);
  });

  it('the quote side: pending items × their estimate = what the runner sends', async () => {
    usePipelineStore.setState({ nodes: [importNode('imp', 3), tool('up', 'upscale')], edges: [wire('imp', 'up')] });
    onCall = (i) => { if (i === 1) requestExpandStop('up'); };
    await S().runNode('up', 'k');
    onCall = () => {};
    const left = pending('up');
    const before = calls.length;
    await S().runNode('up', 'k');
    expect(calls.length - before).toBe(left.length);
    expect(left.every((it) => it.usd > 0)).toBe(true);
  });
});

describe('P5: existing NB3 cards keep their freshness (fixtures made before R19, no item keys)', () => {
  const oldVersion = (stamp?: string): NodeVariant => ({
    id: 'old-1', label: 'Picture · Upscale 2K', createdAt: 1, image: '/generated/nb3-old-upscale-0.png',
    meta: { model: 'gemini-nano-banana-3', nb3: 'upscale', nodeType: 'upscale', ...(stamp ? { [RUN_KEY_META]: stamp, ranKey: stamp } : {}) },
  } as NodeVariant);

  it('a done pre-R19 card stamped with runKey stays "done, nothing changed" (quote + isUpToDate unchanged)', () => {
    const imp = importNode('imp', 1);
    const up = tool('up', 'upscale');
    const stamp = nodeFingerprint(up, [imp, up], [wire('imp', 'up')]);
    const done = { ...up, status: 'done', variants: [oldVersion(stamp)] } as PipelineNode;
    usePipelineStore.setState({ nodes: [imp, done], edges: [wire('imp', 'up')] });
    expect(isUpToDate(card('up'), S().nodes, S().edges)).toBe(true);
    expect(quoteRun(S().nodes, S().edges).nodes.up).toMatchObject({ action: 'skip', why: 'done, nothing changed' });
  });

  it('a pre-R19 card with no item keys runs in full (as before) and its new versions are keyed from then on', async () => {
    const imp = importNode('imp', 2);
    const up = { ...tool('up', 'upscale'), status: 'done', variants: [oldVersion()] } as PipelineNode;
    usePipelineStore.setState({ nodes: [imp, up], edges: [wire('imp', 'up')] });
    expect(pending('up')).toHaveLength(2);
    await S().runNode('up', 'k');
    expect(calls).toHaveLength(2);
    expect(card('up').variants.filter((v) => typeof v.meta?.itemKey === 'string')).toHaveLength(2);
    expect(card('up').variants.some((v) => v.id === 'old-1')).toBe(true);
  });

  it('a runner called without the graph (older hand-built contexts) behaves exactly as before', async () => {
    const versions: NodeVariant[] = [];
    await makeNb3Runner('upscale', deps)({
      node: tool('u2', 'upscale'), apiKey: 'k', texts: {},
      pictures: [{ src: `${PNG}#x`, nodeId: 'imp', variantId: 'v', port: 'image', title: 'Import', width: 1000, height: 1000 }],
      addVersion: (v) => { const out = { ...v, id: `v${versions.length}`, createdAt: 0 } as NodeVariant; versions.push(out); return out; },
      progress: () => {}, stopped: () => false,
    });
    expect(calls).toHaveLength(1);
    expect(typeof versions[0].meta?.itemKey).toBe('string');
  });
});
