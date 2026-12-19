// R15 lane RUN — RP-1 \"Run again · N cards\" (D1: never re-pay silently, but never a dead button) and RP-2 (six button
// states, hugging width, blocked count beside the label). No network: fetch is faked and every paid call is counted.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { usePipelineStore } from '../../stores/pipelineStore';
import { useToastStore } from '../../stores/toastStore';
import { useUserStore } from '../../stores/userStore';
import { clearGenerateApprovals } from '@/lib/pipeline/runners/generate';
import {
  canRunAgain, CONFIRM_ARM_MS, isDeliberateConfirm, nothingToRunReason, quoteRun, runButtonState, RUN_AGAIN, UP_TO_DATE_REASON,
  type RunQuote,
} from '@/lib/pipeline/runQuote';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
interface Call { url: string; body: any }
function fakeFetch(calls: Call[]) {
  return (async (url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}'));
    calls.push({ url: String(url), body });
    const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => data }) as Response;
    if (url === '/api/pipeline/generate') return ok(body.kind === 'text' ? { text: 'alt', model: 'gemini-3.8-flash' } : { dataUrl: PNG, model: 'gemini-3.1-flash-image' });
    if (url === '/api/pipeline/save-output') return ok({ fileName: `${body.stem}.${body.format}`, outputPath: `/lib/${body.stem}.${body.format}`, folder: '/lib', url: `/generated/${body.stem}.${body.format}` });
    return { ok: false, status: 404, json: async () => ({ error: 'nope' }) } as Response;
  }) as unknown as typeof fetch;
}
const paid = (calls: Call[]) => calls.filter((c) => c.url === '/api/pipeline/generate').length;

function reset() {
  usePipelineStore.setState({
    nodes: [], edges: [], pendingEdge: null, selectedId: null, openStages: [], collapsedStages: [], runningNodeIds: [], isRunning: false,
  } as never);
  useToastStore.setState({ toasts: [] } as never);
  clearGenerateApprovals();
}
const st = () => usePipelineStore.getState();
const project = () => useUserStore.getState().currentProject?.name;
const quoteNow = (again = false, only?: string[]) => quoteRun(st().nodes, st().edges, { project: project(), again, only });
/** One Generate, 2 runs at 1K (≈ $0.13 — under the $1 limit). */
function oneGenerate(what = 'a red kite', count = 2): string {
  const id = st().addNode('generate')!.id;
  st().setParam(id, 'model', 'nb2'); // R17 OPTIONS (GX-9/L6): new cards default to NB3 (other route); these tests fake the NB2 route
  st().setParam(id, 'instruction', what);
  st().setParam(id, 'variantCount', count);
  return id;
}
const opts = (o: Record<string, unknown>) => o as { approvedUsd?: number; only?: readonly string[] };

describe('RP-1 quoteRun({ again })', () => {
  beforeEach(reset);
  afterEach(() => vi.unstubAllGlobals());

  it('an up-to-date canvas: plain quote is nothing (up to date); again quote re-runs every done card, priced, always confirmed', async () => {
    const calls: Call[] = [];
    vi.stubGlobal('fetch', fakeFetch(calls));
    const g = oneGenerate();
    expect((await st().runAll('k')).status).toBe('ran');
    expect(paid(calls)).toBe(2);

    const plain = quoteNow();
    expect(plain).toMatchObject({ runnable: 0, usd: 0, again: false, againCount: 0, needsConfirm: false });
    expect(nothingToRunReason(plain, st().nodes, [])).toBe(UP_TO_DATE_REASON);

    const again = quoteNow(true);
    expect(again.nodes[g]).toMatchObject({ action: 'run', again: true, why: RUN_AGAIN, runs: 2 });
    expect(again.usd).toBeGreaterThan(0);
    expect(again.usd).toBeLessThan(again.limit); // under the $1 limit…
    expect(again).toMatchObject({ runnable: 1, againCount: 1, runs: 2, needsConfirm: true }); // …and still asks (D1)
    expect(again.againUsd).toBeCloseTo(again.usd, 9);
    expect(canRunAgain(again)).toBe(true);
    expect(runButtonState({ nodeCount: 1, anyRunning: false, quote: plain, nothing: UP_TO_DATE_REASON, againQuote: again })).toBe('again');
  });

  it('runAll({ again }) refuses without approval (0 calls), spends exactly the quoted runs with it, then is up to date again', async () => {
    const calls: Call[] = [];
    vi.stubGlobal('fetch', fakeFetch(calls));
    const g = oneGenerate('a blue boat', 3);
    await st().runAll('k');
    expect(paid(calls)).toBe(3);
    const before = st().nodes.find((n) => n.id === g)!.variants.length;

    // A plain Run pipeline on an up-to-date canvas spends nothing (unchanged W10 rule).
    expect((await st().runAll('k')).status).toBe('ran');
    expect(paid(calls)).toBe(3);

    const q = quoteNow(true);
    const refused = await st().runAll('k', opts({ again: true }));
    expect(refused.status).toBe('needs-confirm');
    expect(paid(calls)).toBe(3);

    const ran = await st().runAll('k', opts({ again: true, approvedUsd: q.usd }));
    expect(ran.status).toBe('ran');
    expect(paid(calls) - 3).toBe(q.runs);
    expect(st().nodes.find((n) => n.id === g)!.variants.length).toBe(before + 3);
    expect(quoteNow().runnable).toBe(0);
  });

  it('a selection Run again forces only the selected done cards, never their done upstream', () => {
    const calls: Call[] = [];
    vi.stubGlobal('fetch', fakeFetch(calls));
    const a = oneGenerate('a');
    const b = oneGenerate('b');
    return st().runAll('k').then(() => {
      const sel = quoteNow(true, [b]);
      expect(sel.target).toEqual([b]);
      expect(sel.nodes[b]).toMatchObject({ action: 'run', again: true });
      expect(sel.nodes[a]).toMatchObject({ action: 'skip' });
      expect(sel.runnable).toBe(1);
    });
  });

  it('a changed card is not \"again\": plain quote runs it and again adds only the done ones', async () => {
    const calls: Call[] = [];
    vi.stubGlobal('fetch', fakeFetch(calls));
    const a = oneGenerate('a');
    const b = oneGenerate('b');
    await st().runAll('k');
    st().setParam(b, 'instruction', 'b changed');
    const plain = quoteNow();
    expect(plain.runnable).toBe(1);
    expect(plain.nodes[b].again).toBeUndefined();
    expect(runButtonState({ nodeCount: 2, anyRunning: false, quote: plain, nothing: null })).toBe('ready');
    const again = quoteNow(true);
    expect(again).toMatchObject({ runnable: 2, againCount: 1 });
    expect(again.nodes[a].again).toBe(true);
  });
});

describe('RP-2 runButtonState — six states', () => {
  const q = (p: Partial<RunQuote>): RunQuote => ({
    usd: 0, runs: 0, paidRun: 0, paidSkipped: 0, nodes: {}, order: [], limit: 1, needsConfirm: false, summary: '', target: null,
    blocked: [], blockedUsd: 0, runnable: 0, again: false, againCount: 0, againUsd: 0, ...p,
  });
  it('running > nothing (empty) > blocked > nothing/again > confirm > ready', () => {
    const blockedQ = q({ blocked: [{ id: 'x', title: 'Sheet', paid: true, action: 'run', usd: 0, runs: 0, blocker: 'model unavailable to your key', blockKind: 'model' }] });
    expect(runButtonState({ nodeCount: 2, anyRunning: true, quote: blockedQ, nothing: null })).toBe('running');
    expect(runButtonState({ nodeCount: 0, anyRunning: false, quote: q({}), nothing: 'Add a card first — nothing to run' })).toBe('nothing');
    expect(runButtonState({ nodeCount: 2, anyRunning: false, quote: blockedQ, nothing: null })).toBe('blocked');
    expect(runButtonState({ nodeCount: 2, anyRunning: false, quote: q({}), nothing: 'Prompt cards are written by hand — nothing to run' })).toBe('nothing');
    expect(runButtonState({ nodeCount: 2, anyRunning: false, quote: q({}), nothing: UP_TO_DATE_REASON, againQuote: q({ againCount: 0 }) })).toBe('nothing');
    expect(runButtonState({ nodeCount: 2, anyRunning: false, quote: q({}), nothing: UP_TO_DATE_REASON, againQuote: q({ againCount: 2, runnable: 2 }) })).toBe('again');
    expect(runButtonState({ nodeCount: 2, anyRunning: false, quote: q({ runnable: 3, needsConfirm: true }), nothing: null })).toBe('confirm');
    expect(runButtonState({ nodeCount: 2, anyRunning: false, quote: q({ runnable: 3 }), nothing: null })).toBe('ready');
  });
  it('the Spend press must be deliberate (the 2nd click of a double-click and presses < 400 ms after opening spend 0)', () => {
    expect(isDeliberateConfirm(1000, 1000 + CONFIRM_ARM_MS - 1, 1)).toBe(false);
    expect(isDeliberateConfirm(1000, 1000 + CONFIRM_ARM_MS + 50, 2)).toBe(false);
    expect(isDeliberateConfirm(1000, 1000 + CONFIRM_ARM_MS, 1)).toBe(true);
  });
});

describe('RP-1/RP-2 source gates (RunTargetButton)', () => {
  const src = readFileSync(resolve(__dirname, '../../components/workshop/flow/RunTargetButton.tsx'), 'utf8');
  const css = readFileSync(resolve(__dirname, '../../components/workshop/flow/RunPipeline.module.css'), 'utf8');
  it('Spend goes through isDeliberateConfirm; the opener is a no-op while the confirm is open; no `disabled` attribute', () => {
    expect(src).toMatch(/isDeliberateConfirm\(a\.openedAt, Date\.now\(\), e\.detail\)/);
    expect(src).toMatch(/if \(off \|\| ask\) return;/);
    expect(src).not.toMatch(/\sdisabled=\{/);
    // R15 FIX RP-2: the look shows `confirm` while the confirm is open (shownState), labels keep the base state.
    expect(src).toMatch(/data-run-state=\{shownState\}/);
  });
  it('width hugs the text (no fixed 14rem) and every state has its own rule', () => {
    expect(css).not.toMatch(/width:\s*14rem/);
    expect(css).toMatch(/\.runTarget \{[^}]*width: auto;[^}]*min-width: 8\.5rem/);
    for (const s of ['stReady', 'stAgain', 'stNothing', 'stBlocked', 'stConfirm', 'stRunning']) expect(css).toContain(`.runTarget.${s}`);
  });
  it('the blocked count is beside the label (not on the price line) and the aria-label names each blocked card + why', () => {
    // R15 FIX RP-2: with nothing else to run, the count is the second line instead (\"Nothing can run / 1 blocked\").
    expect(src).toMatch(/<\/span>\s*\{!anyRunning && blocked\.length > 0 && !nothingCanRun && <span className=\{rp\.badge\}/);
    expect(src).toMatch(/blockedNames = blocked\.map\(\(b\) => `\$\{b\.title\} — /);
  });
});
