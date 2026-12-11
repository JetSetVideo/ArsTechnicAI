/**
 * W10 lane `authoring` — Prompt (variables, lists, Improve with AI diff), Sketch (files, ports, ratio) and Annotate
 * (numbered regions carried as mask layers). No paid call: fetch is always a vi.fn mock.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('uuid', () => ({ v4: () => `id-${Math.random().toString(36).slice(2, 10)}` }));

import { usePipelineStore } from '../../stores/pipelineStore';
import { useToastStore } from '../../stores/toastStore';
import { findPort, nodePorts, portPicture } from '@/lib/pipeline/nodePorts';
import {
  cleanLists, comboCount, expandPrompt, fillTemplate, formatLists, listCombos, listSummary, parseListLine, parseLists,
  portVariables, promptPayload, promptVariables, usedListNames, wiredPromptVars,
} from '@/lib/pipeline/promptVars';
import { improvePrompt, improveRequestBody, parseImproveAnswer, wordDiff } from '@/lib/pipeline/runners/prompt';
import {
  boxWords, defaultTarget, makeRegionLayer, nextRegionNumber, paintRegionMask, pinAt, regionDirectives, regionNotes,
  regionSummary, renumberRegions, withRegionKind,
} from '@/lib/pipeline/annotateRegions';
import { layerDirectives, variantCarriesMarks } from '@/lib/pipeline/layers';
import { paintMaskLayers } from '@/lib/nb3/client';
import { coverRect, ratioValue, sketchCanvasSize } from '@/lib/pipeline/nodes/sketch';
import { nodePanelFor } from '@/components/workshop/nodePanels/registry';
import '@/components/workshop/nodePanels/index';
import { acceptImproved, writePrompt } from '@/components/workshop/nodePanels/PromptPanel';
import { addRegion, adoptWiredPicture, annotateSource, removeRegion, updateRegion } from '@/components/workshop/nodePanels/AnnotatePanel';
import { sketchUnderlay, uploadSketchFile, writeSketchVersion } from '@/components/workshop/nodePanels/SketchPanel';
import type { NodeVariant, PipelineNode } from '@/types/pipeline';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';

function reset() {
  usePipelineStore.setState({
    nodes: [], edges: [], pendingEdge: null, selectedId: null, openStages: [], collapsedStages: [], runningNodeIds: [],
  } as never);
  useToastStore.setState({ toasts: [] } as never);
}
const st = () => usePipelineStore.getState();
const nodeOf = (id: string) => st().nodes.find((n) => n.id === id)!;
function wire(from: string, fromPort: string, to: string, toPort: string): boolean {
  const out = findPort(nodeOf(from), fromPort, 'out');
  st().startEdge(from, fromPort, out?.type ?? 'data', 'out');
  const input = findPort(nodeOf(to), toPort, 'in');
  return st().completeEdge(to, toPort, input?.type ?? 'data', 'in');
}
function add(type: string): PipelineNode {
  const n = st().addNode(type);
  if (!n) throw new Error(`addNode(${type}) failed`);
  return n;
}
function textNode(text: string): string {
  const n = add('prompt');
  writePrompt(n.id, { text });
  return n.id;
}

beforeEach(reset);
afterEach(() => vi.unstubAllGlobals());

// ── promptVars (pure) ─────────────────────────────────────────────────────────
describe('promptVars — variables and lists', () => {
  it('finds {variables} in order, unique, main text then Avoid; ignores {__input_x} and bad names', () => {
    expect(promptVariables('A {subject} on {bg}, {subject} again {__input_x} {9bad} { spaced }', 'no {logo}')).toEqual(['subject', 'bg', 'logo']);
    expect(promptVariables('')).toEqual([]);
  });

  it('parses list lines (= or :), trims, dedupes, skips comments and junk; formatLists round-trips', () => {
    expect(parseListLine('bg = white | marble | oak')).toEqual({ name: 'bg', values: ['white', 'marble', 'oak'] });
    expect(parseListLine('{light}: soft|hard | soft |')).toEqual({ name: 'light', values: ['soft', 'hard'] });
    expect(parseListLine('just words')).toBeNull();
    expect(parseListLine('bg =')).toBeNull();
    const lists = parseLists('# comment\nbg = white | marble | oak\nnot a list\nlight = soft | hard');
    expect(lists).toEqual({ bg: ['white', 'marble', 'oak'], light: ['soft', 'hard'] });
    expect(parseLists(formatLists(lists))).toEqual(lists);
    expect(cleanLists({ bg: ['a', ' ', 3, 'a'], 'bad name': ['x'], __x: ['y'], ok: 'nope' })).toEqual({ bg: ['a'] });
  });

  it('port variables = text variables minus list names', () => {
    expect(portVariables('{subject} on {bg}', 'no {logo}', { bg: ['white'] })).toEqual(['subject', 'logo']);
  });

  it('combos: product, first list varies slowest, [{}] with no list, capped', () => {
    const lists = { bg: ['white', 'marble', 'oak'], light: ['soft', 'hard'] };
    expect(comboCount(lists)).toBe(6);
    const c = listCombos(lists);
    expect(c).toHaveLength(6);
    expect(c[0]).toEqual({ bg: 'white', light: 'soft' });
    expect(c[1]).toEqual({ bg: 'white', light: 'hard' });
    expect(c[5]).toEqual({ bg: 'oak', light: 'hard' });
    expect(listCombos({})).toEqual([{}]);
    expect(listCombos({ a: ['1', '2', '3'], b: ['1', '2', '3'] }, undefined, 4)).toHaveLength(4);
  });

  it('fillTemplate fills known names and reports the missing ones once', () => {
    expect(fillTemplate('{a} and {b} and {b} {__input_x}', { a: 'cat', b: '' })).toEqual({ text: 'cat and {b} and {b} {__input_x}', missing: ['b'] });
  });

  it('expandPrompt: one run per used list value; unused lists never multiply; wired values + context', () => {
    const payload = { text: 'A {subject} on a {bg} background', negative: 'no {logo}', lists: { bg: ['white', 'marble', 'oak'], unused: ['x', 'y'] }, variables: ['subject', 'logo'] };
    expect(usedListNames(payload)).toEqual(['bg']);
    const runs = expandPrompt(payload, { values: { subject: 'red fox' }, context: ['Shot 3, night'] });
    expect(runs).toHaveLength(3);
    expect(runs.map((r) => r.text)).toEqual([
      'A red fox on a white background\n\nShot 3, night', 'A red fox on a marble background\n\nShot 3, night', 'A red fox on a oak background\n\nShot 3, night',
    ]);
    expect(runs[1].values).toEqual({ subject: 'red fox', bg: 'marble' });
    expect(runs[0].negative).toBe('no {logo}');
    expect(runs[0].missing).toEqual(['logo']);
    expect(listSummary(payload)).toBe('3 runs · bg × 3');
    expect(expandPrompt({ text: 'plain', negative: '', lists: {}, variables: [] })).toEqual([{ text: 'plain', negative: '', values: {}, missing: [] }]);
  });
});

// ── Prompt node in the store ──────────────────────────────────────────────────
describe('Prompt node — one working version, variable ports, never runs', () => {
  it('first edit creates ONE version; later edits update it in place; params mirror it', () => {
    const p = add('prompt');
    writePrompt(p.id, { text: 'A {subject} on a {bg} background' });
    writePrompt(p.id, { negative: 'text, watermark' });
    writePrompt(p.id, { listsText: 'bg = white | marble | oak' });
    const n = nodeOf(p.id);
    expect(n.variants).toHaveLength(1);
    expect(n.variants[0].text).toBe('A {subject} on a {bg} background');
    expect(n.variants[0].meta).toMatchObject({ negative: 'text, watermark', lists: { bg: ['white', 'marble', 'oak'] } });
    expect(n.params).toMatchObject({ text: 'A {subject} on a {bg} background', negative: 'text, watermark', variables: ['subject'] });
    expect(nodePorts(n).inputs.map((i) => i.id)).toEqual(['context', 'var:subject']);
    expect(promptPayload(n)).toEqual({ text: 'A {subject} on a {bg} background', negative: 'text, watermark', lists: { bg: ['white', 'marble', 'oak'] }, variables: ['subject'] });
  });

  it('a half-typed list keeps the raw text the user typed', () => {
    const p = add('prompt');
    writePrompt(p.id, { text: '{bg}', listsText: 'bg = white | ' });
    expect(nodeOf(p.id).params.listsText).toBe('bg = white | ');
    expect(promptPayload(nodeOf(p.id)).lists).toEqual({ bg: ['white'] });
  });

  it('wired text fills a variable; deleting {var} from the text drops its wire (one toast)', () => {
    const src = textNode('a red fox');
    const p = add('prompt');
    writePrompt(p.id, { text: 'A {subject} in snow' });
    expect(wire(src, 'text', p.id, 'var:subject')).toBe(true);
    const w = wiredPromptVars(nodeOf(p.id), st().nodes, st().edges);
    expect(w.values).toEqual({ subject: 'a red fox' });
    expect(expandPrompt(promptPayload(nodeOf(p.id)), w)[0].text).toBe('A a red fox in snow');
    writePrompt(p.id, { text: 'A fox in snow' });
    expect(st().edges.filter((e) => e.to === p.id)).toHaveLength(0);
    expect(useToastStore.getState().toasts.some((t) => /1 link removed/.test(JSON.stringify(t)))).toBe(true);
  });

  it('a card wired into "Prompt" becomes an @tag inlined at its place (R12); Run / Run all never create a version or call fetch', async () => {
    const ctx = textNode('Night, rain');
    const p = add('prompt');
    writePrompt(p.id, { text: 'Mara at the window' });
    expect(wire(ctx, 'text', p.id, 'context')).toBe(true);
    const w = wiredPromptVars(nodeOf(p.id), st().nodes, st().edges);
    expect(w.context).toEqual([]);
    expect(w.tags).toEqual({ [ctx]: 'Night, rain' });
    expect(expandPrompt(promptPayload(nodeOf(p.id)), w)[0].text).toBe('Mara at the window\nNight, rain');
    const fetchSpy = vi.fn(); vi.stubGlobal('fetch', fetchSpy);
    await st().runNode(p.id, 'k');
    expect(nodeOf(p.id).variants).toHaveLength(1);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('Improve with AI — on request, diff, accept = new version with lineage', () => {
  it('sends ONE text request with the key and parses JSON (fenced) answers', async () => {
    const fetchSpy = vi.fn(async (_url: string, init: RequestInit) => new Response(JSON.stringify({
      text: '```json\n{"text": "A {subject} on a white marble table, soft window light", "avoid": "text, watermark, blur"}\n```', model: 'gemini-text',
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const r = await improvePrompt({ text: 'A {subject} on marble', negative: 'text' }, 'KEY', fetchSpy as unknown as typeof fetch);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('/api/pipeline/generate');
    expect(JSON.parse(String(init.body))).toMatchObject({ kind: 'text', apiKey: 'KEY' });
    expect(r).toMatchObject({ text: 'A {subject} on a white marble table, soft window light', negative: 'text, watermark, blur', lostVariables: [], model: 'gemini-text' });
    expect(improveRequestBody({ text: 'x', negative: '', hint: 'shorter' }, undefined)).not.toHaveProperty('apiKey');
  });

  it('a refused call (418 in walks) throws a plain message and changes nothing; dropped variables are reported', async () => {
    const refuse = vi.fn(async () => new Response('{"error":"blocked"}', { status: 418 }));
    await expect(improvePrompt({ text: 'a cat', negative: '' }, 'K', refuse as unknown as typeof fetch)).rejects.toThrow(/unchanged/);
    await expect(improvePrompt({ text: '  ', negative: '' }, 'K', refuse as unknown as typeof fetch)).rejects.toThrow(/nothing to improve/);
    const drop = vi.fn(async () => new Response(JSON.stringify({ text: '{"text":"a cat on a table"}' }), { status: 200 }));
    expect((await improvePrompt({ text: 'a {pet} on {bg}', negative: '' }, 'K', drop as unknown as typeof fetch)).lostVariables).toEqual(['pet', 'bg']);
    expect(parseImproveAnswer('Just a better prompt', 'keep')).toEqual({ text: 'Just a better prompt', negative: 'keep' });
  });

  it('word diff treats punctuation as its own token ("legs" → "legs," is one added comma)', () => {
    expect(wordDiff('extra legs', 'extra legs, blurry fur').filter((p) => p.op !== 'same').map((p) => `${p.op}:${p.text}`)).toEqual(['add:, blurry fur']);
  });

  it('word diff marks additions and deletions and rebuilds both texts', () => {
    const a = 'a red fox in snow'; const b = 'a small red fox in deep snow at dusk';
    const d = wordDiff(a, b);
    expect(d.filter((p) => p.op !== 'add').map((p) => p.text).join('')).toBe(a);
    expect(d.filter((p) => p.op !== 'del').map((p) => p.text).join('')).toBe(b);
    expect(d.some((p) => p.op === 'add' && /small/.test(p.text))).toBe(true);
  });

  it('Accept adds a NEW version (meta.from → the improved one); Reject = nothing written', () => {
    const p = add('prompt');
    writePrompt(p.id, { text: 'a {pet} on {bg}', listsText: 'bg = oak | marble' });
    const v1 = nodeOf(p.id).variants[0];
    const v2 = acceptImproved(p.id, { text: 'a {pet} resting on a {bg} table', negative: 'blur', model: 'm' })!;
    const n = nodeOf(p.id);
    expect(n.variants).toHaveLength(2);
    expect(n.activeVariantId).toBe(v2.id);
    expect(v2.meta).toMatchObject({ from: [{ nodeId: p.id, variantId: v1.id }], negative: 'blur', lists: { bg: ['oak', 'marble'] } });
    expect(nodeOf(p.id).variants.find((v) => v.id === v1.id)?.text).toBe('a {pet} on {bg}');
  });
});

// ── Annotate ──────────────────────────────────────────────────────────────────
describe('annotateRegions (pure) — regions are mask layers the old readers understand', () => {
  const variantWith = (layers: ReturnType<typeof makeRegionLayer>[]): NodeVariant => ({ id: 'v', label: 'x', createdAt: 0, image: PNG, layers });

  it('box / lasso / brush regions keep a bbox, a mask mode and their shape', () => {
    const box = makeRegionLayer({ n: 1, kind: 'change', shape: 'box', box: { x: 0.6, y: 0.5, w: -0.4, h: 0.3 }, instruction: 'make her cry', strength: 0.8 });
    expect(box).toMatchObject({ kind: 'mask', maskMode: 'include', prompt: 'make her cry', region: { n: 1, kind: 'change', strength: 0.8, shape: 'box' } });
    expect([box.x, box.y, box.w, box.h].map((v) => Math.round(v * 100))).toEqual([20, 50, 40, 30]);
    const lasso = makeRegionLayer({ n: 2, kind: 'keep', shape: 'lasso', points: [{ x: 0.1, y: 0.1 }, { x: 0.3, y: 0.12 }, { x: 0.2, y: 0.4 }] });
    expect(lasso).toMatchObject({ maskMode: 'exclude', region: { shape: 'lasso', kind: 'keep' } });
    expect(lasso.strokes?.[0].points).toHaveLength(3);
    const brush = makeRegionLayer({ n: 3, kind: 'move', shape: 'brush', strokes: [{ color: '#fff', size: 0.04, points: [{ x: 0.5, y: 0.5 }, { x: 0.6, y: 0.55 }] }] });
    expect(brush.region?.target).toBeTruthy();
    expect(brush.x).toBeCloseTo(0.48, 5);
  });

  it('regionNotes sorts by number; directives read like instructions; keep/move/strength wording', () => {
    const v = variantWith([
      makeRegionLayer({ n: 2, kind: 'keep', shape: 'box', box: { x: 0.7, y: 0.05, w: 0.25, h: 0.2 }, instruction: 'speech bubble' }),
      makeRegionLayer({ n: 1, kind: 'change', shape: 'box', box: { x: 0.3, y: 0.1, w: 0.3, h: 0.3 }, instruction: 'make her cry.', strength: 0.5 }),
      makeRegionLayer({ n: 3, kind: 'move', shape: 'box', box: { x: 0.2, y: 0.3, w: 0.4, h: 0.6 }, target: { x: 0.05, y: 0.45, w: 0.28, h: 0.42 }, instruction: 'Nia, smaller' }),
    ]);
    const notes = regionNotes(v);
    expect(notes.map((n) => n.n)).toEqual([1, 2, 3]);
    const d = regionDirectives(v);
    expect(d).toContain('Region 1 (left 30–60 %, top 10–40 %): make her cry. Apply this gently (about 50 % strength)');
    expect(d).toContain('Region 2 (left 70–95 %, top 5–25 %): keep exactly as it is — pixel-identical (speech bubble).');
    expect(d).toContain('Region 3 (left 20–60 %, top 30–90 %): move and scale this subject so it fills the target box (left 5–33 %, top 45–87 %)');
    expect(d).toMatch(/never draw them\.$/);
    expect(regionDirectives(variantWith([]))).toBe('');
    expect(regionSummary(v)).toBe('3 regions · 1 keep · 1 move');
    expect(boxWords({ x: 0, y: 0, w: 1, h: 1 })).toBe('left 0–100 %, top 0–100 %');
  });

  it('notes never become pixels; layerDirectives + paintMaskLayers still read the regions', () => {
    const v = variantWith([
      makeRegionLayer({ n: 1, kind: 'change', shape: 'box', box: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 }, instruction: 'sky → aurora' }),
      makeRegionLayer({ n: 2, kind: 'keep', shape: 'box', box: { x: 0.5, y: 0.5, w: 0.2, h: 0.2 } }),
    ]);
    expect(variantCarriesMarks(v)).toBe(false); // pictureForGenerator sends the untouched picture
    expect(layerDirectives(v)).toContain('sky → aurora');
    expect(layerDirectives(v)).toContain('keep it pixel-identical');
    const calls: string[] = [];
    const ctx = new Proxy({}, { get: (_t, k) => (k === 'fillStyle' || k === 'strokeStyle' || k === 'lineWidth' || k === 'lineCap' || k === 'lineJoin' ? undefined : (...a: unknown[]) => { calls.push(`${String(k)}(${a.map((x) => (typeof x === 'number' ? Math.round(x) : x)).join(',')})`); }), set: (_t, k, v) => { calls.push(`${String(k)}=${v}`); return true; } }) as unknown as CanvasRenderingContext2D;
    expect(paintMaskLayers(ctx, v.layers!, 100, 100)).toBe(2);
    calls.length = 0;
    expect(paintRegionMask(ctx, regionNotes(v), 100, 100)).toBe(2);
    expect(calls.join(' ')).toMatch(/fillStyle=#fff .*fillRect\(10,10,20,20\).*fillStyle=#000 .*fillRect\(50,50,20,20\)/);
  });

  it('pins sit on the region: box corner, lasso top point, brush stroke start', () => {
    const v = variantWith([
      makeRegionLayer({ n: 1, kind: 'change', shape: 'box', box: { x: 0.2, y: 0.3, w: 0.1, h: 0.1 } }),
      makeRegionLayer({ n: 2, kind: 'keep', shape: 'lasso', points: [{ x: 0.5, y: 0.6 }, { x: 0.7, y: 0.4 }, { x: 0.6, y: 0.8 }] }),
      makeRegionLayer({ n: 3, kind: 'change', shape: 'brush', strokes: [{ color: '#fff', size: 0.02, points: [{ x: 0.1, y: 0.9 }, { x: 0.2, y: 0.95 }] }] }),
    ]);
    expect(regionNotes(v).map(pinAt)).toEqual([{ x: 0.2, y: 0.3 }, { x: 0.7, y: 0.4 }, { x: 0.1, y: 0.9 }]);
  });

  it('kind switch keeps the layer coherent; renumber after delete; next number', () => {
    const a = makeRegionLayer({ n: 1, kind: 'change', shape: 'box', box: { x: 0.1, y: 0.1, w: 0.5, h: 0.5 } });
    const moved = withRegionKind(a, 'move');
    expect(moved.region?.target).toEqual(defaultTarget({ x: a.x, y: a.y, w: a.w, h: a.h }));
    const kept = withRegionKind(moved, 'keep');
    expect(kept).toMatchObject({ maskMode: 'exclude', region: { kind: 'keep' } });
    expect(kept.region?.target).toBeUndefined();
    const b = makeRegionLayer({ n: 3, kind: 'change', shape: 'box' });
    const out = renumberRegions([b, kept]);
    expect(out.map((l) => l.region?.n)).toEqual([2, 1]);
    expect(renumberRegions(out)).toBe(out);
    expect(nextRegionNumber(out)).toBe(3);
  });
});

describe('Annotate node — wired picture + regions on its version, never runs', () => {
  function importWithPicture(): string {
    const imp = add('import');
    st().retypeNode(imp.id, { kind: 'picture' });
    st().addVariant(imp.id, { label: 'panel 12', image: PNG, meta: { width: 1080, height: 1920 } });
    return imp.id;
  }

  it('adopts the wired picture with lineage; regions add / number / edit / delete; picture swap keeps regions', async () => {
    const imp = importWithPicture();
    const a = add('annotate');
    expect(wire(imp, 'out', a.id, 'image')).toBe(true);
    expect(annotateSource(nodeOf(a.id), st().nodes, st().edges)?.image).toBe(PNG);
    adoptWiredPicture(a.id);
    let v = nodeOf(a.id).variants[0];
    expect(v.image).toBe(PNG);
    expect(v.meta).toMatchObject({ from: [{ nodeId: imp, port: 'image' }], width: 1080, height: 1920 });
    const r1 = addRegion(a.id, { shape: 'box', kind: 'change', box: { x: 0.3, y: 0.1, w: 0.3, h: 0.2 } })!;
    addRegion(a.id, { shape: 'lasso', kind: 'keep', points: [{ x: 0.1, y: 0.6 }, { x: 0.3, y: 0.6 }, { x: 0.2, y: 0.9 }] });
    updateRegion(a.id, r1.id, (l) => ({ ...l, prompt: 'crying' }));
    expect(regionNotes(nodeOf(a.id).variants[0]).map((n) => `${n.n}:${n.kind}:${n.instruction}`)).toEqual(['1:change:crying', '2:keep:']);
    removeRegion(a.id, r1.id);
    expect(regionNotes(nodeOf(a.id).variants[0]).map((n) => n.n)).toEqual([1]);
    // the upstream picture changes → adopting it swaps the image and keeps the region
    st().addVariant(imp, { label: 'panel 12 v2', image: `${PNG}#2` });
    adoptWiredPicture(a.id);
    v = nodeOf(a.id).variants[0];
    expect(nodeOf(a.id).variants).toHaveLength(1);
    expect(v.image).toBe(`${PNG}#2`);
    expect(regionNotes(v)).toHaveLength(1);
    // Run never touches it
    const fetchSpy = vi.fn(); vi.stubGlobal('fetch', fetchSpy);
    await st().runNode(a.id, 'k');
    expect(nodeOf(a.id).variants).toHaveLength(1);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('downstream reads the picture + its regions from the Annotate output', () => {
    const imp = importWithPicture();
    const a = add('annotate');
    wire(imp, 'out', a.id, 'image');
    adoptWiredPicture(a.id);
    addRegion(a.id, { shape: 'box', kind: 'change', box: { x: 0.2, y: 0.2, w: 0.2, h: 0.2 }, instruction: 'remove the strap' });
    const out = nodeOf(a.id).variants[0];
    expect(portPicture(out, 'image')).toBe(PNG);
    expect(regionDirectives(out)).toContain('remove the strap');
  });
});

// ── Sketch ────────────────────────────────────────────────────────────────────
describe('Sketch — canvas shape, saved FILES, ports', () => {
  it('canvas size follows the underlay or the chosen ratio (long side 1600)', () => {
    expect(ratioValue('16:9')).toBeCloseTo(16 / 9);
    expect(ratioValue('underlay')).toBeNull();
    expect(sketchCanvasSize('underlay', { w: 1080, h: 1920 })).toEqual({ w: 900, h: 1600 });
    expect(sketchCanvasSize('underlay', null)).toEqual({ w: 1600, h: 1200 });
    expect(sketchCanvasSize('16:9', { w: 1080, h: 1920 })).toEqual({ w: 1600, h: 900 });
    expect(sketchCanvasSize('1:1')).toEqual({ w: 1600, h: 1600 });
    expect(coverRect({ w: 200, h: 100 }, { w: 100, h: 100 })).toEqual({ x: -50, y: 0, w: 200, h: 100 });
  });

  it('uploads as a file (never a data URL) with the project owner header', async () => {
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ url: '/generated/imp-abc-sketch.webp' }), { status: 200 }));
    const url = await uploadSketchFile(new Blob(['x']), 'Shot 3-sketch.png', 'proj-1', fetchSpy as unknown as typeof fetch);
    expect(url).toBe('/generated/imp-abc-sketch.webp');
    const [route, init] = (fetchSpy.mock.calls[0] as unknown) as [string, RequestInit];
    expect(route).toBe('/api/import/picture');
    expect((init.headers as Record<string, string>)['x-ars-project']).toBe('proj-1');
    const bad = vi.fn(async () => new Response('{"error":"nope"}', { status: 422 }));
    await expect(uploadSketchFile(new Blob(['x']), 'a.png', undefined, bad as unknown as typeof fetch)).rejects.toThrow(/nope/);
  });

  it('one working version: image = strokes file, ports.composite = composite file, role + doc id; Run never adds one', async () => {
    const imp = add('import');
    st().retypeNode(imp.id, { kind: 'picture' });
    st().addVariant(imp.id, { label: 'ref', image: PNG });
    const s = add('sketch');
    expect(nodeOf(s.id).params).toMatchObject({ role: 'guide', ratio: 'underlay', underlayOpacity: 0.5 });
    expect(wire(imp.id, 'out', s.id, 'under')).toBe(true);
    const u = sketchUnderlay(nodeOf(s.id), st().nodes, st().edges)!;
    expect(u.image).toBe(PNG);
    const saved = { strokes: '/generated/imp-1-sketch.webp', composite: '/generated/imp-2-over.webp', docId: 'doc-1', width: 1600, height: 900 };
    writeSketchVersion(s.id, saved, { role: 'guide', underlay: u.image, from: u.from });
    writeSketchVersion(s.id, { ...saved, strokes: '/generated/imp-3-sketch.webp' }, { role: 'ink', underlay: u.image, from: u.from });
    const n = nodeOf(s.id);
    expect(n.variants).toHaveLength(1);
    const v = n.variants[0];
    expect(v.image).toBe('/generated/imp-3-sketch.webp');
    expect(v.image!.startsWith('data:')).toBe(false);
    expect(v.meta).toMatchObject({ drawDocId: 'doc-1', role: 'ink', width: 1600, height: 900, from: [{ nodeId: imp.id, port: 'under' }] });
    expect(portPicture(v, 'sketch')).toBe('/generated/imp-3-sketch.webp');
    expect(portPicture(v, 'composite')).toBe('/generated/imp-2-over.webp');
    const fetchSpy = vi.fn(); vi.stubGlobal('fetch', fetchSpy);
    await st().runNode(s.id, 'k');
    expect(nodeOf(s.id).variants).toHaveLength(1);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('panels', () => {
  it('replace the generic form, hide the inspector Run button, and draw on the card', () => {
    for (const t of ['prompt', 'sketch', 'annotate']) {
      expect(nodePanelFor(t)?.replaceForm, t).toBe(true);
      expect(nodePanelFor(t)?.ownsRun, t).toBe(true);
    }
    expect(nodePanelFor('annotate')?.Card).toBeTruthy();
    expect(nodePanelFor('sketch')?.Card).toBeTruthy();
  });
});

export type { PipelineNode };
