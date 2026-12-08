/**
 * W7 lane camera — Camera Angle node (D6 / U9): shot model + presets, prompt words,
 * reference budget + estimate, runner (chain / parallel / stop / failure) with a mocked
 * fetch behind the real callNb3, and the store's runNode path. No real model call.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('uuid', () => ({ v4: () => 'id-' + Math.random().toString(36).slice(2, 10) }));

import {
  CAMERA_PRESETS, MAX_ANGLES, PRESET_BY_ID, applyPreset, clampDistance, clampPitch, clampRoll, defaultShots, isOts,
  moveShot, normalizeShot, readShots, removeShot, shotLabel, updateShot, wrapYaw, LENS_OPTIONS, type CameraShot,
} from '@/lib/camera/shots';
import { LENS_WORDS, buildReanglePrompt, distanceWords, lensWords, pitchWords, rollWords, yawWords } from '@/lib/camera/prompt';
import { MAX_REFS, estimateAngleUsd, estimateRunUsd, generateLabel, refBudget, refCountsFor } from '@/lib/camera/plan';
import { LENSES, PIPELINE_NODE_DEFS, CAMERA_SHOTS } from '@/lib/pipeline/catalog';
import { runCameraAngle, resolveAspect } from '@/lib/pipeline/runners/cameraAngle';
import { registeredRunnerTypes, type RunContext, type UpstreamPicture } from '@/lib/pipeline/runners';
import { callNb3 } from '@/lib/nb3/client';
import { validateOp } from '@/lib/nb3/ops';
import { fromDataUrl } from '@/lib/nb3/server';
import { usePipelineStore } from '@/stores/pipelineStore';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
let idn = 0;
const mkId = () => `t${++idn}`;

// ── 1. shots + presets ──────────────────────────────────────────────────────
describe('camera shots', () => {
  it('wraps yaw and clamps pitch / roll / distance', () => {
    expect(wrapYaw(270)).toBe(-90);
    expect(wrapYaw(-200)).toBe(160);
    expect(wrapYaw(180)).toBe(180);
    expect(wrapYaw(-180)).toBe(180);
    expect(wrapYaw(360)).toBe(0);
    expect(wrapYaw(Number.NaN)).toBe(0);
    expect(clampPitch(120)).toBe(90);
    expect(clampPitch(-120)).toBe(-90);
    expect(clampRoll(60)).toBe(45);
    expect(clampDistance(10)).toBe(4);
    expect(clampDistance(0.01)).toBe(0.25);
  });

  it('has the 15 preset chips with the spec numbers', () => {
    expect(CAMERA_PRESETS).toHaveLength(15);
    const one = (id: string) => PRESET_BY_ID[id].shots[0];
    const nums = (id: string) => { const s = one(id); return [s.yaw, s.pitch, s.roll, s.distance, s.lens]; };
    expect(nums('front')).toEqual([0, 0, 0, 1, 'same']);
    expect(nums('low')).toEqual([0, -30, 0, 1, '24mm']);
    expect(nums('high')).toEqual([0, 35, 0, 1, '35mm']);
    expect(nums('birds-eye')).toEqual([0, 90, 0, 1.6, '24mm']);
    expect(nums('worms-eye')).toEqual([0, -70, 0, 0.7, '14mm']);
    expect(nums('profile-l')).toEqual([-90, 0, 0, 1, '85mm']);
    expect(nums('profile-r')).toEqual([90, 0, 0, 1, '85mm']);
    expect(nums('three-quarter-l')).toEqual([-45, 5, 0, 1, '50mm']);
    expect(nums('three-quarter-r')).toEqual([45, 5, 0, 1, '50mm']);
    expect(nums('back')).toEqual([180, 5, 0, 1, '50mm']);
    expect(nums('ots-l')).toEqual([-25, 5, 0, 1.2, '50mm']);
    expect(nums('ots-r')).toEqual([25, 5, 0, 1.2, '50mm']);
    expect(nums('dutch-l')).toEqual([0, 0, -20, 1, '35mm']);
    expect(nums('dutch-r')).toEqual([0, 0, 20, 1, '35mm']);
    // every preset lens is a known lens; lens ids match the catalog LENSES
    expect(LENS_OPTIONS.filter((o) => o.value !== 'same').map((o) => o.value)).toEqual(LENSES.map((o) => o.value));
    for (const p of CAMERA_PRESETS) for (const s of p.shots) expect(LENS_OPTIONS.some((o) => o.value === s.lens)).toBe(true);
  });

  it('turnaround replaces the list with 8 shots 45° apart', () => {
    const r = applyPreset(defaultShots(), 'turnaround', mkId);
    expect(r.shots).toHaveLength(8);
    expect(r.shots.map((s) => s.yaw)).toEqual([0, 45, 90, 135, 180, -135, -90, -45]);
    expect(new Set(r.shots.map((s) => s.id)).size).toBe(8);
    expect(r.shots.map((s) => s.label)).toEqual(['Front', 'Front ¾ R', 'Profile R', 'Back ¾ R', 'Back', 'Back ¾ L', 'Profile L', 'Front ¾ L']);
  });

  it('appends chips up to 8 and refuses the 9th', () => {
    let shots: CameraShot[] = [];
    for (let i = 0; i < MAX_ANGLES; i++) {
      const r = applyPreset(shots, 'low', mkId);
      expect(r.refused).toBeUndefined();
      shots = r.shots;
    }
    const ninth = applyPreset(shots, 'high', mkId);
    expect(ninth.refused).toMatch(/Up to 8/);
    expect(ninth.shots).toBe(shots);
  });

  it('reads saved params robustly (missing, JSON string, junk, >8, dup ids)', () => {
    expect(readShots(undefined)).toHaveLength(1);
    expect(readShots(undefined)[0].yaw).toBe(45);
    expect(readShots([])).toEqual([]);
    expect(readShots('not json')).toHaveLength(1);
    const many = Array.from({ length: 12 }, (_, i) => ({ id: 'same', yaw: i * 40, lens: 'bogus', pitch: 500 }));
    const r = readShots(JSON.stringify(many));
    expect(r).toHaveLength(8);
    expect(new Set(r.map((s) => s.id)).size).toBe(8);
    expect(r.every((s) => s.lens === 'same' && s.pitch === 90 && s.yaw >= -180 && s.yaw <= 180)).toBe(true);
  });

  it('update / remove / move keep references when nothing changes', () => {
    const shots = applyPreset(applyPreset([], 'low', mkId).shots, 'back', mkId).shots;
    expect(updateShot(shots, shots[0].id, { yaw: 0 })).toBe(shots);
    const moved = updateShot(shots, shots[0].id, { yaw: 400 });
    expect(moved[0].yaw).toBe(40);
    expect(moved[1]).toBe(shots[1]);
    expect(removeShot(shots, shots[0].id)).toHaveLength(1);
    expect(moveShot(shots, shots[0].id, 1).map((s) => s.label)).toEqual(['Back', 'Low']);
    expect(moveShot(shots, shots[0].id, -1)).toBe(shots);
  });

  it('labels versions with a circled number, yaw, lens', () => {
    const s = normalizeShot({ ...PRESET_BY_ID['three-quarter-r'].shots[0], id: 'a' });
    expect(shotLabel(s, 1)).toBe('#2 ¾ R · 45° R · pitch +5° · 50mm');
    expect(isOts(normalizeShot(PRESET_BY_ID['ots-l'].shots[0]))).toBe(true);
    expect(isOts(s)).toBe(false);
  });
});

// ── 2. prompt words ─────────────────────────────────────────────────────────
describe('camera prompt words', () => {
  const S = 'the main subject';
  it('yaw thresholds, sides and wrap', () => {
    expect(yawWords(0, S)).toBe('');
    expect(yawWords(15, S)).toMatch(/^move the camera slightly right \(about 15°\)/);
    expect(yawWords(45, S)).toMatch(/orbit 45° to the right .* three-quarter view/);
    expect(yawWords(45, S)).toContain('more of their left side');
    expect(yawWords(-45, S)).toMatch(/to the left .*more of their right side/);
    expect(yawWords(90, S)).toContain('a profile view');
    expect(yawWords(150, S)).toContain('mostly behind');
    expect(yawWords(180, S)).toContain('reverse angle, 180°');
    expect(yawWords(270, S)).toBe(yawWords(-90, S));
    expect(yawWords(-200, S)).toBe(yawWords(160, S));
  });
  it('pitch thresholds and roll sign; zero emits nothing', () => {
    expect(pitchWords(0)).toBe('');
    expect(pitchWords(25)).toContain('slightly');
    expect(pitchWords(26)).toContain('high angle');
    expect(pitchWords(60)).toContain('high angle');
    expect(pitchWords(61)).toContain("bird's-eye");
    expect(pitchWords(-25)).toContain('lower the camera slightly');
    expect(pitchWords(-60)).toContain('low angle');
    expect(pitchWords(-90)).toContain("worm's-eye");
    expect(rollWords(0)).toBe('');
    expect(rollWords(20)).toContain('20° clockwise');
    expect(rollWords(-20)).toContain('counter-clockwise');
  });
  it('distance + lens table covers every catalog lens', () => {
    expect(distanceWords(1)).toBe('');
    expect(distanceWords(0.5)).toBe('move the camera 2× closer');
    expect(distanceWords(2)).toContain('2× the distance');
    for (const l of LENSES) expect(LENS_WORDS[l.value], l.value).toBeTruthy();
    expect(lensWords('nope')).toBe(LENS_WORDS.same);
    // shot sizes match the catalog
    for (const c of CAMERA_SHOTS) expect(['auto', ...CAMERA_SHOTS.map((x) => x.value)]).toContain(c.value);
  });
  it('builds a clean prompt: chain numbering, refs index, OTS only for OTS, no undefined / ". ."', () => {
    const back = normalizeShot(PRESET_BY_ID.back.shots[0]);
    const k1 = buildReanglePrompt({ shot: back, k: 1, chainedRefs: 0, subjectRefs: 0 });
    expect(k1).not.toContain('Images 2');
    expect(k1).toContain('reverse angle');
    const k3 = buildReanglePrompt({ shot: back, k: 3, chainedRefs: 2, subjectRefs: 1, subject: 'the knight', character: 'Ada — red coat' });
    expect(k3).toContain('Images 2–3 are this same scene');
    expect(k3).toContain('Image 4 is a reference of Ada — red coat');
    const k2 = buildReanglePrompt({ shot: back, k: 2, chainedRefs: 1, subjectRefs: 0 });
    expect(k2).toContain('Image 2 is this same scene');
    const ots = buildReanglePrompt({ shot: normalizeShot(PRESET_BY_ID['ots-r'].shots[0]), k: 1, chainedRefs: 0, subjectRefs: 0, otsFrom: 'the detective' });
    expect(ots).toContain('Over-the-shoulder: the camera is behind the detective');
    expect(k3).not.toContain('Over-the-shoulder');
    const front = buildReanglePrompt({ shot: normalizeShot(PRESET_BY_ID.front.shots[0]), k: 1, chainedRefs: 0, subjectRefs: 0, lightLock: false, reveal: 'a red door behind' });
    expect(front).toContain('Camera position: the same as Image 1.');
    expect(front).toContain('Light the new view naturally');
    expect(front).toContain('A red door behind.');
    for (const p of [k1, k2, k3, ots, front]) {
      expect(p).not.toMatch(/undefined|null|\. \.|\.\.(?!\.)|\s{2}/);
      expect(p.length).toBeLessThan(20000);
    }
  });
});

// ── 3. budget + estimate ────────────────────────────────────────────────────
describe('camera run plan', () => {
  it('ref budget keeps wired refs, then the most recent angles (≤ 12)', () => {
    const angles = Array.from({ length: 12 }, (_, i) => i + 1);
    const r = refBudget(angles, ['w1', 'w2']);
    expect(r.subjects).toEqual(['w1', 'w2']);
    expect(r.angles).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(r.angles.length + r.subjects.length).toBe(MAX_REFS);
    expect(refBudget([1, 2], []).angles).toEqual([1, 2]);
    expect(refBudget([1], Array.from({ length: 14 }, (_, i) => i)).angles).toEqual([]);
  });
  it('estimate grows with refs in chain mode and shows on the Generate label', () => {
    expect(refCountsFor(3, 'chain', 0)).toEqual([0, 1, 2]);
    expect(refCountsFor(3, 'parallel', 1)).toEqual([1, 1, 1]);
    expect(estimateAngleUsd('2K', 1)).toBeGreaterThan(estimateAngleUsd('2K', 0));
    expect(estimateAngleUsd('4K', 0)).toBeGreaterThan(estimateAngleUsd('2K', 0));
    const chain = estimateRunUsd(3, '2K', 'chain', 0);
    expect(chain).toBeGreaterThan(estimateRunUsd(3, '2K', 'parallel', 0));
    expect(chain).toBeGreaterThan(0.1);
    expect(chain).toBeLessThan(0.5);
    const shots = applyPreset(applyPreset(applyPreset([], 'low', mkId).shots, 'high', mkId).shots, 'back', mkId).shots;
    expect(generateLabel(shots, '2K', 'chain', 0)).toMatch(/^Generate 3 angles · ≈ \$0\.\d\d$/);
    expect(generateLabel([], '2K', 'chain', 0)).toBe('Add an angle to generate');
  });
});

// ── 4. node def ─────────────────────────────────────────────────────────────
describe('camera-angle node def', () => {
  it('is in the catalog with image in/out, refs + character inputs, and a registered runner', () => {
    const def = PIPELINE_NODE_DEFS['camera-angle'];
    expect(def).toBeTruthy();
    expect(def.stage).toBe('visual');
    expect(def.inputs.map((p) => `${p.id}:${p.type}`)).toEqual(['image:image', 'refs:image', 'character:character']);
    expect(def.outputs.map((p) => `${p.id}:${p.type}`)).toEqual(['image:image']);
    expect(def.params.find((p) => p.id === 'consistency')?.default).toBe('chain');
    expect(def.params.find((p) => p.id === 'size')?.default).toBe('2K');
    expect(registeredRunnerTypes()).toContain('camera-angle');
  });
});

// ── 5. runner with mocked fetch behind the real callNb3 ─────────────────────
interface Call { body: any }
function mockFetch(opts: { failAt?: number; delayMs?: number } = {}) {
  const calls: Call[] = [];
  let inFlight = 0;
  let maxInFlight = 0;
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    expect(url).toBe('/api/nb3/run');
    const body = JSON.parse(String(init?.body));
    calls.push({ body });
    const n = calls.length;
    inFlight += 1; maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise((r) => setTimeout(r, opts.delayMs ?? 1));
    inFlight -= 1;
    // what the server would accept: run the real validation on the decoded body
    const v = validateOp({
      ...body.op, image: fromDataUrl(body.image),
      ...(body.refs ? { refs: body.refs.map((r: any) => ({ ...fromDataUrl(r.src)!, label: r.label })) } : {}),
    });
    if (!v.ok) return new Response(JSON.stringify({ error: v.error }), { status: 400 });
    if (opts.failAt === n) return new Response(JSON.stringify({ error: 'quota exceeded' }), { status: 429 });
    return new Response(JSON.stringify({
      kind: 'edit', model: 'gemini-nano-banana-3',
      images: [{ url: `data:image/png;base64,QU5HTEU${n}`, mime: 'image/png', width: 2048, height: 1536, bytes: 10 }],
      tokens: { input: 1, output: 1 }, cost: 0.09, estimated: false,
    }), { status: 200 });
  });
  return { fn, calls, maxInFlight: () => maxInFlight };
}

function ctxFor(params: Record<string, unknown>, pictures: UpstreamPicture[] = [], over: Partial<RunContext> = {}) {
  const versions: any[] = [];
  const progress: number[] = [];
  const ctx: RunContext = {
    node: { id: 'cam', type: 'camera-angle', stage: 'visual', title: 'Camera Angle', slot: 0, params, status: 'idle', variants: [] } as any,
    apiKey: 'test-key',
    pictures: pictures.length ? pictures : [{ src: PNG, nodeId: 'src', variantId: 'v1', port: 'image', title: 'Import', width: 1600, height: 1200 }],
    texts: {},
    addVersion: (v) => { const out = { ...v, id: `ver${versions.length + 1}`, createdAt: 0 }; versions.push(out); return out as any; },
    progress: (p) => progress.push(p),
    stopped: () => false,
    ...over,
  };
  return { ctx, versions, progress };
}

const deps = { callNb3, asDataUrl: async (s: string) => s };
const three = () => applyPreset(applyPreset(applyPreset([], 'three-quarter-l', mkId).shots, 'profile-r', mkId).shots, 'back', mkId).shots;

describe('runCameraAngle (mocked fetch)', () => {
  let saved: typeof fetch;
  beforeEach(() => { saved = globalThis.fetch; });
  afterEach(() => { globalThis.fetch = saved; });

  it('chained: 3 sequential calls with 0/1/2 labelled angle refs, versions carry meta.camera + lineage', async () => {
    const m = mockFetch();
    globalThis.fetch = m.fn as any;
    const shots = three();
    const { ctx, versions, progress } = ctxFor({ angles: shots, consistency: 'chain', size: '2K', aspect: 'same', subject: 'the knight' });
    await runCameraAngle(ctx, deps);
    expect(m.calls).toHaveLength(3);
    expect(m.maxInFlight()).toBe(1);
    expect(m.calls.map((c) => (c.body.refs ?? []).length)).toEqual([0, 1, 2]);
    expect(m.calls[2].body.refs.map((r: any) => r.label)).toEqual(['angle 1: ¾ L', 'angle 2: Profile R']);
    expect(m.calls[2].body.refs[0].src).toBe('data:image/png;base64,QU5HTEU1');
    expect(m.calls[0].body.op).toMatchObject({ kind: 'edit', size: '2K', thinking: 'high', aspectRatio: '4:3' });
    expect(m.calls[0].body.image).toBe(PNG);
    expect(m.calls[0].body.op.prompt).toContain('the knight');
    expect(m.calls[2].body.op.prompt).toContain('Images 2–3 are this same scene');
    expect(m.calls[0].body.apiKey).toBe('test-key');
    expect(versions.map((v) => v.label)).toEqual([shotLabel(shots[0], 0), shotLabel(shots[1], 1), shotLabel(shots[2], 2)]);
    expect(versions[2].meta.camera).toEqual(shots[2]);
    expect(versions[2].meta.nb3).toBe('reangle');
    expect(versions[2].from).toEqual([
      { nodeId: 'src', variantId: 'v1', port: 'image' },
      { nodeId: 'cam', variantId: 'ver1', port: 'angle' },
      { nodeId: 'cam', variantId: 'ver2', port: 'angle' },
    ]);
    expect(progress.at(-1)).toBe(1);
  });

  it('parallel: refs only from wired subject refs, ≤ 2 calls in flight', async () => {
    const m = mockFetch({ delayMs: 15 });
    globalThis.fetch = m.fn as any;
    const shots = applyPreset([], 'turnaround', mkId).shots.slice(0, 5);
    const pics: UpstreamPicture[] = [
      { src: PNG, nodeId: 'src', variantId: 'v1', port: 'image', title: 'Import' },
      { src: PNG, nodeId: 'sheet', variantId: 'v9', port: 'refs', title: 'Character Sheet' },
    ];
    const { ctx, versions } = ctxFor({ angles: shots, consistency: 'parallel', aspect: '16:9' }, pics);
    await runCameraAngle(ctx, deps);
    expect(m.calls).toHaveLength(5);
    expect(m.maxInFlight()).toBe(2);
    for (const c of m.calls) {
      expect(c.body.refs.map((r: any) => r.label)).toEqual(['reference: Character Sheet']);
      expect(c.body.op.aspectRatio).toBe('16:9');
      expect(c.body.op.prompt).toContain('Image 2 is a reference of');
    }
    expect(versions).toHaveLength(5);
    expect(versions[0].from).toContainEqual({ nodeId: 'sheet', variantId: 'v9', port: 'refs' });
  });

  it('failure on #2 keeps version 1, does not send #3, and throws a clear error', async () => {
    const m = mockFetch({ failAt: 2 });
    globalThis.fetch = m.fn as any;
    const { ctx, versions } = ctxFor({ angles: three(), consistency: 'chain' });
    await expect(runCameraAngle(ctx, deps)).rejects.toThrow(/Angle 2 \(Profile R\) failed: quota exceeded — 1 of 3 angles kept/);
    expect(m.calls).toHaveLength(2);
    expect(versions).toHaveLength(1);
  });

  it('stop between paid calls: finished angles stay, no further call', async () => {
    const m = mockFetch();
    globalThis.fetch = m.fn as any;
    let stop = false;
    const { ctx, versions } = ctxFor({ angles: three() }, [], { stopped: () => stop });
    const origAdd = ctx.addVersion;
    ctx.addVersion = (v) => { stop = true; return origAdd(v); };
    await runCameraAngle(ctx, deps);
    expect(m.calls).toHaveLength(1);
    expect(versions).toHaveLength(1);
  });

  it('refuses without a picture / key / angles (no fetch)', async () => {
    const m = mockFetch();
    globalThis.fetch = m.fn as any;
    await expect(runCameraAngle(ctxFor({}, [{ src: PNG, nodeId: 'x', variantId: 'y', port: 'refs', title: 'r' }]).ctx, deps)).rejects.toThrow(/Wire a picture/);
    await expect(runCameraAngle(ctxFor({}, [], { apiKey: '' }).ctx, deps)).rejects.toThrow(/API key/);
    await expect(runCameraAngle(ctxFor({ angles: [] }).ctx, deps)).rejects.toThrow(/at least one angle/);
    expect(m.calls).toHaveLength(0);
  });

  it('8-angle turnaround chain stays within the 12-ref API limit', async () => {
    const m = mockFetch();
    globalThis.fetch = m.fn as any;
    const subj = Array.from({ length: 6 }, (_, i) => ({ src: PNG, nodeId: `r${i}`, variantId: 'v', port: 'refs', title: `Ref ${i}` }));
    const { ctx, versions } = ctxFor({ angles: applyPreset([], 'turnaround', mkId).shots }, [
      { src: PNG, nodeId: 'src', variantId: 'v1', port: 'image', title: 'Import' }, ...subj,
    ]);
    await runCameraAngle(ctx, deps);
    expect(versions).toHaveLength(8);
    expect(m.calls.map((c) => c.body.refs.length)).toEqual([6, 7, 8, 9, 10, 11, 12, 12]);
    // last call: 6 subject refs + the 6 most recent angles (2…7)
    expect(m.calls[7].body.refs.slice(0, 6).map((r: any) => r.label)).toEqual([2, 3, 4, 5, 6, 7].map((n) => expect.stringMatching(new RegExp(`^angle ${n}:`))));
  });

  it('resolveAspect: explicit ratio, source ratio, or none', () => {
    expect(resolveAspect('21:9')).toBe('21:9');
    expect(resolveAspect('same', { width: 1080, height: 1920 } as any)).toBe('9:16');
    expect(resolveAspect('same', {} as any)).toBeUndefined();
  });
});

// ── 6. store runNode path ───────────────────────────────────────────────────
describe('store runNode → camera-angle runner (mocked fetch)', () => {
  let saved: typeof fetch;
  beforeEach(() => {
    saved = globalThis.fetch;
    usePipelineStore.setState({ nodes: [], edges: [], pendingEdge: null, selectedId: null, openStages: [], collapsedStages: [] });
  });
  afterEach(() => { globalThis.fetch = saved; });

  it('wired picture → 2 chained versions on the node, status done, lineage stamped', async () => {
    const m = mockFetch();
    globalThis.fetch = m.fn as any;
    const s = usePipelineStore.getState();
    const src = s.addNode('image-import')!;
    const v = s.addVariant(src.id, { label: 'pic', image: PNG });
    const cam = s.addNode('camera-angle')!;
    expect(cam).toBeTruthy();
    usePipelineStore.setState((st) => ({ edges: [...st.edges, { id: 'e1', from: src.id, fromPort: 'image', to: cam.id, toPort: 'image', type: 'image' } as any] }));
    s.setParam(cam.id, 'angles', applyPreset(applyPreset([], 'low', mkId).shots, 'back', mkId).shots);
    await usePipelineStore.getState().runNode(cam.id, 'test-key');
    const node = usePipelineStore.getState().nodes.find((n) => n.id === cam.id)!;
    expect(node.error).toBeUndefined();
    expect(node.status).toBe('done');
    expect(m.calls).toHaveLength(2);
    expect(m.calls[1].body.refs).toHaveLength(1);
    expect(node.variants).toHaveLength(2);
    const labels = node.variants.map((x) => x.label);
    expect(labels).toEqual(expect.arrayContaining([expect.stringMatching(/^#1 Low/), expect.stringMatching(/^#2 Back/)]));
    const back = node.variants.find((x) => x.label.startsWith('#2 Back'))!;
    expect((back.meta as any).from[0]).toEqual({ nodeId: src.id, variantId: v.id, port: 'image' });
    expect((back.meta as any).camera.yaw).toBe(180);
  });
});

// ── 7. orbit / elevation geometry + keyboard ────────────────────────────────
import { distanceToRadius, elevationPoint, keyStep, orbitPoint, pointToOrbit, pointToPitch, radiusToDistance } from '@/lib/camera/orbit';

describe('camera orbit geometry', () => {
  const g = { cx: 144, cy: 100, rMin: 28, rMax: 92 };
  it('yaw 0 sits below the subject (original camera), +90 to the right, 180 on top', () => {
    const p0 = orbitPoint(0, 1, g); const p90 = orbitPoint(90, 1, g); const p180 = orbitPoint(180, 1, g);
    expect(p0.x).toBeCloseTo(144); expect(p0.y).toBeGreaterThan(100);
    expect(p90.x).toBeGreaterThan(144); expect(p90.y).toBeCloseTo(100);
    expect(p180.y).toBeLessThan(100);
  });
  it('point → orbit round-trips yaw (5° snap) and distance (log scale, ×1 snap)', () => {
    for (const [yaw, d] of [[45, 1], [-90, 2], [135, 0.5], [180, 4], [-30, 0.25]] as const) {
      const p = orbitPoint(yaw, d, g);
      const back = pointToOrbit(p.x, p.y, g);
      expect(back.yaw).toBe(yaw);
      expect(back.distance).toBeCloseTo(d, 1);
    }
    expect(radiusToDistance(distanceToRadius(1.03, g), g)).toBe(1);
    expect(pointToOrbit(144 + 61, 100 + 1, g, true).yaw).toBe(89);
  });
  it('elevation: pitch ↔ point', () => {
    const e = { cx: 96, cy: 48, r: 40 };
    for (const p of [-90, -30, 0, 45, 90]) {
      const pt = elevationPoint(p, e);
      expect(pointToPitch(pt.x, pt.y, e)).toBe(p);
    }
  });
  it('keyboard steps: arrows yaw/pitch (⇧ ×3), +/− distance ×1.25, others ignored', () => {
    const s = { yaw: 175, pitch: 88, distance: 1 };
    expect(keyStep('ArrowRight', false, s)).toEqual({ yaw: 180 }); // wraps at ±180
    expect(keyStep('ArrowRight', true, s)).toEqual({ yaw: -170 });
    expect(keyStep('ArrowLeft', false, s)).toEqual({ yaw: 170 });
    expect(keyStep('ArrowUp', false, s)).toEqual({ pitch: 90 });
    expect(keyStep('ArrowDown', true, s)).toEqual({ pitch: 73 });
    expect(keyStep('+', false, s)).toEqual({ distance: 1.25 });
    expect(keyStep('-', false, s)).toEqual({ distance: 0.8 });
    expect(keyStep('a', false, s)).toBeNull();
  });
});
