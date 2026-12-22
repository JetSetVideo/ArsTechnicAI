// R14 lane CONSUMERS — CB-01/02/03/10: Generate, Camera Angle, Edit "Character & expression" and Light Room read the
// wired Character Bible (labelled refs, phrases, shared cap), Style DNA is read live (refs + negatives), and the
// lighting matrix is priced once and refused before any call without the panel's approval.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NodeVariant, PipelineNode } from '../../types/pipeline';
import type { RunContext, RunInput, UpstreamPicture } from '../../lib/pipeline/runners';
import { addRefs } from '../../lib/bible/edit';
import { withBible } from '../../lib/bible/legacy';
import { generatePlan, runInputsFromGraph, MAX_PICTURES } from '../../lib/pipeline/generatePlan';
import { EMPTY_CAST, NB3_MAX_REFS, castFrom, castKeepSentence, makeNb3Runner } from '../../lib/pipeline/runners/nb3';
import { cameraCastBudget, runCameraAngle } from '../../lib/pipeline/runners/cameraAngle';
import {
  LIGHT_PRESETS, MATRIX_MAX_RUNS, approveLightMatrix, lightMatrixBlocker, clearLightMatrixApprovals, lightMatrixPlan, makeLightRoomRunner, presetPhrase,
} from '../../lib/pipeline/runners/lightRoom';
import { applyPreset } from '../../lib/camera/shots';
import { PNG, edge, mara, node, pictures } from './bible-fixtures';

let n = 0;
const ids = (p: string) => `${p}-${++n}`;

function bibleWithRefs(name = 'Mara Voss', count = 3, prefix = 'm') {
  let b = addRefs(mara({ name }), Array.from({ length: count }, (_, i) => ({
    url: `/generated/${prefix}${i}.webp`, ...(i === 0 ? { approved: true } : { tags: { view: i % 2 ? 'left' as const : 'right' as const } }),
  })), ids);
  b = { ...b, heroRefId: b.refs[0].id };
  return b;
}
const charNode = (id: string, name = 'Mara Voss', count = 3) => withBible(node(id, 'character-profile', [], { title: 'Character' }), bibleWithRefs(name, count, id));

const input = (source: PipelineNode, port: string): RunInput => ({
  edge: edge(source.id, 'x', port, 'character', 'character'), port, type: 'character', source, variant: source.variants[0], variants: source.variants,
});

const okNb3 = () => vi.fn(async () => ({ images: [{ url: '/generated/out.png', width: 8, height: 8 }], model: 'gemini-nano-banana-3', cost: 0.07 } as never));

function ctxFor(nodeOver: Partial<PipelineNode>, pics: UpstreamPicture[], inputs: RunInput[]) {
  const versions: (NodeVariant & { from?: unknown })[] = [];
  const ctx: RunContext = {
    node: { ...node('t', 'x'), ...nodeOver } as PipelineNode, apiKey: 'test-key', pictures: pics, texts: {}, inputs,
    addVersion: (v) => { const out = { ...v, id: `ver${versions.length + 1}`, createdAt: 0 } as NodeVariant; versions.push(out); return out; },
    progress: () => {}, stopped: () => false,
  };
  return { ctx, versions };
}
const SRC: UpstreamPicture = { src: PNG, nodeId: 'src', variantId: 'v1', port: 'image', title: 'Import', width: 1600, height: 1200 };

describe('castFrom (shared by Edit / Camera / Light Room)', () => {
  it('numbers refs across the cast and shares the budget evenly, hero masters first', () => {
    const a = charNode('a', 'Mara Voss', 5);
    const b = charNode('b', 'Tom Hale', 5);
    const cast = castFrom([input(a, 'characters'), input(b, 'characters')], 'characters', { budget: 5 });
    expect(cast.names).toEqual(['Mara Voss', 'Tom Hale']);
    expect(cast.refs.map((r) => r.label)).toEqual([
      'Reference 1 — Mara Voss hero master', 'Reference 2 — Mara Voss left profile view', 'Reference 3 — Mara Voss right profile view',
      'Reference 4 — Tom Hale hero master', 'Reference 5 — Tom Hale left profile view',
    ]);
    expect(cast.refs.every((r) => r.label.length <= 120)).toBe(true);
    expect(cast.text).toContain('Character: Mara Voss, 20 years old');
    expect(cast.text).toContain('Identity lock (never change): freckles across the nose; left eyebrow scar; green eyes.');
    expect(castKeepSentence(cast)).toBe("Keep each character's face exactly as in the character references.");
  });
  it('other ports, duplicates and legacy-free graphs give nothing', () => {
    const a = charNode('a');
    expect(castFrom([input(a, 'image')], 'characters', { budget: 4 })).toBe(EMPTY_CAST);
    expect(castFrom([input(a, 'characters'), input(a, 'characters')], 'characters', { budget: 9 }).members).toHaveLength(1);
    expect(castFrom([input(a, 'characters')], 'characters', { budget: 0 }).refs).toEqual([]);
  });
});

describe('Edit "Character & expression" (CB-03)', () => {
  it('sends the labelled bible refs, the bible phrases and the name as who', async () => {
    const call = okNb3();
    const run = makeNb3Runner('edit-character', { call, prepareMask: async () => null, toDataUrl: async (s) => `data:${s}` });
    const { ctx } = ctxFor({ type: 'edit-character', params: { to: 'a broad smile' } }, [SRC], [input(charNode('c'), 'characters')]);
    await run(ctx);
    expect(call).toHaveBeenCalledTimes(1);
    const body = (call.mock.calls[0] as unknown[])[0] as { op: { prompt: string }; refs: { src: string; label: string }[] };
    expect(body.refs.map((r) => r.label)).toEqual(['Reference 1 — Mara Voss hero master', 'Reference 2 — Mara Voss left profile view', 'Reference 3 — Mara Voss right profile view']);
    expect(body.refs[0].src).toBe('data:/generated/c0.webp');
    expect(body.op.prompt).toContain('Replace the main character with Mara Voss.');
    expect(body.op.prompt).toContain('a broad smile');
    expect(body.op.prompt).toContain("Keep Mara Voss's face exactly as in the character references.");
    expect(body.refs.length).toBeLessThanOrEqual(NB3_MAX_REFS);
  });
  it('a wired Character alone replaces the person in the picture', async () => {
    const call = okNb3();
    const run = makeNb3Runner('edit-character', { call, prepareMask: async () => null, toDataUrl: async (s) => `data:${s}` });
    const { ctx } = ctxFor({ type: 'edit-character', params: { who: 'the main character', change: '', to: '' } }, [SRC], [input(charNode('c'), 'characters')]);
    await run(ctx);
    expect(call).toHaveBeenCalledTimes(1);
    const body = (call.mock.calls[0] as unknown[])[0] as { op: { prompt: string }; refs: { label: string }[] };
    expect(body.op.prompt).toContain('Replace the main character with Mara Voss.');
    expect(body.op.prompt).toContain('Keep the pose exactly.');
    expect(body.refs.length).toBeGreaterThan(0);
  });
});

describe('Camera Angle (CB-03)', () => {
  it('wired Character → labelled refs after the subject refs + bible phrases; budget leaves room for angles', async () => {
    expect(cameraCastBudget(0)).toBe(8);
    expect(cameraCastBudget(6)).toBe(6);
    expect(cameraCastBudget(14)).toBe(0);
    const call = okNb3();
    const shots = applyPreset([], 'profile-r', () => 'shot-1').shots;
    const sub: UpstreamPicture = { ...SRC, port: 'refs', nodeId: 'r', title: 'Prop' };
    const { ctx, versions } = ctxFor({ id: 'cam', type: 'camera-angle', params: { angles: shots } }, [SRC, sub], [input(charNode('c'), 'character')]);
    await runCameraAngle(ctx, { callNb3: call, asDataUrl: async (s) => s });
    const body = (call.mock.calls[0] as unknown[])[0] as { op: { prompt: string }; refs: { label: string }[] };
    expect(body.refs.map((r) => r.label)).toEqual(['reference: Prop', 'Reference 1 — Mara Voss hero master', 'Reference 2 — Mara Voss left profile view', 'Reference 3 — Mara Voss right profile view']);
    expect(body.op.prompt).toContain('Identity lock (never change)');
    expect(body.op.prompt).toContain('Mara Voss');
    expect((versions[0] as { from?: { port?: string }[] }).from?.some((f) => f.port === 'character')).toBe(true);
  });
});

describe('Light Room presets + lighting matrix (CB-10)', () => {
  afterEach(() => clearLightMatrixApprovals());
  const matrixChar = () => withBible(node('c', 'character-profile', [], { title: 'Character' }), {
    ...bibleWithRefs('Mara Voss', 3, 'c'),
    looks: [{ id: 'look-a', name: 'Natural', wardrobe: 'yellow raincoat' }, { id: 'look-b', name: 'Smoky', makeup: 'smoky eyes' }],
    ageStages: [{ id: 'age-45', years: 45 }, { id: 'age-70', years: 70 }],
  });

  it('6 presets, each worded with colour temperature, key direction and key-to-fill', () => {
    expect(LIGHT_PRESETS.map((p) => p.id)).toEqual(['day-exterior', 'golden-hour', 'overcast', 'studio-rembrandt', 'night-interior', 'night-exterior']);
    const rem = presetPhrase(LIGHT_PRESETS[3]);
    expect(rem).toMatch(/^Rembrandt lighting, key from front-right/);
    expect(rem).toContain('key-to-fill 4:1');
    expect(rem).toContain('5600 K');
    for (const p of LIGHT_PRESETS) expect(presetPhrase(p)).toMatch(/\d+ K/);
  });

  it('6 set-ups × 3 ages × 2 looks = 36 relights, priced once', () => {
    const c = matrixChar();
    const plan = lightMatrixPlan({
      lightPresets: LIGHT_PRESETS.map((p) => p.id), matrixAges: [20, 45, 70, 99], matrixLooks: ['look-a', 'look-b', 'gone'], size: '1K', thinking: 'medium',
    }, [input(c, 'character')], true);
    expect(plan.active).toBe(true);
    expect(plan.runs).toBe(36);
    expect(plan.cells).toHaveLength(36);
    expect(plan.formula).toBe('6 set-ups × 3 ages × 2 looks = 36 relights');
    expect(plan.usd).toBeCloseTo(plan.usdPerRun * 36, 10);
    expect(plan.usdPerRun).toBeGreaterThan(0);
    expect(plan.refs).toBe(3);
    expect(plan.cells[0].label).toBe('Day exterior · age 20 · look Natural');
    expect(plan.character).toEqual({ nodeId: 'c', name: 'Mara Voss' });
    expect(plan.blockers).toEqual([]);
  });

  it('versions multiply, the hard cap blocks, no picture + no character blocks', () => {
    const two = lightMatrixPlan({ lightPresets: ['overcast', 'golden-hour'], variantCount: 3 }, [], true);
    expect(two.formula).toBe('2 set-ups × 3 versions = 6 relights');
    expect(lightMatrixPlan({ lightPresets: ['overcast'] }, [], false).blockers).toEqual(['Wire a picture into Image, or a Character with pictures']);
    const c = matrixChar();
    const big = lightMatrixPlan({ lightPresets: LIGHT_PRESETS.map((p) => p.id), matrixAges: [20, 45, 70], matrixLooks: ['look-a', 'look-b'], variantCount: 4 }, [input(c, 'character')], true);
    expect(big.runs).toBe(144);
    expect(big.runs).toBeGreaterThan(MATRIX_MAX_RUNS);
    expect(big.blockers[0]).toMatch(/over the 96-relight limit/);
    expect(lightMatrixPlan({}, [], true).active).toBe(false);
  });

  it('an unapproved matrix is refused before ANY call; the approved one runs once per cell', async () => {
    const c = matrixChar();
    const params = { lightPresets: ['overcast', 'night-interior'], matrixLooks: ['look-b'], size: '1K', thinking: 'medium' };
    const callNb3 = okNb3();
    const toDataUrl = vi.fn(async (s: string) => `data:${s}`);
    const run = makeLightRoomRunner({ callNb3, toDataUrl, measure: async () => ({ w: 8, h: 8 }), renderGuide: async () => { throw new Error('no guide'); } });
    const inputs = [input(c, 'character')];
    const first = ctxFor({ id: 'lr', type: 'light-room', params }, [SRC], inputs);
    // R19 INTEGRATE (SPEND P-HUB): the refusal points at the toolbar (Run this card), no longer at the panel's own confirm.
    await expect(run(first.ctx)).rejects.toThrow(/2 set-ups × 1 look = 2 relights — run it from the toolbar \(Run this card\) — it asks first\. Nothing was sent\./);
    expect(callNb3).not.toHaveBeenCalled();
    expect(toDataUrl).not.toHaveBeenCalled();

    // A different plan's approval does not count.
    approveLightMatrix('lr', lightMatrixPlan({ ...params, lightPresets: ['overcast'] }, inputs, true));
    await expect(run(ctxFor({ id: 'lr', type: 'light-room', params }, [SRC], inputs).ctx)).rejects.toThrow(/it asks first/);
    expect(callNb3).not.toHaveBeenCalled();

    approveLightMatrix('lr', lightMatrixPlan(params, inputs, true));
    const ok = ctxFor({ id: 'lr', type: 'light-room', params }, [SRC], inputs);
    await run(ok.ctx);
    expect(callNb3).toHaveBeenCalledTimes(2);
    const body = (callNb3.mock.calls[1] as unknown[])[0] as { op: { prompt: string }; refs: { label: string }[]; image: string };
    expect(body.image).toBe(PNG);
    expect(body.refs.map((r) => r.label)[0]).toBe('Reference 1 — Mara Voss hero master');
    expect(body.op.prompt).toContain('Show Mara Voss as described below');
    expect(body.op.prompt).toContain('smoky eyes');
    expect(body.op.prompt).toMatch(/Low-key lighting|low-key/i);
    expect(ok.versions.map((v) => v.label)).toEqual(['Relight · Overcast · look Smoky', 'Relight · Night interior · look Smoky']);
    expect(ok.versions[0].meta).toMatchObject({ mode: 'matrix', preset: 'overcast', look: 'look-b', board: 'lighting', character: 'c' });

    // Consumed once: the next run needs a new confirmation.
    await expect(run(ctxFor({ id: 'lr', type: 'light-room', params }, [SRC], inputs).ctx)).rejects.toThrow(/it asks first/);
    expect(callNb3).toHaveBeenCalledTimes(2);
  });

  it('Run all lists a >1 matrix as set up first, with formula + price (never sent from the toolbar)', () => {
    const c = matrixChar();
    const lr = node('lr', 'light-room', [], { params: { lightPresets: ['overcast', 'rim'], matrixLooks: ['look-a', 'look-b'] } });
    const edges = [edge('c', 'lr', 'character', 'character', 'character'), edge('src', 'lr', 'image', 'image')];
    // R19 INTEGRATE (SPEND P1 / P-HUB): a >1 matrix is no longer "set up first" — the toolbar prices + confirms it
    // (runAll approves it, r14-integration / r19-spend); only its real blockers remain.
    expect(lightMatrixBlocker(lr, [c, lr], edges)).toBeUndefined();
    expect(lightMatrixBlocker({ ...lr, params: { lightPresets: ['overcast'] } }, [lr], edges.slice(1))).toBeUndefined();
    expect(lightMatrixBlocker({ ...lr, params: {} }, [lr], [])).toBeUndefined();
  });

  it('a single relight needs no approval; no Image → the hero master is relit', async () => {
    const c = matrixChar();
    const callNb3 = okNb3();
    const run = makeLightRoomRunner({ callNb3, toDataUrl: async (s) => `data:${s}`, measure: async () => ({ w: 8, h: 8 }), renderGuide: async () => { throw new Error('x'); } });
    const { ctx } = ctxFor({ id: 'lr', type: 'light-room', params: { lightPresets: ['golden-hour'] } }, [], [input(c, 'character')]);
    await run(ctx);
    expect(callNb3).toHaveBeenCalledTimes(1);
    const body = (callNb3.mock.calls[0] as unknown[])[0] as { image: string; refs?: { label: string }[] };
    expect(body.image).toBe('data:/generated/c0.webp');
    expect(body.refs?.map((r) => r.label)).toEqual(['Reference 2 — Mara Voss left profile view', 'Reference 3 — Mara Voss right profile view']);
  });
});

describe('Generate reads bibles + live Style DNA (CB-01/02/03, DR-5)', () => {
  const gen = (params: Record<string, unknown> = {}) => node('g', 'generate', [], { stage: 'visual', params: { mode: 'image', prompt: 'two friends at a bus stop', ...params } });

  it('two bibles: labels by name + tag, one bible prompt each, refs within the cap', () => {
    const a = charNode('a', 'Mara Voss', 10);
    const b = charNode('b', 'Tom Hale', 10);
    const g = gen();
    const nodes = [a, b, g];
    const edges = [edge('a', 'g', 'characters', 'character', 'character'), edge('b', 'g', 'characters', 'character', 'character')];
    const plan = generatePlan(g, runInputsFromGraph('g', nodes, edges), { hasKey: true, graph: { nodes, edges } });
    const item = plan.items[0];
    const chars = item.pictures.filter((p) => p.role === 'character');
    expect(chars.length).toBe(MAX_PICTURES.generate - 1);
    expect(item.pictures.length).toBeLessThanOrEqual(MAX_PICTURES.generate);
    expect(chars[0].label).toBe('Mara Voss — hero master');
    expect(chars.filter((p) => p.label.startsWith('Tom Hale — ')).length).toBe(6);
    expect(chars.some((p) => /\(character\)/.test(p.label))).toBe(false);
    expect(plan.cast.map((c) => [c.name, c.pictures])).toEqual([['Mara Voss', 7], ['Tom Hale', 6]]);
    expect(item.prompt.match(/Character: Mara Voss, 20 years old/g)).toHaveLength(1);
    expect(item.prompt.match(/Character: Tom Hale, 20 years old/g)).toHaveLength(1);
    expect(item.prompt).not.toContain('Characters: ');
    expect(item.prompt).not.toMatch(/, years old|Wearing \.|Pose: \./);
  });

  it('Style DNA is compiled live (no Run): positive once, its refs sent, "always avoid" only in the negative channel', () => {
    const sd = node('sd', 'style-dna', [], { params: { artStyle: 'watercolor', keywords: 'soft pastel', avoid: 'photo, harsh shadows' } });
    const pics = pictures('ref', ['paper.png', 'wash.png']);
    const g = gen();
    const nodes = [sd, pics, g];
    const edges = [edge('ref', 'sd', 'refs'), edge('sd', 'g', 'style', 'text', 'style')];
    const plan = generatePlan(g, runInputsFromGraph('g', nodes, edges), { hasKey: true, graph: { nodes, edges } });
    const item = plan.items[0];
    expect(plan.blockers).toEqual([]);
    expect(item.prompt.match(/watercolor, soft pastel/g)).toHaveLength(1);
    expect(item.pictures.filter((p) => p.role === 'style').map((p) => p.src)).toEqual(['/generated/ref-p1.webp', '/generated/ref-p2.webp']);
    expect(item.negative).toBe('photo, harsh shadows');
    expect(item.prompt).toContain('Avoid: photo, harsh shadows.');
    expect(item.prompt.split('Avoid:')[0]).not.toMatch(/harsh shadows/);
  });

  it('a legacy Character card (no stored bible) keeps its W10 pictures, labelled by name', () => {
    const legacy = node('l', 'character-profile', [{ id: 'lv', label: 'Mara Voss', createdAt: 1, image: '/generated/l0.webp', text: 'Mara Voss — 20' }],
      { title: 'Character', params: { name: 'Mara Voss', refs: ['/generated/l0.webp', '/generated/l1.webp'] } });
    const g = gen();
    const nodes = [legacy, g];
    const edges = [edge('l', 'g', 'characters', 'character', 'character')];
    const plan = generatePlan(g, runInputsFromGraph('g', nodes, edges), { hasKey: true, graph: { nodes, edges } });
    expect(plan.items[0].pictures.filter((p) => p.role === 'character').map((p) => p.label)).toEqual(['Mara Voss — character', 'Mara Voss — reference 2']);
  });
});
