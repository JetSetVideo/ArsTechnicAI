// W7 lane lightroom (D5 / U8): pure Light Room model, prompt, light plan, rigs, estimate, run (mocked fetch).
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_LIGHTS, addLight, aimLight, canAdd, changeType, createLight, duplicateLight, isOffFrame, moveLight,
  normaliseLight, nudgeLight, offFrameLabel, readLights, removeLight, snapPos, toggleLight, updateLight,
  type LightSource,
} from '@/lib/lightroom/lights';
import { colorShort, displayHex, hexColorName, kelvinToRgb, kelvinWords } from '@/lib/lightroom/color';
import {
  GUIDE_LABEL, REFERENCE_LABEL, buildRelightPrompt, lightSentence, positionWords, powerWords, softnessWords, xWords, yWords,
} from '@/lib/lightroom/prompt';
import { guideShapes, guideSize, previewShapes } from '@/lib/lightroom/guide';
import { RIGS, rigById, rigLights } from '@/lib/lightroom/rigs';
import { estimateRelightUsd } from '@/lib/lightroom/estimate';
import { lightRoomSettings, runLightRoom, type LightRoomDeps } from '@/lib/lightroom/run';
import { lightRoomNodeDefs } from '@/lib/pipeline/nodes/lightRoom';
import { PIPELINE_NODE_DEFS, defaultParams } from '@/lib/pipeline/catalog';
import { runnerFor, type RunContext } from '@/lib/pipeline/runners';
import { callNb3 } from '@/lib/nb3/client';
import { buildInteraction } from '@/lib/nb3/ops';
import '@/lib/pipeline/runners/lightRoom';

const L = (type: LightSource['type'], x = 0.5, y = 0.5, id?: string) => createLight(type, x, y, id);

describe('light model', () => {
  it('createLight applies the type defaults (P-dp-1 §1.1)', () => {
    const key = L('key', 0.2, 0.3, 'k');
    expect(key).toMatchObject({ id: 'k', x: 0.2, y: 0.3, aimX: 0.5, aimY: 0.5, power: 8, softness: 0.5, place: 'front', height: 'high', on: true });
    expect(key.color).toEqual({ mode: 'kelvin', k: 4300 });
    expect(L('neon').color).toEqual({ mode: 'hex', hex: '#FF2FB3' });
    expect(L('candle')).toMatchObject({ height: 'low', visible: true, power: 3 });
    expect(L('spot').spread).toBe('narrow');
    expect(L('sun')).toMatchObject({ power: 10, softness: 0.05 });
  });

  it('add / move / aim / nudge / toggle / delete are pure; no-op returns the same reference', () => {
    let rig: LightSource[] = [];
    rig = addLight(rig, 'key', 0.3, 0.3, 'a');
    rig = addLight(rig, 'rim', 0.9, 0.1, 'b');
    expect(rig.map((l) => l.id)).toEqual(['a', 'b']);
    const moved = moveLight(rig, 'a', 0.4, 0.6);
    expect(moved).not.toBe(rig);
    expect(moved[0]).toMatchObject({ x: 0.4, y: 0.6 });
    expect(rig[0].x).toBe(0.3); // original untouched
    expect(moveLight(moved, 'a', 0.4, 0.6)).toBe(moved);
    expect(moveLight(rig, 'zzz', 0, 0)).toBe(rig);
    expect(moveLight(rig, 'a', -2, 9)[0]).toMatchObject({ x: -0.25, y: 1.25 });
    expect(aimLight(rig, 'a', 0.1, 0.9)[0]).toMatchObject({ aimX: 0.1, aimY: 0.9 });
    const n = nudgeLight(rig, 'a', 0.01, -0.1);
    expect(n[0].x).toBeCloseTo(0.31, 6); expect(n[0].y).toBeCloseTo(0.2, 6);
    expect(toggleLight(rig, 'b')[1].on).toBe(false);
    expect(removeLight(rig, 'a').map((l) => l.id)).toEqual(['b']);
    expect(removeLight(rig, 'nope')).toBe(rig);
  });

  it(`caps the rig at ${MAX_LIGHTS} lights (D5)`, () => {
    let rig: LightSource[] = [];
    for (let i = 0; i < 9; i += 1) rig = addLight(rig, 'fill');
    expect(rig).toHaveLength(MAX_LIGHTS);
    expect(canAdd(rig)).toBe(false);
    expect(duplicateLight(rig, rig[0].id)).toBe(rig);
    expect(readLights([...rig, ...rig.map((l) => ({ ...l, id: `${l.id}x` }))])).toHaveLength(MAX_LIGHTS);
  });

  it('duplicate inserts after the source, offset, with a new id', () => {
    const rig = [L('key', 0.2, 0.2, 'a'), L('fill', 0.8, 0.8, 'b')];
    const d = duplicateLight(rig, 'a', 'c');
    expect(d.map((l) => l.id)).toEqual(['a', 'c', 'b']);
    expect(d[1]).toMatchObject({ type: 'key', x: 0.24, y: 0.24 });
  });

  it('updateLight clamps power/softness/kelvin and validates hex', () => {
    const rig = [L('key', 0.5, 0.5, 'a')];
    expect(updateLight(rig, 'a', { power: 99 })[0].power).toBe(10);
    expect(updateLight(rig, 'a', { power: 0 })[0].power).toBe(1);
    expect(updateLight(rig, 'a', { softness: 2 })[0].softness).toBe(1);
    expect(updateLight(rig, 'a', { color: { mode: 'kelvin', k: 500 } })[0].color).toEqual({ mode: 'kelvin', k: 1800 });
    expect(updateLight(rig, 'a', { color: { mode: 'hex', hex: '#7fb2ff' } })[0].color).toEqual({ mode: 'hex', hex: '#7FB2FF' });
    expect(updateLight(rig, 'a', { color: { mode: 'hex', hex: 'blue' } })[0].color).toEqual({ mode: 'kelvin', k: 4300 });
  });

  it('changeType re-applies defaults but keeps position, aim and on/off', () => {
    const rig = aimLight([{ ...L('key', 0.1, 0.2, 'a'), on: false }], 'a', 0.9, 0.9);
    const c = changeType(rig, 'a', 'neon')[0];
    expect(c).toMatchObject({ type: 'neon', x: 0.1, y: 0.2, aimX: 0.9, aimY: 0.9, on: false, visible: true });
    expect(c.color).toEqual({ mode: 'hex', hex: '#FF2FB3' });
  });

  it('readLights repairs saved params and drops junk', () => {
    const out = readLights([null, { type: 'laser' }, { type: 'rim', x: 'a', power: 7 }, { type: 'key', id: 'k', x: 2, on: false }, { type: 'fill', id: 'k' }]);
    expect(out).toHaveLength(3);
    expect(out[0]).toMatchObject({ type: 'rim', x: 0.5, power: 7, on: true });
    expect(out[1]).toMatchObject({ id: 'k', x: 1.25, on: false });
    expect(out[2].id).not.toBe('k'); // duplicate ids are re-minted
    expect(readLights('nope')).toEqual([]);
    expect(normaliseLight({ type: 'spot' })?.spread).toBe('narrow');
  });

  it('snap + off-frame labels', () => {
    expect(snapPos(0.34)).toBeCloseTo(1 / 3, 4);
    expect(snapPos(0.42)).toBe(0.42);
    expect(isOffFrame({ x: -0.1, y: 0.5 })).toBe(true);
    expect(offFrameLabel({ x: -0.1, y: 0.5 })).toBe('off-frame left');
    expect(offFrameLabel({ x: 1.1, y: -0.1 })).toBe('off-frame top right');
    expect(offFrameLabel({ x: 0.5, y: 0.5 })).toBe('');
  });
});

describe('colour', () => {
  it('kelvin → rgb is warm at low K, blue-ish at high K', () => {
    const [r1, , b1] = kelvinToRgb(1900);
    const [r2, , b2] = kelvinToRgb(10000);
    expect(r1).toBe(255); expect(b1).toBeLessThan(60);
    expect(b2).toBe(255); expect(r2).toBeLessThan(220);
    const [r3, g3, b3] = kelvinToRgb(6500);
    expect(Math.min(r3, g3, b3)).toBeGreaterThan(240); // ~white at daylight
  });
  it('words + names + short labels', () => {
    expect(kelvinWords(3200)).toBe('warm tungsten');
    expect(kelvinWords(1900)).toMatch(/^deep orange/);
    expect(kelvinWords(5600)).toBe('neutral daylight');
    expect(kelvinWords(9000)).toBe('deep blue');
    expect(hexColorName('#FF2FB3')).toBe('magenta-pink');
    expect(hexColorName('#2FE6FF')).toBe('cyan');
    expect(displayHex({ mode: 'hex', hex: '#ff2fb3' })).toBe('#FF2FB3');
    expect(colorShort({ mode: 'kelvin', k: 3200 })).toBe('3200 K');
  });
});

describe('relight prompt (P-dp-1 §1.5 / §1.7)', () => {
  it('word tables', () => {
    expect(xWords(-0.1)).toBe('outside the frame on the camera-left');
    expect(positionWords(-0.1, 0.5)).toBe('outside the frame on the camera-left');
    expect(positionWords(0.5, 0.1)).toBe('at the centre, upper part of the frame');
    expect(positionWords(0.1, 0.9)).toBe('at the camera-left, lower part of the frame');
    expect(yWords(0.5)).toBe('');
    expect(powerWords(10)).toMatch(/^dominant/);
    expect(powerWords(1)).toBe('faint accent');
    expect(softnessWords(0.05)).toMatch(/^Hard light/);
    expect(softnessWords(0.95)).toMatch(/^Very soft/);
  });

  it('refuses an empty rig and an over-full one', () => {
    expect(buildRelightPrompt({ lights: [] })).toEqual({ ok: false, error: 'Add at least one light' });
    expect(buildRelightPrompt({ lights: [{ ...L('key'), on: false }] })).toEqual({ ok: false, error: 'Add at least one light' });
    const many = Array.from({ length: MAX_LIGHTS + 1 }, () => L('fill'));
    const r = buildRelightPrompt({ lights: many });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(`max ${MAX_LIGHTS}`);
  });

  it('numbers only lights that are on, in list order', () => {
    const r = buildRelightPrompt({ lights: [L('key', 0.1, 0.1), { ...L('fill'), on: false }, L('rim', 0.9, 0.1)] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.prompt).toContain('Light sources (2):');
    expect(r.prompt).toContain('(1) Key ');
    expect(r.prompt).toContain('(2) Rim ');
    expect(r.prompt).not.toContain('Fill');
    expect(r.prompt).not.toContain('(3)');
  });

  it('guide / reference sentences and image indices', () => {
    const one = [L('key')];
    const both = buildRelightPrompt({ lights: one, guide: true, reference: true });
    const refOnly = buildRelightPrompt({ lights: one, guide: false, reference: true });
    const none = buildRelightPrompt({ lights: one, guide: false });
    expect(both.ok && both.prompt).toContain('Image 2 is a lighting plan');
    expect(both.ok && both.prompt).toContain('Image 3 is a lighting reference');
    expect(refOnly.ok && refOnly.prompt).toContain('Image 2 is a lighting reference');
    expect(refOnly.ok && refOnly.prompt).not.toContain('lighting plan');
    expect(none.ok && none.prompt).not.toMatch(/Image 2|reference/);
  });

  it('existing-light sentences, notes, and no junk', () => {
    const lights = [L('key'), L('practical', 0.8, 0.8)];
    for (const [existing, word] of [['keep', 'keep the existing light'], ['reduce', 'about one stop'], ['kill', 'lit only by the sources below']] as const) {
      const r = buildRelightPrompt({ lights, existing, notes: '  haze in the air  ' });
      expect(r.ok).toBe(true);
      if (!r.ok) continue;
      expect(r.prompt).toContain(word);
      expect(r.prompt).toMatch(/haze in the air\.$/);
      expect(r.prompt).not.toMatch(/undefined|null|NaN|\. \.|\.\.| {2}/);
    }
    const noNotes = buildRelightPrompt({ lights, notes: '   ' });
    expect(noNotes.ok && noNotes.prompt).toMatch(/Physically plausible falloff\.$/);
  });

  it('visible fixtures, hex colour and beam words', () => {
    expect(lightSentence(L('practical'), 1)).toContain('The fixture itself is visible in the shot and glows.');
    expect(lightSentence(L('key'), 1)).toContain('The fixture is out of shot.');
    expect(lightSentence(L('neon'), 1)).toContain('Colour: #FF2FB3 magenta-pink.');
    expect(lightSentence(L('key'), 1)).toContain('warm-neutral (4300 K)');
    expect(lightSentence(L('spot'), 1)).toContain('a tight pool of light');
    expect(lightSentence(L('key'), 1)).not.toContain('beam');
  });
});

describe('light plan + preview shapes', () => {
  it('one ring + arrow + disc + number per light that is on', () => {
    const shapes = guideShapes([L('key', 0.25, 0.5), { ...L('fill'), on: false }, L('rim', 0.75, 0.25)], 1000, 500);
    const count = (k: string) => shapes.filter((s) => s.kind === k).length;
    expect([count('ring'), count('arrow'), count('disc'), count('number'), count('chevron')]).toEqual([2, 2, 2, 2, 0]);
    const disc = shapes.find((s) => s.kind === 'disc' && s.n === 1);
    expect(disc).toMatchObject({ x: 250, y: 250, r: 22, outline: '#FFFFFF' });
    const num2 = shapes.find((s) => s.kind === 'number' && s.n === 2);
    expect(num2).toMatchObject({ text: '2', x: 750, y: 125 });
    const ring = shapes.find((s) => s.kind === 'ring' && s.n === 1);
    expect(ring && 'r' in ring && ring.r).toBeCloseTo((0.03 + 0.5 * 0.12) * 1000, 6);
  });

  it('off-frame lights are clamped to the edge with an outward chevron', () => {
    const shapes = guideShapes([L('window', 1.2, 0.5)], 1000, 1000);
    const disc = shapes.find((s) => s.kind === 'disc');
    const chev = shapes.find((s) => s.kind === 'chevron');
    expect(disc).toMatchObject({ x: 1000 - 22, y: 500 });
    expect(chev).toMatchObject({ dir: 'right' });
    expect(chev && 'x' in chev && chev.x).toBeGreaterThan(978);
  });

  it('guide size caps the long side at 2048', () => {
    expect(guideSize(4000, 2000)).toEqual({ w: 2048, h: 1024 });
    expect(guideSize(156, 210)).toEqual({ w: 156, h: 210 });
  });

  it('preview glows: only on-lights; softer = bigger, stronger = brighter', () => {
    const g = previewShapes([{ ...L('fill'), softness: 1, power: 2 }, { ...L('spot'), softness: 0, power: 10 }, { ...L('key'), on: false }], 100, 100);
    expect(g).toHaveLength(2);
    expect(g[0].r).toBeGreaterThan(g[1].r);
    expect(g[1].alpha).toBeGreaterThan(g[0].alpha);
  });
});

describe('rigs + estimate', () => {
  it('every rig yields valid lights with fresh ids', () => {
    expect(RIGS.map((r) => r.id)).toEqual(expect.arrayContaining(['rembrandt', 'butterfly', 'split', 'loop', 'clamshell', 'rim-key', 'window', 'neon-night', 'candle', 'noir-slash']));
    for (const rig of RIGS) {
      const a = rigLights(rig); const b = rigLights(rig);
      expect(a.length).toBeGreaterThan(0);
      expect(a.length).toBeLessThanOrEqual(MAX_LIGHTS);
      expect(readLights(a)).toEqual(a);
      expect(a.map((l) => l.id)).not.toEqual(b.map((l) => l.id));
      expect(buildRelightPrompt({ lights: a }).ok).toBe(true);
    }
    expect(rigById('neon-night')?.existing).toBe('kill');
    expect(rigLights(rigById('neon-night')!)[1].color).toEqual({ mode: 'hex', hex: '#2FE6FF' });
  });

  it('estimate grows with versions, size, refs', () => {
    const base = { size: '2K' as const, thinking: 'high' as const, versions: 1, guide: true, reference: false };
    const one = estimateRelightUsd(base);
    expect(one).toBeGreaterThan(0.05); expect(one).toBeLessThan(0.2);
    expect(estimateRelightUsd({ ...base, versions: 3 })).toBeCloseTo(one * 3, 8);
    expect(estimateRelightUsd({ ...base, size: '4K' })).toBeGreaterThan(one);
    expect(estimateRelightUsd({ ...base, reference: true })).toBeGreaterThan(one);
  });
});

describe('node def + registration', () => {
  it('light-room is in the catalog with image + reference in, image out, saved params', () => {
    const def = PIPELINE_NODE_DEFS['light-room'];
    expect(def).toBeDefined();
    expect(def.stage).toBe('visual');
    expect(def.inputs.map((p) => [p.id, p.type])).toEqual([['image', 'image'], ['reference', 'image'], ['character', 'character']]);
    expect(def.outputs.map((p) => [p.id, p.type])).toEqual([['image', 'image']]);
    expect(defaultParams(def)).toMatchObject({ lights: [], existing: 'reduce', guide: true, size: '2K', thinking: 'high', variantCount: 1 });
    expect(def.tags).toEqual(expect.arrayContaining(['relight', 'lightroom', 'key light']));
    expect(typeof lightRoomNodeDefs).toBe('function');
  });
  it('a runner is registered for light-room', () => {
    expect(runnerFor('light-room')).toBeTypeOf('function');
  });
  it('settings fall back to defaults', () => {
    expect(lightRoomSettings({})).toEqual({ existing: 'reduce', notes: '', guide: true, size: '2K', thinking: 'high', versions: 1 });
    expect(lightRoomSettings({ existing: 'kill', size: '8K', thinking: 'minimal', variantCount: 9, guide: false })).toMatchObject({ existing: 'kill', size: '2K', thinking: 'high', versions: 4, guide: false });
  });
});

// ── run with a mocked fetch (no paid call) ──────────────────────────────────

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const GUIDE = 'data:image/png;base64,R1VJREU=';
const REF = 'data:image/png;base64,UkVG';

function ctxFor(params: Record<string, unknown>, opts: { reference?: boolean } = {}) {
  const added: Record<string, unknown>[] = [];
  const progress: number[] = [];
  const ctx: RunContext = {
    node: { id: 'lr', type: 'light-room', stage: 'visual', title: 'Light Room', slot: 0, status: 'idle', params, variants: [] } as never,
    apiKey: 'test-key',
    pictures: [
      { src: PNG, nodeId: 'imp', variantId: 'v-imp', port: 'image', title: 'Import Image', width: 1600, height: 900 },
      ...(opts.reference ? [{ src: REF, nodeId: 'refnode', variantId: 'v-ref', port: 'reference', title: 'Mood' }] : []),
    ],
    texts: {},
    addVersion: (v) => { added.push(v as never); return { ...v, id: `v${added.length}`, createdAt: 0 } as never; },
    progress: (p) => { progress.push(p); },
    stopped: () => false,
  };
  return { ctx, added, progress };
}

function deps(): LightRoomDeps & { guideCalls: number } {
  const d = {
    guideCalls: 0,
    callNb3,
    renderGuide: async () => { d.guideCalls += 1; return { dataUrl: GUIDE, srcWidth: 1600, srcHeight: 900 }; },
    measure: async () => ({ w: 1600, h: 900 }),
  };
  return d;
}

function mockNb3(fail?: number) {
  const bodies: any[] = [];
  const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)));
    if (url !== '/api/nb3/run') throw new Error(`unexpected fetch ${url}`);
    if (fail && bodies.length === fail) return new Response(JSON.stringify({ error: 'quota' }), { status: 429 });
    return new Response(JSON.stringify({
      kind: 'edit', model: 'gemini-nano-banana-3', images: [{ url: `/generated/nb3-relit-${bodies.length}.png`, mime: 'image/png', width: 2048, height: 1152, bytes: 9 }],
      tokens: { input: 1, output: 1 }, cost: 0.1, estimated: false,
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
  vi.stubGlobal('fetch', fetchMock);
  return { bodies, fetchMock };
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('runLightRoom (mocked /api/nb3/run)', () => {
  const rig = [createLight('key', 0.2, 0.2, 'a'), createLight('rim', 0.9, 0.1, 'b')];

  it('2 versions → 2 POSTs: edit op, light plan ref labelled, versions carry rig + lineage', async () => {
    const { bodies } = mockNb3();
    const { ctx, added, progress } = ctxFor({ lights: rig, variantCount: 2, existing: 'kill', notes: 'wet street' });
    const d = deps();
    await runLightRoom(ctx, d);
    expect(bodies).toHaveLength(2);
    expect(d.guideCalls).toBe(1);
    for (const b of bodies) {
      expect(b.apiKey).toBe('test-key');
      expect(b.op).toMatchObject({ kind: 'edit', size: '2K', thinking: 'high', aspectRatio: '16:9' });
      expect(b.image).toBe(PNG);
      expect(b.refs).toEqual([{ src: GUIDE, label: GUIDE_LABEL }]);
      expect(b.op.prompt).toContain('Image 2 is a lighting plan');
      expect(b.op.prompt).toContain('lit only by the sources below');
      expect(b.op.prompt).toMatch(/wet street\.$/);
      expect(b.mask).toBeUndefined();
    }
    expect(added).toHaveLength(2);
    expect(added[0]).toMatchObject({ image: '/generated/nb3-relit-1.png', label: 'Relight · 2 lights (1/2)' });
    expect((added[0].meta as any).lights).toEqual(rig);
    expect((added[0].meta as any).nb3).toBe('relight');
    expect(added[0].from).toEqual([{ nodeId: 'imp', variantId: 'v-imp', port: 'image' }]);
    expect(progress.at(-1)).toBe(1);
  });

  it('the body the route would build puts base, light plan, then text (no annotations on refs)', async () => {
    const { bodies } = mockNb3();
    const { ctx } = ctxFor({ lights: rig });
    await runLightRoom(ctx, deps());
    const b = bodies[0];
    const strip = (s: string) => ({ mime: 'image/png', data: s.split(',')[1] });
    const body = buildInteraction({ ...b.op, image: strip(b.image), refs: b.refs.map((r: any) => ({ ...strip(r.src), label: r.label })) }) as any;
    expect(body.input.map((i: any) => i.type)).toEqual(['image', 'image', 'text']);
    expect(body.input[1].annotations).toBeUndefined();
    expect(body.input[2].text).toContain('Image 2 (light plan)');
  });

  it('reference wired → sent after the light plan, labelled, and in lineage', async () => {
    const { bodies } = mockNb3();
    const { ctx, added } = ctxFor({ lights: rig }, { reference: true });
    await runLightRoom(ctx, deps());
    expect(bodies[0].refs).toEqual([{ src: GUIDE, label: GUIDE_LABEL }, { src: REF, label: REFERENCE_LABEL }]);
    expect(bodies[0].op.prompt).toContain('Image 3 is a lighting reference');
    expect(added[0].from).toEqual([{ nodeId: 'imp', variantId: 'v-imp', port: 'image' }, { nodeId: 'refnode', variantId: 'v-ref', port: 'reference' }]);
  });

  it('guide off → no light plan drawn, no refs', async () => {
    const { bodies } = mockNb3();
    const d = deps();
    const { ctx } = ctxFor({ lights: rig, guide: false });
    await runLightRoom(ctx, d);
    expect(d.guideCalls).toBe(0);
    expect(bodies[0].refs).toBeUndefined();
    expect(bodies[0].op.prompt).not.toContain('lighting plan');
  });

  it('a failure on call 2 keeps version 1 and throws the route error', async () => {
    mockNb3(2);
    const { ctx, added } = ctxFor({ lights: rig, variantCount: 3 });
    await expect(runLightRoom(ctx, deps())).rejects.toThrow('quota');
    expect(added).toHaveLength(1);
  });

  it('no spend without lights or without a wired picture', async () => {
    const { fetchMock } = mockNb3();
    await expect(runLightRoom(ctxFor({ lights: [] }).ctx, deps())).rejects.toThrow('Add at least one light');
    const noPic = ctxFor({ lights: rig }).ctx;
    noPic.pictures = [];
    await expect(runLightRoom(noPic, deps())).rejects.toThrow('Wire a picture into Image');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('Stop between versions halts further calls', async () => {
    const { bodies } = mockNb3();
    const { ctx, added } = ctxFor({ lights: rig, variantCount: 4 });
    let calls = 0;
    ctx.stopped = () => { calls += 1; return calls >= 1; };
    await runLightRoom(ctx, deps());
    expect(bodies).toHaveLength(1);
    expect(added).toHaveLength(1);
  });
});
