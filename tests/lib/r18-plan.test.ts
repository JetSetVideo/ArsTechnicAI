// R18 lane PLAN — N2 (four explicit modes, free local Fit/Zoom/Scale), N3 params/keys side (NB3 default for new
// cards, no temperature/seed sent, old run keys unchanged), N8 (14 model ratios). No network: sharp on real files,
// a model stand-in that fails the test if it is ever called.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import {
  focusFromRect, modePatch, nb3MaskPlan, ratiosForModel, resizeIsFree, resizeMode, resizeModel, resizePlan, RESIZE_UNSENT_PARAMS,
} from '@/lib/expand/plan';
import { modelFrame } from '@/lib/expand/geometry';
import { DEFAULT_EXPAND_MODEL } from '@/lib/expand/prompt';
import { expandParamsFrom, noteFolderCount } from '@/lib/expand/client';
import { runExpand, type ExpandResult } from '@/lib/expand/server';
import type { ModelCaller } from '@/lib/expand/gemini';
import { runResize } from '@/lib/pipeline/runners/resize';
import type { RunContext } from '@/lib/pipeline/runners';
import { PIPELINE_NODE_DEFS, defaultParams } from '@/lib/pipeline/catalog';
import { isSaveOnlyParam, isUpToDate, nodeFingerprint, quoteRun, RUN_KEY_META } from '@/lib/pipeline/runQuote';
import { hashKey } from '@/lib/pipeline/runners/generate';
import type { PipelineNode } from '@/types/pipeline';

let dir = '';
let quads = '';
let modelCalls = 0;
const noModel: ModelCaller = async () => { modelCalls += 1; throw new Error('model must not be called'); };
const EVIDENCE = path.join(os.homedir(), '.hermes/cache/scratch/r18/plan');

// 400×300: top-left red, top-right green, bottom-left blue, bottom-right white.
async function makeQuads(file: string) {
  const q = (r: number, g: number, b: number) => sharp({ create: { width: 200, height: 150, channels: 3, background: { r, g, b } } }).png().toBuffer();
  await sharp({ create: { width: 400, height: 300, channels: 3, background: { r: 0, g: 0, b: 0 } } })
    .composite([
      { input: await q(255, 0, 0), left: 0, top: 0 }, { input: await q(0, 255, 0), left: 200, top: 0 },
      { input: await q(0, 0, 255), left: 0, top: 150 }, { input: await q(255, 255, 255), left: 200, top: 150 },
    ]).png().toFile(file);
}
async function px(file: string, fx: number, fy: number): Promise<number[]> {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const x = Math.min(info.width - 1, Math.round(fx * info.width));
  const y = Math.min(info.height - 1, Math.round(fy * info.height));
  const i = (y * info.width + x) * info.channels;
  return [data[i], data[i + 1], data[i + 2]];
}
const near = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) <= 12);
const RED = [255, 0, 0]; const GREEN = [0, 255, 0]; const BLUE = [0, 0, 255]; const WHITE = [255, 255, 255];

beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.homedir(), '.ars-r18-plan-test-'));
  quads = path.join(dir, 'quads.png');
  await makeQuads(quads);
  await fs.mkdir(EVIDENCE, { recursive: true });
});
afterAll(async () => { if (dir) await fs.rm(dir, { recursive: true, force: true }); });

async function free(params: Record<string, unknown>, tag: string): Promise<ExpandResult> {
  const before = modelCalls;
  const r = await runExpand({ ...expandParamsFrom(params), source: { path: quads }, saveTo: 'same', format: 'png', nameTemplate: `{name}_${tag}` } as never,
    { callModel: noModel, apiKey: '' }) as ExpandResult;
  expect(modelCalls - before).toBe(0);
  expect(r.generated).toBe(false);
  await fs.copyFile(r.outputPath, path.join(EVIDENCE, path.basename(r.outputPath)));
  return r;
}

// ── The user's real card shape (R17 walk): Extend · Pro · 2K 16:9 · original shrunk to 90 % · saved to a folder ──
const USER_CARD: Record<string, unknown> = {
  ratio: '16:9', customRatioW: 3, customRatioH: 4, fit: 'extend', anchor: 'free', extendTop: 0, extendRight: 0, extendBottom: 0, extendLeft: 0,
  fitColour: '#000000', placement: { x: 0.5, y: 0.5, scale: 0.9 }, outputSize: '2K', exactWidth: 2048, exactHeight: 2048, originalPixels: 'auto',
  fillMode: 'subject', framing: 'auto', lighting: 'match', artStyle: 'match', model: 'gemini-3-pro-image', temperature: 1, seed: -1,
  variantCount: 1, feather: 24, saveTo: 'folder', folder: '~/Library/CloudStorage/OneDrive-Personal/Pictures/Resized', subfolder: 'resized',
  nameTemplate: '{name}_{node}_v{v}_{w}x{h}', format: 'same', quality: 92, sources: '', recursive: false,
};
const OLD_FIXTURES: Record<string, Record<string, unknown>> = {
  user: USER_CARD,
  defaultsW7: { ...USER_CARD, anchor: 'auto', placement: { x: 0.5, y: 0.5, scale: 1 }, saveTo: 'library', folder: undefined },
  crop: { ...USER_CARD, fit: 'crop', anchor: 'c' },
  letterbox: { ...USER_CARD, fit: 'fit', fitColour: '#112233' },
  creative: { ...USER_CARD, temperature: 1.6, seed: 1234 },
  legacy: { size: 'ratio-16-9', placement: { x: 0.5, y: 0.5, scale: 1 }, model: 'gemini-3-pro-image', resolution: 'auto', keepOriginal: true, temperature: 1 },
  noModel: { ...USER_CARD, model: undefined },
};

function card(id: string, params: Record<string, unknown>): PipelineNode {
  return {
    id, type: 'image-expand', title: 'Resize', stage: 'visual', params, status: 'done',
    variants: [{ id: `${id}-v1`, label: 'x', createdAt: 1, meta: {} }], activeVariantId: `${id}-v1`, position: { x: 0, y: 0 },
  } as unknown as PipelineNode;
}

// HEAD 1daddb6's fingerprint, written out: type + params minus the Save section of the HEAD def + wires.
const HEAD_SAVE_IDS = ['saveTo', 'subfolder', 'folder', 'nameTemplate', 'format', 'quality'];
function headFingerprint(n: PipelineNode): string {
  const params = Object.keys(n.params).sort().filter((k) => k !== 'confirmAbove' && !k.startsWith('__') && !HEAD_SAVE_IDS.includes(k)).map((k) => [k, n.params[k]]);
  return hashKey(JSON.stringify([n.type, params, []]));
}

describe('existing Resize cards keep their run keys (N3) — 0 calls', () => {
  it('the Save section of the def is unchanged, so temperature/seed/fit/model stay in the key exactly as at HEAD', () => {
    const def = PIPELINE_NODE_DEFS['image-expand'];
    expect(def.params.filter((p) => p.section === 'Save').map((p) => p.id).sort()).toEqual([...HEAD_SAVE_IDS].sort());
    const n = card('a', USER_CARD);
    for (const k of ['temperature', 'seed', 'fit', 'model', 'placement', 'zoom']) expect(isSaveOnlyParam(n, k)).toBe(false);
  });

  it.each(Object.keys(OLD_FIXTURES))('%s: the stamp it carries from HEAD still matches — up to date, the quote runs nothing', (name) => {
    const n = card(name, OLD_FIXTURES[name]);
    // The key an existing card carries = HEAD's formula. Whatever the fingerprint becomes, that stamp must still match.
    n.variants[0].meta = { [RUN_KEY_META]: headFingerprint(n) };
    expect(typeof nodeFingerprint(n, [n], [])).toBe('string');
    expect(isUpToDate(n, [n], [])).toBe(true);
    const q = quoteRun([n], []);
    expect(q.runs).toBe(0);
    expect(q.usd).toBe(0);
  });

  it('old cards keep their mode and model; nothing is rewritten', () => {
    expect(resizeMode(USER_CARD)).toBe('extend');
    expect(resizeModel(USER_CARD)).toBe('gemini-3-pro-image');
    expect(resizeModel(OLD_FIXTURES.noModel)).toBe('gemini-3-pro-image'); // ran on Pro before R18, stays Pro
    expect(resizeMode(OLD_FIXTURES.crop)).toBe('fit');
    expect(resizeMode(OLD_FIXTURES.letterbox)).toBe('fit');
    expect(resizeMode(OLD_FIXTURES.legacy)).toBe('extend');
    const plan = resizePlan({ w: 1200, h: 1600 }, USER_CARD);
    expect(plan.canvas).toEqual({ w: 2048, h: 1152 });
    expect(plan.isFree).toBe(false);
    expect(plan.model).toBe('gemini-3-pro-image');
    expect(plan.modelRatio).toBe('16:9');
    expect(plan.facts).toMatch(/2048 × 1152 px \(2K, 16:9\) · your picture 1200 × 1600 → shrunk to 65 %|enlarged|shrunk/);
  });
});

describe('N3 params: nothing unsent travels; NB3 is the default for new cards', () => {
  it('temperature and seed never reach the request, even when stored', async () => {
    const p = expandParamsFrom(OLD_FIXTURES.creative) as unknown as Record<string, unknown>;
    for (const k of RESIZE_UNSENT_PARAMS) expect(k in p && p[k] !== undefined).toBe(false);
    const bodies: Record<string, unknown>[] = [];
    const n = card('r', OLD_FIXTURES.creative);
    n.params.sources = quads;
    // R18 FIX O1: a paid Source run needs the folder counted first (the quote prices it); 1 picture here.
    noteFolderCount([quads], { recursive: false, nameTemplate: n.params.nameTemplate }, 1);
    const ctx = { node: n, texts: {}, pictures: [], apiKey: 'k', stopped: () => false, progress: () => {}, addVersion: () => {}, warn: () => {} } as unknown as RunContext;
    await runResize(ctx, {
      run: async (b) => { bodies.push(b as unknown as Record<string, unknown>); return { fileName: 'f.png', outputPath: '/x/f.png', folder: '/x', canvas: { w: 1, h: 1 }, rect: { x: 0, y: 0, w: 1, h: 1 }, source: { name: 'q', width: 1, height: 1 }, frame: { ratio: '1:1', width: 1, height: 1 }, imageSize: '1K', generated: true, thumb: '', bytes: 1, ms: 1 }; },
      list: async () => ({ files: [{ path: quads, name: 'quads.png', folder: dir, width: 400, height: 300, bytes: 1 }], skippedOutputs: 0, errors: [], truncated: false }),
    });
    expect(bodies).toHaveLength(1);
    expect(bodies[0].temperature).toBeUndefined();
    expect(bodies[0].seed).toBeUndefined();
    expect(bodies[0].model).toBe('gemini-3-pro-image');
  });

  it('a new card: Fit (free), NB3 stored for Extend, no Creativity/Seed params', () => {
    const def = PIPELINE_NODE_DEFS['image-expand'];
    const d = defaultParams(def);
    expect(d.fit).toBe('crop');
    expect(resizeMode(d)).toBe('fit');
    expect(resizeIsFree(d)).toBe(true);
    expect(d.model).toBe('gemini-nano-banana-3');
    expect(DEFAULT_EXPAND_MODEL).toBe('gemini-nano-banana-3');
    expect('temperature' in d || 'seed' in d).toBe(false);
    expect(def.params.some((p) => p.id === 'temperature' || p.id === 'seed')).toBe(false);
    // Switching the new card to Extend makes it paid on NB3; the free card sends no model at all.
    expect(expandParamsFrom(d).model).toBeUndefined();
    const ext = { ...d, ...modePatch(d, 'extend') };
    expect(resizeModel(ext)).toBe('gemini-nano-banana-3');
    expect(expandParamsFrom(ext).model).toBe('gemini-nano-banana-3');
  });

  it('modePatch is the only mode write; Fit keeps cut/bands; dragging params never change the mode', () => {
    expect(modePatch({ fit: 'fit' }, 'fit')).toEqual({ fit: 'fit' });
    expect(modePatch({ fit: 'zoom' }, 'fit')).toEqual({ fit: 'crop' });
    expect(modePatch({ fit: 'crop', outputSize: '2K' }, 'zoom')).toEqual({ fit: 'zoom' });
    expect(modePatch({ size: 'ratio-16-9' }, 'scale')).toEqual({ fit: 'scale', outputSize: '2K' });
    const p = { ...defaultParams(PIPELINE_NODE_DEFS['image-expand']), fit: 'zoom' };
    expect(resizeMode({ ...p, ...focusFromRect({ w: 400, h: 300 }, p, { x: 0, y: 0, w: 50, h: 50 }), placement: { x: 0.1, y: 0.9, scale: 3 } })).toBe('zoom');
  });
});

describe('N2 free modes: real sharp files, 0 model calls, correct pixels', () => {
  const base = { outputSize: '1K', anchor: 'auto', saveTo: 'same', format: 'png' };

  it('Fit (cut) 1:1 keeps the centre: four quadrants, nothing invented', async () => {
    const r = await free({ ...base, fit: 'crop', ratio: '1:1' }, 'fit-cut');
    expect(r.canvas).toEqual({ w: 1024, h: 1024 });
    expect(near(await px(r.outputPath, 0.1, 0.1), RED)).toBe(true);
    expect(near(await px(r.outputPath, 0.9, 0.1), GREEN)).toBe(true);
    expect(near(await px(r.outputPath, 0.1, 0.9), BLUE)).toBe(true);
    expect(near(await px(r.outputPath, 0.9, 0.9), WHITE)).toBe(true);
    const meta = await sharp(r.outputPath).metadata();
    expect([meta.width, meta.height]).toEqual([1024, 1024]);
  });

  it('Fit (bands) 16:9 keeps it all with coloured bands', async () => {
    const r = await free({ ...base, fit: 'fit', ratio: '16:9', fitColour: '#112233' }, 'fit-bands');
    expect(r.canvas).toEqual({ w: 1024, h: 576 });
    expect(near(await px(r.outputPath, 0.02, 0.5), [0x11, 0x22, 0x33])).toBe(true);
    expect(near(await px(r.outputPath, 0.3, 0.2), RED)).toBe(true);
    expect(near(await px(r.outputPath, 0.7, 0.8), WHITE)).toBe(true);
  });

  it('Zoom honours a dragged focus area: the top-left quarter becomes the whole picture', async () => {
    const params = { ...base, fit: 'zoom', ratio: '4:3' };
    const focus = focusFromRect({ w: 400, h: 300 }, params, { x: 0, y: 0, w: 200, h: 150 });
    expect(focus).toEqual({ focusX: 0.25, focusY: 0.25, zoom: 2 });
    const plan = resizePlan({ w: 400, h: 300 }, { ...params, ...focus });
    expect(plan.isFree).toBe(true);
    expect(plan.focus).toEqual({ x: 0, y: 0, w: 200, h: 150 });
    const r = await free({ ...params, ...focus }, 'zoom-tl');
    expect(r.canvas).toEqual({ w: 1024, h: 768 });
    for (const [fx, fy] of [[0.02, 0.02], [0.98, 0.02], [0.02, 0.98], [0.98, 0.98], [0.5, 0.5]]) {
      expect(near(await px(r.outputPath, fx, fy), RED)).toBe(true);
    }
    // Same zoom, focus dragged to the bottom-right quarter → all white.
    const br = await free({ ...params, ...focusFromRect({ w: 400, h: 300 }, params, { x: 200, y: 150, w: 200, h: 150 }) }, 'zoom-br');
    expect(near(await px(br.outputPath, 0.5, 0.5), WHITE)).toBe(true);
    expect(near(await px(br.outputPath, 0.02, 0.02), WHITE)).toBe(true);
  });

  it('Zoom clamps a focus near the edge (never an empty band)', () => {
    const plan = resizePlan({ w: 400, h: 300 }, { ...base, fit: 'zoom', ratio: '4:3', zoom: 2, focusX: 0, focusY: 1 });
    expect(plan.focus).toEqual({ x: 0, y: 150, w: 200, h: 150 });
    expect(plan.layout.coverage.covered).toBe(true);
  });

  it('Scale changes size only (50 % of source; 2K keeps 4:3 whatever the shape says)', async () => {
    const half = await free({ ...base, fit: 'scale', outputSize: 'source', scalePct: 50, ratio: '16:9' }, 'scale-50');
    expect(half.canvas).toEqual({ w: 200, h: 150 });
    expect(near(await px(half.outputPath, 0.25, 0.25), RED)).toBe(true);
    expect(near(await px(half.outputPath, 0.75, 0.75), WHITE)).toBe(true);
    const k2 = resizePlan({ w: 400, h: 300 }, { ...base, fit: 'scale', outputSize: '2K', ratio: '16:9' });
    expect(k2.canvas).toEqual({ w: 2048, h: 1536 });
    expect(k2.frameNorm).toEqual({ x: 0, y: 0, w: 1, h: 1 });
    expect(k2.facts).toMatch(/enlarged 5\.1× — soft · free — no model$/);
  });

  it('the runner on a free card makes one file per picture and the server calls no model', async () => {
    const before = modelCalls;
    const n = card('f', { ...base, fit: 'zoom', ratio: '1:1', zoom: 2, focusX: 0.75, focusY: 0.25, variantCount: 3, sources: quads, nameTemplate: '{name}_runner_{n}' });
    const made: unknown[] = [];
    const ctx = { node: n, texts: {}, pictures: [], apiKey: '', stopped: () => false, progress: () => {}, addVersion: (v: unknown) => made.push(v), warn: () => {} } as unknown as RunContext;
    await runResize(ctx, {
      run: async (b) => {
        const r = await runExpand(b as never, { callModel: noModel, apiKey: '' }) as ExpandResult;
        await fs.copyFile(r.outputPath, path.join(EVIDENCE, path.basename(r.outputPath)));
        return { ...r, fileName: path.basename(r.outputPath), thumb: '', bytes: 1, ms: 1, imageSize: '1K', frame: { ratio: '1:1', width: 1, height: 1 } } as never;
      },
      list: async () => ({ files: [{ path: quads, name: 'quads.png', folder: dir, width: 400, height: 300, bytes: 1 }], skippedOutputs: 0, errors: [], truncated: false }),
    });
    expect(made).toHaveLength(1);
    expect(modelCalls - before).toBe(0);
  });
});

describe('plan API for PRICE / FACE / PANEL', () => {
  it('frame on the picture: Extend frame contains it, Fit frame is inside it', () => {
    const ext = resizePlan({ w: 400, h: 300 }, { outputSize: '2K', ratio: '16:9', fit: 'extend', anchor: 'c', model: 'gemini-nano-banana-3' });
    expect(ext.mode).toBe('extend');
    expect(ext.isFree).toBe(false);
    expect(ext.model).toBe('gemini-nano-banana-3');
    expect(ext.frameNorm.x).toBeLessThan(0);
    expect(ext.frameNorm.w).toBeGreaterThan(1);
    expect(ext.focus).toBeNull();
    const fit = resizePlan({ w: 400, h: 300 }, { outputSize: '2K', ratio: '1:1', fit: 'crop', anchor: 'c' });
    // ±0.1 source px: the output rect is whole output pixels.
    for (const r of [fit.frame, fit.focus!]) {
      expect(r.x).toBeCloseTo(50, 0); expect(r.y).toBe(0); expect(r.w).toBeCloseTo(300, 0); expect(r.h).toBe(300);
    }
    expect(fit.model).toBeNull();
    // R19 FIX Q9 (ADV-04): Resize says "trimmed" — "cut" names the Cut node (words only, same plan).
    expect(fit.facts).toMatch(/25 % trimmed.*free — no model$/);
  });

  it('N8: 14 ratios for NB3 / NB2.1 / NB2, 10 for Pro; a 4:1 banner frames as 4:1 on NB3, 21:9 on Pro', () => {
    expect(ratiosForModel('gemini-nano-banana-3')).toHaveLength(14);
    expect(ratiosForModel('gemini-3.1-flash-image')).toHaveLength(14);
    expect(ratiosForModel('gemini-3-pro-image')).toHaveLength(10);
    expect(ratiosForModel('gemini-nano-banana-3')).toEqual(expect.arrayContaining(['1:4', '4:1', '1:8', '8:1']));
    expect(modelFrame({ w: 1584, h: 396 }, 'gemini-nano-banana-3').ratio).toBe('4:1');
    expect(modelFrame({ w: 1584, h: 396 }, 'gemini-3-pro-image').ratio).toBe('21:9');
    expect(modelFrame({ w: 1584, h: 396 }).ratio).toBe('21:9'); // no model = old 10 (server unchanged)
    const banner = resizePlan({ w: 800, h: 400 }, { outputSize: '2K', ratio: '4:1', fit: 'extend', anchor: 'c', model: 'gemini-nano-banana-3' });
    expect(banner.canvas).toEqual({ w: 2048, h: 512 });
    expect(banner.modelRatio).toBe('4:1');
  });

  it('NB3 hard-mask limits: base 512…2048², ≤ 8:1', () => {
    const a = nb3MaskPlan({ w: 2048, h: 1152 }, { x: 102, y: 58, w: 1843, h: 1036 });
    expect(a.ok).toBe(true);
    expect(a.base.w * a.base.h).toBeLessThanOrEqual(2048 * 2048);
    const b = nb3MaskPlan({ w: 4096, h: 4096 }, { x: 0, y: 0, w: 100, h: 100 });
    expect(b.base).toEqual({ w: 2048, h: 2048 });
    expect(nb3MaskPlan({ w: 300, h: 300 }, { x: 0, y: 0, w: 1, h: 1 }).base).toEqual({ w: 512, h: 512 });
    expect(nb3MaskPlan({ w: 9000, h: 1000 }, { x: 0, y: 0, w: 1, h: 1 }).ok).toBe(false);
  });
});
