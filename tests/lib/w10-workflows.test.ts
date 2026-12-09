/**
 * W10 lane `workflows` — Save a group as a workflow (groups/groupId blueprint, exposed border ports, per-shot values
 * emptied), disk store + API, insert in FREE space twice, wheel slice, starters on the new nodes, relabels.
 * No paid call: fetch is mocked for the client store; the API runs against a temp folder.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { readFileSync } from 'node:fs';

vi.mock('uuid', () => ({ v4: () => `id-${Math.random().toString(36).slice(2, 10)}` }));

import { nodePosition, usePipelineStore } from '../../stores/pipelineStore';
import { useToastStore } from '../../stores/toastStore';
import { useCustomWorkflowStore } from '../../stores/customWorkflowStore';
import { findPort } from '@/lib/pipeline/nodePorts';
import { chainOf } from '@/lib/pipeline/groupTree';
import { nodeSize } from '@/lib/pipeline/nodeSizing';
import {
  borderPortCandidates, canvasObstacles, emptyPerShotValues, exposedHint, freeInsertCenter, groupToBlueprint,
  insertBounds, insertedIdMap, makeWorkflow, matchesWorkflow, summarize, validateWorkflow, wirePortFor,
  workflowBlueprint, type CustomWorkflow,
} from '@/lib/pipeline/customWorkflow';
import { createWorkflow, deleteWorkflow, listWorkflows, readWorkflow, renameWorkflow } from '@/lib/pipeline/customWorkflowFiles';
import { handler as listHandler } from '../../pages/api/workflows/index';
import { handler as oneHandler } from '../../pages/api/workflows/[id]';
import { STARTER_BLUEPRINTS, compileBlueprint, specToBlueprint } from '@/lib/pipeline/blueprintBridge';
import { MY_WORKFLOWS_SLICE, workflowWheelSlice } from '@/lib/pipeline/wheelSlices';
import { workflowReadiness } from '../../components/workshop/WorkflowPicker';
import type { PipelineNode } from '@/types/pipeline';

type Rect = { x: number; y: number; w: number; h: number };
const overlap = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

function reset() {
  usePipelineStore.setState({
    nodes: [], edges: [], pendingEdge: null, selectedId: null, openStages: [], collapsedStages: [], runningNodeIds: [],
    viewport: { x: 0, y: 0, zoom: 1 },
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

/** Ana's scene: a free Sketch outside, a group "Restore" (Import → Annotate → Generate + Prompt) with a sub-group. */
function buildScene() {
  reset();
  const s = () => usePipelineStore.getState();
  const imp = s().addNode('import', { at: { x: 0, y: 0 } })!;
  s().retypeNode(imp.id, { kind: 'picture' });
  const ann = s().addNode('annotate', { at: { x: 360, y: 0 } })!;
  const gen = s().addNode('generate', { at: { x: 720, y: 0 } })!;
  const pr = s().addNode('prompt', { at: { x: 360, y: 320 } })!;
  const out = s().addNode('sketch', { at: { x: -600, y: 0 } })!;
  s().setParam(pr.id, 'text', 'the grandmother at the lake, 1962');
  s().setParam(pr.id, 'negative', 'watermark');
  s().setParam(gen.id, 'instruction', 'Restore: remove scratches, keep faces');
  s().setParam(gen.id, 'model', 'nb3');
  s().setParam(gen.id, 'roles', { [imp.id]: 'subject' });
  s().setParam(gen.id, 'folder', '/Users/ana/Shots');
  expect(wire(imp.id, 'out', ann.id, 'image')).toBe(true);
  expect(wire(ann.id, 'image', gen.id, 'annotated')).toBe(true);
  expect(wire(pr.id, 'text', gen.id, 'prompt')).toBe(true);
  expect(wire(out.id, 'sketch', gen.id, 'sketch')).toBe(true); // crosses the border
  const outer = s().groupNodes([imp.id, ann.id, gen.id, pr.id], 'Restore')!;
  const inner = s().groupNodes([ann.id, gen.id], 'Fix')!;
  expect(outer).toBeTruthy();
  expect(inner).toBeTruthy();
  return { imp, ann, gen, pr, out, outer, inner };
}

describe('groupToBlueprint — groups, nesting, layout, per-shot values', () => {
  beforeEach(reset);

  it('writes groups (root + sub-group, parents first) and groupId on every card, relative to the plate', () => {
    const sc = buildScene();
    const { nodes, edges } = usePipelineStore.getState();
    const bp = groupToBlueprint(nodes, edges, sc.outer, { name: 'Restore an old photo', positionOf: nodePosition });
    expect(bp.groups?.map((g) => [g.id, g.parentId ?? null, g.title])).toEqual([
      [sc.outer, null, 'Restore'], [sc.inner, sc.outer, 'Fix'],
    ]);
    expect(bp.groups?.[0].frame).toMatchObject({ x: 0, y: 0 });
    const byId = new Map(bp.nodes.map((n) => [n.id, n]));
    expect(byId.size).toBe(4); // the outside Sketch is not part of it
    expect(byId.get(sc.imp.id)?.groupId).toBe(sc.outer);
    expect(byId.get(sc.ann.id)?.groupId).toBe(sc.inner);
    expect(byId.get(sc.gen.id)?.groupId).toBe(sc.inner);
    // relative layout preserved
    expect(byId.get(sc.ann.id)!.x - byId.get(sc.imp.id)!.x).toBe(360);
    // only inner wires travel
    expect(bp.connections).toHaveLength(3);
    expect(bp.connections.some((c) => c.fromNodeId === sc.out.id)).toBe(false);
  });

  it('empties per-shot values (prompt text, picked files) unless keepValues; settings stay', () => {
    const sc = buildScene();
    const { nodes, edges } = usePipelineStore.getState();
    const empty = groupToBlueprint(nodes, edges, sc.outer, { name: 'R' });
    const p = (bp: typeof empty, id: string) => bp.nodes.find((n) => n.id === id)!.parameters;
    // W10 fix (lane reuse): the Prompt wording is the recipe (kept); "Clear prompt text too" empties it.
    expect(p(empty, sc.pr.id).text).toBe('the grandmother at the lake, 1962');
    expect(p(groupToBlueprint(nodes, edges, sc.outer, { name: 'R', clearPromptText: true }), sc.pr.id).text).toBe('');
    expect(p(empty, sc.pr.id).negative).toBe('watermark');
    expect(p(empty, sc.imp.id).kind).toBe('picture'); // drives the port type: kept
    expect(p(empty, sc.gen.id).instruction).toBe('Restore: remove scratches, keep faces');
    expect(p(empty, sc.gen.id).model).toBe('nb3');
    expect(p(empty, sc.gen.id).folder).toBe('');
    const kept = groupToBlueprint(nodes, edges, sc.outer, { name: 'R', keepValues: true });
    expect(p(kept, sc.pr.id).text).toBe('the grandmother at the lake, 1962');
    expect(p(kept, sc.gen.id).folder).toBe('/Users/ana/Shots');
  });

  it('emptyPerShotValues clears data URLs / generated files and returns the same object when clean', () => {
    const clean = { mode: 'image', model: 'nb2' };
    expect(emptyPerShotValues('generate', clean)).toBe(clean);
    const out = emptyPerShotValues('nb3-edit', { reference: 'data:image/png;base64,AAAA', strength: 0.5 });
    expect(out.reference).toBe('');
    expect(out.strength).toBe(0.5);
  });
});

describe('border ports', () => {
  beforeEach(reset);

  it('lists crossing wires first (checked by default), then open ports, with resolved types', () => {
    const sc = buildScene();
    const { nodes, edges } = usePipelineStore.getState();
    const ports = borderPortCandidates(nodes, edges, sc.outer);
    expect(ports[0]).toMatchObject({ nodeId: sc.gen.id, portId: 'sketch', side: 'in', type: 'image', crossing: true });
    expect(ports.filter((p) => p.crossing)).toHaveLength(1);
    expect(ports.some((p) => p.nodeId === sc.gen.id && p.portId === 'out' && p.side === 'out' && p.type === 'image')).toBe(true);
    // the Import's output is read inside → not offered; Annotate's input is fed inside → not offered
    expect(ports.some((p) => p.nodeId === sc.imp.id && p.side === 'out')).toBe(false);
    expect(ports.some((p) => p.nodeId === sc.ann.id && p.side === 'in')).toBe(false);
  });
});

describe('insert twice in FREE space (store applyBlueprint + freeInsertCenter)', () => {
  beforeEach(reset);

  function plates(nodes: PipelineNode[]): Map<string, Rect> {
    const m = new Map<string, Rect>();
    for (const n of nodes) for (const g of chainOf(n)) if (g.frame) m.set(g.id, g.frame);
    return m;
  }
  function boxes(nodes: PipelineNode[]): Rect[] {
    return [...nodes.map((n) => ({ ...nodePosition(n), ...nodeSize(n) })), ...plates(nodes).values()];
  }
  function insert(wf: CustomWorkflow) {
    const s = usePipelineStore.getState();
    const bp = workflowBlueprint(wf);
    const before = new Set(s.nodes.map((n) => n.id));
    const focus = freeInsertCenter({ bounds: insertBounds(bp), obstacles: canvasObstacles(s.nodes, nodePosition), center: { x: 400, y: 100 } });
    expect(s.applyBlueprint(bp, 'insert', focus)).toEqual([]);
    return usePipelineStore.getState().nodes.filter((n) => !before.has(n.id));
  }

  it('two inserts land clear of the source group, of each other, and keep nesting + layout', () => {
    const sc = buildScene();
    const { nodes, edges } = usePipelineStore.getState();
    const exposed = borderPortCandidates(nodes, edges, sc.outer).filter((p) => p.crossing);
    const wf = makeWorkflow({ nodes, edges, groupId: sc.outer, name: 'Restore an old photo', exposed, keepValues: false, id: 'wf-test-1', positionOf: nodePosition });
    const existing = boxes(usePipelineStore.getState().nodes);

    const first = insert(wf);
    const second = insert(wf);
    expect(first).toHaveLength(4);
    expect(second).toHaveLength(4);
    const a = boxes(first); const b = boxes(second);
    for (const r of a) for (const e of existing) expect(overlap(r, e)).toBe(false);
    for (const r of b) for (const e of [...existing, ...a]) expect(overlap(r, e)).toBe(false);
    // plate headers rise up to 54 px above the frame when zoomed out (measured at 30 %): keep them clear too
    const rise = (r: Rect) => ({ x: r.x, y: r.y - 60, w: r.w, h: r.h + 60 });
    const rootsOf = (list: PipelineNode[]) => [...plates(list).entries()].filter(([id]) => list.some((n) => (n.clusterParents?.[0]?.id ?? n.clusterId) === id)).map(([, f]) => rise(f));
    for (const r of rootsOf(second)) for (const e of [...rootsOf(first), ...rootsOf(usePipelineStore.getState().nodes.slice(0, 5))]) expect(overlap(r, e)).toBe(false);

    // nesting rebuilt with fresh ids per copy
    const annA = first.find((n) => n.type === 'annotate')!;
    const annB = second.find((n) => n.type === 'annotate')!;
    expect(annA.clusterTitle).toBe('Fix');
    expect(annA.clusterParents?.map((g) => g.title)).toEqual(['Restore']);
    expect(annA.clusterId).not.toBe(annB.clusterId);
    expect(annA.clusterId).not.toBe(sc.inner);
    // layout: same relative positions as the source
    const impA = first.find((n) => n.type === 'import')!;
    expect(annA.x! - impA.x!).toBe(360);
    // starts empty of per-shot values: versions empty, settings kept; W10 fix (lane reuse): the prompt wording is
    // the recipe and stays
    const prA = first.find((n) => n.type === 'prompt')!;
    expect(prA.params.text).toBe('the grandmother at the lake, 1962');
    expect(first.every((n) => n.variants.length === 0)).toBe(true);
    const genA = first.find((n) => n.type === 'generate')!;
    expect(genA.params.model).toBe('nb3');
    // roles follow the fresh ids
    expect(Object.keys(genA.params.roles as object)).toEqual([impA.id]);
    // inner wires rebuilt (3 per copy) and the source canvas untouched
    const e = usePipelineStore.getState().edges;
    const ids = new Set(first.map((n) => n.id));
    expect(e.filter((x) => ids.has(x.from) && ids.has(x.to))).toHaveLength(3);
    expect(usePipelineStore.getState().nodes).toHaveLength(5 + 8);
  });

  it('freeInsertCenter leaves room for plate headers that rise above a frame when zoomed out', () => {
    const at = freeInsertCenter({ bounds: { w: 1000, h: 600 }, obstacles: [{ x: 0, y: 0, w: 1000, h: 600 }], center: { x: 500, y: 1100 } });
    expect(at).toEqual({ x: 500, y: 1100 }); // already free: kept
    const below = freeInsertCenter({ bounds: { w: 1000, h: 600 }, obstacles: [{ x: 0, y: 0, w: 1000, h: 600 }], center: { x: 500, y: 700 } });
    const top = below.y - 300;
    const left = below.x - 500;
    // either fully beside it, or below with margin + a header's rise between them
    expect(left >= 1000 + 48 || left + 1000 <= -48 || top >= 600 + 48 + 60 || top + 600 <= -48 - 60).toBe(true);
  });

  it('insertedIdMap maps blueprint ids to the new canvas ids in order', () => {
    const sc = buildScene();
    const { nodes, edges } = usePipelineStore.getState();
    const wf = makeWorkflow({ nodes, edges, groupId: sc.outer, name: 'R', exposed: [], keepValues: false, id: 'wf-test-2' });
    const before = new Set(usePipelineStore.getState().nodes.map((n) => n.id));
    insert(wf);
    const map = insertedIdMap(workflowBlueprint(wf), before, usePipelineStore.getState().nodes);
    expect(map.size).toBe(4);
    const genNew = usePipelineStore.getState().nodes.find((n) => n.id === map.get(sc.gen.id));
    expect(genNew?.type).toBe('generate');
  });
});

describe('client store insert (fetch mocked) — wire from the wheel', () => {
  const realFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = realFetch; useCustomWorkflowStore.setState({ workflows: [], loaded: false }); });

  it('inserts the saved workflow near the drop and wires the dropped wire to the exposed port', async () => {
    const sc = buildScene();
    const { nodes, edges } = usePipelineStore.getState();
    const exposed = borderPortCandidates(nodes, edges, sc.outer).filter((p) => p.crossing);
    const wf = makeWorkflow({ nodes, edges, groupId: sc.outer, name: 'Restore', exposed, keepValues: false, id: 'wf-test-3' });
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ workflow: wf }), { status: 200 })) as never;
    const res = await useCustomWorkflowStore.getState().insert(wf.id, {
      near: { x: -600, y: 600 },
      wire: { nodeId: sc.out.id, portId: 'sketch', side: 'out', type: 'image' },
    });
    expect(res?.ids).toHaveLength(4);
    expect(res?.wired).toBe(true);
    const st = usePipelineStore.getState();
    const newGen = st.nodes.find((n) => res!.ids.includes(n.id) && n.type === 'generate')!;
    expect(st.edges.some((e) => e.from === sc.out.id && e.to === newGen.id && e.toPort === 'sketch')).toBe(true);
  });

  it('load / rename / remove go through /api/workflows', async () => {
    const calls: string[] = [];
    globalThis.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`);
      if (init?.method === 'PATCH') return new Response(JSON.stringify({ summary: { id: 'wf-a-1234', name: 'B', exposed: [], nodeCount: 1, groupCount: 1, titles: [], createdAt: 0, updatedAt: 1, keptValues: false } }), { status: 200 });
      if (init?.method === 'DELETE') return new Response('{"ok":true}', { status: 200 });
      return new Response(JSON.stringify({ workflows: [{ id: 'wf-a-1234', name: 'A', exposed: [], nodeCount: 1, groupCount: 1, titles: [], createdAt: 0, updatedAt: 0, keptValues: false }] }), { status: 200 });
    }) as never;
    const st = useCustomWorkflowStore.getState();
    expect((await st.load(true)).map((w) => w.name)).toEqual(['A']);
    expect(await st.rename('wf-a-1234', 'B')).toBe(true);
    expect(useCustomWorkflowStore.getState().workflows[0].name).toBe('B');
    expect(await st.remove('wf-a-1234')).toBe(true);
    expect(useCustomWorkflowStore.getState().workflows).toEqual([]);
    expect(calls).toEqual(['GET /api/workflows', 'PATCH /api/workflows/wf-a-1234', 'DELETE /api/workflows/wf-a-1234']);
  });
});

describe('disk store + API (.ars-data/workflows, temp folder)', () => {
  let dir = '';
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ars-wf-'));
    process.env.ARS_WORKFLOWS_DIR = dir;
  });
  afterEach(async () => {
    delete process.env.ARS_WORKFLOWS_DIR;
    await fs.rm(dir, { recursive: true, force: true });
  });

  function sample(id = 'wf-disk-0001'): CustomWorkflow {
    const sc = buildScene();
    const { nodes, edges } = usePipelineStore.getState();
    return makeWorkflow({ nodes, edges, groupId: sc.outer, name: '  Restore   an old photo ', exposed: [], keepValues: false, id });
  }

  it('create → list → rename → delete; never overwrites; refuses unsafe ids', async () => {
    const wf = sample();
    await createWorkflow(wf);
    await expect(createWorkflow(wf)).rejects.toMatchObject({ status: 409 });
    const list = await listWorkflows();
    expect(list.map((w) => [w.id, w.name, w.nodeCount, w.groupCount])).toEqual([['wf-disk-0001', 'Restore an old photo', 4, 2]]);
    const renamed = await renameWorkflow('wf-disk-0001', 'Old photo fix');
    expect(renamed.blueprint.name).toBe('Old photo fix');
    expect((await readWorkflow('wf-disk-0001'))?.name).toBe('Old photo fix');
    await expect(readWorkflow('../../etc/passwd')).rejects.toThrow(/not valid/);
    expect(await deleteWorkflow('wf-disk-0001')).toBe(true);
    expect(await listWorkflows()).toEqual([]);
    expect(await fs.readdir(dir)).toEqual([]);
  });

  it('validateWorkflow refuses no name / no cards / bad id', () => {
    const wf = sample('wf-disk-0002');
    expect(validateWorkflow({ ...wf, name: '   ' })).toMatchObject({ ok: false });
    expect(validateWorkflow({ ...wf, id: 'x/../y' })).toMatchObject({ ok: false });
    expect(validateWorkflow({ ...wf, blueprint: { ...wf.blueprint, nodes: [] } })).toMatchObject({ ok: false });
    expect(validateWorkflow(wf)).toMatchObject({ ok: true });
  });

  function res() {
    const out: { status: number; body: unknown } = { status: 0, body: null };
    const r = {
      status(code: number) { out.status = code; return r; },
      json(body: unknown) { out.body = body; return r; },
      setHeader() { return r; },
    };
    return { r: r as never, out };
  }

  it('API: POST 201, GET list, PATCH rename, DELETE, 404 after', async () => {
    const wf = sample('wf-api-0001');
    let x = res();
    await listHandler({ method: 'POST', body: { workflow: wf }, query: {} } as never, x.r);
    expect(x.out.status).toBe(201);
    x = res();
    await listHandler({ method: 'GET', query: {} } as never, x.r);
    expect((x.out.body as { workflows: { id: string }[] }).workflows.map((w) => w.id)).toEqual(['wf-api-0001']);
    x = res();
    await oneHandler({ method: 'PATCH', body: { name: 'Renamed' }, query: { id: 'wf-api-0001' } } as never, x.r);
    expect((x.out.body as { summary: { name: string } }).summary.name).toBe('Renamed');
    x = res();
    await oneHandler({ method: 'DELETE', query: { id: 'wf-api-0001' } } as never, x.r);
    expect(x.out.status).toBe(200);
    x = res();
    await oneHandler({ method: 'GET', query: { id: 'wf-api-0001' } } as never, x.r);
    expect(x.out.status).toBe(404);
    x = res();
    await oneHandler({ method: 'GET', query: { id: '..%2Fsecret' } } as never, x.r);
    expect(x.out.status).toBe(400);
  });
});

describe('menus: wheel slice, hints, search', () => {
  it('the wheel offers only workflows with a fitting exposed port', () => {
    const sc = buildScene();
    const { nodes, edges } = usePipelineStore.getState();
    const exposed = borderPortCandidates(nodes, edges, sc.outer).filter((p) => p.crossing);
    const wf = summarize(makeWorkflow({ nodes, edges, groupId: sc.outer, name: 'Restore', exposed, keepValues: false, id: 'wf-wheel-01' }));
    const slice = workflowWheelSlice([wf], { type: 'image', side: 'out' });
    expect(slice?.id).toBe(MY_WORKFLOWS_SLICE);
    expect(slice?.label).toBe('My workflows');
    expect(slice?.options.map((o) => o.id)).toEqual(['wf-wheel-01']);
    expect(workflowWheelSlice([wf], { type: 'audio', side: 'out' })).toBeNull();
    expect(workflowWheelSlice([wf], { type: 'image', side: 'in' })).toBeNull(); // no exposed output
    expect(wirePortFor(wf, 'image-set', 'out')?.portId).toBe('sketch');
    expect(exposedHint(wf)).toBe('4 cards · takes Sketch');
    expect(matchesWorkflow(wf, 'annotate')).toBe(true);
    expect(matchesWorkflow(wf, 'zebra')).toBe(false);
  });
});

describe('starters on the new nodes', () => {
  const W10_STARTERS = ['bp-restore-old-photo', 'bp-fix-character-panels', 'bp-shot-prompt-ref-sketch', 'bp-shop-pack'];

  it('the 4 W10 starters exist, compile with every link, and use Import/Prompt/Sketch/Annotate/Generate', () => {
    for (const id of W10_STARTERS) {
      const spec = STARTER_BLUEPRINTS.find((s) => s.id === id)!;
      expect(spec, id).toBeTruthy();
      const compiled = compileBlueprint(specToBlueprint(spec));
      expect(compiled.warnings, id).toEqual([]);
      expect(compiled.edges, id).toHaveLength(spec.links.length);
      expect(spec.nodes.some((n) => n.type === 'generate'), id).toBe(true);
      // waits for your files/words (a Character form makes it "mixed"), never "generates" on its own
      expect(workflowReadiness(spec), id).not.toBe('generates');
    }
    expect(STARTER_BLUEPRINTS.find((s) => s.id === 'bp-restore-old-photo')!.name).toBe('Restore an old photo');
    const shop = compileBlueprint(specToBlueprint(STARTER_BLUEPRINTS.find((s) => s.id === 'bp-shop-pack')!));
    expect(shop.nodes.find((n) => n.type === 'prompt')?.params.lists).toEqual({ bg: ['white', 'marble', 'oak'] });
    expect(shop.nodes.filter((n) => n.type === 'generate').map((n) => n.params.mode)).toEqual(['image', 'text']);
  });

  it('no starter uses an old import type; roles keys follow compiled ids', () => {
    const legacy = ['image-import', 'moodboard-import', 'video-import', 'audio-import', 'script-import', 'model3d-import'];
    for (const spec of STARTER_BLUEPRINTS) for (const n of spec.nodes) expect(legacy.includes(n.type), `${spec.id}:${n.type}`).toBe(false);
    const c = compileBlueprint(specToBlueprint(STARTER_BLUEPRINTS.find((s) => s.id === 'bp-fix-character-panels')!));
    const gen = c.nodes.find((n) => n.type === 'generate')!;
    const ids = new Set(c.nodes.map((n) => n.id));
    expect(Object.keys(gen.params.roles as object).every((k) => ids.has(k))).toBe(true);
  });
});

describe('labels: whole-canvas snapshots are "Saved versions"', () => {
  const read = (p: string) => readFileSync(path.resolve(__dirname, '../..', p), 'utf8');
  it('WorkflowMenu, BlueprintShelf, picker tab say Saved versions; Save as workflow is on the group tools', () => {
    expect(read('components/workshop/WorkflowMenu.tsx')).toMatch(/Saved versions/);
    expect(read('components/workshop/WorkflowMenu.tsx')).not.toMatch(/Saved workflows/);
    expect(read('components/workshop/BlueprintShelf.tsx')).toMatch(/Save this canvas as a version/);
    expect(read('components/workshop/WorkflowPicker.tsx')).toMatch(/My workflows/);
    expect(read('components/workshop/WorkflowPicker.tsx')).toMatch(/Saved versions/);
    expect(read('components/workshop/flow/GroupToolbar.tsx')).toMatch(/data-tool="save-workflow"/);
  });
});

afterAll(() => { reset(); });
