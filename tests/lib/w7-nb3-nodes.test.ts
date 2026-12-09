/**
 * W7 D4 — Nano Banana 3 tools as node types (lane nb3nodes).
 * Catalog defs, params → op plan, legacy Upscale mapping, mask staleness, the runner with a
 * mocked fetch (no paid call), and the mask file store.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { PIPELINE_NODE_DEFS, defaultParams, portsCompatible } from '@/lib/pipeline/catalog';
import { runnerFor, type RunContext, type UpstreamPicture } from '@/lib/pipeline/runners';
import { makeNb3Runner, STALE_MASK_ERROR, type Nb3RunnerDeps } from '@/lib/pipeline/runners/nb3';
import {
  NB3_NODE_TYPES, estimatePlanUsd, hexColors, maskStatus, perceiveMaps, planNb3Node, upscaleTarget,
} from '@/lib/nb3/nodeOps';
import { callNb3 } from '@/lib/nb3/client';
import { saveMaskPng, MaskError } from '@/lib/nb3/maskStore';
import type { NodeVariant, PipelineNode } from '@/types/pipeline';

const NEW_TYPES = ['nb3-edit', 'nb3-layers', 'nb3-cutout', 'nb3-svg', 'nb3-depth'];

function nodeOf(type: string, params: Record<string, unknown> = {}): PipelineNode {
  const def = PIPELINE_NODE_DEFS[type];
  return {
    id: 'n1', type, stage: def.stage, title: def.title, params: { ...defaultParams(def), ...params },
    variants: [], status: 'idle', slot: 0,
  } as unknown as PipelineNode;
}

const PIC: UpstreamPicture = {
  src: 'data:image/png;base64,iVBORw0KGgo=', nodeId: 'src1', variantId: 'v-src', port: 'image', title: 'Import Image', width: 800, height: 600,
};

function ctxFor(node: PipelineNode, pictures: UpstreamPicture[] = [PIC], texts: Record<string, string> = {}) {
  const versions: (Omit<NodeVariant, 'id' | 'createdAt'> & { from?: unknown })[] = [];
  const ctx: RunContext = {
    node, apiKey: 'test-key', pictures, texts,
    addVersion: (v) => { versions.push(v); return { ...v, id: `v${versions.length}`, createdAt: 0 } as NodeVariant; },
    progress: () => {}, stopped: () => false,
  };
  return { ctx, versions };
}

const result = (n: number, kind = 'edit', extra: Record<string, unknown> = {}) => ({
  kind, model: 'gemini-nano-banana-3',
  images: Array.from({ length: n }, (_, i) => ({ url: `/generated/nb3-x-${kind}-${i}.png`, mime: 'image/png', width: 2048, height: 1536, bytes: 10 })),
  tokens: { input: 1, outputText: 0, outputImage: 1, thoughts: 0, searches: 0 }, cost: 0.1, estimated: false, ...extra,
});

describe('catalog: NB3 node types', () => {
  it('defines the five new types + the retargeted upscale, visual stage, image in → image out', () => {
    for (const t of [...NEW_TYPES, 'upscale']) {
      const def = PIPELINE_NODE_DEFS[t];
      expect(def, t).toBeTruthy();
      expect(def.stage).toBe('visual');
      expect(def.inputs.find((p) => p.id === 'image')?.type).toBe('image');
      expect(portsCompatible('image', 'image')).toBe(true);
      expect(def.outputs.map((o) => o.type)).toEqual(['image']);
      expect(def.subtitle.startsWith('Banana 3 ·')).toBe(true);
    }
    expect(PIPELINE_NODE_DEFS['image-edit']).toBeTruthy(); // AI Edit unchanged
    // W9: + mode (upscale | enhance, default upscale = W7 behaviour) and the enhance Boost.
    expect(PIPELINE_NODE_DEFS.upscale.params.map((p) => p.id)).toEqual(['mode', 'target', 'strength']);
  });
  it('registers a runner for every NB3 type', () => {
    for (const t of NB3_NODE_TYPES) expect(runnerFor(t), t).toBeTypeOf('function');
  });
  it('defaults of every type plan a valid op once a picture is wired (cutout needs objects, svg a prompt)', () => {
    for (const t of NB3_NODE_TYPES) {
      const plan = planNb3Node(t, defaultParams(PIPELINE_NODE_DEFS[t]), { hasPicture: true });
      if (t === 'nb3-cutout' || t === 'nb3-svg' || t === 'nb3-edit') expect(plan.ok, t).toBe(false);
      else expect(plan.ok, t).toBe(true);
    }
  });
});

describe('planNb3Node', () => {
  it('nb3-edit: prompt required; mask only when onlyMasked and a mask exists; masked → 2K', () => {
    expect(planNb3Node('nb3-edit', { prompt: '' }, { hasPicture: true })).toMatchObject({ ok: false, error: 'prompt is required' });
    const p = planNb3Node('nb3-edit', { prompt: 'red mug', size: '4K', onlyMasked: true, brandColors: '#FF6B00, #ff6b00 #123456' }, { hasPicture: true, hasMask: true });
    expect(p.ok && p.calls[0]).toMatchObject({ useMask: true, op: { kind: 'edit', size: '2K', prompt: 'red mug', brandColors: ['#ff6b00', '#123456'] } });
    const off = planNb3Node('nb3-edit', { prompt: 'x', onlyMasked: false, size: '4K' }, { hasPicture: true, hasMask: true });
    expect(off.ok && off.calls[0]).toMatchObject({ useMask: false, op: { size: '4K' } });
  });
  it('wired text reaches the prompt', () => {
    const p = planNb3Node('nb3-edit', { prompt: 'warmer' }, { hasPicture: true, wiredPrompt: 'golden hour' });
    expect(p.ok && p.calls[0].op.prompt).toBe('warmer\ngolden hour');
  });
  it('no picture wired → clear error (svg may run from text only)', () => {
    expect(planNb3Node('upscale', {}, { hasPicture: false })).toMatchObject({ ok: false, error: expect.stringMatching(/Wire a picture/) });
    const svg = planNb3Node('nb3-svg', { prompt: 'poster', usePicture: false }, { hasPicture: false });
    expect(svg.ok && svg.calls[0]).toMatchObject({ noImage: true, op: { kind: 'svg' } });
  });
  it('layers: count clamped 3–6, names trimmed to n−1', () => {
    const p = planNb3Node('nb3-layers', { layerCount: '3', names: 'gate\n\n cat \ntitle' }, { hasPicture: true });
    expect(p.ok && p.calls[0].op).toMatchObject({ kind: 'layers', layerCount: 3, targets: ['gate', 'cat'], thinking: 'high' });
    expect(p.ok && p.calls[0].outputs).toBe(3);
  });
  it('cutout: objects required, ≤ 8, one output each', () => {
    expect(planNb3Node('nb3-cutout', { objects: '  ' }, { hasPicture: true }).ok).toBe(false);
    const p = planNb3Node('nb3-cutout', { objects: 'a\nb', placement: 'centered' }, { hasPicture: true });
    expect(p.ok && p.calls[0]).toMatchObject({ outputs: 2, op: { targets: ['a', 'b'], placement: 'centered', thinking: 'high' } });
  });
  it('depth: one call per selected map, instances use "what to segment"', () => {
    const p = planNb3Node('nb3-depth', { maps: ['depth', 'instances'], prompt: 'glass opaque', segmentWhat: 'each car' }, { hasPicture: true });
    expect(p.ok && p.calls.map((c) => [c.op.perceive, c.op.prompt, c.label])).toEqual([['depth', 'glass opaque', 'Depth'], ['instances', 'each car', 'Segments']]);
    expect(perceiveMaps({ maps: [] })).toEqual(['depth']);
    expect(perceiveMaps({ maps: 'normals' })).toEqual(['normals']);
  });
  it('upscale: target, legacy factor maps (1.5/2 → 2K, 4 → 4K), no prompt / thinking', () => {
    expect(upscaleTarget({ target: '8K', factor: '4' })).toBe('8K');
    expect(upscaleTarget({ factor: '4', detailBoost: 0.5 })).toBe('4K');
    expect(upscaleTarget({ factor: '2' })).toBe('2K');
    expect(upscaleTarget({ factor: '1.5' })).toBe('2K');
    expect(upscaleTarget({})).toBe('2K');
    const p = planNb3Node('upscale', { factor: '4', detailBoost: 0.5, sharpen: 0.3 }, { hasPicture: true });
    expect(p.ok && p.calls[0].op).toEqual({ kind: 'upscale', size: '4K' });
  });
  it('estimate sums the calls and grows with outputs', () => {
    const one = estimatePlanUsd(planNb3Node('nb3-depth', { maps: ['depth'] }, { hasPicture: true }));
    const two = estimatePlanUsd(planNb3Node('nb3-depth', { maps: ['depth', 'normals'] }, { hasPicture: true }));
    expect(one).toBeGreaterThan(0);
    expect(two).toBeCloseTo(one * 2, 6);
    expect(estimatePlanUsd({ ok: false, error: 'x' })).toBe(0);
  });
  it('hexColors ignores junk', () => {
    expect(hexColors('red #12345 #abcdef')).toEqual(['#abcdef']);
  });
});

describe('maskStatus', () => {
  const params = { maskUrl: '/generated/nb3-mask-a.png', maskSize: '800x600', maskFor: 'v-src' };
  it('none / ok / stale (other version, other shape)', () => {
    expect(maskStatus({}, PIC)).toBe('none');
    expect(maskStatus(params, PIC)).toBe('ok');
    expect(maskStatus(params, { ...PIC, variantId: 'v-other' })).toBe('stale');
    expect(maskStatus({ maskUrl: 'x', maskSize: '800x600' }, { width: 600, height: 800 })).toBe('stale');
    expect(maskStatus({ maskUrl: 'x', maskSize: '800x600' }, { width: 1600, height: 1200 })).toBe('ok');
  });
});

describe('NB3 runner (mocked fetch — no paid call)', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  const realFetch = globalThis.fetch;
  const deps = (over: Partial<Nb3RunnerDeps> = {}): Nb3RunnerDeps => ({
    call: (b) => callNb3(b), prepareMask: async () => ({ base: 'data:image/png;base64,QkFTRQ==', mask: 'data:image/png;base64,TUFTSw==' }),
    toDataUrl: async (s) => s, ...over,
  });
  const bodies = () => fetchMock.mock.calls.map((c) => JSON.parse(String((c[1] as RequestInit).body)));
  const reply = (r: unknown) => ({ ok: true, status: 200, json: async () => r });

  beforeEach(() => { fetchMock = vi.fn(); globalThis.fetch = fetchMock as unknown as typeof fetch; });
  afterEach(() => { globalThis.fetch = realFetch; });

  it('upscale (legacy factor 4) → one POST /api/nb3/run at 4K, one version with lineage', async () => {
    fetchMock.mockResolvedValueOnce(reply(result(1, 'upscale')));
    const { ctx, versions } = ctxFor(nodeOf('upscale', { factor: '4', target: undefined }));
    await makeNb3Runner('upscale', deps())(ctx);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/nb3/run');
    expect(bodies()[0]).toMatchObject({ apiKey: 'test-key', op: { kind: 'upscale', size: '4K' }, image: PIC.src });
    expect(bodies()[0].mask).toBeUndefined();
    expect(versions).toHaveLength(1);
    expect(versions[0]).toMatchObject({ image: '/generated/nb3-x-upscale-0.png', label: 'Import Image · Upscale 4K', from: [{ nodeId: 'src1', variantId: 'v-src', port: 'image' }] });
    expect(versions[0].meta).toMatchObject({ nb3: 'upscale', nodeType: 'upscale', target: '4K', width: 2048 });
  });

  it('nb3-layers → ONE version: layer 0 = picture, the rest = full-canvas image layers', async () => {
    fetchMock.mockResolvedValueOnce(reply(result(4, 'layers')));
    const { ctx, versions } = ctxFor(nodeOf('nb3-layers', { names: 'gate\ncat' }));
    await makeNb3Runner('nb3-layers', deps())(ctx);
    expect(versions).toHaveLength(1);
    expect(versions[0].image).toBe('/generated/nb3-x-layers-0.png');
    expect(versions[0].layers?.map((l) => [l.name, l.kind, l.w, l.h])).toEqual([['gate', 'image', 1, 1], ['cat', 'image', 1, 1], ['Layer 3', 'image', 1, 1]]);
    expect(versions[0].from).toEqual([{ nodeId: 'src1', variantId: 'v-src', port: 'image' }]);
  });

  it('nb3-cutout → one version per object, named', async () => {
    fetchMock.mockResolvedValueOnce(reply(result(2, 'cutout')));
    const { ctx, versions } = ctxFor(nodeOf('nb3-cutout', { objects: 'the cat\nthe lamp' }));
    await makeNb3Runner('nb3-cutout', deps())(ctx);
    // added oldest first → the first object ends on top (addVariant prepends)
    expect(versions.map((v) => v.label)).toEqual(['Import Image · the lamp', 'Import Image · the cat']);
    expect(versions.every((v) => (v.from as unknown[]).length === 1)).toBe(true);
  });

  it('nb3-depth with depth + normals → 2 POSTs, 2 versions tagged by map', async () => {
    fetchMock.mockResolvedValueOnce(reply(result(1, 'perceive'))).mockResolvedValueOnce(reply(result(1, 'perceive')));
    const { ctx, versions } = ctxFor(nodeOf('nb3-depth', { maps: ['depth', 'normals'] }));
    await makeNb3Runner('nb3-depth', deps())(ctx);
    expect(bodies().map((b) => b.op.perceive)).toEqual(['depth', 'normals']);
    expect(versions.map((v) => v.meta?.perceive)).toEqual(['depth', 'normals']);
  });

  it('Stop between calls ends the run after the current call', async () => {
    fetchMock.mockResolvedValue(reply(result(1, 'perceive')));
    const { ctx, versions } = ctxFor(nodeOf('nb3-depth', { maps: ['depth', 'normals', 'instances'] }));
    ctx.stopped = () => true;
    await makeNb3Runner('nb3-depth', deps())(ctx);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(versions).toHaveLength(1);
  });

  it('nb3-edit with a painted mask sends base + mask; without onlyMasked sends the picture only', async () => {
    fetchMock.mockResolvedValue(reply(result(1, 'edit')));
    const prepareMask = vi.fn(async () => ({ base: 'data:image/png;base64,QkFTRQ==', mask: 'data:image/png;base64,TUFTSw==' }));
    const masked = nodeOf('nb3-edit', { prompt: 'red mug', maskUrl: '/generated/nb3-mask-a.png', maskSize: '800x600', maskFor: 'v-src' });
    const a = ctxFor(masked);
    await makeNb3Runner('nb3-edit', deps({ prepareMask }))(a.ctx);
    expect(prepareMask).toHaveBeenCalledWith(PIC.src, '/generated/nb3-mask-a.png');
    expect(bodies()[0]).toMatchObject({ image: 'data:image/png;base64,QkFTRQ==', mask: 'data:image/png;base64,TUFTSw==', op: { kind: 'edit', size: '2K' } });
    expect(a.versions[0].label).toBe('Import Image · Masked edit');

    const b = ctxFor(nodeOf('nb3-edit', { ...masked.params, onlyMasked: false }));
    await makeNb3Runner('nb3-edit', deps({ prepareMask }))(b.ctx);
    expect(bodies()[1].mask).toBeUndefined();
    expect(bodies()[1].image).toBe(PIC.src);
    expect(prepareMask).toHaveBeenCalledTimes(1);
  });

  it('nb3-edit: a stale painted mask blocks the run with no fetch; a wired mask wins', async () => {
    const stale = nodeOf('nb3-edit', { prompt: 'x', maskUrl: '/generated/m.png', maskSize: '800x600', maskFor: 'v-old' });
    await expect(makeNb3Runner('nb3-edit', deps())(ctxFor(stale).ctx)).rejects.toThrow(STALE_MASK_ERROR);
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockResolvedValueOnce(reply(result(1, 'edit')));
    const prepareMask = vi.fn(async () => ({ base: 'data:image/png;base64,QQ==', mask: 'data:image/png;base64,TQ==' }));
    const wired: UpstreamPicture = { ...PIC, nodeId: 'mask1', variantId: 'vm', port: 'mask', title: 'Mask', src: 'data:image/png;base64,TUFTSw==' };
    const { ctx, versions } = ctxFor(stale, [PIC, wired]);
    await makeNb3Runner('nb3-edit', deps({ prepareMask }))(ctx);
    expect(prepareMask).toHaveBeenCalledWith(PIC.src, wired.src);
    expect(versions[0].from).toEqual([{ nodeId: 'src1', variantId: 'v-src', port: 'image' }, { nodeId: 'mask1', variantId: 'vm', port: 'mask' }]);
  });

  it('empty mask / no picture / no key / bad params → error before any fetch', async () => {
    const m = nodeOf('nb3-edit', { prompt: 'x', maskUrl: '/generated/m.png' });
    await expect(makeNb3Runner('nb3-edit', deps({ prepareMask: async () => null }))(ctxFor(m).ctx)).rejects.toThrow(/mask is empty/);
    await expect(makeNb3Runner('upscale', deps())(ctxFor(nodeOf('upscale'), []).ctx)).rejects.toThrow(/Wire a picture/);
    const noKey = ctxFor(nodeOf('upscale'));
    noKey.ctx.apiKey = '';
    await expect(makeNb3Runner('upscale', deps())(noKey.ctx)).rejects.toThrow(/API key/);
    await expect(makeNb3Runner('nb3-cutout', deps())(ctxFor(nodeOf('nb3-cutout')).ctx)).rejects.toThrow(/at least one object/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('route errors surface as the node error', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 429, json: async () => ({ error: 'gemini-nano-banana-3: quota' }) });
    await expect(makeNb3Runner('upscale', deps())(ctxFor(nodeOf('upscale')).ctx)).rejects.toThrow(/quota/);
  });

  it('nb3-svg from text only sends no image; svg-only reply becomes a version with meta.svg', async () => {
    fetchMock.mockResolvedValueOnce(reply(result(0, 'svg', { svgUrl: '/generated/nb3-x-svg-0.svg' })));
    const { ctx, versions } = ctxFor(nodeOf('nb3-svg', { usePicture: false }), [], { prompt: 'poster ARS' });
    await makeNb3Runner('nb3-svg', deps())(ctx);
    expect(bodies()[0].image).toBeUndefined();
    expect(bodies()[0].op).toMatchObject({ kind: 'svg', prompt: 'poster ARS' });
    expect(versions[0]).toMatchObject({ image: '/generated/nb3-x-svg-0.svg', meta: { svg: '/generated/nb3-x-svg-0.svg' }, from: [] });
  });
});

describe('mask store (POST /api/nb3/mask core)', () => {
  let dir: string;
  beforeEach(() => { dir = mkdtempSync(path.join(tmpdir(), 'nb3-mask-')); });
  afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

  it('binarises, saves content-addressed, rejects empty / non-PNG', async () => {
    // 4×2 RGBA: left half opaque light grey (on), right half transparent (off)
    const raw = Buffer.alloc(4 * 2 * 4);
    for (let y = 0; y < 2; y += 1) for (let x = 0; x < 2; x += 1) raw.set([200, 200, 200, 255], (y * 4 + x) * 4);
    const png = await sharp(raw, { raw: { width: 4, height: 2, channels: 4 } }).png().toBuffer();
    const url = `data:image/png;base64,${png.toString('base64')}`;
    const saved = await saveMaskPng(url, dir);
    expect(saved).toMatchObject({ width: 4, height: 2, white: 4 });
    expect(saved.url).toMatch(/^\/generated\/nb3-mask-[0-9a-f]{16}\.png$/);
    const again = await saveMaskPng(url, dir);
    expect(again.url).toBe(saved.url);
    expect(readdirSync(dir)).toHaveLength(1);
    const { data } = await sharp(path.join(dir, readdirSync(dir)[0])).raw().toBuffer({ resolveWithObject: true });
    expect(new Set(data)).toEqual(new Set([0, 255]));

    const black = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#000' } }).png().toBuffer();
    await expect(saveMaskPng(`data:image/png;base64,${black.toString('base64')}`, dir)).rejects.toBeInstanceOf(MaskError);
    await expect(saveMaskPng('data:image/jpeg;base64,AAAA', dir)).rejects.toThrow(/PNG/);
    await expect(saveMaskPng(42, dir)).rejects.toThrow(/PNG/);
  });
});
