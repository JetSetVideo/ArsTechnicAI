// R15 FIX lane RUN — ADV-01 (a run WARNING never blocks freshness; any paid re-run of unchanged inputs is confirmed),
// ADV-03 (save-only params never re-pay the model), BRK-01 (an approved run never spends past a card's quoted share),
// BRK-05 (free re-runs say "free"), RP-2 (real confirm state, plain blocked wording). fetch is faked, paid calls counted.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PRICE_GREW, usePipelineStore } from '../../stores/pipelineStore';
import { useToastStore } from '../../stores/toastStore';
import { useUserStore } from '../../stores/userStore';
import { addRefs } from '../../lib/bible/edit';
import { withBible } from '../../lib/bible/legacy';
import {
  isSaveOnlyParam, isUpToDate, nodeFingerprint, quoteRun, RAN_BEFORE, RAN_KEY_META, RUN_AGAIN, RUN_AGAIN_FREE, RUN_KEY_META,
} from '../../lib/pipeline/runQuote';
import type { PipelineNode } from '../../types/pipeline';
import { PNG, edge, mara, node } from './bible-fixtures';

let n = 0;
const ids = (p: string) => `${p}-${++n}`;
const S = () => usePipelineStore.getState();
const src = (f: string) => readFileSync(join(process.cwd(), f), 'utf8');
const project = () => useUserStore.getState().currentProject?.name;
const quote = (again = false, only?: string[]) => quoteRun(S().nodes, S().edges, { project: project(), again, only });
const get = (id: string) => S().nodes.find((x) => x.id === id)!;

let calls: { url: string; body: Record<string, unknown> }[] = [];
let refuseSave = false;
let onGenerate: (() => void) | null = null;
const paid = () => calls.filter((c) => c.url.includes('/api/pipeline/generate')).length;

beforeEach(() => {
  S().clearAll();
  usePipelineStore.setState({ runningNodeIds: [], isRunning: false } as never);
  useToastStore.setState({ toasts: [] } as never);
  calls = [];
  refuseSave = false;
  onGenerate = null;
  vi.stubGlobal('fetch', vi.fn(async (u: string, init?: RequestInit) => {
    const url = String(u);
    const body = JSON.parse(String(init?.body ?? '{}'));
    calls.push({ url, body });
    if (url.includes('/api/pipeline/save-output')) {
      if (refuseSave) return new Response(JSON.stringify({ error: 'Local folders are available to the machine owner only' }), { status: 403 });
      const fileName = `${String(body.stem).replace('{v}', String(calls.length))}.${body.format}`;
      return new Response(JSON.stringify({ fileName, url: `/generated/${fileName}`, outputPath: `/lib/${fileName}`, folder: '/lib', width: 8, height: 8 }), { status: 200 });
    }
    onGenerate?.();
    return new Response(JSON.stringify({ dataUrl: PNG, model: 'gemini-3.1-flash-image' }), { status: 200 });
  }));
});
afterEach(() => { S().clearAll(); vi.unstubAllGlobals(); });

/** Character with TWO refs and NO hero master → the Sheet run warns "No hero master approved…" (ADV-01 scene). */
function warnedScene(params: Record<string, unknown> = {}) {
  const b = addRefs(mara(), [{ url: `${PNG}#1` }, { url: `${PNG}#2` }], ids);
  const char = withBible(node('char', 'character-profile'), b);
  const sheet = node('sheet', 'character-sheet-gen', [], { params: { layout: 'turnaround', ...params } });
  usePipelineStore.setState({ nodes: [char, sheet], edges: [edge('char', 'sheet', 'character', 'character', 'character')] });
}

describe('ADV-01 — a warned card becomes up to date; re-paying unchanged inputs always asks', () => {
  it('loop quote → runAll → quote on a warned Sheet: 1 paid call, then up to date, plain Run pays 0, again asks', async () => {
    warnedScene();
    const q1 = quote();
    expect(q1.nodes.sheet).toMatchObject({ action: 'run', paid: true, runs: 1 });
    expect((await S().runAll('k', { approvedUsd: q1.usd })).status).toBe('ran');
    expect(paid()).toBe(1);
    expect(get('sheet').error).toMatch(/No hero master approved/); // the warning is kept for the card to show
    expect(get('sheet').status).toBe('done');
    expect(isUpToDate(get('sheet'), S().nodes, S().edges)).toBe(true); // …but it does not block freshness

    for (let i = 0; i < 3; i += 1) {
      const q = quote();
      expect(q.runnable).toBe(0);
      expect(q.needsConfirm).toBe(false);
      expect((await S().runAll('k')).status).toBe('ran');
      expect(paid()).toBe(1); // never re-paid silently
    }
    const again = quote(true);
    expect(again.nodes.sheet).toMatchObject({ action: 'run', again: true, why: RUN_AGAIN });
    expect(again.needsConfirm).toBe(true);
    expect((await S().runAll('k', { again: true } as never)).status).toBe('needs-confirm');
    expect(paid()).toBe(1);
  });

  it('a warning AFTER the output (refused save) leaves it not up to date, but a plain Run is a confirmed re-pay', async () => {
    warnedScene();
    refuseSave = true;
    await S().runAll('k', { approvedUsd: quote().usd });
    expect(paid()).toBe(1);
    expect(get('sheet').error).toMatch(/Not saved/);
    const v = get('sheet').variants[0];
    expect(v.meta?.[RUN_KEY_META]).toBeUndefined();
    expect(typeof v.meta?.[RAN_KEY_META]).toBe('string');
    const q = quote();
    expect(q.nodes.sheet).toMatchObject({ action: 'run', again: true, why: RAN_BEFORE });
    expect(q.usd).toBeLessThan(q.limit);
    expect(q.needsConfirm).toBe(true); // under the limit and still asks
    expect((await S().runAll('k')).status).toBe('needs-confirm');
    expect(paid()).toBe(1);
    // A real change is a normal run again (not "paid again").
    S().setParam('sheet', 'layout', 'expressions');
    expect(quote().nodes.sheet.again).toBeUndefined();
  });

  it('runNode stamps runKey only when the run is clean or its warnings came before any output', () => {
    const store = src('stores/pipelineStore.ts');
    expect(store).toMatch(/RUN_OUTCOME\.set\(id, \{ clean: !afterOutput && !stopHit, error: warning \}\)/);
    expect(store).toMatch(/\[RAN_KEY_META\]: stamp/);
  });
});

describe('ADV-03 — save-only params never change a PAID card\'s fingerprint', () => {
  it('re-naming / moving / re-formatting a done Sheet keeps it up to date (0 paid calls)', async () => {
    warnedScene();
    await S().runAll('k', { approvedUsd: quote().usd });
    expect(paid()).toBe(1);
    S().setParam('sheet', 'nameTemplate', 'Hero_{v}');
    S().setParam('sheet', 'saveTo', 'folder');
    S().setParam('sheet', 'folder', '~/Pictures/Sheets');
    S().setParam('sheet', 'format', 'webp');
    expect(isUpToDate(get('sheet'), S().nodes, S().edges)).toBe(true);
    expect(quote().runnable).toBe(0);
    await S().runAll('k');
    expect(paid()).toBe(1);
  });

  it('stamps written before the fix (save params hashed) are still accepted — no one-time silent re-pay', async () => {
    warnedScene({ nameTemplate: 'Old_{v}' });
    await S().runAll('k', { approvedUsd: quote().usd });
    const sheet = get('sheet');
    const legacy = nodeFingerprint(sheet, S().nodes, S().edges, { withSaveParams: true });
    expect(legacy).not.toBe(nodeFingerprint(sheet, S().nodes, S().edges));
    usePipelineStore.setState({ nodes: S().nodes.map((x) => (x.id !== 'sheet' ? x : {
      ...x, variants: [{ ...x.variants[0], meta: { ...x.variants[0].meta, [RUN_KEY_META]: legacy, [RAN_KEY_META]: undefined } }, ...x.variants.slice(1)],
    })) });
    expect(isUpToDate(get('sheet'), S().nodes, S().edges)).toBe(true);
  });

  it('only paid cards: a free Resize still re-runs (its run IS the save); a Prompt\'s writing Format is not a save param', () => {
    const resize = node('r', 'resize') as PipelineNode;
    const sheet = node('s', 'character-sheet-gen') as PipelineNode;
    expect(isSaveOnlyParam(resize, 'nameTemplate')).toBe(false);
    for (const k of ['nameTemplate', 'saveTo', 'folder', 'format']) expect(isSaveOnlyParam(sheet, k)).toBe(true);
    expect(isSaveOnlyParam(sheet, 'variantCount')).toBe(false);
    expect(isSaveOnlyParam(node('p', 'prompt', [], { params: { generationMode: 'draft' } }), 'format')).toBe(false);
  });
});

describe('BRK-01 — an approved run never spends past a card\'s quoted share', () => {
  /** Sheet A → Sheet B (Face ref). B grows from 1 to 6 pictures while A is running. */
  function chain() {
    let b = addRefs(mara(), [{ url: `${PNG}#1` }], ids);
    b = { ...b, heroRefId: b.refs[0].id };
    const char = withBible(node('char', 'character-profile'), b);
    const a = node('a', 'character-sheet-gen', [], { params: { layout: 'turnaround' } });
    const bb = node('b', 'character-sheet-gen', [], { params: { layout: 'turnaround', variantCount: 1 } });
    usePipelineStore.setState({
      nodes: [char, a, bb],
      edges: [edge('char', 'a', 'character', 'character', 'character'), edge('char', 'b', 'character', 'character', 'character'), edge('a', 'b', 'ref', 'image', 'sheet')],
    });
  }

  it('a card whose price grows mid-run is refused (0 calls for it), named in a toast, and the outcome lists it', async () => {
    chain();
    const q = quote();
    expect(q.runs).toBe(2);
    onGenerate = () => { if (get('b').params.variantCount === 1) S().setParam('b', 'variantCount', 6); };
    const r = await S().runAll('k', { approvedUsd: q.usd });
    expect(paid()).toBe(1); // A only — B's 6 calls never sent
    expect(r).toMatchObject({ status: 'ran', priceGrew: ['b'] });
    expect(get('b').status).toBe('error');
    expect(get('b').error?.startsWith(PRICE_GREW)).toBe(true);
    expect(useToastStore.getState().toasts.some((t) => /more than you approved/.test(t.title ?? ''))).toBe(true);
    // The next quote shows the new price (6 runs); runAll with the OLD approval refuses.
    const q2 = quote();
    expect(q2.nodes.b.runs).toBe(6);
  });

  it('a card within its share (+5 %) runs normally', async () => {
    chain();
    const q = quote();
    await S().runAll('k', { approvedUsd: q.usd });
    expect(paid()).toBe(2);
    expect(get('b').error ?? '').not.toMatch(PRICE_GREW);
  });

  it('the store re-prices at runAll AND right before a runner reads the card', () => {
    const store = src('stores/pipelineStore.ts');
    expect(store).toMatch(/RUN_APPROVALS\.set\(id, q\.usd\)/);
    expect(store).toMatch(/const grewNow = priceGrewRefusal\(id, runState\.nodes, runState\.edges\)/);
    expect(store).toMatch(/node: runState\.nodes\.find\(\(n\) => n\.id === id\) \?\? node/);
  });
});

describe('BRK-05 / RP-2 wording and states', () => {
  it('a FREE card in a Run again quote says "already done — free"; a paid one "paid again"', async () => {
    let b = addRefs(mara(), [{ url: `${PNG}#1` }], ids);
    b = { ...b, heroRefId: b.refs[0].id };
    usePipelineStore.setState({
      nodes: [withBible(node('char', 'character-profile'), b), node('sheet', 'character-sheet-gen', [], { params: { layout: 'turnaround' } })],
      edges: [edge('char', 'sheet', 'character', 'character', 'character')],
    });
    await S().runAll('k', { approvedUsd: quote().usd });
    const sel = quote(true, ['char']);
    expect(sel.nodes.char).toMatchObject({ action: 'run', again: true, why: RUN_AGAIN_FREE, usd: 0 });
    expect(quote(true).nodes.sheet.why).toBe(RUN_AGAIN);
  });

  it('RunTargetButton: confirm look while the dialog is open; "Nothing can run" instead of "0 cards"', () => {
    const btn = src('components/workshop/flow/RunTargetButton.tsx');
    expect(btn).toMatch(/const shownState: RunButtonState = ask && baseState !== 'running' \? 'confirm' : baseState;/);
    expect(btn).toMatch(/data-run-state=\{shownState\}/);
    expect(btn).toMatch(/nothingCanRun \? 'Nothing can run'/);
  });
});
