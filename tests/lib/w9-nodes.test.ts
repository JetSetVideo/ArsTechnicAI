/**
 * W9 lane `nodes` — the 12-node "Edit pictures" family (docs/w9-edit/BRIEF.md):
 * defs (3 new types + mode params), Retouch wording reuse, old params unchanged, runners with a
 * mocked fetch (no paid call), lineage, Light Room quick setup, Retouch → node mapping, family order.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { PIPELINE_NODE_DEFS, defaultParams, nodesForStage } from '@/lib/pipeline/catalog';
import { runnerFor, type RunContext, type UpstreamPicture } from '@/lib/pipeline/runners';
import '@/lib/pipeline/runners/index';
import { makeNb3Runner, type Nb3RunnerDeps } from '@/lib/pipeline/runners/nb3';
import { makeLightRoomRunner } from '@/lib/pipeline/runners/lightRoom';
import { callNb3 } from '@/lib/nb3/client';
import { planNb3Node, estimatePlanUsd, sizeTierOf } from '@/lib/nb3/nodeOps';
import {
  PICTURE_EDIT_FAMILY, MODE_PARAMS, colorGradePrompt, fieldPlaceholder, editInstruction, fieldVisible, legacyColorGradePrompt, modeOf, retouchToNode, REMOVE_BG_PROMPT,
} from '@/lib/nb3/editModes';
import { RETOUCH_OPS, RETOUCH_PRESERVE, buildRetouchInstruction, retouchOp } from '@/lib/pipeline/retouch';
import { buildQuickSetupPrompt, lightRoomUsesQuickSetup } from '@/lib/lightroom/prompt';
import { createLight } from '@/lib/lightroom/lights';
import { readShots } from '@/lib/camera/shots';
import { groupWheelOptions } from '@/lib/pipeline/wheelSlices';
import type { NodeVariant, PipelineNode } from '@/types/pipeline';

const PIC: UpstreamPicture = {
  src: 'data:image/png;base64,iVBORw0KGgo=', nodeId: 'src1', variantId: 'v-src', port: 'image', title: 'Import Image', width: 1600, height: 900,
};

function nodeOf(type: string, params: Record<string, unknown> = {}): PipelineNode {
  const def = PIPELINE_NODE_DEFS[type];
  return {
    id: 'n1', type, stage: def.stage, title: def.title, params: { ...defaultParams(def), ...params }, variants: [], status: 'idle', slot: 0,
  } as unknown as PipelineNode;
}

function ctxFor(node: PipelineNode, pictures: UpstreamPicture[] = [PIC], texts: Record<string, string> = {}) {
  const versions: (Omit<NodeVariant, 'id' | 'createdAt'> & { from?: unknown })[] = [];
  const ctx: RunContext = {
    node, apiKey: 'test-key', pictures, texts,
    addVersion: (v) => { versions.push(v); return { ...v, id: `v${versions.length}`, createdAt: 0 } as NodeVariant; },
    progress: () => {}, stopped: () => false,
  };
  return { ctx, versions };
}

function mockNb3() {
  const bodies: any[] = [];
  const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
    if (url !== '/api/nb3/run') throw new Error(`unexpected fetch ${url}`);
    bodies.push(JSON.parse(String(init.body)));
    return new Response(JSON.stringify({
      kind: 'edit', model: 'gemini-nano-banana-3', images: [{ url: `/generated/nb3-w9-${bodies.length}.png`, mime: 'image/png', width: 2048, height: 1152, bytes: 9 }],
      tokens: { input: 1, outputText: 0, outputImage: 1, thoughts: 0, searches: 0 }, cost: 0.1, estimated: false,
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
  vi.stubGlobal('fetch', fetchMock);
  return { bodies, fetchMock };
}
const deps = (over: Partial<Nb3RunnerDeps> = {}): Nb3RunnerDeps => ({
  call: (b) => callNb3(b), prepareMask: async () => ({ base: 'data:image/png;base64,QkFTRQ==', mask: 'data:image/png;base64,TUFTSw==' }),
  toDataUrl: async (s) => s, measure: async () => ({ w: 3000, h: 2000 }), ...over,
});
const FROM = [{ nodeId: 'src1', variantId: 'v-src', port: 'image' }];
const P = (type: string, params: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  planNb3Node(type, { ...defaultParams(PIPELINE_NODE_DEFS[type]), ...params }, { hasPicture: true, width: 1600, height: 900, ...extra });

afterEach(() => { vi.unstubAllGlobals(); });

describe('W9 family: catalog', () => {
  it('all 12 types exist, Visuals, NB3 engine, picture in → picture out', () => {
    expect(PICTURE_EDIT_FAMILY).toHaveLength(12);
    for (const t of PICTURE_EDIT_FAMILY) {
      const def = PIPELINE_NODE_DEFS[t];
      expect(def, t).toBeTruthy();
      expect(def.stage, t).toBe('visual');
      expect(def.execution, t).toBe('nb3');
      expect(def.outputs.map((o) => o.type), t).toEqual(['image']);
      expect(def.inputs.find((p) => p.id === 'image')?.type, t).toBe('image');
    }
  });
  it('the family sits together in brief order right after Resize (Add-node menu + wheel order)', () => {
    const visual = nodesForStage('visual').map((d) => d.type);
    const at = visual.indexOf('nb3-edit');
    // R19 P6: the hand Cut node (free, like Resize) sits between Resize and the 12 AI edit tools.
    expect(visual.slice(at - 2, at)).toEqual(['image-expand', 'cut']);
    expect(visual.slice(at, at + 12)).toEqual([...PICTURE_EDIT_FAMILY]);
    expect(PIPELINE_NODE_DEFS['image-edit']).toBeTruthy(); // AI Edit stays the free-prompt node, outside the family
    expect(PICTURE_EDIT_FAMILY).not.toContain('image-edit');
  });
  it('new types: edit-time-weather / edit-character / edit-restyle with Retouch field ids', () => {
    expect(PIPELINE_NODE_DEFS['edit-time-weather'].params.map((p) => p.id)).toEqual(['time', 'weather', 'size', 'thinking']);
    expect(PIPELINE_NODE_DEFS['edit-character'].params.map((p) => p.id)).toEqual(['who', 'change', 'to', 'keepPose', 'size', 'thinking']);
    expect(PIPELINE_NODE_DEFS['edit-restyle'].params.map((p) => p.id)).toEqual(['style', 'strength', 'size', 'thinking']);
    const tw = PIPELINE_NODE_DEFS['edit-time-weather'].params;
    expect(tw[0].options?.[0].value).toBe('keep');
    expect(tw[1].options?.[0].value).toBe('keep');
    expect(tw[1].default).toBe('keep');
    expect(PIPELINE_NODE_DEFS['edit-time-weather'].icon).toBe('cloud-sun');
    expect(PIPELINE_NODE_DEFS['edit-restyle'].icon).toBe('brush');
    expect(PIPELINE_NODE_DEFS['edit-character'].icon).toBe('user');
  });
  it('mode params: first value is the default (= pre-W9 behaviour)', () => {
    expect(Object.keys(MODE_PARAMS).sort()).toEqual(['nb3-cutout', 'nb3-depth', 'nb3-edit', 'upscale']);
    for (const [type, m] of Object.entries(MODE_PARAMS)) {
      const p = PIPELINE_NODE_DEFS[type].params.find((x) => x.id === m.param)!;
      expect(p.default, type).toBe(m.values[0].value);
      expect(p.options?.map((o) => o.value), type).toEqual(m.values.map((v) => v.value));
      expect(modeOf(type, {}), type).toBe(m.values[0].value);
      expect(modeOf(type, { [m.param]: 'nonsense' }), type).toBe(m.values[0].value);
    }
    expect(MODE_PARAMS['nb3-edit'].values.map((v) => v.value)).toEqual(['edit', 'fix', 'add', 'remove']);
    expect(MODE_PARAMS.upscale.values.map((v) => v.value)).toEqual(['upscale', 'enhance']);
    expect(MODE_PARAMS['nb3-cutout'].values.map((v) => v.value)).toEqual(['cutout', 'replace-bg', 'remove-bg']);
    expect(MODE_PARAMS['nb3-depth'].values.map((v) => v.value)).toEqual(['maps', 'refocus']);
  });
  it('color-grade gains direction + mood (default: none); light-room gains a quick setup of the 18 LIGHTING setups', () => {
    const cg = PIPELINE_NODE_DEFS['color-grade'].params;
    expect(cg.find((p) => p.id === 'direction')?.default).toBe('');
    expect(cg.find((p) => p.id === 'mood')?.default).toBe('');
    const setup = PIPELINE_NODE_DEFS['light-room'].params.find((p) => p.id === 'setup')!;
    expect(setup.default).toBe('');
    expect(setup.options!.length).toBe(19); // none + 18
  });
  it('every family type has a runner', () => {
    for (const t of PICTURE_EDIT_FAMILY) expect(runnerFor(t), t).toBeTypeOf('function');
  });
});

describe('W9 field visibility per mode', () => {
  it('nb3-edit: prompt only for edit; what for fix/add/remove; where for add; strength for fix', () => {
    expect(fieldVisible('nb3-edit', 'prompt', {})).toBe(true);
    expect(fieldVisible('nb3-edit', 'what', {})).toBe(false);
    expect(fieldVisible('nb3-edit', 'what', { action: 'remove' })).toBe(true);
    expect(fieldVisible('nb3-edit', 'where', { action: 'add' })).toBe(true);
    expect(fieldVisible('nb3-edit', 'where', { action: 'fix' })).toBe(false);
    expect(fieldVisible('nb3-edit', 'strength', { action: 'fix' })).toBe(true);
    expect(fieldVisible('nb3-edit', 'size', { action: 'fix' })).toBe(true);
    expect(fieldPlaceholder('nb3-edit', 'what', { action: 'remove' })).toBe(retouchOp('remove').fields[0].placeholder);
    expect(fieldPlaceholder('nb3-edit', 'what', { action: 'add' })).toBe(retouchOp('add').fields[0].placeholder);
    expect(fieldPlaceholder('upscale', 'strength', {}, 'x')).toBe('x');
  });
  it('upscale / cutout / depth', () => {
    expect(fieldVisible('upscale', 'target', {})).toBe(true);
    expect(fieldVisible('upscale', 'strength', {})).toBe(false);
    expect(fieldVisible('upscale', 'strength', { mode: 'enhance' })).toBe(true);
    expect(fieldVisible('nb3-cutout', 'bg', { mode: 'replace-bg' })).toBe(true);
    expect(fieldVisible('nb3-cutout', 'objects', { mode: 'remove-bg' })).toBe(false);
    expect(fieldVisible('nb3-depth', 'subject', { mode: 'refocus' })).toBe(true);
    expect(fieldVisible('nb3-depth', 'maps', { mode: 'refocus' })).toBe(false);
  });
});

describe('W9 prompts reuse Retouch wording', () => {
  const R = (id: string, v: Record<string, string | number>) => buildRetouchInstruction(retouchOp(id), v);
  it('nb3-edit fix / add / remove = Retouch cleanup / add / remove', () => {
    expect(editInstruction('nb3-edit', { action: 'fix', what: 'blurry hand', strength: 0.6 })).toMatchObject({ ok: true, prompt: R('cleanup', { what: 'blurry hand', strength: 0.6 }) });
    expect(editInstruction('nb3-edit', { action: 'add', what: 'a telescope', where: 'lower left' })).toMatchObject({ ok: true, prompt: R('add', { what: 'a telescope', where: 'lower left' }) });
    expect(editInstruction('nb3-edit', { action: 'remove', what: 'power lines' })).toMatchObject({ ok: true, prompt: R('remove', { what: 'power lines' }) });
    expect(editInstruction('nb3-edit', { action: 'remove', what: '  ' })).toEqual({ ok: false, error: 'Say what to remove.' });
    expect(editInstruction('nb3-edit', { action: 'edit', prompt: 'x' })).toBeNull();
  });
  it('enhance / replace bg / refocus / restyle', () => {
    expect(editInstruction('upscale', { mode: 'enhance', strength: 0.3 })).toMatchObject({ prompt: R('detail', { strength: 0.3 }) });
    expect(editInstruction('upscale', { target: '4K' })).toBeNull();
    expect(editInstruction('nb3-cutout', { mode: 'replace-bg', bg: 'a harbor' })).toMatchObject({ prompt: R('background', { bg: 'a harbor' }) });
    expect(editInstruction('nb3-cutout', { mode: 'remove-bg' })).toMatchObject({ prompt: REMOVE_BG_PROMPT, background: 'transparent' });
    expect(editInstruction('nb3-depth', { mode: 'refocus', subject: 'her eyes', dof: 'razor-thin', bokeh: 'swirly' }))
      .toMatchObject({ prompt: R('focus', { subject: 'her eyes', dof: 'razor-thin', bokeh: 'swirly' }) });
    expect(editInstruction('edit-restyle', { style: 'anime', strength: 0.5 })).toMatchObject({ prompt: R('style', { style: 'anime', strength: 0.5 }) });
  });
  it('time & weather: keep drops a half; both join with ONE preserve sentence; both keep = error', () => {
    expect(editInstruction('edit-time-weather', { time: 'dusk', weather: 'keep' })).toMatchObject({ prompt: R('time', { time: 'dusk' }) });
    expect(editInstruction('edit-time-weather', { time: 'keep', weather: 'fog' })).toMatchObject({ prompt: R('weather', { weather: 'fog' }) });
    const both = editInstruction('edit-time-weather', { time: 'night', weather: 'rain' });
    expect(both && both.ok && both.prompt.split(RETOUCH_PRESERVE).length - 1).toBe(1);
    expect(both && both.ok && both.prompt).toMatch(/^Change the time of day to night.*Change the weather to rain/);
    expect(editInstruction('edit-time-weather', { time: 'keep', weather: 'keep' })).toMatchObject({ ok: false });
  });
  it('character: appearance → Retouch character; expression only → Retouch expression; both → swap + new pose', () => {
    expect(editInstruction('edit-character', { who: 'the sailor', change: 'an old man', keepPose: 'yes' })).toMatchObject({ prompt: R('character', { who: 'the sailor', change: 'an old man', keepPose: 'yes' }) });
    expect(editInstruction('edit-character', { who: 'the sailor', to: 'a smile' })).toMatchObject({ prompt: R('expression', { who: 'the sailor', to: 'a smile' }) });
    const both = editInstruction('edit-character', { who: 'her', change: 'a knight', to: 'arms raised' });
    expect(both && both.ok && both.prompt).toContain('Replace her with a knight. Keep pose: no.');
    expect(both && both.ok && both.prompt).toContain('New expression / pose: arms raised.');
    expect(editInstruction('edit-character', { who: 'her' })).toMatchObject({ ok: false });
    expect(editInstruction('edit-character', { who: 'the main character' }, { wiredCharacter: 'Len Ancestor' })).toMatchObject({
      ok: true, prompt: expect.stringContaining('Replace the main character with Len Ancestor.'),
    });
  });
  it('color grade: old params give EXACTLY the old template prompt; direction/mood prepend Retouch color', () => {
    const def = PIPELINE_NODE_DEFS['color-grade'];
    const legacy = legacyColorGradePrompt({ look: 'bleach-bypass' });
    expect(legacy).toMatch(/^Color grade this image: bleach-bypass look\. Exposure 0/);
    expect(colorGradePrompt({ look: 'bleach-bypass' }, legacy)).toBe(legacy);
    expect(colorGradePrompt(defaultParams(def), legacy)).toBe(legacy);
    const withDir = colorGradePrompt({ direction: 'teal shadows', mood: 'tense' }, legacy);
    expect(withDir.startsWith('Adapt the color grading: teal shadows. Overall tense mood. Do not change any content, only color.')).toBe(true);
    expect(withDir.endsWith(legacy)).toBe(true);
    expect(colorGradePrompt({ direction: 'teal shadows' }, legacy)).not.toContain('Overall');
    expect(legacyColorGradePrompt({}, { palette: 'navy, rust' })).toContain('Match this palette: navy, rust.');
  });
  it('light room quick setup = Retouch Lighting wording; a light switched on wins', () => {
    const q = buildQuickSetupPrompt({ setup: 'rembrandt', notes: 'key from left.' });
    expect(q).toEqual({ ok: true, setup: 'rembrandt', prompt: R('lighting', { setup: 'rembrandt', notes: 'key from left' }) });
    expect(buildQuickSetupPrompt({ setup: 'neon' })).toMatchObject({ prompt: expect.stringMatching(/^Relight the scene with neon lighting\. Physically/) });
    expect(buildQuickSetupPrompt({ setup: '' }).ok).toBe(false);
    expect(lightRoomUsesQuickSetup([], 'neon')).toBe(true);
    expect(lightRoomUsesQuickSetup([], '')).toBe(false);
    expect(lightRoomUsesQuickSetup([createLight('key')], 'neon')).toBe(false);
    expect(lightRoomUsesQuickSetup([{ ...createLight('key'), on: false }], 'neon')).toBe(true);
  });
});

describe('W9 plans', () => {
  it('old params plan exactly as before (no mode stamp, same op kinds)', () => {
    const edit = P('nb3-edit', { prompt: 'red mug' });
    expect(edit).toMatchObject({ ok: true, calls: [{ label: 'Edit', op: { kind: 'edit', prompt: 'red mug' } }] });
    expect(edit.ok && edit.calls[0].mode).toBeUndefined();
    expect(edit.ok && edit.calls[0].op.aspectRatio).toBeUndefined();
    expect(P('upscale', { factor: '4', target: undefined, mode: undefined })).toMatchObject({ ok: true, calls: [{ op: { kind: 'upscale', size: '4K' } }] });
    expect(P('nb3-cutout', { objects: 'a\nb' })).toMatchObject({ ok: true, calls: [{ op: { kind: 'cutout', targets: ['a', 'b'] } }] });
    expect(P('nb3-depth', { maps: ['depth', 'normals'] })).toMatchObject({ ok: true, calls: [{ perceive: 'depth' }, { perceive: 'normals' }] });
  });
  it('mode runs are NB3 edits, keep the source shape, stamp the mode; masks still apply to Edit a part', () => {
    const fix = P('nb3-edit', { action: 'remove', what: 'the cable' }, { hasMask: true });
    expect(fix).toMatchObject({ ok: true, calls: [{ mode: 'remove', useMask: true, label: 'Remove (masked)', op: { kind: 'edit', size: '2K' } }] });
    const enhance = P('upscale', { mode: 'enhance' }, { width: 1000, height: 1000 });
    expect(enhance).toMatchObject({ ok: true, calls: [{ mode: 'enhance', op: { kind: 'edit', size: '1K', aspectRatio: '1:1' } }] });
    expect(sizeTierOf(3000, 2000)).toBe('4K');
    expect(P('nb3-cutout', { mode: 'remove-bg' })).toMatchObject({ ok: true, calls: [{ mode: 'remove-bg', op: { kind: 'edit', background: 'transparent', aspectRatio: '16:9' } }] });
    expect(P('nb3-depth', { mode: 'refocus', subject: '' })).toEqual({ ok: false, error: 'Say what to focus on.' });
    expect(P('edit-restyle', {}, { wiredPrompt: 'keep the logo' })).toMatchObject({ ok: true, calls: [{ op: { prompt: expect.stringMatching(/watercolor[\s\S]*\nkeep the logo$/) } }] });
    expect(estimatePlanUsd(P('edit-restyle', {}))).toBeGreaterThan(0);
  });
});

describe('W9 runners (mocked /api/nb3/run — no paid call)', () => {
  const run = async (type: string, params: Record<string, unknown>, pictures: UpstreamPicture[] = [PIC], texts: Record<string, string> = {}) => {
    const m = mockNb3();
    const { ctx, versions } = ctxFor(nodeOf(type, params), pictures, texts);
    await makeNb3Runner(type, deps())(ctx);
    return { ...m, versions };
  };

  it('nb3-edit fix → one edit POST with the Retouch prompt; version has lineage + meta.mode', async () => {
    const { bodies, versions } = await run('nb3-edit', { action: 'fix', what: 'banding in the sky', strength: 0.8 });
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toMatchObject({ apiKey: 'test-key', image: PIC.src, op: { kind: 'edit', prompt: expect.stringContaining('Retouch this image: fix banding in the sky. Subtle, professional cleanup at 0.8 strength.'), aspectRatio: '16:9' } });
    expect(versions[0]).toMatchObject({ label: 'Import Image · Fix flaws', from: FROM, meta: { mode: 'fix', nodeType: 'nb3-edit', nb3: 'edit' } });
  });
  it('nb3-edit add / remove', async () => {
    const add = await run('nb3-edit', { action: 'add', what: 'a lantern', where: 'on the table' });
    expect(add.bodies[0].op.prompt).toMatch(/^Add a lantern at on the table\. Integrate/);
    vi.unstubAllGlobals();
    const rm = await run('nb3-edit', { action: 'remove', what: 'the cable' });
    expect(rm.bodies[0].op.prompt).toMatch(/^Remove the cable completely/);
    expect(rm.versions[0].meta).toMatchObject({ mode: 'remove' });
  });
  it('upscale enhance measures an unsized picture and keeps its size tier', async () => {
    const { bodies, versions } = await run('upscale', { mode: 'enhance', strength: 0.4 }, [{ ...PIC, width: undefined, height: undefined }]);
    expect(bodies[0].op).toMatchObject({ kind: 'edit', size: '4K', aspectRatio: '3:2', prompt: expect.stringContaining('at 0.4 strength') });
    expect(versions[0].meta).toMatchObject({ mode: 'enhance' });
  });
  it('cutout replace-bg / remove-bg', async () => {
    const rep = await run('nb3-cutout', { mode: 'replace-bg', bg: 'a stormy harbor' });
    expect(rep.bodies[0].op.prompt).toMatch(/^Replace the background with a stormy harbor\./);
    vi.unstubAllGlobals();
    const rem = await run('nb3-cutout', { mode: 'remove-bg' });
    expect(rem.bodies[0].op).toMatchObject({ kind: 'edit', background: 'transparent' });
    expect(rem.versions[0].meta).toMatchObject({ mode: 'remove-bg' });
  });
  it('depth refocus', async () => {
    const { bodies, versions } = await run('nb3-depth', { mode: 'refocus', subject: 'the key', dof: 'shallow', bokeh: 'anamorphic' });
    expect(bodies[0].op).toMatchObject({ kind: 'edit', thinking: 'high', prompt: expect.stringContaining('make the key tack sharp with shallow depth of field and anamorphic bokeh') });
    expect(versions[0]).toMatchObject({ from: FROM, meta: { mode: 'refocus' } });
  });
  it('time & weather / character / restyle via the registered runner', async () => {
    for (const [type, params, re] of [
      ['edit-time-weather', { time: 'dusk', weather: 'snow' }, /^Change the time of day to dusk.*Change the weather to snow/],
      ['edit-character', { who: 'the man', to: 'laughing' }, /^Change the expression\/pose of the man to: laughing\./],
      ['edit-restyle', { style: 'oil-painting', strength: 0.6 }, /^Restyle this image as oil-painting at 0.6 intensity/],
    ] as const) {
      const m = mockNb3();
      const { ctx, versions } = ctxFor(nodeOf(type, params as Record<string, unknown>));
      await runnerFor(type)!(ctx);
      expect(m.bodies, type).toHaveLength(1);
      expect(m.bodies[0].op.prompt, type).toMatch(re);
      expect(versions[0], type).toMatchObject({ from: FROM, meta: { nodeType: type } });
      vi.unstubAllGlobals();
    }
  });
  it('color grade: an OLD node (look params only) sends exactly the old template prompt on NB3; palette joins lineage', async () => {
    const old = { look: 'golden', exposure: 0.5, contrast: 0.2 };
    const pal: UpstreamPicture = { ...PIC, nodeId: 'pal', variantId: 'v-pal', port: 'palette', title: 'Palette' };
    const m = mockNb3();
    const { ctx, versions } = ctxFor(nodeOf('color-grade', old), [PIC, pal], { palette: 'navy, rust' });
    await runnerFor('color-grade')!(ctx);
    expect(m.bodies[0].op).toMatchObject({ kind: 'edit', size: '2K', prompt: legacyColorGradePrompt(old, { palette: 'navy, rust' }) });
    expect(m.bodies[0].op.prompt).toContain('Color grade this image: golden look. Exposure 0.5');
    expect(versions[0].from).toEqual([...FROM, { nodeId: 'pal', variantId: 'v-pal', port: 'palette' }]);
  });
  it('errors before any fetch: missing what / no key / no picture', async () => {
    const m = mockNb3();
    await expect(makeNb3Runner('nb3-edit', deps())(ctxFor(nodeOf('nb3-edit', { action: 'add' })).ctx)).rejects.toThrow('Say what to add.');
    const noKey = ctxFor(nodeOf('edit-restyle')).ctx; noKey.apiKey = '';
    await expect(makeNb3Runner('edit-restyle', deps())(noKey)).rejects.toThrow(/API key/);
    await expect(makeNb3Runner('edit-time-weather', deps())(ctxFor(nodeOf('edit-time-weather'), []).ctx)).rejects.toThrow(/Wire a picture/);
    expect(m.fetchMock).not.toHaveBeenCalled();
  });
  it('light room: no light + quick setup → Retouch lighting edit per version; lights on → the rig run', async () => {
    const lrDeps = { callNb3, renderGuide: async () => ({ dataUrl: 'data:image/png;base64,R1VJREU=', srcWidth: 1600, srcHeight: 900 }), measure: async () => ({ w: 1600, h: 900 }) };
    let m = mockNb3();
    const quick = ctxFor(nodeOf('light-room', { setup: 'candlelight', notes: 'warm', variantCount: 2 }));
    await makeLightRoomRunner(lrDeps)(quick.ctx);
    expect(m.bodies).toHaveLength(2);
    expect(m.bodies[0]).toMatchObject({ image: PIC.src, op: { kind: 'edit', aspectRatio: '16:9', prompt: 'Relight the scene with candlelight lighting. warm. Physically plausible shadows and speculars. ' + RETOUCH_PRESERVE } });
    expect(m.bodies[0].refs).toBeUndefined();
    expect(quick.versions[0]).toMatchObject({ label: 'Relight · candlelight (1/2)', from: FROM, meta: { mode: 'quick-setup', setup: 'candlelight' } });
    vi.unstubAllGlobals();
    m = mockNb3();
    const rig = ctxFor(nodeOf('light-room', { setup: 'candlelight', lights: [createLight('key')] }));
    await makeLightRoomRunner(lrDeps)(rig.ctx);
    expect(m.bodies[0].op.prompt).toMatch(/^Relight this photograph\./);
    vi.unstubAllGlobals();
    m = mockNb3();
    await expect(makeLightRoomRunner(lrDeps)(ctxFor(nodeOf('light-room', {})).ctx)).rejects.toThrow('Add at least one light');
    expect(m.fetchMock).not.toHaveBeenCalled();
  });
});

describe('W9 Retouch → node mapping (the Edit tab\'s "Make a node")', () => {
  it('maps all 13 Retouch tools onto family nodes whose params plan a valid run', () => {
    const sample: Record<string, Record<string, unknown>> = {
      cleanup: { what: 'x' }, character: { change: 'y' }, add: { what: 'x' }, remove: { what: 'x' }, background: { bg: 'z' },
      expression: { to: 'smile' }, focus: { subject: 'eyes' },
    };
    const seen = new Set<string>();
    for (const op of RETOUCH_OPS) {
      const { type, params } = retouchToNode(op.id, sample[op.id] ?? {}, () => 'ang-1');
      seen.add(type);
      expect(PICTURE_EDIT_FAMILY as readonly string[], op.id).toContain(type);
      const full = { ...defaultParams(PIPELINE_NODE_DEFS[type]), ...params };
      if (type === 'light-room') expect(buildQuickSetupPrompt({ setup: String(full.setup) }).ok).toBe(true);
      else if (type === 'camera-angle') expect(readShots(full.angles)).toHaveLength(1);
      else expect(planNb3Node(type, full, { hasPicture: true, legacyPrompt: 'x' }).ok, op.id).toBe(true);
    }
    expect(seen.size).toBe(10);
  });
  it('camera: Retouch shot size + angle names are catalog ids the Camera Angle node keeps', () => {
    const { params } = retouchToNode('camera', { shot: 'close-up', angle: 'low' }, () => 'ang-1');
    expect(readShots(params.angles)[0]).toMatchObject({ id: 'ang-1', shot: 'close-up', pitch: -30 });
    for (const angle of retouchOp('camera').fields.find((f) => f.id === 'angle')!.options!) {
      expect(readShots(retouchToNode('camera', { angle: angle.value }).params.angles), angle.value).toHaveLength(1);
    }
  });
});

describe('W9 wheel', () => {
  it('the Visuals picture-wire slice folds the 12 into one Edit row', () => {
    const opt = (id: string) => ({ id, label: id, icon: 'x', color: '#fff' });
    const ids = nodesForStage('visual').map((d) => d.type).filter((t) => !['image-import', 'sketch-gen'].includes(t));
    const g = groupWheelOptions(ids.map(opt));
    const edit = g.find((o) => o.id === 'family:edit')!;
    expect(edit.label).toBe('Edit');
    expect(edit.children?.map((c) => c.id)).toEqual([...PICTURE_EDIT_FAMILY]);
    expect(g.some((o) => o.id === 'family:banana-3' || o.id === 'family:light-camera')).toBe(false);
  });
});
