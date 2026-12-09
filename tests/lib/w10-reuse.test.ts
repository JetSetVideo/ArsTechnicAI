/**
 * W10 FIX lane `reuse` — Character pictures + clean prompt line, `{character}` takes a Character wire, cards join /
 * leave plates on drop (one undo step), workflow inserts count shots up and keep the prompt recipe, Sketch frame
 * fit + guides, Annotate nested-region picking, region character link, portrait card face.
 * No paid call: fetch is mocked; the Character runner never fetches.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('uuid', () => ({ v4: () => `id-${Math.random().toString(36).slice(2, 10)}` }));

import { nodePosition, usePipelineStore } from '../../stores/pipelineStore';
import { useToastStore } from '../../stores/toastStore';
import { useCustomWorkflowStore } from '../../stores/customWorkflowStore';
import { PIPELINE_NODE_DEFS, defaultParams, portsCompatible } from '@/lib/pipeline/catalog';
import { findPort, nodePorts } from '@/lib/pipeline/nodePorts';
import { chainOf, groupInfo, groupTree, regroupDropped } from '@/lib/pipeline/groupTree';
import { characterFill, characterLine, characterRefs, characterVersion } from '@/lib/pipeline/characterRefs';
import { promptVersionFromParams, wiredPromptVars } from '@/lib/pipeline/promptVars';
import { generatePlan, runInputsFromGraph } from '@/lib/pipeline/generatePlan';
import {
  emptyPerShotValues, fillShot, groupToBlueprint, makeWorkflow, nextShotNumber, shotTemplate, withShotNumber,
} from '@/lib/pipeline/customWorkflow';
import { fitBox, frameGuides, readGuidePrefs } from '@/lib/pipeline/sketchFrame';
import { annotateFaceLayout, cycleRegion, pickRegion, regionsAt, type HitRegion } from '@/lib/pipeline/regionHits';
import { wireRefusal } from '../../components/workshop/flow/wireRefusal';
import { regroupInStore } from '../../components/workshop/flow/useDropIntoGroup';
import { syncCharacterVersion, writeCharacter } from '../../components/workshop/nodePanels/CharacterPanel';
import { linkRegionCharacter } from '../../components/workshop/nodePanels/AnnotatePanel';
import type { PipelineNode } from '@/types/pipeline';

const s = () => usePipelineStore.getState();
const nodeOf = (id: string) => s().nodes.find((n) => n.id === id)!;
const PNG = 'data:image/png;base64,iVBORw0KGgo=';

function reset() {
  usePipelineStore.setState({
    nodes: [], edges: [], pendingEdge: null, selectedId: null, openStages: [], collapsedStages: [], runningNodeIds: [],
    viewport: { x: 0, y: 0, zoom: 1 }, currentProjectId: null, isLoadingProject: false,
  } as never);
  useToastStore.setState({ toasts: [] } as never);
}

function wire(from: string, fromPort: string, to: string, toPort: string): boolean {
  const out = findPort(nodeOf(from), fromPort, 'out');
  s().startEdge(from, fromPort, out?.type ?? 'data', 'out');
  const input = findPort(nodeOf(to), toPort, 'in');
  return s().completeEdge(to, toPort, input?.type ?? 'data', 'in');
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function nia(): PipelineNode {
  const c = s().addNode('character-profile', { at: { x: 0, y: 0 } })!;
  writeCharacter(c.id, {
    name: 'Nia', appearance: 'short black bob, round glasses.', wardrobe: 'red scarf', role: 'protagonist', age: 30, voiceStyle: 'natural',
    refs: [PNG, '/generated/imp-sheet-2.webp', PNG],
  });
  return nodeOf(c.id);
}

// ── 1 · Character holds pictures, clean prompt line ─────────────────────────
describe('Character — model-sheet pictures + name/look only', () => {
  beforeEach(reset);

  it('the prompt line is name + look; Role / Age / Voice never appear; refs are clean + unique', () => {
    const p = { name: 'Nia', role: 'protagonist', age: 30, voiceStyle: 'natural', appearance: 'short black bob.', wardrobe: 'red scarf', refs: ['/a.webp', '/a.webp', ' /b.webp '] };
    expect(characterLine({ title: 'Character', params: p })).toBe('Nia — short black bob; wearing red scarf');
    expect(characterFill({ title: 'Character', params: p })).toBe('Nia (short black bob; wearing red scarf)');
    expect(characterRefs(p)).toEqual(['/a.webp', '/b.webp']);
    const v = characterVersion({ title: 'Character', params: p })!;
    expect(v.text).not.toMatch(/Role|Age|Voice|protagonist|natural/);
    expect(v.image).toBe('/a.webp');
    expect(v.meta).toMatchObject({ character: true, refs: ['/a.webp', '/b.webp'], name: 'Nia' });
    expect(characterVersion({ title: 'Character', params: {} })).toBeNull();
  });

  it('panel edits keep ONE version in sync; Run adds nothing when unchanged; old spec versions stay below', async () => {
    const c = nia();
    expect(c.variants).toHaveLength(1);
    expect(c.variants[0]).toMatchObject({ text: 'Nia — short black bob, round glasses; wearing red scarf', image: PNG });
    writeCharacter(c.id, { wardrobe: 'yellow raincoat' });
    expect(nodeOf(c.id).variants).toHaveLength(1);
    expect(nodeOf(c.id).variants[0].text).toContain('wearing yellow raincoat');
    await s().runNode(c.id, 'k');
    expect(nodeOf(c.id).variants).toHaveLength(1);
    expect(nodeOf(c.id).status).toBe('done');
    // A legacy "Character spec" version on top: the next sync adds the clean one instead of rewriting it.
    usePipelineStore.setState({ nodes: s().nodes.map((n) => (n.id === c.id ? { ...n, variants: [{ id: 'old', label: 'Character spec', text: 'Name: Nia\nRole: protagonist', createdAt: 1 }], activeVariantId: 'old' } : n)) });
    syncCharacterVersion(c.id);
    expect(nodeOf(c.id).variants.map((v) => v.label)).toEqual(['Nia', 'Character spec']);
  });

  it('Generate gets the character picture and a noise-free "Characters:" line', () => {
    const c = nia();
    const gen = s().addNode('generate', { at: { x: 400, y: 0 } })!;
    s().setParam(gen.id, 'instruction', 'Nia cries');
    expect(wire(c.id, 'character', gen.id, 'characters')).toBe(true);
    const g = nodeOf(gen.id);
    const plan = generatePlan(g, runInputsFromGraph(g.id, s().nodes, s().edges), { graph: { nodes: s().nodes, edges: s().edges } } as never);
    const pr = plan.items[0].prompt;
    expect(pr).toContain('Characters: Nia — short black bob, round glasses; wearing red scarf.');
    expect(pr).not.toMatch(/Role:|Age:|Voice:/);
    expect(plan.items[0].pictures.find((p) => p.role === 'character')?.src).toBe(PNG);
  });

  it('a Character with params but no version (insert) gets one from the Run path too', async () => {
    const c = s().addNode('character-profile', { at: { x: 0, y: 0 } })!;
    s().setParam(c.id, 'name', 'Mara');
    await s().runNode(c.id, 'k');
    await s().runNode(c.id, 'k');
    expect(nodeOf(c.id).variants).toHaveLength(1);
    expect(nodeOf(c.id).variants[0].text).toBe('Mara');
  });
});

// ── 2 · {character} takes the Character; refusals say what a slot is ────────
describe('Prompt {variable} accepts a Character wire', () => {
  beforeEach(reset);

  it('var ports are labelled {name}, accept a Character, and fill name + look', () => {
    const c = nia();
    const pr = s().addNode('prompt', { at: { x: 400, y: 0 } })!;
    s().retypeNode(pr.id, { text: '{character} is crying', variables: ['character'] });
    const port = nodePorts(nodeOf(pr.id)).inputs.find((p) => p.id === 'var:character')!;
    expect(port.label).toBe('{character}');
    expect(portsCompatible('character', 'text')).toBe(true);
    expect(portsCompatible('text', 'character')).toBe(false);
    expect(wire(c.id, 'character', pr.id, 'var:character')).toBe(true);
    expect(s().edges.find((e) => e.toPort === 'var:character')?.type).toBe('character');
    expect(wiredPromptVars(nodeOf(pr.id), s().nodes, s().edges).values.character).toBe('Nia (short black bob, round glasses; wearing red scarf)');
  });

  it('a picture on {character} is still refused, and the toast names the slot, not a type', () => {
    const pr = s().addNode('prompt', { at: { x: 0, y: 0 } })!;
    s().retypeNode(pr.id, { text: '{character} is crying', variables: ['character'] });
    const r = wireRefusal({
      wireSide: 'out', wireType: 'image', sameNode: false, targetTitle: 'Prompt', target: nodePorts(nodeOf(pr.id)),
      hitSide: 'in', hitPortId: 'var:character', compatible: portsCompatible, othersAccept: true,
    })!;
    expect(r.title).toBe('Prompt has no picture input');
    expect(r.message).toContain('{character}');
    expect(r.message).not.toMatch(/accepts context, character\./);
  });

  it('Character & expression (edit-character) has a characters input that takes the Character', () => {
    const def = PIPELINE_NODE_DEFS['edit-character'];
    expect(def.inputs.map((p) => p.id)).toEqual(['image', 'prompt', 'characters']);
    const c = nia();
    const ed = s().addNode('edit-character', { at: { x: 400, y: 0 } })!;
    expect(wire(c.id, 'character', ed.id, 'characters')).toBe(true);
  });
});

// ── 3 · Drop into / out of a plate ──────────────────────────────────────────
describe('cards dropped into a plate join it; dragged out, they leave (one undo step)', () => {
  beforeEach(reset);

  function plateScene() {
    const a = s().addNode('prompt', { at: { x: 0, y: 0 } })!;
    const b = s().addNode('prompt', { at: { x: 400, y: 0 } })!;
    const free = s().addNode('sketch', { at: { x: 1600, y: 0 } })!;
    const g = s().groupNodes([a.id, b.id], 'Shot')!;
    return { a, b, free, g };
  }

  it('a free card dropped inside the plate joins it and the plate frame grows to hold it', () => {
    const { free, g, a } = plateScene();
    const frame = groupInfo(s().nodes, g)!.frame!;
    s().moveNodes({ [free.id]: { x: frame.x + 40, y: frame.y + 60 } });
    const { nodes, changes } = regroupDropped(s().nodes, [free.id]);
    expect(changes).toEqual([{ id: free.id, from: null, to: g, toTitle: 'Shot' }]);
    const card = nodes.find((n) => n.id === free.id)!;
    expect(card.clusterId).toBe(g);
    const f = groupInfo(nodes, g)!.frame!;
    expect(f.x).toBeLessThanOrEqual(card.x!);
    expect(f.y + f.h).toBeGreaterThanOrEqual(card.y! + 200);
    expect(nodes.find((n) => n.id === a.id)!.clusterFrame).toEqual(f);
  });

  it('a member dragged out of the plate leaves it; moving inside keeps it (same array back)', () => {
    const { a, b, g } = plateScene();
    const same = regroupDropped(s().nodes, [a.id]);
    expect(same.nodes).toBe(s().nodes);
    s().moveNodes({ [b.id]: { x: 3000, y: 2000 } });
    const { nodes, changes } = regroupDropped(s().nodes, [b.id]);
    expect(changes).toEqual([{ id: b.id, from: g, to: null }]);
    expect(nodes.find((n) => n.id === b.id)!.clusterId).toBeUndefined();
    expect(nodes.find((n) => n.id === a.id)!.clusterId).toBe(g);
  });

  it('the deepest open plate wins; a lone card carries its own plate in as a sub-group; folded plates are skipped', () => {
    const { a, b, g, free } = plateScene();
    const sub = s().groupNodes([b.id], 'Inner')!;
    expect(chainOf(nodeOf(b.id)).map((x) => x.id)).toEqual([g, sub]);
    const innerFrame = groupTree(s().nodes).find((e) => e.id === sub)!.frame;
    s().moveNodes({ [free.id]: { x: innerFrame.x + 20, y: innerFrame.y + 50 } });
    let r = regroupDropped(s().nodes, [free.id]);
    expect(chainOf(r.nodes.find((n) => n.id === free.id)!).map((x) => x.id)).toEqual([g, sub]);
    // lone card in its own plate, dropped into "Shot": its plate nests
    reset();
    const p = plateScene();
    const solo = s().groupNodes([p.free.id], 'Solo')!;
    const shot = groupInfo(s().nodes, p.g)!.frame!;
    s().moveNodes({ [p.free.id]: { x: shot.x + 30, y: shot.y + 60 } });
    r = regroupDropped(s().nodes, [p.free.id]);
    expect(chainOf(r.nodes.find((n) => n.id === p.free.id)!).map((x) => x.id)).toEqual([p.g, solo]);
    // folded target: never joined
    usePipelineStore.setState({ nodes: s().nodes.map((n) => (n.clusterId === p.g ? { ...n, clusterCollapsed: true } : n)) });
    r = regroupDropped(s().nodes, [p.free.id]);
    expect(r.nodes.find((n) => n.id === p.free.id)!.clusterParents ?? []).toEqual([]);
    void a;
  });

  it('move + join is ONE undo step (store write inside the undo window)', async () => {
    const { free, g } = plateScene();
    await wait(200);
    const before = nodeOf(free.id);
    const frame = groupInfo(s().nodes, g)!.frame!;
    s().moveNodes({ [free.id]: { x: frame.x + 40, y: frame.y + 60 } });
    regroupInStore([free.id]);
    expect(nodeOf(free.id).clusterId).toBe(g);
    expect(useToastStore.getState().toasts.at(-1)?.title).toBe('1 card added to “Shot”');
    await wait(200);
    s().undo();
    expect(nodeOf(free.id).clusterId).toBeUndefined();
    expect(nodeOf(free.id).x).toBe(before.x);
  });
});

// ── 4 · Workflow insert: shot counter, Import titles, prompt recipe ─────────
describe('workflow insert — {shot} counter, emptied Imports, prompt wording kept', () => {
  beforeEach(reset);

  it('the last literal number becomes a per-copy counter; padding kept; a typed {shot} counts from 1', () => {
    expect(shotTemplate('{scene}_shot03_v{n}')).toEqual({ template: '{scene}_shot{shot:03}_v{n}', start: 3, pad: 2 });
    expect(shotTemplate('S01_shot3')).toEqual({ template: 'S01_shot{shot:3}', start: 3, pad: 1 });
    expect(shotTemplate('{project}_{node}_{n}')).toBeNull();
    expect(shotTemplate('{scene}_{shot}')!.template).toBe('{scene}_{shot:00}');
    expect(fillShot('{scene}_shot{shot:03}_v{n}', 4)).toBe('{scene}_shot04_v{n}');
    expect(fillShot('x{shot:3}', 12)).toBe('x12');
    const bp = { nodes: [{ id: 'g', moduleId: 'generate', x: 0, y: 0, parameters: { nameTemplate: '{scene}_shot{shot:03}_v{n}' } }] };
    expect(nextShotNumber(bp as never, [])).toBe(4);
    expect(nextShotNumber(bp as never, [{ params: { nameTemplate: '{scene}_shot03_v{n}' } }, { params: { nameTemplate: '{scene}_shot07_v{n}' } }, { params: { nameTemplate: 'other_09' } }])).toBe(8);
    expect(withShotNumber(bp as never, 8).nodes[0].parameters.nameTemplate).toBe('{scene}_shot08_v{n}');
  });

  it('Keep values off: Import title back to "Import", prompt wording kept (unless cleared), character pictures kept', () => {
    const imp = s().addNode('import', { at: { x: 0, y: 0 } })!;
    s().retypeNode(imp.id, { kind: 'picture', autoTitle: 'ref_scout.png' });
    s().renameNode(imp.id, 'ref_scout.png');
    const pr = s().addNode('prompt', { at: { x: 400, y: 0 } })!;
    s().retypeNode(pr.id, { text: '{scene} shot 3: Mara at the window', negative: 'text', lists: { scene: ['S01'] } });
    const c = nia();
    const gen = s().addNode('generate', { at: { x: 800, y: 0 } })!;
    s().setParam(gen.id, 'nameTemplate', '{scene}_shot03_v{n}');
    const g = s().groupNodes([imp.id, pr.id, c.id, gen.id], 'Ana shot')!;
    const bp = groupToBlueprint(s().nodes, s().edges, g, { name: 'Ana shot' });
    const by = (id: string) => bp.nodes.find((n) => n.id === id)!;
    expect(by(imp.id).title).toBeUndefined();
    expect(by(imp.id).parameters.autoTitle).toBeUndefined();
    expect(by(pr.id).parameters.text).toBe('{scene} shot 3: Mara at the window');
    expect(characterRefs(by(c.id).parameters)).toEqual([PNG, "/generated/imp-sheet-2.webp"]);
    expect(by(gen.id).parameters.nameTemplate).toBe('{scene}_shot{shot:03}_v{n}');
    const cleared = groupToBlueprint(s().nodes, s().edges, g, { name: 'Ana shot', clearPromptText: true, countNames: false });
    expect(cleared.nodes.find((n) => n.id === pr.id)!.parameters.text).toBe('');
    expect(cleared.nodes.find((n) => n.id === pr.id)!.parameters.negative).toBe('text');
    expect(cleared.nodes.find((n) => n.id === gen.id)!.parameters.nameTemplate).toBe('{scene}_shot03_v{n}');
    // a user-renamed Import keeps its name
    s().renameNode(imp.id, 'Location ref');
    expect(groupToBlueprint(s().nodes, s().edges, g, { name: 'x' }).nodes.find((n) => n.id === imp.id)!.title).toBe('Location ref');
    expect(emptyPerShotValues('prompt', { text: 'a', negative: 'b' }, { clearPromptText: true })).toEqual({ text: '', negative: 'b' });
  });

  it('two inserts write shot04 then shot05, show it on the plate, and the copied Prompt/Character have versions', async () => {
    const pr = s().addNode('prompt', { at: { x: 0, y: 0 } })!;
    s().retypeNode(pr.id, { text: 'Mara at the window' });
    const c = nia();
    const gen = s().addNode('generate', { at: { x: 400, y: 0 } })!;
    s().setParam(gen.id, 'nameTemplate', '{scene}_shot03_v{n}');
    expect(wire(pr.id, 'text', gen.id, 'prompt')).toBe(true);
    const g = s().groupNodes([pr.id, c.id, gen.id], 'Ana shot')!;
    const wf = makeWorkflow({ nodes: s().nodes, edges: s().edges, groupId: g, name: 'Ana shot', exposed: [], keepValues: false, id: 'wf-reuse-1', positionOf: nodePosition });
    const fetchMock = vi.fn(async (url: string) => ({ ok: true, status: 200, json: async () => ({ workflow: wf }) }) as unknown as Response);
    vi.stubGlobal('fetch', fetchMock);
    try {
      const one = (await useCustomWorkflowStore.getState().insert(wf.id, { near: { x: 0, y: 1200 } }))!;
      const two = (await useCustomWorkflowStore.getState().insert(wf.id, { near: { x: 0, y: 2400 } }))!;
      expect([one.shot, two.shot]).toEqual([4, 5]);
      const genOf = (ids: string[]) => s().nodes.find((n) => ids.includes(n.id) && n.type === 'generate')!;
      expect(genOf(one.ids).params.nameTemplate).toBe('{scene}_shot04_v{n}');
      expect(genOf(two.ids).params.nameTemplate).toBe('{scene}_shot05_v{n}');
      expect(genOf(one.ids).clusterTitle).toBe('Shot 04 · Ana shot');
      const prCopy = s().nodes.find((n) => one.ids.includes(n.id) && n.type === 'prompt')!;
      expect(prCopy.variants).toHaveLength(1);
      expect(prCopy.variants[0].text).toBe('Mara at the window');
      const chCopy = s().nodes.find((n) => one.ids.includes(n.id) && n.type === 'character-profile')!;
      expect(chCopy.variants[0]).toMatchObject({ text: 'Nia — short black bob, round glasses; wearing red scarf', image: PNG });
      expect(useToastStore.getState().toasts.some((t) => t.title === 'Inserted as shot 05')).toBe(true);
      expect(nodeOf(gen.id).params.nameTemplate).toBe('{scene}_shot03_v{n}'); // the source is untouched
    } finally {
      vi.unstubAllGlobals();
    }
    expect(promptVersionFromParams({ params: { text: '' }, variants: [] })).toBeNull();
  });
});

// ── 5 · Sketch frame ────────────────────────────────────────────────────────
describe('Sketch editor frame — fitted to the ratio, guides', () => {
  it('a 16:9 doc in a 1018×769 stage is 1018×572 (never stretched to the box)', () => {
    const b = fitBox({ w: 1018, h: 769 }, { w: 1600, h: 900 });
    expect(b).toEqual({ w: 1018, h: 572 });
    expect(Math.abs(b.w / b.h - 16 / 9)).toBeLessThan(0.01);
    const tall = fitBox({ w: 1018, h: 769 }, { w: 900, h: 1600 });
    expect(tall.h).toBe(769);
    expect(Math.abs(tall.w / tall.h - 9 / 16)).toBeLessThan(0.01);
    expect(fitBox({ w: 0, h: 500 }, { w: 1, h: 1 })).toEqual({ w: 0, h: 0 });
  });

  it('thirds at 1/3 and 2/3; safe frames 93 % and 90 % centred; prefs parse safely', () => {
    const g = frameGuides();
    expect(g.thirds.x).toEqual([1 / 3, 2 / 3]);
    expect(g.safe.map((r) => [r.label, +r.x.toFixed(3), +r.w.toFixed(2)])).toEqual([['action safe', 0.035, 0.93], ['title safe', 0.05, 0.9]]);
    expect(readGuidePrefs('{"thirds":true}')).toEqual({ thirds: true, safe: false });
    expect(readGuidePrefs('nope')).toEqual({ thirds: false, safe: false });
  });
});

// ── 6 · Annotate: nested regions, character link, portrait face ─────────────
describe('Annotate — nested regions, character link, portrait card face', () => {
  const figure: HitRegion = { id: 'fig', shape: 'box', box: { x: 0.2, y: 0.1, w: 0.6, h: 0.8 } };
  const face: HitRegion = { id: 'face', shape: 'box', box: { x: 0.4, y: 0.15, w: 0.2, h: 0.15 } };
  const lasso: HitRegion = { id: 'las', shape: 'lasso', box: { x: 0, y: 0, w: 0.3, h: 0.3 }, points: [{ x: 0, y: 0 }, { x: 0.3, y: 0 }, { x: 0, y: 0.3 }] };

  it('the smallest region under the pointer wins; the selected one stays grabbable; clicks cycle outward', () => {
    const at = regionsAt([figure, face], { x: 0.5, y: 0.2 });
    expect(at.map((r) => r.id)).toEqual(['face', 'fig']);
    expect(pickRegion(at, null)).toBe('face');
    expect(pickRegion(at, 'fig')).toBe('fig'); // picked in the list → the drag moves IT, not the other one
    expect(cycleRegion(at, 'face')).toBe('fig');
    expect(cycleRegion(at, 'fig')).toBe('face');
    expect(regionsAt([figure, face], { x: 0.25, y: 0.8 }).map((r) => r.id)).toEqual(['fig']);
    expect(regionsAt([lasso], { x: 0.25, y: 0.25 })).toEqual([]); // inside the bbox, outside the lasso
    expect(regionsAt([lasso], { x: 0.05, y: 0.05 }).map((r) => r.id)).toEqual(['las']);
  });

  it('linking a character leads the instruction with its name (and swaps a previous one)', () => {
    expect(linkRegionCharacter('tears on both cheeks', 'Nia', ['Nia', 'Mara'])).toBe('Nia: tears on both cheeks');
    expect(linkRegionCharacter('Nia: tears', 'Mara', ['Nia', 'Mara'])).toBe('Mara: tears');
    expect(linkRegionCharacter('Nia: tears', '', ['Nia'])).toBe('tears');
  });

  it('a portrait panel puts the region list beside the picture; landscape keeps the bottom strip', () => {
    const side = annotateFaceLayout({ w: 292, h: 300 }, { w: 1080, h: 1920 }, 3);
    expect(side.side).not.toBeNull();
    expect(side.art.h).toBeCloseTo(288, 0);
    expect(side.side!.w).toBeGreaterThan(96);
    const wide = annotateFaceLayout({ w: 292, h: 160 }, { w: 1920, h: 1080 }, 3);
    expect(wide.side).toBeNull();
    expect(wide.art.w).toBeCloseTo(284.4, 0);
  });
});

void defaultParams;
