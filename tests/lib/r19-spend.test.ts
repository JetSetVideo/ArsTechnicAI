// R19 lane SPEND — P1 one spender: no card/panel spending outside the toolbar, runThisCard, store backstop, NB3 tools
// with no picture blocked, generic price from the real prompt length, free plan-only cards show "Plan only".
// No network: fetch is faked and every paid call is counted.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import '../../lib/pipeline/runners/index';
import { lastSpendRefusal, usePipelineStore, withRunApproval } from '../../stores/pipelineStore';
import { useToastStore } from '../../stores/toastStore';
import { clearGenerateApprovals } from '@/lib/pipeline/runners/generate';
import { PIPELINE_NODE_DEFS, defaultParams } from '@/lib/pipeline/catalog';
import {
  cardRunDecision, genericPromptChars, isPlanOnly, lightMatrixFromGraph, NO_PICTURE, NO_PICTURE_SHORT, nodeRunEstimate, quoteRun,
} from '@/lib/pipeline/runQuote';
import { runUsd } from '@/lib/pipeline/generatePlan';
import { cardRunOffByDefault, hasOwnPanel, nodePanelFor } from '@/components/workshop/nodePanels/registry';
import { runThisCard } from '@/components/workshop/flow/RunTargetButton';
import '@/components/workshop/nodePanels/Nb3NodePanels';
import type { NodeVariant, PipelineEdge, PipelineNode } from '../../types/pipeline';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const read = (f: string) => readFileSync(resolve(__dirname, '../../', f), 'utf8');
const S = () => usePipelineStore.getState();
interface Call { url: string; body: Record<string, unknown> }
let calls: Call[] = [];
const paid = () => calls.filter((c) => /\/api\/(pipeline\/generate|nb3\/run|voice\/tts)$/.test(c.url)).length;

function fakeFetch() {
  return (async (url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}'));
    calls.push({ url: String(url), body });
    const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => data }) as Response;
    if (url === '/api/pipeline/generate') return ok(body.kind === 'text' ? { text: 'A heist on the moon.', model: 'gemini-3.8-flash' } : { dataUrl: PNG, model: 'gemini-3.1-flash-image' });
    if (url === '/api/voice/tts') return ok({ url: '/generated/tts-r19.mp3', name: 'tts-r19.mp3', durationSec: 1, usd: 0.001 });
    return { ok: false, status: 404, json: async () => ({ error: 'nope' }) } as Response;
  }) as unknown as typeof fetch;
}

const card = (id: string, type: string, params: Record<string, unknown> = {}, variants: NodeVariant[] = []): PipelineNode => ({
  id, type, stage: PIPELINE_NODE_DEFS[type].stage, title: PIPELINE_NODE_DEFS[type].title, slot: 0, x: 0, y: 0, status: 'idle',
  params: { ...defaultParams(PIPELINE_NODE_DEFS[type]), ...params }, variants,
} as PipelineNode);
const pic = (id: string, i = 1): NodeVariant => ({ id: `${id}-p${i}`, label: `p${i}`, createdAt: i, image: `${PNG}#${id}${i}`, meta: { width: 64, height: 48 } } as NodeVariant);
const wire = (from: string, to: string, toPort = 'image', type = 'image', fromPort = 'out'): PipelineEdge =>
  ({ id: `e-${from}-${to}-${toPort}`, from, fromPort, to, toPort, type } as PipelineEdge);
const node = (id: string) => S().nodes.find((n) => n.id === id)!;

function reset(nodes: PipelineNode[] = [], edges: PipelineEdge[] = []) {
  usePipelineStore.setState({
    nodes, edges, pendingEdge: null, selectedId: null, runningNodeIds: [], isRunning: false,
  } as never);
  useToastStore.setState({ toasts: [] } as never);
  clearGenerateApprovals();
}

beforeEach(() => { calls = []; vi.stubGlobal('fetch', fakeFetch()); reset(); });
afterEach(() => { vi.unstubAllGlobals(); reset(); });

describe('P1 · no card Run on a paid card (registry default cardRun:false)', () => {
  const paidTypes = Object.values(PIPELINE_NODE_DEFS).filter((d) => !d.legacy && ['banana-image', 'banana-image-edit', 'banana-text', 'expand', 'nb3'].includes(d.execution)).map((d) => d.type);
  it('every paid execution type reads cardRun:false; free ones are not forced', () => {
    expect(paidTypes.length).toBeGreaterThanOrEqual(33);
    for (const t of paidTypes) {
      expect(cardRunOffByDefault(t), t).toBe(true);
      expect(nodePanelFor(t)?.cardRun, t).toBe(false);
    }
    for (const t of ['prompt', 'import', 'sketch', 'palette-extract', 'film', 'style-dna']) expect(cardRunOffByDefault(t), t).toBe(false);
  });
  it('a stand-in entry (no panel registered) is not a panel; registered panels keep their Panel', () => {
    const bare = nodePanelFor('logline-gen');
    expect(bare?.noPanel).toBe(true);
    expect(hasOwnPanel(bare)).toBe(false);
    expect(nodePanelFor('logline-gen')).toBe(bare); // identity-stable (card selectors)
    const nb3 = nodePanelFor('nb3-cutout'); // registered by nodePanels/Nb3NodePanels (imported above)
    expect(hasOwnPanel(nb3)).toBe(true);
    expect(nb3?.cardRun).toBe(false);
    expect(nodePanelFor('nb3-cutout')).toBe(nb3);
  });
  it('source gates: the card never spends or prices; no panel/inspector run button calls runNode', () => {
    const btn = read('components/workshop/flow/CardRunButton.tsx');
    expect(btn).not.toMatch(/runNode\(|approveGenerateRun|formatUsd|usdLabel/);
    expect(btn).toMatch(/data-plan-only/);
    for (const f of ['components/workshop/NodeInspector.tsx', 'components/workshop/nodePanels/LightRoomPanel.tsx',
      'components/workshop/nodePanels/CameraAnglePanel.tsx', 'components/workshop/voice/DialoguePanel.tsx']) {
      const src = read(f);
      expect(src, f).not.toMatch(/runNode\(/);
      expect(src, f).toMatch(/<RunThisCardButton nodeId=\{node\.id\} apiKey=\{apiKey\} \/>/);
    }
    // The w10-safety Enter gate still holds on the toolbar (the only confirm).
    const tb = read('components/workshop/flow/RunTargetButton.tsx');
    expect(tb).toMatch(/e\.key === 'Enter'\) \{ e\.preventDefault\(\)/);
    expect(tb).toMatch(/export async function runThisCard\(id: string, apiKey = ''\)/);
  });
});

describe('P1 · store backstop (outer runNode without approval)', () => {
  it('fresh card under the limit runs; the same card again (done, unchanged) is refused with 0 calls', async () => {
    reset([card('l', 'logline-gen', { premise: 'a heist on the moon' })]);
    await S().runNode('l', 'k');
    expect(paid()).toBe(1);
    expect(node('l').status).toBe('done');
    await S().runNode('l', 'k');
    expect(paid()).toBe(1);
    expect(lastSpendRefusal('l')).toMatch(/^Not run from here: .* already ran on these inputs/);
    expect(useToastStore.getState().toasts.some((t) => /nothing was sent/i.test(t.title ?? ''))).toBe(true);
    // The approved paths still run: withRunApproval (tests) and the toolbar Run again.
    await withRunApproval('l', () => S().runNode('l', 'k'));
    expect(paid()).toBe(2);
    const q = quoteRun(S().nodes, S().edges, { only: ['l'], again: true });
    expect(q.needsConfirm).toBe(true);
    expect((await S().runAll('k', { only: ['l'], again: true, approvedUsd: q.usd })).status).toBe('ran');
    expect(paid()).toBe(3);
  });
  it('a card priced above the project limit is refused without approval', async () => {
    // A Generate's "Ask before spending more than" sets the project limit.
    reset([card('g', 'generate', { confirmAbove: 0.0001 }), card('l', 'logline-gen', { premise: 'x' })]);
    expect(nodeRunEstimate(node('l'), S().nodes, S().edges).usd).toBeGreaterThan(0.0001);
    await S().runNode('l', 'k');
    expect(paid()).toBe(0);
    expect(lastSpendRefusal('l')).toMatch(/above your \$0\.00 limit/);
  });
});

describe('P1 · runThisCard (no toolbar mounted = never runs what needs a confirm)', () => {
  it('fresh → ran (1 call); done → Run again needs the confirm → asked, 0 calls', async () => {
    reset([card('l', 'logline-gen', { premise: 'a heist' })]);
    expect(await runThisCard('l', 'k')).toBe('ran');
    expect(paid()).toBe(1);
    const d = cardRunDecision(S().nodes, S().edges, 'l');
    expect(d).toMatchObject({ kind: 'run', again: true });
    expect(await runThisCard('l', 'k')).toBe('asked');
    expect(paid()).toBe(1);
  });
  it('NB3 tool with no picture → blocked (0 calls); over the limit → asked', async () => {
    reset([card('u', 'upscale')]);
    expect(await runThisCard('u', 'k')).toBe('blocked');
    reset([card('g', 'generate', { confirmAbove: 0.0001 }), card('l', 'logline-gen', { premise: 'x' })]);
    expect(await runThisCard('l', 'k')).toBe('asked');
    expect(paid()).toBe(0);
  });
});

describe('M5 · honest toolbar prices', () => {
  it('NB3 tools with no picture are blocked "wire a picture"; a wired picture or an upstream that runs first lifts it', () => {
    for (const t of ['upscale', 'edit-restyle', 'nb3-cutout', 'camera-angle', 'light-room']) {
      reset([card('u', t)]);
      const q = quoteRun(S().nodes, S().edges);
      expect(q.nodes.u.blocker, t).toBe(NO_PICTURE);
      expect(q.nodes.u.short, t).toBe(NO_PICTURE_SHORT);
      expect(q.usd, t).toBe(0);
    }
    reset([card('imp', 'import', { kind: 'picture' }, [pic('imp')]), card('u', 'upscale')], [wire('imp', 'u')]);
    expect(quoteRun(S().nodes, S().edges).nodes.u.blocker).toBeUndefined();
    reset([card('k', 'keyframe-gen', { action: 'x' }), card('u', 'upscale')], [wire('k', 'u', 'image', 'image', 'image')]);
    expect(quoteRun(S().nodes, S().edges).nodes.u.blocker).toBeUndefined(); // the Key Visual runs first
    reset([card('s', 'nb3-svg', { usePicture: false, prompt: 'a fox' })]);
    expect(quoteRun(S().nodes, S().edges).nodes.s.blocker).not.toBe(NO_PICTURE);
  });
  it('generic price follows the real prompt (template + params + wired words), not 800 chars', () => {
    reset([card('l', 'logline-gen', { premise: 'short' })]);
    const short = nodeRunEstimate(node('l'), S().nodes, S().edges).usd;
    const chars = genericPromptChars(node('l'), S().nodes, S().edges);
    expect(short).toBeCloseTo(runUsd({ route: 'generate', kind: 'text', model: 'text', masked: false }, chars, 0), 12);
    reset([card('l', 'logline-gen', { premise: 'x'.repeat(60000) })]);
    const long = nodeRunEstimate(node('l'), S().nodes, S().edges).usd;
    expect(genericPromptChars(node('l'), S().nodes, S().edges)).toBeGreaterThan(60000);
    expect(long).toBeGreaterThan(short * 5);
  });
  it('the price is what the store really sends (prompt length of the request ≈ the quote\'s chars)', async () => {
    reset([card('l', 'logline-gen', { premise: 'a long premise '.repeat(50) })]);
    const chars = genericPromptChars(node('l'), S().nodes, S().edges);
    await S().runNode('l', 'k');
    const sent = String(calls.find((c) => c.url === '/api/pipeline/generate')!.body.prompt);
    expect(Math.abs(sent.length - chars)).toBeLessThan(50);
  });
});

describe('P1 · bespoke runners get their approval from the toolbar', () => {
  it('Light Room matrix: quoted from the runner plan, no "from the panel" block; runAll approves the quoted matrix', async () => {
    const lr = card('lr', 'light-room', { lightPresets: ['golden-hour', 'overcast'] });
    reset([card('imp', 'import', { kind: 'picture' }, [pic('imp')]), lr], [wire('imp', 'lr')]);
    const plan = lightMatrixFromGraph(node('lr'), S().nodes, S().edges);
    expect(plan.runs).toBe(2);
    const q = quoteRun(S().nodes, S().edges);
    expect(q.nodes.lr).toMatchObject({ action: 'run', runs: 2 });
    expect(q.nodes.lr.blocker).toBeUndefined();
    await S().runAll('k', { approvedUsd: q.usd });
    // The runner did not refuse for a missing approval (it went on to the model call, which the fake answers 404).
    expect(node('lr').error ?? '').not.toMatch(/confirm the quote with Relight/);
    expect(calls.some((c) => c.url === '/api/nb3/run')).toBe(true);
  });
  it('Dialogue above its own card limit runs from the toolbar (approveDialogueRun from the quote), 1 TTS call', async () => {
    reset([card('d', 'dialogue-tts', { engine: 'gemini', text: 'Hello there, general.', confirmAbove: 0 })]);
    const q = quoteRun(S().nodes, S().edges);
    expect(q.nodes.d.usd).toBeGreaterThan(0);
    await S().runAll('k', { approvedUsd: q.usd });
    expect(calls.filter((c) => c.url === '/api/voice/tts')).toHaveLength(1);
    expect(node('d').error ?? '').not.toMatch(/above this card/);
  });
});

describe('audit fix 8 · free plan-only cards: no Run/Apply, "Plan only"', () => {
  it('exactly the 11 cards that only write a plan', () => {
    const plan = Object.values(PIPELINE_NODE_DEFS).filter((d) => !d.legacy && isPlanOnly({ type: d.type, params: {} })).map((d) => d.type).sort();
    expect(plan).toEqual(['animatic', 'audio-mix', 'caption-style', 'format-profile', 'frame-interpolate', 'location-profile',
      'overlay-text', 'palette-extract', 'publish', 'stabilize', 'transcode'].sort());
    for (const t of ['style-dna', 'character-profile', 'film', 'cut', 'prompt', 'logline-gen', 'upscale']) expect(isPlanOnly({ type: t, params: {} }), t).toBe(false);
  });
  it('the inspector says Plan only (no Apply); Film has no inspector button', () => {
    const insp = read('components/workshop/NodeInspector.tsx');
    expect(insp).toMatch(/isPlanOnly\(node\) \?/);
    expect(insp).toMatch(/data-inspector-plan-only/);
    expect(insp).not.toMatch(/'Apply'/);
    expect(insp).toMatch(/node\.type !== 'film'/);
  });
});
