// R19 INTEGRATE — hub proposals applied by the parent (CUT-ENGINE runner + cap + outputAll, LEDGER L1, CATALOG load hook /
// starter wires / no fake seed, SPEND F1 Style DNA stamp, P-HUB Light Room words, P-FACE quick Relight = Run this card).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePipelineStore, withRunApproval } from '../../stores/pipelineStore';
import { runnerFor, registerRunner } from '../../lib/pipeline/runners';
import { makeNb3Runner, type Nb3RunnerDeps } from '../../lib/pipeline/runners/nb3';
import { DNA_KEY_META, isUpToDate, MADE_GONE, quoteRun, ranUnchanged, wiredStyleStamp } from '../../lib/pipeline/runQuote';
import { PIPELINE_NODE_DEFS, defaultParams } from '../../lib/pipeline/catalog';
import { withBible } from '../../lib/bible/legacy';
import type { Nb3Result } from '../../lib/nb3/server';
import type { NodeVariant, PipelineEdge, PipelineNode } from '../../types/pipeline';
import { PNG, edge, mara, node } from './bible-fixtures';

const S = () => usePipelineStore.getState();
const src = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8');
const card = (id: string) => S().nodes.find((n) => n.id === id)!;

describe('CUT-ENGINE hub: runner registered, Cut cards keep 256 pieces and hand them all on', () => {
  beforeEach(() => S().clearAll());
  afterEach(() => S().clearAll());
  it('runners/index.ts imports ./cut → the store finds the Cut runner (no "<title> spec" text version)', () => {
    expect(src('lib/pipeline/runners/index.ts')).toMatch(/^import '\.\/cut';$/m);
    expect(runnerFor('cut')).toBeTypeOf('function');
  });
  it('a new Cut card has outputAll; 300 pieces → 256 kept; other cards keep their caps', () => {
    const cut = S().addNode('cut' as never) as unknown as PipelineNode;
    expect(card(cut.id).outputAll).toBe(true);
    for (let i = 0; i < 300; i += 1) S().addVariant(cut.id, { label: `p${i}`, image: PNG, meta: { cut: { piece: i + 1 } } } as Partial<NodeVariant> as never);
    expect(card(cut.id).variants).toHaveLength(256);
    const p = S().addNode('prompt' as never) as unknown as PipelineNode;
    expect(card(p.id).outputAll).toBeFalsy();
    for (let i = 0; i < 30; i += 1) S().addVariant(p.id, { label: `v${i}`, text: `t${i}` } as never);
    expect(card(p.id).variants).toHaveLength(24);
  });
});

describe('LEDGER L1: the store ledger (__made) for NB3 tools, carried through undo', () => {
  let calls = 0;
  const deps: Nb3RunnerDeps = {
    call: async () => {
      calls += 1;
      return { kind: 'upscale', model: 'gemini-nano-banana-3', cost: 0.05, estimated: false,
        images: [{ url: `/generated/nb3-r19int-${calls}.png`, mime: 'image/png', width: 2048, height: 2048, bytes: 1 }],
        tokens: { input: 1, outputText: 0, outputImage: 1, thoughts: 0, searches: 0 } } as unknown as Nb3Result;
    },
    prepareMask: async () => null,
    toDataUrl: async (s) => s,
  };
  const pic = (i: number): NodeVariant => ({ id: `imp-p${i}`, label: `p${i}`, createdAt: i, image: `${PNG}#imp${i}`, meta: { imported: true, width: 1000, height: 1000 } } as NodeVariant);
  const settle = (ms = 400) => new Promise((r) => setTimeout(r, ms));
  beforeEach(() => {
    S().clearAll(); calls = 0;
    usePipelineStore.setState({ runningNodeIds: [], isRunning: false } as never);
    registerRunner('upscale', makeNb3Runner('upscale', deps));
  });
  afterEach(() => { S().clearAll(); });
  it('every NB3 version key lands in params.__made; an undone version stays made → the toolbar asks (MADE_GONE)', async () => {
    const imp = S().addNode('import' as never) as unknown as PipelineNode;
    const upId = (S().addNode('upscale' as never) as unknown as PipelineNode).id;
    usePipelineStore.setState((s) => ({
      nodes: s.nodes.map((n) => (n.id === imp.id ? { ...n, outputAll: true, params: { ...n.params, kind: 'pictures' }, variants: [pic(1), pic(2)] }
        : n.id === upId ? { ...n, id: 'up', params: { ...defaultParams(PIPELINE_NODE_DEFS.upscale) } } : n)),
      edges: [{ id: 'e1', from: imp.id, fromPort: 'out', to: 'up', toPort: 'image', type: 'image' } as PipelineEdge],
    }));
    await settle();
    await S().runNode('up', 'k');
    expect(calls).toBe(2);
    const made = (card('up').params.__made as { of: string; keys: string[] });
    expect(made.of).toBe('up');
    expect(new Set(made.keys)).toEqual(new Set(card('up').variants.map((v) => v.meta?.itemKey as string)));
    await settle();
    S().undo(); await settle();
    expect(card('up').variants.length).toBeLessThan(2);
    expect((card('up').params.__made as { keys: string[] }).keys).toHaveLength(2); // carried into the restored snapshot
    const q = quoteRun(S().nodes, S().edges, { only: ['up'] }).nodes.up;
    expect(q.why).toBe(MADE_GONE);
    expect(q.again).toBe(true);
  });
});

describe('SPEND F1: a Style DNA edit makes a stamped card stale — load-safe (old stamps keep their freshness)', () => {
  let bodies = 0;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    S().clearAll(); bodies = 0;
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (String(url).includes('/api/pipeline/generate')) { bodies += 1; return new Response(JSON.stringify({ dataUrl: PNG, model: 'fake' }), { status: 200 }); }
      return new Response('{}', { status: 404 });
    }));
  });
  afterEach(() => { S().clearAll(); vi.unstubAllGlobals(); vi.useRealTimers(); });
  const scene = () => {
    const char = withBible(node('char', 'character-profile'), mara({ refs: [{ id: 'r1', url: PNG, tags: {}, source: 'import' }], heroRefId: 'r1' }));
    const dna = node('dna', 'style-dna', [], { stage: 'concept', params: { artStyle: 'watercolor', keywords: ['KW-ONE'] } });
    const sheet = node('sheet', 'character-sheet-gen', [], { params: { layout: 'turnaround', emotion: 'neutral', emotionIntensity: 'moderate', artStyle: 'cinematic', aspectRatio: '16:9' } });
    usePipelineStore.setState({ nodes: [char, dna, sheet], edges: [edge('char', 'sheet', 'character', 'character', 'character'), edge('dna', 'sheet', 'style', 'style', 'style')] });
  };
  it('new stamp records the DNA; DNA edit → not up to date, a plain re-run is allowed (changed, not a re-pay)', async () => {
    scene();
    await S().runNode('sheet', 'k');
    expect(bodies).toBe(1);
    const stamp = card('sheet').variants[0].meta?.[DNA_KEY_META];
    expect(typeof stamp).toBe('string');
    expect(stamp).toBe(wiredStyleStamp(card('sheet'), S().nodes, S().edges));
    expect(ranUnchanged(card('sheet'), S().nodes, S().edges)).toBe(true);
    S().setParam('dna', 'keywords', ['KW-TWO']);
    expect(isUpToDate(card('sheet'), S().nodes, S().edges)).toBe(false);
    expect(ranUnchanged(card('sheet'), S().nodes, S().edges)).toBe(false);
    await S().runNode('sheet', 'k'); // no approval needed: the card changed
    expect(bodies).toBe(2);
    S().setParam('dna', 'keywords', ['KW-TWO']); // same value → ran on exactly these inputs again
    expect(ranUnchanged(card('sheet'), S().nodes, S().edges)).toBe(true);
  });
  it('a card stamped before R19 (no dnaKey) keeps its freshness after a DNA edit — never re-keyed silently', async () => {
    scene();
    await S().runNode('sheet', 'k');
    usePipelineStore.setState({ nodes: S().nodes.map((n) => (n.id !== 'sheet' ? n : {
      ...n, variants: [{ ...n.variants[0], meta: { ...n.variants[0].meta, [DNA_KEY_META]: undefined } }, ...n.variants.slice(1)] })) });
    expect(card('sheet').variants[0].meta?.[DNA_KEY_META]).toBeUndefined();
    S().setParam('dna', 'keywords', ['KW-LEGACY']);
    expect(ranUnchanged(card('sheet'), S().nodes, S().edges)).toBe(true); // same as before R19 (asks Run again)
    await S().runNode('sheet', 'k'); // backstop: a re-pay of an "unchanged" card is refused without approval
    expect(bodies).toBe(1);
    await withRunApproval('sheet', () => S().runNode('sheet', 'k'));
    expect(bodies).toBe(2);
    expect(card('sheet').variants[0].meta?.[DNA_KEY_META]).toBe(wiredStyleStamp(card('sheet'), S().nodes, S().edges));
  });
});

describe('CATALOG / SPEND / FACE / KIT proposals (source pins)', () => {
  const store = src('stores/pipelineStore.ts');
  it('load converts honest outputs inside loadedGraph (no undo step) and the demo flow wires fit', () => {
    expect(store).toMatch(/const honest = reconcileHonestOutputs\(graph\.nodes, graph\.edges\);/);
    expect(store).toMatch(/edges: honest\.edges, scenes: film\.scenes/);
    expect(store).not.toMatch(/link\(music, 'audio', mix, 'music', 'audio'\)/);
    expect(store).toMatch(/link\(anim, 'video', seq, 'media', 'image'\)/);
  });
  it('no invented random seed on new versions (store generic branch + Character Sheet)', () => {
    expect(store).not.toMatch(/Math\.floor\(Math\.random\(\) \* 1e9\)/);
    expect(src('lib/pipeline/runners/characterSheet.ts')).not.toMatch(/Math\.random\(\) \* 1e9/);
  });
  it('Edit tab names the AI cut-out; "video" no longer finds Animate Image', () => {
    expect(src('components/workshop/edit/editTools.ts')).toContain("label: 'Cut out (AI) & background'");
    expect(src('lib/pipeline/addMenuSearch.ts')).not.toMatch(/^\s*video: \['image-to-video'\]/m);
  });
  it('quick Relight = Run this card (no runNode in the panel file); Light Room words point at the toolbar', () => {
    const edit = src('components/workshop/nodePanels/EditNodePanels.tsx');
    expect(edit).not.toMatch(/runNode/);
    expect(edit).toMatch(/<span data-quick-relight[\s\S]{0,200}?<RunThisCardButton nodeId=\{node\.id\} apiKey=\{apiKey\} \/>/);
    expect(src('lib/pipeline/runners/lightRoom.ts')).not.toMatch(/Light Room panel/);
  });
  it('a face word opens a folded NB3 section (requestPanelField); Import hint ≥ 11 px', () => {
    expect(src('components/workshop/nodePanels/SentenceFace.tsx')).toMatch(/if \(field\) requestPanelField\(node\.id, field\);/);
    expect(src('components/workshop/nodePanels/ImportNodePanel.module.css')).toMatch(/\.faceHint \{ font-size: 11px;/);
  });
  it('the starter flow has no Music → Mix wire at runtime', () => {
    S().clearAll();
    S().seedStarterFlow();
    const music = S().nodes.find((n) => n.type === 'music-gen');
    const mix = S().nodes.find((n) => n.type === 'audio-mix');
    if (music && mix) expect(S().edges.some((e) => e.from === music.id && e.to === mix.id)).toBe(false);
    const anim = S().nodes.find((n) => n.type === 'image-to-video');
    if (anim) for (const e of S().edges.filter((x) => x.from === anim.id)) expect(e.type).not.toBe('video');
    S().clearAll();
  });
});
