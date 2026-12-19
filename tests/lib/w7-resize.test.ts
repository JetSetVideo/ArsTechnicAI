// W7 lane `resize` — D1 (Resize: shape × output size), D2 ('Extend the subject'), D3 (save + naming).
// No network: dryRun plans, a stand-in model, mocked run calls.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import { resizeLayout, resizeSettings, planLine, newSpaceLine, wantsRedetail } from '@/lib/expand/resize';
import { buildExpandPrompt, normalizeFillMode } from '@/lib/expand/prompt';
import { renderName, resolveCanvas, placementRect, RESIZE_NAME_TEMPLATE, makeOutputMatcher } from '@/lib/expand/geometry';
import { runExpand, type ExpandPlan, type ExpandResult } from '@/lib/expand/server';
import type { ModelCaller } from '@/lib/expand/gemini';
import { runResize, usableOriginPath } from '@/lib/pipeline/runners/resize';
import { runnerFor } from '@/lib/pipeline/runners';
import { PIPELINE_NODE_DEFS, defaultParams } from '@/lib/pipeline/catalog';
import type { RunContext } from '@/lib/pipeline/runners';
import type { PipelineNode } from '@/types/pipeline';

let dir = '';
let portrait = '';
const noModel: ModelCaller = async () => { throw new Error('model must not be called'); };

beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.homedir(), '.ars-w7-resize-test-'));
  portrait = path.join(dir, 'Portrait_Louis_Robert_Pelletier.png');
  await sharp({ create: { width: 156, height: 210, channels: 3, background: { r: 200, g: 150, b: 120 } } }).png().toFile(portrait);
});
afterAll(async () => { if (dir) await fs.rm(dir, { recursive: true, force: true }); });

const RESIZE_3x4_2K = { outputSize: '2K', ratio: '3:4', fit: 'extend', anchor: 'auto' };

describe('D1 — Resize: shape is separate from output size', () => {
  it('156×210 portrait, 3:4, 2K → 1536×2048, original enlarged at the top centre, new space below', () => {
    const l = resizeLayout({ w: 156, h: 210 }, resizeSettings(RESIZE_3x4_2K));
    expect(l.canvas).toEqual({ w: 1536, h: 2048 });
    expect(l.anchor).toBe('t');
    expect(l.rect.y).toBe(0);
    expect(l.enlarge).toBeCloseTo(1536 / 210, 3); // 7.3×, never shrunk
    expect(l.rect.h).toBe(1536);
    expect(l.coverage.pads.bottom).toBe(2048 - 1536);
    expect(l.tier).toBe('2K');
    expect(l.frameRatio).toBe('3:4');
    expect(l.needsModel).toBe(true);
    expect(newSpaceLine(l)).toMatch(/^New space: bottom 25 % · sides 13 %$/);
    expect(planLine({ w: 156, h: 210 }, resizeSettings(RESIZE_3x4_2K), l))
      .toBe('1536 × 2048 px (2K, 3:4) · your picture 156 × 210 → enlarged 7.3× · model frame 3:4 · 2K');
  });

  it('dryRun plan from the server reads 1536 × 2048 and writes nothing', async () => {
    const before = await fs.readdir(dir);
    const plan = await runExpand({ source: { path: portrait }, ...RESIZE_3x4_2K, dryRun: true, saveTo: 'same', nameTemplate: RESIZE_NAME_TEMPLATE, node: 'Resize', v: 3 } as never, { callModel: noModel, apiKey: '' }) as ExpandPlan;
    expect(plan.canvas).toEqual({ w: 1536, h: 2048 });
    expect(plan.anchor).toBe('t');
    expect(plan.frame.ratio).toBe('3:4');
    expect(plan.imageSize).toBe('2K');
    expect(plan.needsModel).toBe(true);
    expect(plan.keepOriginal).toBe(false); // auto = re-detail when enlarged > 1.5×
    expect(plan.prompt).toContain('The original sits at the top centre of a larger canvas');
    expect(plan.prompt).toContain('areas below and on the left and right sides');
    expect(plan.fileName).toBe('Portrait_Louis_Robert_Pelletier_resize_v3_1536x2048.png');
    expect(plan.folder).toBe(dir);
    expect(await fs.readdir(dir)).toEqual(before);
  });

  it('output tiers and exact size; 8K asks the model for 4K', () => {
    const src = { w: 156, h: 210 };
    expect(resizeLayout(src, resizeSettings({ ...RESIZE_3x4_2K, outputSize: '1K' })).canvas).toEqual({ w: 768, h: 1024 });
    expect(resizeLayout(src, resizeSettings({ ...RESIZE_3x4_2K, outputSize: '4K' })).canvas).toEqual({ w: 3072, h: 4096 });
    const k8 = resizeLayout(src, resizeSettings({ ...RESIZE_3x4_2K, outputSize: '8K' }));
    expect(k8.canvas).toEqual({ w: 6144, h: 8192 });
    expect(k8.tier).toBe('4K');
    expect(resizeLayout(src, resizeSettings({ ...RESIZE_3x4_2K, outputSize: 'exact', exactWidth: 1000, exactHeight: 500 })).canvas).toEqual({ w: 1000, h: 500 });
    // Source pixels = the old behaviour: grow the shorter side, original at its own size.
    const s = resizeLayout(src, resizeSettings({ ...RESIZE_3x4_2K, outputSize: 'source' }));
    expect(s.canvas).toEqual({ w: 158, h: 210 });
    expect(s.enlarge).toBe(1);
  });

  it('Crop and Fit never call the model; Keep original at 2K is a free upscale', () => {
    const src = { w: 156, h: 210 };
    const crop = resizeLayout(src, resizeSettings({ ...RESIZE_3x4_2K, ratio: '1:1', fit: 'crop' }));
    expect(crop.canvas).toEqual({ w: 2048, h: 2048 });
    expect(crop.coverage.covered).toBe(true);
    expect(crop.needsModel).toBe(false);
    const fit = resizeLayout(src, resizeSettings({ ...RESIZE_3x4_2K, ratio: '16:9', fit: 'fit' }));
    expect(fit.needsModel).toBe(false);
    expect(fit.rect.h).toBe(fit.canvas.h);
    const keep = resizeLayout(src, resizeSettings({ ...RESIZE_3x4_2K, ratio: 'keep' }));
    expect(keep.canvas.h).toBe(2048);
    expect(keep.coverage.newArea).toBeLessThan(0.01);
  });

  it('per-side extend: "add 40 % below" without picking a ratio', () => {
    const l = resizeLayout({ w: 100, h: 100 }, resizeSettings({ outputSize: 'source', ratio: 'keep', fit: 'extend', extendBottom: 40 }));
    expect(l.canvas).toEqual({ w: 100, h: 140 });
    expect(l.rect).toEqual({ x: 0, y: 0, w: 100, h: 100 });
    expect(l.coverage.pads.bottom).toBe(40);
  });

  it('Crop writes a real 1536×2048 file with no key and no model call', async () => {
    const r = await runExpand({ source: { path: portrait }, ...RESIZE_3x4_2K, fit: 'crop', saveTo: 'same', format: 'jpg', quality: 80 } as never, { callModel: noModel, apiKey: '' }) as ExpandResult;
    const meta = await sharp(r.outputPath).metadata();
    expect([meta.width, meta.height, meta.format]).toEqual([1536, 2048, 'jpeg']);
    expect(r.generated).toBe(false);
  });

  it('old projects (no outputSize) keep the legacy Expand geometry', () => {
    const old = { size: 'ratio-16-9', fillMode: 'continue', placement: { x: 0.5, y: 0.5, scale: 1 }, saveTo: 'same' };
    const s = resizeSettings(old);
    expect(s.legacy).toBe(true);
    const l = resizeLayout({ w: 400, h: 300 }, s);
    expect(l.canvas).toEqual(resolveCanvas({ w: 400, h: 300 }, 'ratio-16-9'));
    expect(l.rect).toEqual(placementRect(l.canvas, { w: 400, h: 300 }, old.placement));
    expect(wantsRedetail('auto', 7.3)).toBe(true);
    expect(wantsRedetail('keep', 7.3)).toBe(false);
  });
});

describe('D2 — default fill "Extend the subject"', () => {
  const headCrop = { pads: { top: 0, right: 197, bottom: 512, left: 198 }, newArea: 0.43, covered: false };

  it('the default prompt for a head crop asks to continue the body (snapshot)', () => {
    const p = buildExpandPrompt({ coverage: headCrop, anchor: 't' });
    expect(p).toMatchInlineSnapshot(`"Outpaint this photograph. The original sits at the top centre of a larger canvas; the flat mid-grey (#808080) areas below and on the left and right sides are empty canvas to fill, not part of the scene. Replace every grey pixel with new content so the whole canvas reads as one uncropped photograph or artwork. Match the original exactly where they meet: perspective and horizon, lens and depth of field, light direction and colour temperature, colour grade, contrast, grain or noise, and level of detail. Lines and shapes that cross an edge must continue without a break. It must read as one continuous photograph from one camera: same lens and perspective, same photographic process (film grain, softness, hand-colouring, print tone). Keep the original area’s content, position and scale; you may only re-detail it when asked. No borders, frames, seams, grey patches, text, logos or watermarks; no second person, no duplicated head. Fill to the very edges of the canvas. The original is a crop of a larger photograph. Anything its edges cut through — a person’s neck, shoulders, chest, arms, hands, clothing, hair, or an object — must continue naturally into the new area as the same subject: same identity, same clothing (cut, fabric, colour, pattern, collar, tie, buttons), same pose and body proportions implied by the head and shoulders, lit by the same light. Show as much of the body as the new canvas allows, cut naturally by the frame edge. Only after the subject is complete, continue the background behind it exactly as it looks around the original (same tone, gradient, texture and blur)."`);
    expect(p).not.toContain('nothing new drawing attention');
  });

  it('P-photo-2 acceptance: half framing + subject note + re-detail', () => {
    const p = buildExpandPrompt({ fillMode: 'subject', framing: 'half', subjectNote: 'man in a dark wool suit, purple tie.', coverage: { pads: { top: 0, right: 0, bottom: 800, left: 0 }, newArea: 0.4, covered: false }, anchor: 't', redetail: true });
    expect(p).toContain('continue the torso and arms down to the waist');
    expect(p).toContain('below');
    expect(p).toContain('The subject: man in a dark wool suit, purple tie.');
    expect(p).toContain('without changing the face, expression or likeness');
    expect(p).not.toContain('nothing new drawing attention');
  });

  it("old fillMode 'continue' maps to 'subject'; background-only stays available", () => {
    expect(normalizeFillMode('continue')).toBe('subject');
    expect(normalizeFillMode(undefined)).toBe('subject');
    expect(normalizeFillMode('background')).toBe('background');
    const cov = { pads: { top: 0, right: 10, bottom: 0, left: 10 }, newArea: 0.1, covered: false };
    expect(buildExpandPrompt({ fillMode: 'continue', coverage: cov })).toBe(buildExpandPrompt({ fillMode: 'subject', coverage: cov }));
    expect(buildExpandPrompt({ fillMode: 'background', coverage: cov })).toContain('nothing new drawing attention');
  });
});

describe('D3 — save + naming', () => {
  it('default template → Portrait_…_resize_v3_1536x2048, and earlier results are recognised', () => {
    const stem = renderName(RESIZE_NAME_TEMPLATE, { name: 'Portrait_Louis_Robert_Pelletier', node: 'Resize', v: 3, w: 1536, h: 2048 });
    expect(stem).toBe('Portrait_Louis_Robert_Pelletier_resize_v3_1536x2048');
    expect(renderName('{name}_{q}', { name: 'a', w: 1, h: 1, q: '2K' })).toBe('a_2K');
    expect(makeOutputMatcher(RESIZE_NAME_TEMPLATE)(stem)).toBe(true);
  });

  it('Same folder works for a WIRED picture: originPath travels with the data URL', async () => {
    const dataUrl = `data:image/png;base64,${(await fs.readFile(portrait)).toString('base64')}`;
    const wired = { source: { dataUrl, name: 'Portrait_Louis_Robert_Pelletier.png', originPath: portrait }, ...RESIZE_3x4_2K, dryRun: true, nameTemplate: RESIZE_NAME_TEMPLATE, node: 'Resize', v: 1 };
    const same = await runExpand({ ...wired, saveTo: 'same' } as never, { callModel: noModel, apiKey: '' }) as ExpandPlan;
    expect(same.folder).toBe(dir);
    const sub = await runExpand({ ...wired, saveTo: 'subfolder', subfolder: 'resized' } as never, { callModel: noModel, apiKey: '' }) as ExpandPlan;
    expect(sub.folder).toBe(path.join(dir, 'resized'));
    const chosen = await runExpand({ ...wired, saveTo: 'folder', folder: path.join(dir, 'Picked') } as never, { callModel: noModel, apiKey: '' }) as ExpandPlan;
    expect(chosen.folder).toBe(path.join(dir, 'Picked'));
    await expect(runExpand({ ...wired, saveTo: 'folder', folder: '/etc' } as never, { callModel: noModel, apiKey: '' })).rejects.toThrow(/System folders/);
    // Relative browser-import paths say nothing about the disk.
    expect(usableOriginPath('Trip/IMG_1.jpg')).toBeUndefined();
    expect(usableOriginPath('/generated/imp-1.webp')).toBeUndefined();
    expect(usableOriginPath(portrait)).toBe(portrait);
  });
});

describe('Resize runner (replaces the store branch)', () => {
  it('is registered for image-expand; the node is titled Resize with the new defaults', async () => {
    await import('@/lib/pipeline/runners/index');
    expect(runnerFor('image-expand')).toBeTypeOf('function');
    const def = PIPELINE_NODE_DEFS['image-expand'];
    expect(def.title).toBe('Resize');
    expect(def.tags).toEqual(expect.arrayContaining(['expand', 'outpaint', 'uncrop']));
    const d = defaultParams(def);
    // R18 N2: new cards start on Fit (free, stored 'crop'); old cards keep their stored 'extend' (r18-plan.test.ts).
    expect(d).toMatchObject({ outputSize: '2K', fit: 'crop', fillMode: 'subject', framing: 'auto', saveTo: 'library', nameTemplate: RESIZE_NAME_TEMPLATE, quality: 92 });
  });

  it('sends the wired picture with its path, {v} counts up, versions carry lineage', async () => {
    const node = { id: 'n1', type: 'image-expand', title: 'Resize', params: { ...defaultParams(PIPELINE_NODE_DEFS['image-expand']), fit: 'extend', saveTo: 'same', variantCount: 2 }, variants: [{ id: 'old' }] } as unknown as PipelineNode;
    const run = vi.fn(async (body: { v?: number; source: { originPath?: string } }) => ({
      outputPath: `${dir}/x_v${body.v}.png`, fileName: `x_v${body.v}.png`, folder: dir, canvas: { w: 1536, h: 2048 }, rect: { x: 0, y: 0, w: 1, h: 1 },
      source: { name: 'x', width: 156, height: 210 }, frame: { ratio: '3:4', width: 1536, height: 2048 }, imageSize: '2K', generated: true, thumb: 'data:image/jpeg;base64,AA', bytes: 1, ms: 1,
    }));
    const added: Record<string, unknown>[] = [];
    const ctx: RunContext = {
      node, apiKey: 'k', texts: {},
      pictures: [{ src: 'data:image/png;base64,AA', nodeId: 'imp', variantId: 'v9', port: 'image', title: 'Portrait.png', path: portrait }],
      addVersion: (v) => { added.push(v as Record<string, unknown>); return v as never; },
      progress: () => undefined, stopped: () => false,
    };
    await runResize(ctx, { run: run as never, list: vi.fn() as never });
    expect(run).toHaveBeenCalledTimes(2);
    expect(run.mock.calls.map((c) => c[0].v)).toEqual([2, 3]);
    expect(run.mock.calls[0][0].source.originPath).toBe(portrait);
    expect(added[0]).toMatchObject({ label: 'x_v2.png', from: [{ nodeId: 'imp', variantId: 'v9', port: 'image' }], meta: { parentPath: portrait, parentVariantId: 'v9', width: 1536, height: 2048 } });
  });
});
