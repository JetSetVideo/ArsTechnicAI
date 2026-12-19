// R16 FIX lane MONEY — K1 item-level freshness ledger, K2 Try 1 first, K3 no paid picture lost to undo, K4 one source
// per sentence. Real pipelineStore + real Generate runner + quoteRun; every fetch faked and COUNTED (no network, no key).
// Repros: ~/.hermes/cache/scratch/r16/breaker/brk.test.ts (B, D, E, G, H, I) + brk2.test.ts (U), advocate ADV-02/07/08,
// shots/after INDEX "Problems seen". Only exports that existed at d807c11 are imported statically, so the same file
// runs against the HEAD copies of the lane files (scratch vitest.head config) and shows which tests failed before.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';
import { usePipelineStore } from '@/stores/pipelineStore';
import { useUserStore } from '@/stores/userStore';
import { useToastStore } from '@/stores/toastStore';
import { quoteRun, shortFix } from '@/lib/pipeline/runQuote';
import { clearGenerateApprovals, pendingRun, runGenerate, type GenerateDeps } from '@/lib/pipeline/runners/generate';
import * as generateRunner from '@/lib/pipeline/runners/generate';
import { runnerOptions } from '@/lib/pipeline/runners';
import { generatePlan, GENERATE_MODELS } from '@/lib/pipeline/generatePlan';
import { cardSubtitle, modelChoices, untriedAlternatives } from '@/lib/pipeline/runState';
import type { PipelineNode } from '@/types/pipeline';

const S = () => usePipelineStore.getState();
const PNG = 'data:image/png;base64,iVBORw0KGgo=';
let calls: { url: string; body: any }[] = [];
let delay = 0;
const paid = () => calls.filter((c) => c.url === '/api/pipeline/generate' || c.url === '/api/nb3/run').length;

function installFetch() {
  (globalThis as any).fetch = async (url: string, init?: RequestInit) => {
    let body: any = {};
    try { body = JSON.parse(String(init?.body ?? '{}')); } catch { /* not JSON */ }
    const u = String(url);
    calls.push({ url: u, body });
    const ok = (d: unknown) => ({ ok: true, status: 200, json: async () => d }) as Response;
    if (u === '/api/pipeline/generate') { if (delay) await new Promise((r) => setTimeout(r, delay)); return ok({ dataUrl: PNG, model: body.model }); }
    if (u === '/api/nb3/run') { if (delay) await new Promise((r) => setTimeout(r, delay)); return ok({ images: [{ url: '/generated/x.png' }], model: 'gemini-nano-banana-3' }); }
    if (u === '/api/pipeline/save-output') {
      if (body.checkOnly) return ok({ ok: true, folder: '/lib', library: true });
      const n = calls.filter((c) => c.url === u).length;
      return ok({ fileName: `${body.stem}-${n}.webp`, outputPath: `/lib/${body.stem}-${n}.webp`, folder: '/lib', url: `/generated/${body.stem}-${n}.webp` });
    }
    return ok({});
  };
}

const project = { id: 'money-p', name: 'MONEY' };
function scene(listValues: string[], how: number, model = 'nb2', instruction = 'a red kite') {
  const pr = S().addNode('prompt')!;
  const g = S().addNode('generate')!;
  const text = 'A kite on a {bg} sky';
  usePipelineStore.setState((s) => ({
    nodes: s.nodes.map((n) => n.id === pr.id
      ? { ...n, params: { ...n.params, text }, variants: [{ id: 'pv1', label: 'v1', createdAt: 1, text, meta: { lists: { bg: listValues } } }] }
      : n.id === g.id ? { ...n, params: { ...n.params, model, variantCount: how, instruction } } : n),
    edges: [...s.edges, { id: 'e-pg', from: pr.id, fromPort: 'text', to: g.id, toPort: 'prompt', type: 'text' } as any],
  }));
  return { pr, g };
}
const gen = (id: string) => S().nodes.find((n) => n.id === id)! as PipelineNode;
const quote = (extra: Record<string, unknown> = {}) => quoteRun(S().nodes, S().edges, { project: project.name, hasKey: true, ...extra } as any);
async function runAll(opts: Record<string, unknown> = {}) {
  const before = paid();
  const r = await S().runAll('fake-key', opts as any);
  return { status: r.status, calls: paid() - before };
}
const settle = (ms = 400) => new Promise((r) => setTimeout(r, ms));

describe('R16 FIX MONEY — store + runner + quote', () => {
  beforeEach(() => {
    calls = []; delay = 0; installFetch(); clearGenerateApprovals();
    useUserStore.setState({ currentProject: { ...(useUserStore.getState().currentProject as any), ...project } } as any);
    S().clearAll();
    usePipelineStore.setState({ runningNodeIds: [], isRunning: false });
  });
  afterEach(() => { S().clearAll(); });

  it('K1 / BRK-01: change a setting, run, change it BACK → 0 calls (pictures still on the card)', async () => {
    const { g } = scene(['red', 'blue'], 2);
    await settle();
    expect((await runAll()).calls).toBe(4);
    await settle();
    S().setParam(g.id, 'instruction', 'a blue kite'); await settle();
    expect((await runAll()).calls).toBe(4);
    await settle();
    S().setParam(g.id, 'instruction', 'a red kite'); await settle();
    const q = quote();
    expect(q.nodes[g.id].action).toBe('skip');
    expect((await runAll()).calls).toBe(0);
  });

  it('K1 / BRK-02: narrowing a done batch (How many 3 → 1) re-pays nothing', async () => {
    const { g } = scene(['red', 'blue', 'green'], 3);
    await settle();
    expect((await runAll({ approvedUsd: 5 })).calls).toBe(9);
    await settle();
    S().setParam(g.id, 'variantCount', 1); await settle();
    expect(quote().nodes[g.id].action).toBe('skip');
    expect((await runAll()).calls).toBe(0);
  });

  it('K1 / BRK-03: undo a batch → its items are "made before": Run again, ALWAYS asks (even under $1), then pays only after the confirm', async () => {
    const { g } = scene(['red', 'blue'], 2);
    await settle();
    await runAll();
    await settle();
    S().undo(); await settle();
    expect(gen(g.id).variants).toHaveLength(0);
    const q = quote();
    expect(q.usd).toBeLessThan(1);
    expect(q.nodes[g.id]).toMatchObject({ action: 'run', again: true, runs: 4 });
    expect(q.needsConfirm).toBe(true);
    const refused = await runAll();
    expect(refused).toMatchObject({ status: 'needs-confirm', calls: 0 });
    const ok = await runAll({ approvedUsd: q.usd });
    expect(ok).toMatchObject({ status: 'ran', calls: 4 });
  });

  it('K1: undo + redo of a batch → still 0 calls', async () => {
    const { g } = scene(['red', 'blue'], 2);
    await settle();
    await runAll(); await settle();
    S().undo(); await settle();
    S().redo(); await settle();
    expect(gen(g.id).variants).toHaveLength(4);
    expect(quote().nodes[g.id].action).toBe('skip');
    expect((await runAll()).calls).toBe(0);
  });

  it('K1 / BRK-03 D: 30-item batch, delete the newest version → 1 item "made before" → asks first', async () => {
    const { g } = scene(['red', 'blue', 'green', 'grey', 'gold'], 6);
    await settle();
    expect((await runAll({ approvedUsd: 5 })).calls).toBe(30);
    await settle();
    expect(quote().nodes[g.id].action).toBe('skip'); // H7: 30 made, 24 kept → still up to date
    S().removeVariant(g.id, gen(g.id).variants[0].id); await settle();
    const q = quote();
    expect(q.nodes[g.id]).toMatchObject({ action: 'run', runs: 1, again: true });
    expect(q.needsConfirm).toBe(true);
    expect((await runAll()).calls).toBe(0);
  });

  it('K1: the ledger is the card\'s own — a copy of the card (params copied) starts with nothing made', async () => {
    const { g } = scene(['red'], 1);
    await settle();
    await runAll(); await settle();
    const made = (generateRunner as any).madeKeys;
    expect(typeof made).toBe('function');
    expect(made(gen(g.id))).toHaveLength(1);
    const twin = { ...gen(g.id), id: 'twin', variants: [] };
    expect(made(twin)).toHaveLength(0);
    const plan = generatePlan(twin, [], { project: project.name });
    expect(pendingRun(twin, plan, 'all').again ?? 0).toBe(0);
  });

  it('K1: the ledger is capped by count (oldest dropped)', () => {
    const withMade = (generateRunner as any).withMade;
    const cap = (generateRunner as any).MADE_CAP as number;
    const node = { id: 'g', params: {} as Record<string, unknown> };
    const keys = Array.from({ length: cap + 5 }, (_, i) => `k${i}`);
    const params = withMade(node, keys);
    const kept = (generateRunner as any).madeKeys({ id: 'g', params });
    expect(kept).toHaveLength(cap);
    expect(kept[0]).toBe('k5');
  });

  it('K2 / ADV-02: Try 1 first runs ONE item through the same approval; the full run then pays only the rest', async () => {
    const { g } = scene(['red', 'blue'], 2);
    await settle();
    const one = quote({ only: [g.id], first: true });
    expect(one.nodes[g.id]).toMatchObject({ action: 'run', runs: 1 });
    expect(one.usd).toBeCloseTo(quote({ only: [g.id] }).usd / 4, 6);
    expect((await runAll({ only: [g.id], first: true })).calls).toBe(1);
    await settle();
    expect(gen(g.id).variants).toHaveLength(1);
    const rest = quote({ only: [g.id] });
    expect(rest.nodes[g.id].runs).toBe(3);
    expect(rest.nodes[g.id].again).toBeFalsy();
    expect(rest.needsConfirm).toBe(false);
    expect((await runAll({ only: [g.id] })).calls).toBe(3);
    await settle();
    expect(quote().nodes[g.id].action).toBe('skip');
  });

  it('K2: Try 1 first asks first when that one item is over the limit (same confirm path)', async () => {
    const { g } = scene(['red', 'blue'], 2);
    S().setParam(g.id, 'confirmAbove', 0.01);
    await settle();
    const r = await runAll({ only: [g.id], first: true });
    expect(r).toMatchObject({ status: 'needs-confirm', calls: 0 });
    const q = quote({ only: [g.id], first: true });
    expect((await runAll({ only: [g.id], first: true, approvedUsd: q.usd })).calls).toBe(1);
  });

  it('K3 / BRK-04: undo DURING a run is refused ("Stop the run first"); every paid picture stays on the card', async () => {
    const { g } = scene(['red', 'blue', 'green'], 3);
    await settle();
    delay = 120;
    const p = runAll({ approvedUsd: 5 });
    await new Promise((r) => setTimeout(r, 600));
    const before = gen(g.id).variants.length;
    expect(before).toBeGreaterThan(0);
    S().undo();
    expect(gen(g.id).variants.length).toBeGreaterThanOrEqual(before);
    expect(useToastStore.getState().toasts.some((t) => t.title === 'Stop the run first')).toBe(true);
    const r = await p; delay = 0; await settle();
    expect(r.calls).toBe(9);
    expect(gen(g.id).variants).toHaveLength(9);
    expect(quote().nodes[g.id].action).toBe('skip');
    // After the run, undo works again (one step = the whole batch).
    S().undo(); await settle();
    expect(gen(g.id).variants).toHaveLength(0);
  });

  it('K3 / BRK-09: an edit during the run applies to the NEXT run and the card says so; narrowing then costs 0', async () => {
    const { g } = scene(['red', 'blue', 'green'], 3);
    await settle();
    delay = 120;
    const p = runAll({ approvedUsd: 5 });
    await new Promise((r) => setTimeout(r, 350));
    S().setParam(g.id, 'variantCount', 1);
    const r = await p; delay = 0; await settle();
    expect(r.calls).toBe(9);
    expect(gen(g.id).error ?? '').toMatch(/changed during the run — applies next run/);
    expect((await runAll()).calls).toBe(0);
  });

  it('K4 / after-shots: a failed Run again is never "up to date" — it asks first, a model block names the fix', async () => {
    const { g } = scene(['red'], 1);
    await settle();
    await runAll(); await settle();
    expect(quote().nodes[g.id].action).toBe('skip');
    usePipelineStore.setState((s) => ({ nodes: s.nodes.map((n) => (n.id === g.id ? { ...n, status: 'error', error: 'Run 1: gemini-nano-banana-3 is not found for API version v1beta' } : n)) }));
    const q = quote();
    expect(q.nodes[g.id]).toMatchObject({ action: 'run', again: true });
    expect(q.needsConfirm).toBe(true);
    const blocked = quote({ modelBlock: () => 'model unavailable to your key' });
    expect(blocked.blocked.map((b) => b.id)).toEqual([g.id]);
    expect(shortFix(blocked.blocked[0])).toBe('switch to a model your key can use');
  });

  it('K4: a Generate fed by a never-run Generate says "waits for <card> (runs first)", not set up first', () => {
    const { g } = scene(['red'], 1);
    const g2 = S().addNode('generate')!;
    usePipelineStore.setState((s) => ({
      nodes: s.nodes.map((n) => (n.id === g2.id ? { ...n, title: 'Night', params: { ...n.params, model: 'nb2', instruction: '' } } : n)),
      edges: [...s.edges, { id: 'e-gg', from: g.id, fromPort: 'out', to: g2.id, toPort: 'pictures', type: 'image-set' } as any],
    }));
    const b = runnerOptions('generate').blocker?.(gen(g2.id), S().nodes, S().edges);
    expect(b).toBe(`waits for ${gen(g.id).title} (runs first)`);
    const sub = cardSubtitle({ base: '', state: 'needs-setup', blocker: b, pending: false });
    expect(sub.text).toMatch(/^Waits for .* \(runs first\)/);
    expect(sub.text).not.toMatch(/Set up first/);
  });
});

describe('R16 FIX MONEY — pure', () => {
  it('K4: the model fix never offers a model the key is known not to serve', () => {
    const node = { type: 'generate', params: { model: 'nb3' } } as any;
    const served = [GENERATE_MODELS.nb3.apiModel];
    const alts = untriedAlternatives(node, modelChoices(node, { served }));
    expect(alts.map((a) => a.id)).not.toContain('nb2');
    // Nothing known about the key → every untried model is still offered.
    expect(untriedAlternatives(node, modelChoices(node, {})).map((a) => a.id)).toContain('nb2');
  });

  it('K1: a runner call without approval never re-makes pictures taken off the card', async () => {
    clearGenerateApprovals();
    const node: any = { id: 'g1', type: 'generate', title: 'Generate', stage: 'image', slot: 0, status: 'idle', variants: [], params: { model: 'nb2', instruction: 'a kite', variantCount: 2 } };
    const plan = generatePlan(node, [], { project: 'P' });
    const keys = plan.items.map((it) => generateRunner.itemKey(plan, it));
    const withMade = (generateRunner as any).withMade;
    const gone = { ...node, params: withMade(node, keys) };
    let n = 0;
    const deps: GenerateDeps = {
      fetch: (async (u: string) => { if (u === '/api/pipeline/generate') n += 1; return { ok: true, status: 200, json: async () => ({ dataUrl: PNG, fileName: 'x.webp', url: '/generated/x.webp' }) }; }) as any,
      toDataUrl: async () => PNG, project: () => ({ name: 'P' }),
    };
    const ctx: any = { node: gone, inputs: [], apiKey: 'k', addVersion: () => ({}), progress: () => {}, stopped: () => false, warn: () => {} };
    await expect(runGenerate(ctx, deps)).rejects.toThrow(/taken off the card/);
    expect(n).toBe(0);
  });

  it('K4 (ADV-07/08) + w10-safety: the toolbar tooltip reads shortFix, counts what runs, and Enter never spends', () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'components/workshop/flow/RunTargetButton.tsx'), 'utf8');
    expect(src).toMatch(/blockedNames = blocked\.map\(\(b\) => `\$\{b\.title\} — \$\{shortFix\(b\)/);
    expect(src).toMatch(/of the selection/);
    expect(src).toMatch(/e\.key === 'Enter'\) \{ e\.preventDefault\(\)/);
    expect(src).toMatch(/data-run-try-first/);
  });
});
