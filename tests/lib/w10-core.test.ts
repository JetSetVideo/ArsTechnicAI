/**
 * W10 lane `core` — resolved port types, retypeNode, RunContext.inputs, no junk versions, spec-only video nodes,
 * applyBlueprint keeps groups, legacy import nodes hidden, renames + Add-node search (docs/w10-generate/BRIEF.md).
 * No paid call: runners are replaced by in-test spies; fetch is never reached.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

vi.mock('uuid', () => ({ v4: () => `id-${Math.random().toString(36).slice(2, 10)}` }));

import { usePipelineStore } from '../../stores/pipelineStore';
import { useToastStore } from '../../stores/toastStore';
import { PIPELINE_NODE_DEFS, linkCandidates } from '@/lib/pipeline/catalog';
import {
  edgeFit, findPort, nodePorts, portDrivingParams, portPicture, reconcileNodeEdges, typePorts,
} from '@/lib/pipeline/nodePorts';
import { displayTitle, isAddable, matchesNodeSearch, LEGACY_IMPORT_KIND } from '@/lib/pipeline/nodeDisplay';
import { registerRunner, runnerFor, runnerOptions, type RunContext } from '@/lib/pipeline/runners';
import { nodePanelFor } from '@/components/workshop/nodePanels/registry';
import '@/components/workshop/nodePanels/index';
import { minNodeSize } from '@/lib/pipeline/nodeSizing';
import type { Blueprint } from '@/types/blueprint';
import type { PipelineEdge, PipelineNode } from '@/types/pipeline';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const W10 = ['import', 'prompt', 'sketch', 'annotate', 'generate'] as const;

function reset() {
  usePipelineStore.setState({
    nodes: [], edges: [], pendingEdge: null, selectedId: null, openStages: [], collapsedStages: [], runningNodeIds: [],
  } as never);
  useToastStore.setState({ toasts: [] } as never);
}

function wire(from: string, fromPort: string, to: string, toPort: string): boolean {
  const st = usePipelineStore.getState();
  const out = findPort(st.nodes.find((n) => n.id === from), fromPort, 'out');
  st.startEdge(from, fromPort, out?.type ?? 'data', 'out');
  const input = findPort(usePipelineStore.getState().nodes.find((n) => n.id === to), toPort, 'in');
  return usePipelineStore.getState().completeEdge(to, toPort, input?.type ?? 'data', 'in');
}

describe('W10 stub defs — final ports + params skeleton', () => {
  it('registers the 5 new types with fixed port ids', () => {
    for (const t of W10) expect(PIPELINE_NODE_DEFS[t], t).toBeTruthy();
    const ids = (t: string) => ({
      in: PIPELINE_NODE_DEFS[t].inputs.map((p) => p.id), out: PIPELINE_NODE_DEFS[t].outputs.map((p) => p.id),
    });
    expect(ids('import')).toEqual({ in: [], out: ['out'] });
    expect(ids('prompt')).toEqual({ in: ['context'], out: ['text'] });
    expect(ids('sketch')).toEqual({ in: ['under'], out: ['sketch', 'composite'] });
    expect(ids('annotate')).toEqual({ in: ['image'], out: ['image'] });
    expect(ids('generate')).toEqual({
      in: ['prompt', 'pictures', 'sketch', 'annotated', 'characters', 'location', 'style', 'palette', 'documents'], out: ['out'],
    });
    expect(['prompt', 'sketch', 'annotate'].map((t) => PIPELINE_NODE_DEFS[t].execution)).toEqual(['author', 'author', 'author']);
    expect(PIPELINE_NODE_DEFS.import.execution).toBe('import');
    expect(PIPELINE_NODE_DEFS.generate.params.map((p) => p.id)).toEqual(expect.arrayContaining(
      // R16 H5: 'seed' removed (no Generate model takes one); R16 GN-9: NB3 'thinking' + 'background'.
      ['mode', 'model', 'aspectRatio', 'imageSize', 'variantCount', 'thinking', 'background', 'textPreset', 'nameTemplate', 'saveTo', 'format', 'confirmAbove'],
    ));
  });

  it('has a panel for each and a ownsBatch Generate runner that refuses without spending', async () => {
    for (const t of W10) expect(nodePanelFor(t), t).toBeTruthy();
    expect(nodePanelFor('generate')?.ownsRun).toBe(true);
    expect(runnerOptions('generate').ownsBatch).toBe(true);
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    await expect(runnerFor('generate')!({} as RunContext)).rejects.toThrow(/nothing was sent or spent/);
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("adds '3d' as a real port type (model3d-import → Key Visual props wires)", () => {
    expect(PIPELINE_NODE_DEFS['model3d-import'].outputs[0].type).toBe('3d');
    expect(typePorts('keyframe-gen').inputs.find((p) => p.id === 'models')?.type).toBe('3d');
  });
});

describe('nodePorts — types resolved from params', () => {
  const node = (type: string, params: Record<string, unknown>) => ({ type, params });

  it('Import out follows params.kind; empty Import sends data', () => {
    expect(findPort(node('import', {}), 'out', 'out')?.type).toBe('data');
    const kinds: Record<string, string> = { picture: 'image', pictures: 'image-set', video: 'video', audio: 'audio', document: 'text', '3d': '3d' };
    for (const [kind, type] of Object.entries(kinds)) expect(findPort(node('import', { kind }), 'out', 'out')?.type, kind).toBe(type);
    expect(findPort(node('import', { kind: 'pictures' }), 'out', 'out')?.label).toBe('Pictures');
  });

  it('Generate out follows params.mode', () => {
    expect(findPort(node('generate', { mode: 'image' }), 'out', 'out')?.type).toBe('image');
    expect(findPort(node('generate', { mode: 'text' }), 'out', 'out')?.type).toBe('text');
    expect(typePorts('generate').outputs[0].type).toBe('image');
  });

  it('Prompt variables become optional text inputs var:<name> (deduped, trimmed)', () => {
    const p = nodePorts(node('prompt', { variables: ['bg', ' sku ', 'bg', '', 3] }));
    expect(p.inputs.map((i) => `${i.id}:${i.type}:${i.optional}`)).toEqual(['context:text:true', 'var:bg:text:true', 'var:sku:text:true']);
    expect(minNodeSize({ type: 'prompt', title: 'Prompt', params: { variables: ['a', 'b', 'c', 'd', 'e', 'f'] } }).h)
      .toBeGreaterThan(minNodeSize({ type: 'prompt', title: 'Prompt', params: {} }).h);
  });

  it('caches per node object and re-resolves on a new params object', () => {
    const n = node('import', { kind: 'video' });
    expect(nodePorts(n)).toBe(nodePorts(n));
    const m = { ...n, params: { kind: 'audio' } };
    expect(findPort(m, 'out', 'out')?.type).toBe('audio');
  });

  it('lists port-driving params', () => {
    expect(portDrivingParams('import')).toEqual(['kind']);
    expect(portDrivingParams('generate')).toEqual(['mode']);
    expect(portDrivingParams('prompt')).toEqual(['variables']);
    expect(portDrivingParams('keyframe-gen')).toEqual([]);
  });

  it('reconcileNodeEdges refreshes types and drops misfits (pure)', () => {
    const nodes = [
      { id: 'a', type: 'import', params: { kind: 'pictures' } },
      { id: 'b', type: 'image-edit', params: {} },
      { id: 'c', type: 'generate', params: {} },
    ] as unknown as PipelineNode[];
    const edges: PipelineEdge[] = [
      { id: 'e1', from: 'a', fromPort: 'out', to: 'b', toPort: 'image', type: 'image' },
      { id: 'e2', from: 'a', fromPort: 'out', to: 'c', toPort: 'pictures', type: 'image' },
    ];
    const kept = reconcileNodeEdges(nodes, edges, 'a');
    expect(kept.dropped).toHaveLength(0);
    expect(kept.edges.map((e) => e.type)).toEqual(['image-set', 'image-set']);
    const video = nodes.map((n) => (n.id === 'a' ? { ...n, params: { kind: 'video' } } : n));
    const after = reconcileNodeEdges(video, edges, 'a');
    expect(after.dropped.map((e) => e.id)).toEqual(['e1', 'e2']);
    expect(edgeFit(edges[0], new Map(video.map((n) => [n.id, n]))).ok).toBe(false);
    const same = reconcileNodeEdges(nodes, kept.edges, 'a');
    expect(same.edges).toBe(kept.edges);
  });

  it('portPicture: meta.ports[<port>] wins, else variant.image', () => {
    const v = { id: 'v', label: 'x', createdAt: 0, image: '/generated/strokes.png', meta: { ports: { composite: '/generated/comp.png' } } };
    expect(portPicture(v, 'sketch')).toBe('/generated/strokes.png');
    expect(portPicture(v, 'composite')).toBe('/generated/comp.png');
    expect(portPicture(undefined, 'x')).toBeUndefined();
  });
});

describe('store — retypeNode / setParam routing', () => {
  beforeEach(reset);

  it('kind change drops the wires that no longer fit, in ONE write, with a toast count', () => {
    const st = usePipelineStore.getState();
    const imp = st.addNode('import')!;
    usePipelineStore.getState().setParam(imp.id, 'kind', 'picture');
    const edit = usePipelineStore.getState().addNode('image-edit')!;
    const gen = usePipelineStore.getState().addNode('generate')!;
    expect(wire(imp.id, 'out', edit.id, 'image')).toBe(true);
    expect(wire(imp.id, 'out', gen.id, 'pictures')).toBe(true);
    expect(usePipelineStore.getState().edges.map((e) => e.type)).toEqual(['image', 'image']);

    // pictures: both still fit, types refresh, no toast
    usePipelineStore.getState().setParam(imp.id, 'kind', 'pictures');
    expect(usePipelineStore.getState().edges.map((e) => e.type)).toEqual(['image-set', 'image-set']);
    expect(useToastStore.getState().toasts).toHaveLength(0);

    let writes = 0;
    const unsub = usePipelineStore.subscribe(() => { writes += 1; });
    const dropped = usePipelineStore.getState().retypeNode(imp.id, { kind: 'video' });
    unsub();
    expect(dropped).toBe(2);
    expect(writes).toBe(1);
    expect(usePipelineStore.getState().edges).toHaveLength(0);
    expect(usePipelineStore.getState().nodes.find((n) => n.id === imp.id)?.params.kind).toBe('video');
    expect(useToastStore.getState().toasts.at(-1)?.title).toBe('2 links removed');
  });

  it('undo after a retype restores the wires and the old kind', () => {
    const st = usePipelineStore.getState();
    const imp = st.addNode('import')!;
    usePipelineStore.getState().setParam(imp.id, 'kind', 'picture');
    const edit = usePipelineStore.getState().addNode('image-edit')!;
    wire(imp.id, 'out', edit.id, 'image');
    usePipelineStore.getState().undo(); // commits the pending group (wire) baseline handling
    usePipelineStore.getState().redo();
    expect(usePipelineStore.getState().edges).toHaveLength(1);
    usePipelineStore.getState().setParam(imp.id, 'kind', 'audio');
    expect(usePipelineStore.getState().edges).toHaveLength(0);
    usePipelineStore.getState().undo();
    expect(usePipelineStore.getState().edges).toHaveLength(1);
    expect(usePipelineStore.getState().nodes.find((n) => n.id === imp.id)?.params.kind).toBe('picture');
  });

  it('Generate mode text drops a picture-only downstream wire; Prompt variables keep only live var ports', () => {
    const st = usePipelineStore.getState();
    const gen = st.addNode('generate')!;
    const edit = usePipelineStore.getState().addNode('image-edit')!;
    expect(wire(gen.id, 'out', edit.id, 'image')).toBe(true);
    usePipelineStore.getState().setParam(gen.id, 'mode', 'text');
    expect(usePipelineStore.getState().edges).toHaveLength(0);

    const p = usePipelineStore.getState().addNode('prompt')!;
    const src = usePipelineStore.getState().addNode('logline-gen')!;
    usePipelineStore.getState().setParam(p.id, 'variables', ['bg', 'sku']);
    expect(wire(src.id, 'logline', p.id, 'var:bg')).toBe(true);
    expect(wire(src.id, 'logline', p.id, 'var:sku')).toBe(true);
    usePipelineStore.getState().setParam(p.id, 'variables', ['sku']);
    expect(usePipelineStore.getState().edges.map((e) => e.toPort)).toEqual(['var:sku']);
  });

  it('link wheel: a wire from an image input spawns an Import whose kind makes it fit', () => {
    const edit = usePipelineStore.getState().addNode('image-edit')!;
    const id = usePipelineStore.getState().spawnLinkedNode({ type: 'import', newPortId: 'out', sourceId: edit.id, sourcePortId: 'image', sourceSide: 'in' });
    expect(id).toBeTruthy();
    const imp = usePipelineStore.getState().nodes.find((n) => n.id === id)!;
    expect(imp.params.kind).toBe('picture');
    expect(usePipelineStore.getState().edges.map((e) => `${e.fromPort}>${e.toPort}:${e.type}`)).toEqual(['out>image:image']);
    const gen = usePipelineStore.getState().addNode('generate')!;
    // a text wire into a picture-only node cannot be made to fit
    expect(usePipelineStore.getState().spawnLinkedNode({ type: 'image-edit', newPortId: 'image', sourceId: gen.id, sourcePortId: 'documents', sourceSide: 'in' })).toBeNull();
  });

  it('completeEdge re-resolves both ends: a stale caller type cannot wire a misfit', () => {
    const st = usePipelineStore.getState();
    const imp = st.addNode('import')!; // empty → data
    const edit = usePipelineStore.getState().addNode('image-edit')!;
    usePipelineStore.getState().startEdge(imp.id, 'out', 'image', 'out'); // lies: says image
    expect(usePipelineStore.getState().completeEdge(edit.id, 'image', 'image', 'in')).toBe(false);
    expect(usePipelineStore.getState().edges).toHaveLength(0);
  });
});

describe('store — no junk versions, spec-only video nodes, RunContext.inputs', () => {
  beforeEach(reset);
  afterEach(() => vi.unstubAllGlobals());

  it('Run on author / import nodes creates nothing and spends nothing', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const st = usePipelineStore.getState();
    const ids = ['import', 'prompt', 'sketch', 'annotate'].map((t) => usePipelineStore.getState().addNode(t)!.id);
    void st;
    await usePipelineStore.getState().runAll('k');
    for (const id of ids) {
      const n = usePipelineStore.getState().nodes.find((x) => x.id === id)!;
      expect(n.variants, n.type).toHaveLength(0);
      expect(n.status).toBe('idle');
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('manual nodes: a re-run with unchanged params keeps one version', async () => {
    const n = usePipelineStore.getState().addNode('character-profile')!;
    usePipelineStore.getState().setParam(n.id, 'name', 'Mara');
    await usePipelineStore.getState().runNode(n.id, 'k');
    await usePipelineStore.getState().runNode(n.id, 'k');
    expect(usePipelineStore.getState().nodes.find((x) => x.id === n.id)!.variants).toHaveLength(1);
    usePipelineStore.getState().setParam(n.id, 'name', 'Mara B');
    await usePipelineStore.getState().runNode(n.id, 'k');
    expect(usePipelineStore.getState().nodes.find((x) => x.id === n.id)!.variants).toHaveLength(2);
  });

  it('spec-only video nodes refuse without input and say "plan only" with one', async () => {
    for (const t of ['stabilize', 'frame-interpolate', 'transcode', 'animatic']) {
      expect(PIPELINE_NODE_DEFS[t].specOnly, t).toMatch(/plan only — no video processed/i);
    }
    const stab = usePipelineStore.getState().addNode('stabilize')!;
    await usePipelineStore.getState().runNode(stab.id, 'k');
    let n = usePipelineStore.getState().nodes.find((x) => x.id === stab.id)!;
    expect(n.status).toBe('error');
    expect(n.error).toMatch(/no video processed.*Wire an input first/i);
    expect(n.variants).toHaveLength(0);
    const vid = usePipelineStore.getState().addNode('video-import')!;
    wire(vid.id, 'video', stab.id, 'video');
    await usePipelineStore.getState().runNode(stab.id, 'k');
    n = usePipelineStore.getState().nodes.find((x) => x.id === stab.id)!;
    expect(n.variants).toHaveLength(1);
    expect(n.variants[0].label).toBe('Stabilize plan');
    expect(n.variants[0].text).toMatch(/^Plan only — no video processed\./);
  });

  it('runners get RunContext.inputs (raw source + versions) and port-specific pictures', async () => {
    const seen: RunContext[] = [];
    const original = runnerFor('generate')!;
    registerRunner('generate', async (ctx) => { seen.push(ctx); }, { ownsBatch: true });
    try {
      const st = usePipelineStore.getState();
      const imp = st.addNode('import')!;
      usePipelineStore.getState().setParam(imp.id, 'kind', 'pictures');
      usePipelineStore.getState().addVariant(imp.id, { label: 'a.png', image: PNG });
      usePipelineStore.getState().addVariant(imp.id, { label: 'b.png', image: PNG });
      const sk = usePipelineStore.getState().addNode('sketch')!;
      usePipelineStore.getState().addVariant(sk.id, { label: 'sketch', image: 'data:image/png;base64,U1RST0tFUw==', meta: { ports: { composite: 'data:image/png;base64,Q09NUA==' } } });
      const pr = usePipelineStore.getState().addNode('prompt')!;
      usePipelineStore.getState().addVariant(pr.id, { label: 'v1', text: 'a cup on {bg}', meta: { negative: 'text', lists: { bg: ['white', 'oak'] } } });
      const gen = usePipelineStore.getState().addNode('generate')!;
      expect(wire(imp.id, 'out', gen.id, 'pictures')).toBe(true);
      expect(wire(sk.id, 'composite', gen.id, 'sketch')).toBe(true);
      expect(wire(pr.id, 'text', gen.id, 'prompt')).toBe(true);
      // outputAll would normally trigger the store's per-picture loop — ownsBatch must call the runner ONCE.
      usePipelineStore.setState((s) => ({ nodes: s.nodes.map((n) => (n.id === imp.id ? { ...n, outputAll: true } : n)) }));
      await usePipelineStore.getState().runNode(gen.id, 'k');
      expect(usePipelineStore.getState().nodes.find((n) => n.id === gen.id)?.error).toBeUndefined();
      expect(seen).toHaveLength(1);
      const inputs = seen[0].inputs!;
      expect(inputs.map((i) => `${i.port}:${i.type}:${i.source.type}:${i.variants.length}`)).toEqual([
        'pictures:image-set:import:2', 'sketch:image:sketch:1', 'prompt:text:prompt:1',
      ]);
      expect(inputs[2].variant?.meta?.negative).toBe('text');
      expect(seen[0].texts.prompt).toBe('a cup on {bg}');
      // R16 PERF-06 (P-PARENT-1): an ownsBatch runner reads ctx.inputs — the store no longer flattens/fetches pictures
      // for it; the port-specific picture is still there, on the wired version.
      expect(seen[0].pictures.find((p) => p.port === 'sketch')?.src).toBeUndefined();
      expect((inputs[1].variant?.meta?.ports as Record<string, string> | undefined)?.composite).toBe('data:image/png;base64,Q09NUA==');
    } finally {
      registerRunner('generate', original, { ownsBatch: true });
    }
  });
});

describe('store — applyBlueprint keeps groups', () => {
  beforeEach(reset);

  const bp: Blueprint = {
    id: 'bp1', name: 'Restore', category: 'image', version: '1', createdAt: 0, updatedAt: 0, parameters: [],
    groups: [
      { id: 'outer', title: 'Restore an old photo', icon: 'wand', layout: 'row' },
      { id: 'inner', parentId: 'outer', title: 'Fix', frame: { x: 380, y: -60, w: 360, h: 300 } },
    ],
    nodes: [
      { id: 'n1', moduleId: 'import', x: 0, y: 0, parameters: { kind: 'picture' }, groupId: 'outer', title: 'Scan' },
      { id: 'n2', moduleId: 'annotate', x: 400, y: 0, parameters: {}, groupId: 'inner' },
      { id: 'n3', moduleId: 'generate', x: 800, y: 0, parameters: {} },
    ],
    connections: [
      { id: 'c1', fromNodeId: 'n1', fromPort: 'out', toNodeId: 'n2', toPort: 'image' },
      { id: 'c2', fromNodeId: 'n2', fromPort: 'image', toNodeId: 'n3', toPort: 'annotated' },
    ],
  };

  it('rebuilds the chain (outer → inner), keeps relative layout, titles and wires', () => {
    const warnings = usePipelineStore.getState().applyBlueprint(bp, 'insert', { x: 1000, y: 1000 });
    expect(warnings).toEqual([]);
    const { nodes, edges } = usePipelineStore.getState();
    expect(nodes).toHaveLength(3);
    const [a, b, c] = nodes;
    expect(a.title).toBe('Scan');
    expect(a.clusterTitle).toBe('Restore an old photo');
    expect(a.clusterLayout).toBe('row');
    expect(a.clusterParents).toBeUndefined();
    expect(b.clusterTitle).toBe('Fix');
    expect(b.clusterParents?.map((g) => g.title)).toEqual(['Restore an old photo']);
    expect(b.clusterParents?.[0].id).toBe(a.clusterId);
    expect(c.clusterId).toBeUndefined();
    expect((b.x ?? 0) - (a.x ?? 0)).toBe(400);
    expect((c.x ?? 0) - (a.x ?? 0)).toBe(800);
    // inner frame kept, moved by the same offset; outer frame computed around members incl. the inner plate
    expect((b.clusterFrame!.x) - (a.x ?? 0)).toBe(380);
    expect(a.clusterFrame!.x).toBeLessThanOrEqual(a.x!);
    expect(a.clusterFrame!.x + a.clusterFrame!.w).toBeGreaterThanOrEqual(b.clusterFrame!.x + b.clusterFrame!.w);
    expect(edges.map((e) => `${e.fromPort}>${e.toPort}:${e.type}`)).toEqual(['out>image:image', 'image>annotated:image']);
    // group ids are fresh, not the blueprint's
    expect(a.clusterId).not.toBe('outer');
  });

  it('without groups keeps the old single-plate insert', () => {
    usePipelineStore.getState().applyBlueprint({ ...bp, groups: undefined }, 'insert', { x: 0, y: 0 });
    const ids = new Set(usePipelineStore.getState().nodes.map((n) => n.clusterId));
    expect(ids.size).toBe(1);
    expect(usePipelineStore.getState().nodes[0].clusterTitle).toBe('Restore');
  });
});

describe('legacy imports, renames, search', () => {
  it('hides the 6 old import nodes from Add node and link candidates; they still load', () => {
    for (const t of Object.keys(LEGACY_IMPORT_KIND)) {
      expect(PIPELINE_NODE_DEFS[t].legacy, t).toBe(true);
      expect(isAddable(PIPELINE_NODE_DEFS[t])).toBe(false);
    }
    const offered = linkCandidates('image', 'input', 'visual').map((c) => c.type);
    expect(offered).toContain('generate');
    const fromOutputs = linkCandidates('image', 'output', 'visual').map((c) => c.type);
    expect(fromOutputs).not.toContain('image-import');
    expect(linkCandidates('video', 'output', 'motion').map((c) => c.type)).not.toContain('video-import');
  });

  it('displays old imports as "Import · <kind>" unless renamed; renamed types show their new title', () => {
    expect(displayTitle({ type: 'image-import', title: 'Import Image' })).toBe('Import · picture');
    expect(displayTitle({ type: 'moodboard-import', title: 'Import References' })).toBe('Import · pictures');
    expect(displayTitle({ type: 'model3d-import', title: '' })).toBe('Import · 3D model');
    expect(displayTitle({ type: 'video-import', title: 'Rushes day 2' })).toBe('Rushes day 2');
    expect(displayTitle({ type: 'sketch-gen', title: 'Rough Sketch' })).toBe('AI rough sketch');
    expect(displayTitle({ type: 'prompt-craft', title: 'Prompt Lab' })).toBe('Prompt Lab (AI)');
    expect(displayTitle({ type: 'prompt-craft', title: 'My lab' })).toBe('My lab');
  });

  it('Add-node search finds by synonyms (item 7)', () => {
    const find = (q: string) => Object.values(PIPELINE_NODE_DEFS).filter((d) => isAddable(d) && matchesNodeSearch(d, q)).map((d) => d.type);
    expect(find('generate')).toEqual(expect.arrayContaining(['generate', 'keyframe-gen']));
    for (const q of ['restore', 'old photo', 'scratch', 'faded', 'film', 'product', 'background', 'alt text', 'pdf', 'folder',
      'batch', 'describe', 'pose', 'face', 'emotion', 'character']) {
      expect(find(q).length, q).toBeGreaterThan(0);
    }
    expect(find('pdf')).toContain('import');
    expect(find('pose')).toContain('sketch');
    expect(find('alt text')).toContain('generate');
  });
});

describe('grep gate — port readers go through nodePorts', () => {
  const READERS = [
    'components/workshop/PipelineNodeCard.tsx', 'components/workshop/geometry.ts', 'components/workshop/flow/EdgeLayer.tsx',
    'components/workshop/groupCycles.ts', 'lib/pipeline/nodeSizing.ts', 'components/workshop/edit/makeNode.ts',
    'stores/pipelineStore.ts', 'lib/pipeline/blueprintBridge.ts', 'components/workshop/NodeInspector.tsx',
  ];
  it('no def.inputs / def.outputs reads remain in the port readers', () => {
    for (const file of READERS) {
      const src = readFileSync(resolve(__dirname, '../..', file), 'utf8');
      const hits = src.split('\n').filter((line) => /\b(def|Def|target|sourceDef|fromDef|toDef)\??\.(inputs|outputs)\b/.test(line)
        || /PIPELINE_NODE_DEFS\[[^\]]+\]\??\.(inputs|outputs)\b/.test(line));
      expect(hits, file).toEqual([]);
    }
  });
});
