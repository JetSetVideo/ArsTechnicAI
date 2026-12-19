// R16 FIX lane FACE — K5 (the output line names the file the next run REALLY writes; the selected card is never under
// the inspector; the name wraps), K11 (Add-input chips keep the Generate selected, the new card pulses), K4 "waits
// for" on the card, ADV-05 (History: batch label follows the batch, no debug text), ADV-06 (badge says "Versions").
// Repros: ~/.hermes/cache/scratch/r16/review/advocate.md (ADV-01, 05, 06, 09, 10, 11). No network; no paid route.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { PipelineEdge } from '@/types/pipeline';
import { checkedNamesFrom, nextNamesQuery, outputLine, NEXT_NAMES_MAX, type OutputLinePlan } from '@/lib/files/outputName';
import { handleNextNames, parseStems } from '@/pages/api/pipeline/next-names';
import { faceModel, faceStatus, uncoverShift, waitsForText, type FacePlan } from '@/components/workshop/nodePanels/generateFaceModel';
import { cardWaitsFor } from '@/components/workshop/nodePanels/GenerateCardFace';
import { cachedNextNames, loadNextNames, nextNamesUrl, refreshNextNames, resetNextNames } from '@/components/workshop/nodePanels/nextNames';
import { addInputChoices, keepSetupSelected } from '@/components/workshop/prompt/GenerateInputList';
import { entryDetails, relabelEntry } from '@/components/layout/history/historyModel';
import { usePipelineStore } from '../../stores/pipelineStore';
import { useUserStore } from '../../stores/userStore';

const src = (f: string) => readFileSync(path.resolve(__dirname, '../../', f), 'utf8');
const st = () => usePipelineStore.getState();

function plan(over: Partial<OutputLinePlan> = {}): OutputLinePlan {
  return {
    names: { first: 'P_generate_1.webp', last: 'P_generate_1.webp', repeats: 0 },
    items: [{ name: 'P_generate_1', stem: 'P_generate_1', ext: 'webp' }],
    ...over,
  };
}

function mockRes() {
  const res: any = { statusCode: 0, body: undefined, headers: {} };
  res.setHeader = (k: string, v: string) => { res.headers[k] = v; };
  res.status = (c: number) => { res.statusCode = c; return res; };
  res.json = (b: unknown) => { res.body = b; return res; };
  res.end = () => res;
  return res;
}
const owner = { kind: 'local' } as never;
const admin = { kind: 'user', roles: ['ADMIN'], userId: 'a1', email: 'a@x' } as never;

describe('K5 — the output line names the file the next run really writes (ADV-01/11)', () => {
  let root = '';
  let prevGen: string | undefined;
  beforeAll(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'r16-fix-face-'));
    prevGen = process.env.ARS_GENERATED_DIR;
    process.env.ARS_GENERATED_DIR = root;
    // ADV-01 scene: one picture already saved as …_generate_1.webp.
    await fs.writeFile(path.join(root, 'P_generate_1.webp'), 'x');
    await fs.writeFile(path.join(root, 'H_1.png'), 'x');
    await fs.writeFile(path.join(root, 'H_2.png'), 'x');
  });
  afterAll(async () => {
    if (prevGen === undefined) delete process.env.ARS_GENERATED_DIR; else process.env.ARS_GENERATED_DIR = prevGen;
    await fs.rm(root, { recursive: true, force: true });
  });
  const get = async (query: Record<string, unknown>, who = owner, method = 'GET') => {
    const res = mockRes();
    await handleNextNames({ method, query, headers: {} } as never, res, who);
    return res;
  };

  it('ADV-01: after _1 exists, the endpoint answers _1_2 (the name save-output writes) and the line shows it', async () => {
    const r = await get({ stems: JSON.stringify(['P_generate_1.webp']) });
    expect(r.statusCode).toBe(200);
    expect(r.body).toEqual({ names: ['P_generate_1_2.webp'] });
    const q = nextNamesQuery(plan(), {})!;
    const line = outputLine(plan(), {}, checkedNamesFrom(q, r.body.names));
  // R17 FIX M7 (panel P3): a project save is the "Project folder" (Explorer › Projects › <project>), not the shared Library.
    expect(line.text).toBe('Project folder · P_generate_1_2.webp');
    expect(line.title).toMatch(/checked against the project folder \(P_generate_1\.webp is taken\)/);
    expect(line.title).not.toMatch(/a preview of the next free name/);
  });

  it('ADV-11: a batch of 3 after _1 exists → _1_2 … _3 (each answer counts as taken); {v} continues after 2', async () => {
    const items = [1, 2, 3].map((n) => ({ name: `P_generate_${n}`, stem: `P_generate_${n}`, ext: 'webp' }));
    const p = plan({ names: { first: 'P_generate_1.webp', last: 'P_generate_3.webp', repeats: 0 }, items });
    const q = nextNamesQuery(p, { saveTo: 'project' })!;
    expect(q.stems).toEqual(['P_generate_1.webp', 'P_generate_2.webp', 'P_generate_3.webp']);
    const r = await get({ stems: JSON.stringify(q.stems) });
    expect(r.body.names).toEqual(['P_generate_1_2.webp', 'P_generate_2.webp', 'P_generate_3.webp']);
    expect(outputLine(p, {}, checkedNamesFrom(q, r.body.names)).name).toBe('P_generate_1_2.webp … P_generate_3.webp');
    const v = await get({ stems: JSON.stringify(['H_{v}.png', 'H_{v}.png']) });
    expect(v.body.names).toEqual(['H_3.png', 'H_4.png']);
  });

  it('read-only, owner only (same rule as GET save-output), GET only, bounded input', async () => {
    const before = (await fs.readdir(root)).sort();
    expect((await get({ stems: JSON.stringify(['P_generate_1.webp']) }, admin)).statusCode).toBe(403);
    expect((await get({ stems: JSON.stringify(['a']) }, owner, 'POST')).statusCode).toBe(405);
    expect((await get({})).statusCode).toBe(400);
    expect((await get({ stems: 'not json' })).statusCode).toBe(400);
    expect((await get({ stems: JSON.stringify(Array.from({ length: NEXT_NAMES_MAX + 1 }, (_, i) => `a${i}`)) })).statusCode).toBe(400);
    expect(parseStems(JSON.stringify(['a', 3]))).toBeNull();
    expect((await fs.readdir(root)).sort()).toEqual(before); // nothing written
  });

  it('other folders keep the plan guess (no request); long batches ask first + last only', () => {
    expect(nextNamesQuery(plan({ items: [{ name: 'p', stem: 'p', ext: 'webp', originPath: '/Users/x/a.png' }] }), { saveTo: 'same' })).toBeNull();
    expect(nextNamesQuery(plan(), { saveTo: 'folder', folder: '/Users/x/out' })).toBeNull();
    const items = Array.from({ length: 80 }, (_, i) => ({ name: `s_${i + 1}`, stem: `s_${i + 1}`, ext: 'webp' }));
    const q = nextNamesQuery(plan({ items, names: { first: 's_1.webp', last: 's_80.webp', repeats: 0 } }), {})!;
    expect(q).toEqual({ stems: ['s_1.webp', 's_80.webp'], lastAt: 1 });
    // a stale "library" answer is ignored once the place is a folder
    expect(outputLine(plan(), { saveTo: 'folder', folder: '/x' }, { first: 'zz.webp', last: 'zz.webp' }).name).toBe('P_generate_1.webp');
  });

  it('client cache: one request per name set, refreshed after a save (epoch), refused answer = keep the guess', async () => {
    resetNextNames();
    const q = { stems: ['P_generate_1.webp'], lastAt: 0 };
    let calls = 0;
    let answer: unknown = { names: ['P_generate_1_2.webp'] };
    const f = (async (url: string) => {
      calls += 1;
      expect(url).toBe(nextNamesUrl(q.stems));
      return { ok: true, status: 200, json: async () => answer } as Response;
    }) as unknown as typeof fetch;
    await Promise.all([loadNextNames(q, f), loadNextNames(q, f)]);
    expect(calls).toBe(1);
    expect(cachedNextNames(q.stems)).toEqual({ first: 'P_generate_1_2.webp', last: 'P_generate_1_2.webp' });
    await loadNextNames(q, f);
    expect(calls).toBe(1); // cached
    refreshNextNames(); // a save happened
    answer = { names: ['P_generate_1_3.webp'] };
    await loadNextNames(q, f);
    expect(calls).toBe(2);
    expect(cachedNextNames(q.stems)?.first).toBe('P_generate_1_3.webp');
    refreshNextNames();
    const refused = (async () => ({ ok: false, status: 403, json: async () => ({}) })) as unknown as typeof fetch;
    await loadNextNames(q, refused);
    expect(cachedNextNames(q.stems)).toBeNull();
  });

  it('card + panel both pass the checked names to outputLine', () => {
    // R17 FIX M6: the card also passes the last saved file (4th argument) — "Saved <last> · next <name>".
    expect(src('components/workshop/nodePanels/GenerateCardFace.tsx')).toMatch(/outputLine\(plan, node\.params \?\? \{\}, checked \?\? null, saved\)/);
    expect(src('components/workshop/nodePanels/GeneratePanel.tsx')).toMatch(/outputLine\(plan, node\.params, checkedNames[,)]/);
  });
});

describe('K5 / ADV-10 — the selected card is never under the inspector; the name wraps', () => {
  it('uncoverShift: card under the inspector (x 724–972, inspector from 962) pans left just enough', () => {
    const view = { left: 0, top: 48, right: 962, bottom: 720 };
    expect(uncoverShift({ left: 724, top: 200, right: 972, bottom: 400 }, view)).toEqual({ dx: -34, dy: 0 });
    expect(uncoverShift({ left: 100, top: 200, right: 300, bottom: 400 }, view)).toBeNull();
    // wider than the view: keep its left edge (title, inputs) in view
    expect(uncoverShift({ left: -50, top: 100, right: 1500, bottom: 300 }, view)).toEqual({ dx: 74, dy: 0 });
    expect(uncoverShift({ left: 100, top: 650, right: 300, bottom: 800 }, view)).toEqual({ dx: 0, dy: -104 });
  });
  it('PipelineNodeCard reveals a selected Generate (after the pointer is released) and the file name wraps 3 lines', () => {
    const card = src('components/workshop/PipelineNodeCard.tsx');
    expect(card).toMatch(/useUncoverSelected\(isSelected && node\.type === 'generate', node\.id, cardRef\)/);
    expect(card).toMatch(/pointersHeld > 0/);
    // R17 FIX M6/M5: the name no longer wraps (3 lines took the picture's height, ADV-01) — ONE line whose names keep
    // their distinguishing tail (middle ellipsis, `MidName`), so the real file is still readable (ADV-03).
    expect(src('components/workshop/nodePanels/GenerateCardFace.module.css')).toMatch(/\.file \{[^}]*white-space: nowrap;/);
    expect(src('components/workshop/nodePanels/GenerateVersionStrip.module.css')).toMatch(/\.midTail \{ flex: none;/);
  });
});

describe('K4 — a Generate waiting on an unrun upstream says "Waits for <card> (runs first)" on the card', () => {
  beforeEach(() => {
    usePipelineStore.setState({ nodes: [], edges: [], pendingEdge: null, selectedId: null, openStages: [], collapsedStages: [], runningNodeIds: [], isRunning: false } as never);
  });
  it('G3 (never run) → G4.pictures: the face says it waits for G3, not a setup question', () => {
    const g3 = st().addNode('generate')!.id;
    st().setParam(g3, 'instruction', 'a lighthouse');
    const g4 = st().addNode('generate')!.id;
    st().setParam(g4, 'instruction', 'same, at night');
    usePipelineStore.setState({ edges: [{ id: 'e34', from: g3, fromPort: 'out', to: g4, toPort: 'pictures', type: 'image' } as PipelineEdge] } as never);
    const title = st().nodes.find((n) => n.id === g3)!.title;
    const waits = cardWaitsFor(g4, st().nodes, st().edges, useUserStore.getState().currentProject?.name);
    expect(waits).toEqual([title]);
    const blocked = { mode: 'image', blockers: ['The wired picture is empty'], blockerShort: 'add a picture', counts: { sets: 1, lists: 1, count: 1, runs: 1 }, formula: '', items: [], names: { first: '', last: '' } } as unknown as FacePlan;
    expect(faceStatus(blocked, waits)).toMatchObject({ kind: 'waits', text: `Waits for ${title} (runs first)`, field: 'inputs' });
    expect(faceModel(blocked, {}, waits).status?.text).not.toMatch(/add a picture|set up/i);
    expect(faceStatus(blocked)).toMatchObject({ kind: 'question' }); // nothing upstream runs → still the question
    expect(cardWaitsFor(g3, st().nodes, st().edges)).toEqual([]);
    expect(waitsForText(['A', 'B', 'C'])).toBe('Waits for A, B and C (runs first)');
  });
});

describe('K11 (ADV-09) — Add-input chips keep the Generate selected', () => {
  it('addMakerCard selects the new card; keepSetupSelected gives the selection back (no extra undo step)', () => {
    usePipelineStore.setState({ nodes: [], edges: [], selectedId: null } as never);
    const g = st().addNode('generate')!.id;
    const c = addInputChoices(st().nodes.find((n) => n.id === g)!, st().nodes, st().edges).find((x) => x.port.id === 'prompt')!;
    const made = st().spawnLinkedNode({ type: c.maker.type, newPortId: c.maker.portId, sourceId: g, sourcePortId: 'prompt', sourceSide: 'in' } as never);
    expect(made).toBeTruthy();
    expect(st().selectedId).toBe(made); // the store's own behaviour (spawnLinkedNode)
    const depth = st().undoDepth;
    keepSetupSelected(g, made!);
    expect(st().selectedId).toBe(g);
    expect(st().undoDepth).toBe(depth);
    // revealMadeCard focusing the off-screen new card (its text selects it) must not take the selection away
    st().select(made!);
    expect(st().selectedId).toBe(g);
    st().select(null); // a deliberate click elsewhere is kept
    expect(st().selectedId).toBeNull();
    expect(src('components/workshop/prompt/GenerateInputList.tsx')).toMatch(/keepSetupSelected\(node\.id, id, /);
  });
});

describe('ADV-05 / ADV-06 — History label and badge wording', () => {
  it('no debug text: `discarded` (and `undone`) never print as a detail', () => {
    expect(entryDetails({ undone: true, discarded: true })).toEqual([]);
    expect(entryDetails({ discarded: true, picture: 'a.webp' })).toEqual(['picture: a.webp']);
  });
  it('the batch line follows the batch: "Generated 1 picture" → "Generated 3 pictures" (newest applied line only)', () => {
    const e = (id: string, description: string, data?: Record<string, unknown>) => ({ id, type: 'workshop_edit', description, projectId: 'p', data });
    const list = [e('a', 'Moved X'), e('b', 'Generated 1 picture with Paris street'), e('c', 'Generated 1 picture with Paris street', { undone: true })];
    const next = relabelEntry(list, 'p', 'Generated 1 picture with Paris street', 'Generated 3 pictures with Paris street');
    expect(next.map((x) => x.description)).toEqual(['Moved X', 'Generated 3 pictures with Paris street', 'Generated 1 picture with Paris street']);
    expect(relabelEntry(list, 'other', 'Generated 1 picture with Paris street', 'x')).toBe(list);
  });
  it('the versions badge names the "Versions" tab (H10), never "Layers & versions"', () => {
    const card = src('components/workshop/PipelineNodeCard.tsx');
    expect(card).not.toMatch(/Layers & versions|Layers & Versions/);
    expect(card).toMatch(/open \$\{VERSIONS_TAB\.label\}/);
  });
});
