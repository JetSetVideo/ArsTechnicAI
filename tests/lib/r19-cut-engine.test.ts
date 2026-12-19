// R19 CUT-ENGINE — the Cut node's engine: units (% + short-side rule), pieces maths, the combine rule, the plan,
// words, keys; the sharp server (REAL pixels: alpha at the edge, holes, trims, in place, JPG fill) through the R18
// save path (wx, _2, owner sidecar); the runner (re-run = 0 requests / 0 new files; Import of 3 → 27 pieces; $0).
// Every file goes to a scratch library (ARS_GENERATED_DIR set at FILE level) — never public/generated.
import { afterAll, describe, expect, it } from 'vitest';
import fsSync from 'fs';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import sharp from 'sharp';

const SCRATCH = fsSync.mkdtempSync(path.join(os.tmpdir(), 'r19-cut-'));
const saved = { ARS_GENERATED_DIR: process.env.ARS_GENERATED_DIR, ARS_DATA_DIR: process.env.ARS_DATA_DIR };
process.env.ARS_GENERATED_DIR = path.join(SCRATCH, 'generated');
process.env.ARS_DATA_DIR = path.join(SCRATCH, 'data');
afterAll(async () => {
  for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  await fs.rm(SCRATCH, { recursive: true, force: true });
});

import {
  cutFacts, cutItemKey, cutPictureIdentity, cutPlan, cutSentence, cutSpecKey, gridLinesPx, lineFromPx, linePx, pieceStem,
  piecesOf, sentenceText, shapeBoxPx, shapeFromPx, specFromParams, type CutMark, type Size,
} from '@/lib/cut';
import { encodePiece, pieceMaskSvg, renderPiece, runCut, decodeRgba, type CutRunRequest } from '@/lib/cut/server';
import { cutBlockerFor, cutWork, runCutNode, type CutPost } from '@/lib/pipeline/runners/cut';
import { cutNodeDefs } from '@/lib/pipeline/nodes/cut';
import { runnerFor, runnerOptions, type RunContext } from '@/lib/pipeline/runners';
import type { NodeVariant, PipelineNode } from '@/types/pipeline';

const grid = (rows: number, cols: number): CutMark => ({ id: 'g', kind: 'grid', rows, cols });
const circle = (id: string, cx: number, cy: number, d: number, keep = true): CutMark => ({ id, kind: 'ellipse', keep, cx, cy, w: d, h: d });
const spec = (cuts: CutMark[], extra: Record<string, unknown> = {}) => specFromParams({ cuts, ...extra });

async function solidPng(w: number, h: number, rgb = { r: 200, g: 40, b: 40 }): Promise<Buffer> {
  return sharp({ create: { width: w, height: h, channels: 3, background: rgb } }).png().toBuffer();
}
const dataUrl = (b: Buffer) => `data:image/png;base64,${b.toString('base64')}`;
async function alphaAt(file: string): Promise<{ w: number; h: number; ch: number; a: (x: number, y: number) => number; px: (x: number, y: number) => number[] }> {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const ch = info.channels;
  return {
    w: info.width, h: info.height, ch,
    a: (x, y) => data[(y * info.width + x) * ch + ch - 1],
    px: (x, y) => [...data.subarray((y * info.width + x) * ch, (y * info.width + x) * ch + ch)],
  };
}

// ── units ────────────────────────────────────────────────────────────────────
describe('R19 CUT units — the % rule and the short-side rule', () => {
  it('lines are stored as fractions and extend border to border; axis lines land on whole pixels', () => {
    const l = lineFromPx('l', { x: 100, y: 133.4 }, { x: 300, y: 133.4 }, { w: 600, h: 800 });
    expect(l.a.x).toBeCloseTo(1 / 6);
    expect(linePx(l, { w: 600, h: 800 })).toEqual([{ x: 0, y: 133 }, { x: 600, y: 133 }]);
    // Same relative place on another size.
    expect(linePx(l, { w: 1200, h: 400 })).toEqual([{ x: 0, y: 67 }, { x: 1200, y: 67 }]);
    const d = linePx({ a: { x: 0.25, y: 0.25 }, b: { x: 0.5, y: 0.5 } }, { w: 100, h: 100 })!;
    expect(d[0].x).toBeCloseTo(0); expect(d[0].y).toBeCloseTo(0); expect(d[1].x).toBeCloseTo(100); expect(d[1].y).toBeCloseTo(100);
  });
  it('a circle drawn on a 4:3 picture stays a circle on a 9:16 one', () => {
    const s = shapeFromPx('c', 'ellipse', true, { x: 100, y: 50, w: 200, h: 200 }, { w: 400, h: 300 });
    const on916 = shapeBoxPx(s, { w: 900, h: 1600 });
    expect(on916.w).toBeCloseTo(on916.h);
    expect(on916.w).toBeCloseTo((200 / 300) * 900);
    expect(on916.x + on916.w / 2).toBeCloseTo(0.5 * 900);
  });
  it('grid lines sit on whole pixels', () => {
    expect(gridLinesPx({ rows: 3, cols: 3 }, { w: 600, h: 800 }).map(([a]) => [a.x, a.y])).toEqual([[200, 0], [400, 0], [0, 267], [0, 533]]);
  });
});

// ── pieces maths + combine rule ──────────────────────────────────────────────
describe('R19 CUT pieces — the combine rule', () => {
  const S: Size = { w: 600, h: 800 };
  it('3 × 3 grid → 9 plain pieces in reading order, 1-px difference warned', () => {
    const p = piecesOf(spec([grid(3, 3)]), S);
    expect(p.pieces).toHaveLength(9);
    expect(p.pieces.map((x) => [x.box.x, x.box.y])).toEqual([[0, 0], [200, 0], [400, 0], [0, 267], [200, 267], [400, 267], [0, 533], [200, 533], [400, 533]]);
    expect(p.pieces.every((x) => !x.masked && x.of === 9)).toBe(true);
    expect(p.pieces.map((x) => x.box.h)).toEqual([267, 267, 267, 266, 266, 266, 267, 267, 267]);
    const plan = cutPlan(spec([grid(3, 3)]), [S]);
    expect(cutFacts(plan)).toBe('600 × 800 → 9 pieces · free — no model · pieces differ by 1 px (800 ÷ 3)');
    expect(sentenceText(cutSentence(plan.spec, plan, { name: 'Portrait', count: 1 }))).toBe('Cut Portrait along a 3 × 3 grid → 9 pieces · trimmed PNG');
  });
  it('a diagonal line → 2 masked pieces; a horizontal one → 2 plain pieces', () => {
    expect(piecesOf(spec([{ id: 'l', kind: 'line', a: { x: 0, y: 0 }, b: { x: 1, y: 1 } }]), S).pieces.map((p) => p.masked)).toEqual([true, true]);
    expect(piecesOf(spec([{ id: 'l', kind: 'line', a: { x: 0, y: 0.5 }, b: { x: 1, y: 0.5 } }]), S).pieces.map((p) => [p.masked, p.box.h])).toEqual([[false, 400], [false, 400]]);
  });
  it('keep shapes → one piece per shape (overlaps stay separate); lines divide them further; the rest is opt-in', () => {
    const two = [circle('a', 0.3, 0.3, 0.5), circle('b', 0.4, 0.35, 0.5)];
    expect(piecesOf(spec(two), S).pieces.map((p) => p.keep)).toEqual(['a', 'b']);
    const cut = piecesOf(spec([circle('a', 0.5, 0.5, 0.5), { id: 'v', kind: 'line', a: { x: 0.5, y: 0 }, b: { x: 0.5, y: 1 } }]), S);
    expect(cut.pieces.map((p) => [p.keep, p.box.x, p.box.w])).toEqual([['a', 150, 150], ['a', 300, 150]]);
    expect(piecesOf(spec(two, { rest: true }), S).pieces.map((p) => p.keep)).toEqual(['a', 'b', 'rest']);
  });
  it('only remove shapes → ONE picture with holes; remove + grid → holes in the pieces it touches', () => {
    const one = piecesOf(spec([{ id: 'r', kind: 'rect', keep: false, cx: 0.5, cy: 0.5, w: 0.2, h: 0.2 }]), S);
    expect(one.pieces).toHaveLength(1);
    expect(one.pieces[0]).toMatchObject({ shape: 'picture', holes: ['r'], masked: true, box: { x: 0, y: 0, w: 600, h: 800 } });
    const g = piecesOf(spec([grid(2, 2), circle('h', 0.25, 0.25, 0.2, false)]), S);
    expect(g.pieces.map((p) => p.holes.length)).toEqual([1, 0, 0, 0]);
  });
  it('one picture (combine) → 1 piece = union of keeps; lines unused and warned', () => {
    const sp = spec([circle('a', 0.25, 0.5, 0.3), circle('b', 0.75, 0.5, 0.3), grid(2, 2)], { combine: true });
    const p = piecesOf(sp, S);
    expect(p.pieces).toHaveLength(1);
    expect(p.pieces[0].keeps).toEqual(['a', 'b']);
    expect(cutPlan(sp, [S]).warnings).toContain('lines are not used for one picture');
  });
  it('a shape outside the picture is an empty piece (skipped, counted); skip ticks leave pieces out', () => {
    const p = piecesOf(spec([circle('in', 0.5, 0.5, 0.2), circle('out', 3, 3, 0.2)]), S);
    expect(p.pieces).toHaveLength(1);
    expect(p.empty).toBe(1);
    expect(cutPlan(spec([circle('in', 0.5, 0.5, 0.2), circle('out', 3, 3, 0.2)]), [S]).warnings).toContain('1 piece is empty — skipped');
    const sk = piecesOf(spec([grid(3, 3)], { skip: [2, 5] }), S);
    expect([sk.pieces.length, sk.skipped, sk.pieces[1].box.x]).toEqual([7, 2, 400]);
  });
  it('Import of 3 different sizes + 3 × 3 grid → 27 pieces, "9 pieces each (27)"', () => {
    const plan = cutPlan(spec([grid(3, 3)]), [S, { w: 1920, h: 1080 }, { w: 300, h: 300 }]);
    expect([plan.total, plan.perPicture]).toEqual([27, 9]);
    expect(sentenceText(cutSentence(plan.spec, plan, { count: 3 }))).toBe('Cut 3 pictures along a 3 × 3 grid → 9 pieces each (27) · trimmed PNG');
  });
  it('blockers, JPG warning, versions cap', () => {
    expect(cutPlan(spec([]), [S]).blocker).toBe('draw a line or a shape');
    expect(cutPlan(spec([grid(2, 2)]), []).blocker).toBe('wire a picture');
    const jpg = cutPlan(spec([circle('a', 0.5, 0.5, 0.5)], { format: 'jpg' }), [S]);
    expect(jpg.spec.background).toBe('#ffffff');
    expect(jpg.warnings[0]).toBe('JPG has no transparency — filled with white');
    const big = cutPlan(spec([grid(12, 12)]), [S, S]);
    expect([big.total, big.overCap]).toEqual([288, true]);
  });
  it('names zero-pad to the count; keys change with the cuts, never with the name', () => {
    expect(pieceStem(undefined, { name: 'portrait.jpg', piece: 3, of: 9 })).toBe('portrait_cut_03');
    expect(pieceStem('{name}-x', { name: 'a', piece: 7, of: 144 })).toBe('a-x_007');
    const a = spec([grid(3, 3)]);
    expect(cutSpecKey(specFromParams({ cuts: [grid(3, 3)], nameTemplate: 'other', saveTo: 'folder' }))).toBe(cutSpecKey(a));
    expect(cutSpecKey(spec([grid(3, 2)]))).not.toBe(cutSpecKey(a));
    expect(cutPictureIdentity('/generated/imp-0123456789abcdef-cat.webp')).toBe('imp:0123456789abcdef');
    expect(cutItemKey('imp:1', a, 4)).toMatch(/^cut:imp:1:[0-9a-f]{8}:4$/);
  });
});

// ── server: real pixels ──────────────────────────────────────────────────────
describe('R19 CUT server — sharp pixels', () => {
  it('ellipse keep: transparent corners, opaque centre, partial alpha AT the edge, trimmed to the circle', async () => {
    const { data, size } = await decodeRgba(await solidPng(200, 200));
    const sp = spec([circle('c', 0.5, 0.5, 0.5)]);
    const piece = piecesOf(sp, size).pieces[0];
    const r = (await renderPiece(data, size, piece, sp))!;
    expect(r.box).toEqual({ x: 50, y: 50, w: 100, h: 100 });
    const a = (x: number, y: number) => r.data[(y * r.box.w + x) * 4 + 3];
    expect([a(0, 0), a(99, 0), a(50, 50)]).toEqual([0, 0, 255]);
    const row = Array.from({ length: 100 }, (_, x) => a(x, 50));
    expect(row.some((v) => v > 0 && v < 255)).toBe(true); // anti-aliased edge
    expect(row.filter((v) => v === 255).length).toBeGreaterThan(95);
  });
  it('freehand triangle keep + remove circle hole in place: hole = alpha 0, rest of the picture = opaque', async () => {
    const { data, size } = await decodeRgba(await solidPng(200, 100));
    const tri = shapeFromPx('t', 'freehand', true, { x: 0, y: 0, w: 0, h: 0 }, size, [{ x: 10, y: 90 }, { x: 100, y: 10 }, { x: 190, y: 90 }]);
    const sp = spec([tri]);
    const p = piecesOf(sp, size).pieces[0];
    const r = (await renderPiece(data, size, p, sp))!;
    expect(r.box).toEqual({ x: 10, y: 10, w: 180, h: 80 });
    expect(r.data[(70 * 180 + 90) * 4 + 3]).toBe(255); // inside
    expect(r.data[(2 * 180 + 2) * 4 + 3]).toBe(0); // outside (top-left corner of the box)
    const hole = spec([circle('h', 0.5, 0.5, 0.4, false)], { fit: 'in-place' });
    const hp = piecesOf(hole, size).pieces[0];
    const hr = (await renderPiece(data, size, hp, hole))!;
    expect(hr.box).toEqual({ x: 0, y: 0, w: 200, h: 100 });
    expect(hr.data[(50 * 200 + 100) * 4 + 3]).toBe(0); // hole centre
    expect(hr.data[(5 * 200 + 5) * 4 + 3]).toBe(255);
    expect(pieceMaskSvg(hp, hole, size)).toContain('<ellipse');
  });
  it('"the rest" piece is the picture minus the keep shape; an all-hole piece is empty (null)', async () => {
    const { data, size } = await decodeRgba(await solidPng(100, 100));
    const sp = spec([circle('c', 0.5, 0.5, 0.5)], { rest: true });
    const [, rest] = piecesOf(sp, size).pieces;
    const r = (await renderPiece(data, size, rest, sp))!;
    expect(r.data[(50 * 100 + 50) * 4 + 3]).toBe(0);
    expect(r.data[(2 * 100 + 2) * 4 + 3]).toBe(255);
    const gone = spec([{ id: 'r', kind: 'rect', keep: false, cx: 0.5, cy: 0.5, w: 2, h: 2 }]);
    expect(await renderPiece(data, size, piecesOf(gone, size).pieces[0], gone)).toBeNull();
  });
  it('JPG: transparency filled with the background colour; in place keeps the full size', async () => {
    const { data, size } = await decodeRgba(await solidPng(100, 100));
    const sp = spec([circle('c', 0.5, 0.5, 0.5)], { format: 'jpg', fit: 'in-place', background: '#00ff00' });
    const p = piecesOf(sp, size).pieces[0];
    const r = (await renderPiece(data, size, p, sp))!;
    const png = await encodePiece(r.data, r.box, size, sp);
    const { data: out, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height]).toEqual([100, 100]);
    expect([...out.subarray(0, 3)]).toEqual([0, 255, 0]);
  });
  // R19 FIX Q6/Q7: the same piece again for the same project REUSES its identical file (was: a `_2` copy, BRK-07);
  // other bytes under a taken name get `-2` (never `_2`, which read as "piece 1 of 2", ADV-05).
  it('runCut: 3 × 3 grid → 9 PNG files with alpha in the project folder (owner sidecar); same piece again → reused, no new file', async () => {
    const req: CutRunRequest = { source: { dataUrl: dataUrl(await solidPng(300, 300)), name: 'portrait.png' }, params: { cuts: [grid(3, 3)] }, projectId: 'p-r19-cut' };
    const r = await runCut(req);
    expect(r.pieces.map((p) => p.fileName)).toEqual(Array.from({ length: 9 }, (_, i) => `portrait_cut_0${i + 1}.png`));
    const dir = process.env.ARS_GENERATED_DIR!;
    const first = await alphaAt(path.join(dir, r.pieces[0].fileName));
    expect([first.w, first.h, first.ch]).toEqual([100, 100, 4]);
    expect((await fs.readdir(dir)).filter((f) => f.endsWith('.owner.json')).length).toBe(9);
    const again = await runCut({ ...req, pieces: [1] });
    expect(again.pieces.map((p) => [p.fileName, p.reused])).toEqual([['portrait_cut_01.png', true]]);
    expect((await fs.readdir(dir)).filter((f) => f.startsWith('portrait_cut_01')).length).toBe(1);
    // A circle keep → one round transparent PNG.
    const round = await runCut({ ...req, params: { cuts: [circle('c', 0.5, 0.5, 0.6)] } });
    const f = await alphaAt(path.join(dir, round.pieces[0].fileName));
    expect([f.w, f.a(0, 0), f.a(90, 90)]).toEqual([180, 0, 255]);
  });
  it('runCut refuses a folder it may not write BEFORE reading the picture; dryRun writes nothing', async () => {
    await expect(runCut({ source: { dataUrl: 'data:image/png;base64,AAAA' }, params: { cuts: [grid(2, 2)] }, saveTo: 'folder', folder: '/System/x' })).rejects.toThrow(/off limits|System/i);
    const before = await fs.readdir(process.env.ARS_GENERATED_DIR!);
    const d = await runCut({ source: { dataUrl: dataUrl(await solidPng(40, 20)) }, params: { cuts: [grid(1, 2)] }, dryRun: true });
    expect([d.of, d.planned!.length]).toEqual([2, 2]);
    expect(await fs.readdir(process.env.ARS_GENERATED_DIR!)).toEqual(before);
  });
});

// ── node def + runner ────────────────────────────────────────────────────────
describe('R19 CUT node + runner — free, no duplicate files', () => {
  it('node def: local execution, one Picture input, one "Pieces" output, PNG + Project folder defaults', () => {
    const def = cutNodeDefs({ opts: (...v: [string, string][]) => v.map(([value, label]) => ({ value, label })) } as never).cut;
    expect([def.execution, def.title, def.inputs.map((p) => p.id), def.outputs.map((p) => `${p.id}:${p.label}:${p.type}`)]).toEqual(['local', 'Cut', ['image'], ['out:Pieces:image']]);
    const dflt = Object.fromEntries(def.params.filter((p) => p.default !== undefined).map((p) => [p.id, p.default]));
    expect(dflt).toMatchObject({ format: 'png', saveTo: 'project', fit: 'trim', rest: false, combine: false, background: 'transparent' });
  });
  it('registered: ownsBatch, $0 estimate, blocker', () => {
    expect(runnerFor('cut')).toBeTypeOf('function');
    const o = runnerOptions('cut');
    expect(o.ownsBatch).toBe(true);
    expect(o.estimate!({} as never, [], [])).toEqual({ usd: 0, runs: 0 });
    const n = { id: 'c', type: 'cut', params: {}, variants: [] } as unknown as PipelineNode;
    expect(cutBlockerFor(n, [n], [])).toBe('wire a picture');
  });

  function scene(n: number, nodeVariants: NodeVariant[] = []) {
    const pics = Array.from({ length: n }, (_, i) => ({ id: `v${i}`, image: `/generated/imp-${String(i).repeat(16).slice(0, 16)}-p${i}.webp`, meta: { name: `p${i}.png` }, createdAt: 0 })) as unknown as NodeVariant[];
    const imp = { id: 'imp', type: 'import', title: 'Import', params: {}, variants: pics } as unknown as PipelineNode;
    const node = { id: 'cut1', type: 'cut', title: 'Cut', params: { cuts: [grid(3, 3)] }, variants: nodeVariants } as unknown as PipelineNode;
    return { imp, node, pics };
  }
  function ctxFor(node: PipelineNode, imp: PipelineNode, out: NodeVariant[]): RunContext {
    return {
      node, apiKey: '', pictures: [], texts: {},
      inputs: [{ edge: { id: 'e', from: 'imp', fromPort: 'out', to: 'cut1', toPort: 'image', type: 'image' } as never, port: 'image', type: 'image', source: imp, variant: imp.variants[0], variants: imp.variants }],
      addVersion: (v) => { const nv = { ...v, id: `n${out.length}`, createdAt: Date.now() } as NodeVariant; out.unshift(nv); return nv; },
      progress: () => {}, stopped: () => false, warn: () => {},
    };
  }
  const fakePost = (calls: CutRunRequest[]): CutPost => async (body) => {
    calls.push(body);
    const of = 9;
    // R19 FIX: the runner asks in chunks (1…48 before it knows the count); like the real server, answer only pieces ≤ of.
    const nums = (body.pieces ?? Array.from({ length: of }, (_, i) => i + 1)).filter((p) => p >= 1 && p <= of);
    return { width: 300, height: 300, of, empty: [], pieces: nums.map((p) => ({ piece: p, of, box: { x: 0, y: 0, w: 100, h: 100 }, shape: 'grid' as const, fileName: `${body.source.name}_cut_0${p}.png`, outputPath: `/x/${p}`, folder: '/x', url: `/generated/${body.source.name}_cut_0${p}.png`, library: true, bytes: 1 })) };
  };

  it('Import of 3 → 3 requests, 27 versions with meta.cut; Run again → 0 requests (also with only the newest version kept)', async () => {
    const { imp, node } = scene(3);
    const out: NodeVariant[] = []; const calls: CutRunRequest[] = [];
    await runCutNode(ctxFor(node, imp, out), { post: fakePost(calls) });
    expect([calls.length, out.length]).toEqual([3, 27]);
    expect(calls.every((c) => !('apiKey' in c) && c.source.url?.startsWith('/generated/imp-'))).toBe(true);
    expect(out[out.length - 1].meta).toMatchObject({ cut: { piece: 1, of: 9, source: { nodeId: 'imp', variantId: 'v0' } } });
    const again: CutRunRequest[] = [];
    await runCutNode(ctxFor({ ...node, variants: out }, imp, []), { post: fakePost(again) });
    expect(again.length).toBe(0);
    // Keys survive the cap: keep only the newest version, every key still travels in its doneItems.
    const one: CutRunRequest[] = [];
    await runCutNode(ctxFor({ ...node, variants: out.slice(0, 1) }, imp, []), { post: fakePost(one) });
    expect(one.length).toBe(0);
    // Changing the cuts makes new pieces (new spec key).
    expect(cutWork({ ...node, params: { cuts: [grid(2, 2)] }, variants: out } as PipelineNode, [{ src: imp.variants[0].image as string, name: 'p0' }])[0].done).toBe(false);
  });
});
