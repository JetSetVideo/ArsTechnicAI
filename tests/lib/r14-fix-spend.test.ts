// R14 FIX lane SPEND — spend guards and quotes (BRK-07, BRK-13, ADVOCATE-18/BRK-08, ADVOCATE-13, BRK-10, BRK-15, STW-11).
// Every paid call is a fake that counts; the rule checked everywhere: calls sent = calls quoted, never more.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NodeVariant, PipelineNode } from '../../types/pipeline';
import type { RunContext, RunInput, UpstreamPicture } from '../../lib/pipeline/runners';
import '../../lib/pipeline/runners/index';
import { runnerOptions } from '../../lib/pipeline/runners';
import { CONFIRM_ARM_MS, isDeliberateConfirm, nodeRunEstimate, quoteRun } from '../../lib/pipeline/runQuote';
import { cameraRunEstimate, runCameraAngle } from '../../lib/pipeline/runners/cameraAngle';
import {
  LIGHT_ROOM_VARIANT_CAP, MATRIX_MAX_RUNS, approveLightMatrix, clearLightMatrixApprovals, lightMatrixPlan, lightRoomEstimate, makeLightRoomRunner,
} from '../../lib/pipeline/runners/lightRoom';
import { estimateAngleUsd } from '../../lib/camera/plan';
import { applyPreset } from '../../lib/camera/shots';
import { addRefs } from '../../lib/bible/edit';
import { withBible } from '../../lib/bible/legacy';
import { approveHero } from '../../lib/bible';
import { boardLimit, planBoards, quoteBoards, runBoardPlans } from '../../lib/pipeline/bibleBoards';
import { usePipelineStore } from '../../stores/pipelineStore';
import { useSettingsStore } from '../../stores';
import { isBoardRunning, startBoardRun, stopBoardRun, useBoardRuns } from '../../components/workshop/boards/boardRuns';
import { PNG, edge, mara, node } from './bible-fixtures';

const ROOT = join(__dirname, '..', '..');
const src = (p: string) => readFileSync(join(ROOT, p), 'utf8');

let seq = 0;
const ids = (p: string) => `${p}-${++seq}`;
function bibleChar(id: string, refs = 3, extra: Record<string, unknown> = {}): PipelineNode {
  let b = addRefs(mara(), Array.from({ length: refs }, (_, i) => ({ url: i === 0 ? PNG : `/generated/${id}${i}.webp`, tags: { view: i % 2 ? 'left' as const : 'right' as const } })), ids);
  b = { ...b, ...extra };
  return withBible(node(id, 'character-profile', [], { title: 'Character' }), approveHero(b, b.refs[0].id));
}
const picture = (id: string): PipelineNode => node(id, 'import', [{ id: `${id}-v1`, label: 'p', image: PNG, createdAt: 0, params: {}, meta: { width: 1600, height: 1200 } } as unknown as NodeVariant], { params: { kind: 'picture' } });
const input = (source: PipelineNode, port: string): RunInput => ({
  edge: edge(source.id, 'x', port, 'character', 'character'), port, type: 'character', source, variant: source.variants[0], variants: source.variants,
});
const SRC: UpstreamPicture = { src: PNG, nodeId: 'img', variantId: 'img-v1', port: 'image', title: 'Import', width: 1600, height: 1200 };
function ctxFor(n: PipelineNode, pics: UpstreamPicture[], inputs: RunInput[]): RunContext {
  let v = 0;
  return {
    node: n, apiKey: 'k', pictures: pics, texts: {}, inputs,
    addVersion: (x) => ({ ...x, id: `out${++v}`, createdAt: 0 } as NodeVariant),
    progress: () => {}, stopped: () => false,
  };
}
const nb3Counter = () => vi.fn(async () => ({ images: [{ url: '/generated/out.png', width: 8, height: 8 }], model: 'gemini-nano-banana-3' } as never));

describe('ADVOCATE-18 / BRK-08 — Run all quotes what the runner really sends', () => {
  it('Camera Angle Turnaround ×8 + a wired Character: quote = 8 runs, priced per call with its refs; the runner makes 8 calls', async () => {
    const shots = applyPreset([], 'turnaround', () => ids('shot')).shots;
    expect(shots).toHaveLength(8);
    const img = picture('img');
    const c = bibleChar('c', 3);
    const cam = node('cam', 'camera-angle', [], { params: { angles: shots } });
    const nodes = [img, c, cam];
    const edges = [edge('img', 'cam', 'image', 'image'), edge('c', 'cam', 'character', 'character', 'character')];

    const est = nodeRunEstimate(cam, nodes, edges);
    expect(runnerOptions('camera-angle').estimate).toBe(cameraRunEstimate);
    expect(est.runs).toBe(8); // was 1 before the fix
    const q = quoteRun(nodes, edges);
    expect(q.nodes.cam.runs).toBe(8);

    const call = nb3Counter();
    await runCameraAngle(ctxFor(cam, [SRC], [input(c, 'character')]), { callNb3: call, asDataUrl: async (s) => s });
    expect(call).toHaveBeenCalledTimes(est.runs);
    // Price = Σ per call with the refs that call really carried (chained angles + the bible refs).
    const sent = (call.mock.calls as unknown as [{ refs?: unknown[] }][]).map(([b]) => b.refs?.length ?? 0);
    const real = sent.reduce((s, r) => s + estimateAngleUsd('2K', r), 0);
    expect(est.usd).toBeCloseTo(real, 6);
    expect(q.nodes.cam.usd).toBeCloseTo(real, 6);
  });

  it('Light Room: quick setup × versions and a 1-cell matrix are priced from the runner plan; calls = runs', async () => {
    const lr = node('lr', 'light-room', [], { params: { setup: 'Rembrandt', variantCount: 3, guide: true } });
    const img = picture('img');
    const edges = [edge('img', 'lr', 'image', 'image')];
    expect(runnerOptions('light-room').estimate).toBe(lightRoomEstimate);
    const est = nodeRunEstimate(lr, [img, lr], edges);
    expect(est.runs).toBe(3);
    const call = nb3Counter();
    const run = makeLightRoomRunner({ callNb3: call, toDataUrl: async (s) => s, measure: async () => ({ w: 8, h: 8 }), renderGuide: async () => { throw new Error('quick setup sends no guide'); } });
    await run(ctxFor(lr, [SRC], []));
    expect(call).toHaveBeenCalledTimes(est.runs);

    const one = node('lr1', 'light-room', [], { params: { lightPresets: ['overcast'], variantCount: 2 } });
    const c = bibleChar('c', 3);
    const wires = [edge('img', 'lr1', 'image', 'image'), edge('c', 'lr1', 'character', 'character', 'character')];
    const plan = lightMatrixPlan(one.params, [input(c, 'character')], true);
    expect(nodeRunEstimate(one, [img, c, one], wires)).toEqual({ usd: plan.usd, runs: plan.runs });
    const call2 = nb3Counter();
    approveLightMatrix('lr1', plan);
    const run2 = makeLightRoomRunner({ callNb3: call2, toDataUrl: async (s) => s, measure: async () => ({ w: 8, h: 8 }), renderGuide: async () => { throw new Error('x'); } });
    await run2(ctxFor(one, [SRC], [input(c, 'character')]));
    expect(call2).toHaveBeenCalledTimes(plan.runs);
    clearLightMatrixApprovals();
  });
});

describe('BRK-13 — a spend confirm takes a deliberate press only', () => {
  it('ignores the 2nd click of a double-click and any press before it is armed', () => {
    expect(isDeliberateConfirm(1000, 1000 + CONFIRM_ARM_MS, 1)).toBe(true);
    expect(isDeliberateConfirm(1000, 1000 + CONFIRM_ARM_MS, 0)).toBe(true); // keyboard
    expect(isDeliberateConfirm(1000, 1000 + CONFIRM_ARM_MS + 500, 2)).toBe(false); // dblclick
    expect(isDeliberateConfirm(1000, 1120, 1)).toBe(false); // too soon (under the pointer)
  });
  // R19 SPEND (P1 — one spender) replaces this gate: the panel has no spend and no confirm of its own any more. Relight is
  // "Run this card" (the toolbar path: quote, deliberate-press confirm above the limit, approvedUsd); runAll approves the
  // quoted matrix for the runner (stores/pipelineStore runAll → approveLightMatrix).
  it('Light Room panel: no own spend/confirm — Relight is Run this card; the toolbar approves the matrix', () => {
    const panel = src('components/workshop/nodePanels/LightRoomPanel.tsx');
    expect(panel).not.toMatch(/runNode\(|approveLightMatrix|data-light-matrix-go/);
    expect(panel).toMatch(/<RunThisCardButton nodeId=\{node\.id\} apiKey=\{apiKey\} \/>/);
    expect(panel).toMatch(/data-relight/);
    expect(src('stores/pipelineStore.ts')).toMatch(/if \(plan\.active\) approveLightMatrix\(id, plan\)/);
    expect(panel).not.toMatch(/fontSize: '0\.66rem'/); // A11Y-09
  });
  it('ADVOCATE-13: the quick-setup CSS hides Relight only while no matrix is active', () => {
    const css = src('components/workshop/nodePanels/EditNodePanels.module.css');
    expect(css).toContain(".quickOn [data-light-room-panel]:not([data-matrix-active='1']) [data-relight]");
    expect(css).not.toMatch(/^\.quickOn \[data-relight\],?$/m);
  });
});

describe('STW-11 — one Light Room version cap', () => {
  it('the store reads LIGHT_ROOM_VARIANT_CAP and the dead note is gone', () => {
    expect(LIGHT_ROOM_VARIANT_CAP).toBe(MATRIX_MAX_RUNS);
    expect(src('stores/pipelineStore.ts')).toMatch(/node\.type === 'light-room' \? LIGHT_ROOM_VARIANT_CAP : 24/);
    expect(src('lib/pipeline/runners/lightRoom.ts')).not.toContain('CARD_KEEPS_VERSIONS');
  });
});

describe('BRK-10 / BRK-15 — boards follow the user limit and stop when the Character goes', () => {
  const heroChar = () => bibleChar('c', 3);
  it("a Generate asking above $0 makes every paid board batch confirm, and the runner refuses it unapproved", async () => {
    const c = heroChar();
    const gen = node('g', 'generate', [], { params: { confirmAbove: 0 } });
    expect(boardLimit([c, gen])).toBe(0);
    expect(boardLimit([c])).toBe(1);
    const plans = planBoards('c', { nodes: [c, gen], edges: [] }, {}, ['face']);
    const q = quoteBoards(plans, boardLimit([c, gen]));
    expect(q.needsConfirm).toBe(true);
    const fetch = vi.fn();
    const out = await runBoardPlans(plans, { fetch: fetch as never, toDataUrl: async (u) => u, addRefs: () => 0, apiKey: 'k', name: 'Mara', limit: 0 });
    expect(out.refused).toMatch(/limit/);
    expect(fetch).not.toHaveBeenCalled();
  });
  it('deleting the Character mid-batch stops before the next paid call', async () => {
    const plans = planBoards('c', { nodes: [heroChar()], edges: [] }, {}, ['face']);
    let generates = 0;
    let gone = false;
    const fetch = vi.fn(async (url: string) => {
      if (url.endsWith('/generate')) { generates += 1; if (generates === 2) gone = true; return new Response(JSON.stringify({ dataUrl: PNG })); }
      return new Response(JSON.stringify({ url: `/generated/x${generates}.webp` }));
    });
    const addRefs = vi.fn(() => 1);
    const out = await runBoardPlans(plans, { fetch: fetch as never, toDataUrl: async (u) => u, addRefs, apiKey: 'k', name: 'Mara', gone: () => gone });
    expect(generates).toBe(2);
    expect(out.error).toMatch(/deleted/);
    expect(addRefs).not.toHaveBeenCalled();
  });
});

describe('BRK-07 — a board batch lives outside the panel, keyed by the Character', () => {
  const realFetch = window.fetch;
  let generates = 0;
  beforeEach(() => {
    generates = 0;
    const c = bibleChar('c', 1); // the only ref is a data URL: no picture fetch
    usePipelineStore.setState({ nodes: [c], edges: [] });
    const st = useSettingsStore.getState();
    useSettingsStore.setState({ settings: { ...st.settings, aiProvider: { ...st.settings.aiProvider, apiKey: 'k' } } });
    window.fetch = (async (url: string) => {
      await new Promise((r) => setTimeout(r, 5));
      if (String(url).endsWith('/generate')) { generates += 1; return new Response(JSON.stringify({ dataUrl: PNG })); }
      return new Response(JSON.stringify({ url: `/generated/b${generates}.webp` }));
    }) as typeof fetch;
  });
  afterEach(() => { window.fetch = realFetch; });

  it('a second start (double click, reopened inspector) sends nothing; calls = the quote', async () => {
    const quoted = quoteBoards(planBoards('c', usePipelineStore.getState(), {}, ['face'])).runs;
    const first = startBoardRun('c', ['face'], {});
    expect(isBoardRunning('c')).toBe(true);
    expect(useBoardRuns.getState().runs.c).toBeDefined(); // what a remounted panel reads
    expect(await startBoardRun('c', ['face'], {})).toBeNull();
    const out = await first;
    expect(generates).toBe(quoted);
    expect(out?.calls).toBe(quoted);
    expect(isBoardRunning('c')).toBe(false);
    expect(useBoardRuns.getState().status.c).toMatch(/^Added \d+ pictures? to /);
  });

  it('Stop from any panel instance stops the batch after the current picture', async () => {
    const run = startBoardRun('c', ['face'], {});
    await new Promise((r) => setTimeout(r, 12));
    stopBoardRun('c');
    const out = await run;
    expect(out?.stopped).toBe(true);
    expect(generates).toBeLessThan(5);
  });
});
