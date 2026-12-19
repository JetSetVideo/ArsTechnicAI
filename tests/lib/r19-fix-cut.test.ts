// R19 FIX lane CUT — Q4 pixel for pixel from the original, Q5 no silent caps, Q6 made ledger / dedupe / re-make /
// non-zero fill / Stop + progress, Q7 Explorer rows + names. REAL pixels (sharp) through the REAL import route, the REAL
// Cut server and the REAL runner (and the real store for undo). Every file goes to a scratch library
// (ARS_GENERATED_DIR set at FILE level) — never public/generated.
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import fsSync from 'fs';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import type { NextApiRequest, NextApiResponse } from 'next';

const SCRATCH = fsSync.mkdtempSync(path.join(os.tmpdir(), 'r19-fix-cut-'));
const prevEnv = { ARS_GENERATED_DIR: process.env.ARS_GENERATED_DIR, ARS_DATA_DIR: process.env.ARS_DATA_DIR };
process.env.ARS_GENERATED_DIR = path.join(SCRATCH, 'generated');
process.env.ARS_DATA_DIR = path.join(SCRATCH, 'data');
fsSync.mkdirSync(process.env.ARS_GENERATED_DIR, { recursive: true });
afterAll(async () => {
  for (const [k, v] of Object.entries(prevEnv)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  await fs.rm(SCRATCH, { recursive: true, force: true });
});
const LIB = () => process.env.ARS_GENERATED_DIR!;

import { cutPlan, cutSourceOf, filledArea, piecesBlocker, piecesOf, specFromParams, type CutMark } from '@/lib/cut';
import { CUT_PIECES_MAX } from '@/lib/cut/types';
import { runCut, renderPiece, decodeRgba, pieceMaskSvg, type CutRunRequest } from '@/lib/cut/server';
import { cutBlockerFor, cutWork, runCutNode, type CutPost, type CutRunDeps } from '@/lib/pipeline/runners/cut';
import { registerRunner, type RunContext } from '@/lib/pipeline/runners';
import { keepsMadeLedger } from '@/lib/pipeline/madeLedger';
import { canvasPictureFiles, picturesFromNodes } from '@/lib/pipeline/canvasPictures';
import { handleImportPicture } from '../../pages/api/import/picture';
import { pictureVariantMeta } from '@/components/workshop/nodePanels/importFlow';
import { usePipelineStore } from '@/stores/pipelineStore';
import type { NodeVariant, PipelineEdge, PipelineNode } from '@/types/pipeline';

const grid = (rows: number, cols: number, id = 'g'): CutMark => ({ id, kind: 'grid', rows, cols });
const PID = 'p-r19-fix-cut';

async function importPicture(name: string, buf: Buffer, project = PID) {
  const req = {
    method: 'POST',
    headers: { host: 'localhost:3010', 'content-length': String(buf.length), 'x-ars-name': encodeURIComponent(name), 'x-ars-project': project, 'x-ars-master': '1' },
    socket: { remoteAddress: '127.0.0.1' },
    async *[Symbol.asyncIterator]() { yield buf; },
  } as unknown as NextApiRequest;
  const out: { status: number; body: any } = { status: 0, body: {} };
  const res = { setHeader: () => res, status(c: number) { out.status = c; return res; }, json(b: any) { out.body = b; return res; } } as unknown as NextApiResponse;
  await handleImportPicture(req, res);
  expect(out.status).toBe(200);
  return out.body;
}

/** A 3000 × 2000 RGBA picture with per-pixel noise + a gradient + varying alpha (every pixel is different). */
async function noisyPng(w: number, h: number): Promise<{ png: Buffer; raw: Buffer }> {
  const raw = Buffer.alloc(w * h * 4);
  let s = 12345;
  for (let i = 0; i < w * h; i += 1) {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    const x = i % w; const y = (i / w) | 0;
    raw[i * 4] = (x * 255 / w + (s & 31)) & 255;
    raw[i * 4 + 1] = (y * 255 / h + ((s >> 5) & 31)) & 255;
    raw[i * 4 + 2] = (s >> 10) & 255;
    raw[i * 4 + 3] = 128 + ((s >> 18) & 127);
  }
  const png = await sharp(raw, { raw: { width: w, height: h, channels: 4 } }).png({ compressionLevel: 1 }).toBuffer();
  return { png, raw };
}

/** Real server behind the runner's post (what /api/cut/run does), counting requests. */
function realPost(log: CutRunRequest[] = []): CutPost {
  return async (body) => { log.push(body); return runCut(JSON.parse(JSON.stringify(body))); };
}

function ctxOf(node: PipelineNode, src: PipelineNode, out: NodeVariant[], extra: Partial<RunContext> = {}): RunContext {
  return {
    node, apiKey: '', pictures: [], texts: {},
    inputs: [{ edge: { id: 'e', from: src.id, fromPort: 'out', to: node.id, toPort: 'image', type: 'image' } as PipelineEdge, port: 'image', type: 'image', source: src, variant: src.variants[0], variants: src.variants }],
    addVersion: (v) => { const nv = { ...v, id: `n${out.length}`, createdAt: Date.now() } as NodeVariant; out.unshift(nv); return nv; },
    progress: () => {}, stopped: () => false, warn: () => {},
    ...extra,
  };
}
const files = async () => (await fs.readdir(LIB())).filter((f) => !f.startsWith('.')).sort();
const generatedFile = (url: string) => path.join(LIB(), decodeURIComponent(url.replace(/^\/generated\//, '')));

// ── Q4 ───────────────────────────────────────────────────────────────────────
describe('R19 FIX Q4 — Cut is pixel for pixel from the ORIGINAL of an imported picture (BRK-09)', () => {
  it('a 3 × 3 cut of an imported 3000 × 2000 PNG = 9 pieces whose RGBA equals the original, byte for byte', async () => {
    const { png, raw } = await noisyPng(3000, 2000);
    const body = await importPicture('mural.png', png);
    expect([body.width, body.height, body.originalWidth, body.originalHeight]).toEqual([2048, 1365, 3000, 2000]);
    const v = { id: 'v1', label: 'mural.png', image: body.url, meta: pictureVariantMeta(body), createdAt: 1 } as NodeVariant;
    // The rule every surface reads: the master + its real size (the stage may keep showing the working copy).
    expect(cutSourceOf(v)).toMatchObject({ src: body.masterUrl, w: 3000, h: 2000, original: true, fallback: body.url });
    const imp = { id: 'imp', type: 'import', title: 'Import', params: {}, variants: [v] } as unknown as PipelineNode;
    const node = { id: 'cut1', type: 'cut', title: 'Cut', params: { cuts: [grid(3, 3)] }, variants: [] } as unknown as PipelineNode;
    const out: NodeVariant[] = []; const log: CutRunRequest[] = [];
    await runCutNode(ctxOf(node, imp, out), { post: realPost(log), project: () => ({ id: PID }) });
    expect(log.map((b) => b.source.url)).toEqual([body.masterUrl]); // never the 2048-px working copy
    expect(out).toHaveLength(9);
    for (const ver of out) {
      const box = (ver.meta!.cut as { box: { x: number; y: number; w: number; h: number } }).box;
      const { data, info } = await sharp(generatedFile(ver.image as string)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      expect([info.width, info.height]).toEqual([box.w, box.h]);
      const want = Buffer.alloc(box.w * box.h * 4);
      for (let y = 0; y < box.h; y += 1) raw.copy(want, y * box.w * 4, ((box.y + y) * 3000 + box.x) * 4, ((box.y + y) * 3000 + box.x + box.w) * 4);
      expect(data.equals(want)).toBe(true);
    }
    expect(out.map((o) => (o.meta!.cut as { box: { w: number } }).box.w).sort()).toEqual([1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000]);
  }, 60_000);

  it('a master sharp cannot read falls back to the working copy and SAYS so (never silently)', async () => {
    const work = await sharp({ create: { width: 90, height: 60, channels: 3, background: '#336699' } }).png().toBuffer();
    await fs.writeFile(path.join(LIB(), 'imp-00000000000000aa-bad.webp'), work);
    await fs.writeFile(path.join(LIB(), 'imp-00000000000000bb-bad-original.png'), Buffer.from('not a picture'));
    const v = { id: 'v1', image: '/generated/imp-00000000000000aa-bad.webp', meta: { name: 'bad.png', masterUrl: '/generated/imp-00000000000000bb-bad-original.png', masterFormat: 'png', originalWidth: 90, originalHeight: 60 }, createdAt: 1 } as unknown as NodeVariant;
    const imp = { id: 'imp', type: 'import', title: 'Import', params: {}, variants: [v] } as unknown as PipelineNode;
    const node = { id: 'cutF', type: 'cut', title: 'Cut', params: { cuts: [grid(1, 3)], nameTemplate: '{name}_fb_{piece}' }, variants: [] } as unknown as PipelineNode;
    const out: NodeVariant[] = []; const warns: string[] = [];
    await runCutNode(ctxOf(node, imp, out, { warn: (m) => warns.push(m) }), { post: realPost(), project: () => ({ id: PID }) });
    expect(out).toHaveLength(3);
    expect(warns.join(' ')).toMatch(/original could not be read — cut from the 2048-px card copy/);
  });
});

// ── Q5 ───────────────────────────────────────────────────────────────────────
describe('R19 FIX Q5 — no silent caps (BRK-03, BRK-11)', () => {
  // BRK-03's repro: grids 2, 3, 5, 7, 11, 12, 9, 10 on a 600² picture.
  const many = [2, 3, 5, 7, 11, 12, 9, 10].map((n) => grid(n, n, `g${n}`));
  it('a plan over 1024 pieces on one picture is refused BEFORE running — plan, toolbar and server say why', async () => {
    const spec = specFromParams({ cuts: many });
    const n = piecesOf(spec, { w: 600, h: 600 }).pieces.length;
    expect(n).toBeGreaterThan(CUT_PIECES_MAX);
    const plan = cutPlan(spec, [{ w: 600, h: 600 }]);
    expect(plan.blocker).toBe(`too many pieces: ${n} on one picture, at most 1024`);
    expect(plan.blocker!.length).toBeLessThanOrEqual(60);
    expect(piecesBlocker(spec, [{ w: 600, h: 600 }])).toBe(plan.blocker);
    expect(piecesBlocker(specFromParams({ cuts: [grid(12, 12)] }), [{ w: 600, h: 600 }])).toBeUndefined();
    const imp = { id: 'imp', type: 'import', title: 'I', params: {}, variants: [{ id: 'v', image: '/generated/x.png', meta: { width: 600, height: 600 } }] } as unknown as PipelineNode;
    const cut = { id: 'c', type: 'cut', title: 'Cut', params: { cuts: many }, variants: [] } as unknown as PipelineNode;
    expect(cutBlockerFor(cut, [imp, cut], [{ id: 'e', from: 'imp', to: 'c', toPort: 'image' } as PipelineEdge])).toBe(plan.blocker);
    const before = await files();
    const src = await sharp({ create: { width: 600, height: 600, channels: 3, background: '#808080' } }).png().toBuffer();
    await expect(runCut({ source: { dataUrl: `data:image/png;base64,${src.toString('base64')}`, name: 'big' }, params: { cuts: many }, projectId: PID }))
      .rejects.toThrow(/Too many pieces: \d+ on one picture, at most 1024/);
    expect(await files()).toEqual(before);
  });
  it('over 256 pieces the card says it shows the latest 256 and ALL go on (Import of 40 × 9 = 360; P-CUT-1 piece list)', () => {
    const plan = cutPlan(specFromParams({ cuts: [grid(3, 3)] }), Array.from({ length: 40 }, () => ({ w: 300, h: 300 })));
    expect(plan.warnings).toContain('360 pieces · the card shows the latest 256 — all 360 are saved and go on');
  });
  it('a server answer with fewer pieces than asked never marks the picture \"all done\"; the next run asks the rest', async () => {
    const imp = { id: 'imp', type: 'import', title: 'I', params: {}, variants: [{ id: 'v', image: '/generated/imp-1111111111111111-a.webp', meta: { name: 'a.png' } }] } as unknown as PipelineNode;
    const node = { id: 'cut1', type: 'cut', title: 'Cut', params: { cuts: [grid(3, 3)] }, variants: [] } as unknown as PipelineNode;
    const short: CutPost = async (b) => ({ width: 300, height: 300, of: 9, empty: [], pieces: (b.pieces ?? []).filter((p) => p <= 5).map((p) => ({ piece: p, of: 9, box: { x: 0, y: 0, w: 1, h: 1 }, shape: 'grid' as const, fileName: `a_${p}.png`, outputPath: `/x/${p}`, folder: '/x', url: `/generated/a_${p}.png`, library: true, bytes: 1 })) });
    const out: NodeVariant[] = [];
    await runCutNode(ctxOf(node, imp, out), { post: short });
    expect(out).toHaveLength(5);
    const keys = new Set(out.flatMap((v) => (v.meta!.doneItems as string[] | undefined) ?? []));
    expect([...keys].some((k) => k.endsWith(':all'))).toBe(false);
    const next = cutWork({ ...node, variants: out }, [{ src: '/generated/imp-1111111111111111-a.webp', name: 'a' }]);
    expect(next[0]).toMatchObject({ done: false, pieces: [6, 7, 8, 9] });
  });
});

// ── Q6 ───────────────────────────────────────────────────────────────────────
describe('R19 FIX Q6 — made ledger, dedupe, re-make, non-zero fill, Stop + progress', () => {
  it('figure-8 freehand = non-zero fill: two opaque lobes (was planned empty, BRK-05); a loop drawn twice stays filled', async () => {
    const fig8: CutMark = { id: 'f', kind: 'freehand', keep: true, cx: 0.5, cy: 0.5, w: 0.6, h: 0.4, points: [{ x: -0.3, y: -0.2 }, { x: 0.3, y: 0.2 }, { x: 0.3, y: -0.2 }, { x: -0.3, y: 0.2 }] };
    const spec = specFromParams({ cuts: [fig8] });
    const plan = piecesOf(spec, { w: 600, h: 600 });
    expect([plan.pieces.length, plan.empty]).toEqual([1, 0]);
    const src = await sharp({ create: { width: 600, height: 600, channels: 3, background: '#c03030' } }).png().toBuffer();
    const { data, size } = await decodeRgba(src);
    const r = (await renderPiece(data, size, plan.pieces[0], spec))!;
    const a = (x: number, y: number) => r.data[((y - r.box.y) * r.box.w + (x - r.box.x)) * 4 + 3];
    // left lobe centre (≈ x 160), right lobe centre (≈ x 440), above the crossing (x 300, y 200) = outside both lobes
    expect(r.box).toEqual({ x: 120, y: 180, w: 360, h: 240 });
    expect([a(160, 300), a(440, 300), a(300, 200)]).toEqual([255, 255, 0]);
    expect(pieceMaskSvg(plan.pieces[0], spec, size)).toContain('fill-rule="nonzero"');
    const sq = [{ x: -0.2, y: -0.2 }, { x: 0.2, y: -0.2 }, { x: 0.2, y: 0.2 }, { x: -0.2, y: 0.2 }];
    const twice: CutMark = { id: 't', kind: 'freehand', keep: true, cx: 0.5, cy: 0.5, w: 0.4, h: 0.4, points: [...sq, ...sq] };
    const tp = piecesOf(specFromParams({ cuts: [twice] }), size).pieces[0];
    const tr = (await renderPiece(data, size, tp, specFromParams({ cuts: [twice] })))!;
    expect(tr.data[((300 - tr.box.y) * tr.box.w + (300 - tr.box.x)) * 4 + 3]).toBe(255);
    expect(filledArea([{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 10, y: 0 }, { x: 0, y: 10 }])).toBeGreaterThan(45);
  });

  it('the same picture wired twice is cut ONCE (one set of files, 9 versions — BRK-04)', async () => {
    const pic = await sharp({ create: { width: 300, height: 300, channels: 3, background: '#2050a0' } }).png().toBuffer();
    const body = await importPicture('twice.png', pic);
    const v = (id: string) => ({ id, label: 'twice.png', image: body.url, meta: pictureVariantMeta(body), createdAt: 1 }) as NodeVariant;
    const imp = { id: 'imp', type: 'import', title: 'Import', params: {}, variants: [v('a'), v('b')] } as unknown as PipelineNode;
    const node = { id: 'cut2', type: 'cut', title: 'Cut', params: { cuts: [grid(3, 3)] }, variants: [] } as unknown as PipelineNode;
    const before = await files(); const out: NodeVariant[] = []; const log: CutRunRequest[] = [];
    await runCutNode(ctxOf(node, imp, out), { post: realPost(log), project: () => ({ id: PID }) });
    expect([log.length, out.length, (await files()).length - before.length]).toEqual([1, 9, 9]);
  });

  describe('real store: undo/redo never re-saves; a deleted piece file is made again by Run (free)', () => {
    const S = () => usePipelineStore.getState();
    const card = (id: string) => S().nodes.find((n) => n.id === id)!;
    const settle = (ms = 350) => new Promise((r) => setTimeout(r, ms));
    let log: CutRunRequest[] = [];
    const deps = (): CutRunDeps => ({
      post: realPost(log), project: () => ({ id: PID }), toDataUrl: async (s) => s,
      exists: async (url) => fsSync.existsSync(generatedFile(url)),
    });
    beforeEach(() => {
      S().clearAll(); log = [];
      usePipelineStore.setState({ runningNodeIds: [], isRunning: false } as never);
      registerRunner('cut', (ctx) => runCutNode(ctx, deps()), { ownsBatch: true, estimate: () => ({ usd: 0, runs: 0 }) });
    });
    it('run → ⌘Z ⌘Z → run: 0 new files (identical files reused), versions back; Cut keeps the made ledger', async () => {
      expect(keepsMadeLedger('cut')).toBe(true);
      const pic = await sharp({ create: { width: 200, height: 200, channels: 3, background: '#40a040' } }).png().toBuffer();
      const body = await importPicture('undo.png', pic);
      const imp = { id: 'imp', type: 'import', stage: 'visual', title: 'Import', slot: 0, status: 'idle', outputAll: true, params: { kind: 'pictures' }, variants: [{ id: 'v1', label: 'undo.png', image: body.url, meta: pictureVariantMeta(body), createdAt: 1 }] } as unknown as PipelineNode;
      const cut = { id: 'cut', type: 'cut', stage: 'visual', title: 'Cut', slot: 1, status: 'idle', outputAll: true, params: { cuts: [grid(2, 2)] }, variants: [] } as unknown as PipelineNode;
      usePipelineStore.setState({ nodes: [imp, cut], edges: [{ id: 'e1', from: 'imp', fromPort: 'out', to: 'cut', toPort: 'image', type: 'image' } as PipelineEdge] });
      await settle();
      const before = await files();
      await S().runNode('cut', 'k');
      const made = await files();
      expect([log.length, card('cut').variants.length, made.length - before.length]).toEqual([1, 4, 4]);
      expect((card('cut').params.__made as { keys: string[] }).keys).toHaveLength(4);
      await settle();
      // ⌘Z until the run is undone (one batch = one step; the setup may share it) — the card itself stays.
      for (let i = 0; i < 2 && card('cut').variants.length; i += 1) { S().undo(); await settle(); }
      expect(card('cut').variants.length).toBe(0);
      await S().runNode('cut', 'k');
      expect(card('cut').variants.length).toBe(4);
      expect(await files()).toEqual(made); // no `_2` / `-2` copies
      expect(card('cut').variants.map((v) => v.meta?.name).sort()).toEqual(made.filter((f) => f.startsWith('undo_cut_')));
      // A piece file deleted on disk: Run again makes it again under its own name, free, no new version.
      await settle();
      const gone = card('cut').variants[1];
      await fs.unlink(generatedFile(gone.image as string));
      log = [];
      await S().runNode('cut', 'k');
      expect(log.map((b) => b.pieces)).toEqual([[(gone.meta!.cut as { piece: number }).piece]]);
      expect(fsSync.existsSync(generatedFile(gone.image as string))).toBe(true);
      expect([card('cut').variants.length, (await files()).length]).toEqual([4, made.length]);
      // Nothing missing: Run again sends nothing.
      log = [];
      await S().runNode('cut', 'k');
      expect(log.length).toBe(0);
    }, 30_000);
  });

  it('Stop works INSIDE a picture and progress moves per request; the next run makes only the rest', async () => {
    const pic = await sharp({ create: { width: 480, height: 480, channels: 3, background: '#a0a020' } }).png().toBuffer();
    const body = await importPicture('stop.png', pic);
    const imp = { id: 'imp', type: 'import', title: 'Import', params: {}, variants: [{ id: 'v1', label: 'stop.png', image: body.url, meta: pictureVariantMeta(body), createdAt: 1 }] } as unknown as PipelineNode;
    const node = { id: 'cut3', type: 'cut', title: 'Cut', params: { cuts: [grid(12, 12)] }, variants: [] } as unknown as PipelineNode;
    const out: NodeVariant[] = []; const log: CutRunRequest[] = []; const progress: number[] = []; const warns: string[] = [];
    await runCutNode(ctxOf(node, imp, out, { progress: (p) => progress.push(p), stopped: () => log.length >= 1, warn: (m) => warns.push(m) }), { post: realPost(log), project: () => ({ id: PID }) });
    expect([log.length, out.length]).toEqual([1, 48]);
    expect(warns[0]).toMatch(/Stopped after 48 pieces/);
    expect(progress.some((p) => p > 0 && p < 1)).toBe(true);
    const log2: CutRunRequest[] = []; const progress2: number[] = [];
    await runCutNode(ctxOf({ ...node, variants: out }, imp, out, { progress: (p) => progress2.push(p) }), { post: realPost(log2), project: () => ({ id: PID }) });
    expect(log2.map((b) => b.pieces!.length)).toEqual([48, 48]);
    expect(log2[0].pieces![0]).toBe(49);
    expect(out.length).toBe(144);
    expect(progress2.filter((p) => p > 0 && p < 1).length).toBeGreaterThanOrEqual(1);
    // doneItems rides on the last version of each request only (not O(n²)) and still covers every piece.
    expect(out.filter((v) => Array.isArray(v.meta?.doneItems)).length).toBe(3);
    expect(cutWork({ ...node, variants: out }, [{ src: body.masterUrl, name: 'stop' }])[0].done).toBe(true);
  }, 30_000);
});

// ── Q7 ───────────────────────────────────────────────────────────────────────
describe('R19 FIX Q7 — every piece is its own Explorer row; names never read as a piece count', () => {
  it('9 pieces → 9 Explorer rows named like the files; meta.cut says piece n of 9 and picture k of N', async () => {
    const pics = await Promise.all(['row-a', 'row-b'].map(async (n, i) => importPicture(`${n}.png`, await sharp({ create: { width: 90, height: 90, channels: 3, background: i ? '#111111' : '#eeeeee' } }).png().toBuffer())));
    const imp = { id: 'imp', type: 'import', title: 'Import', params: {}, variants: pics.map((b, i) => ({ id: `v${i}`, label: b.name, image: b.url, meta: pictureVariantMeta(b), createdAt: 1 })) } as unknown as PipelineNode;
    const node = { id: 'cut4', type: 'cut', title: 'Cut', params: { cuts: [grid(3, 3)] }, variants: [] } as unknown as PipelineNode;
    const out: NodeVariant[] = [];
    await runCutNode(ctxOf(node, imp, out), { post: realPost(), project: () => ({ id: PID }) });
    expect(out).toHaveLength(18);
    expect(out.every((v) => v.meta?.generated === true)).toBe(true);
    expect(out[out.length - 1].meta!.cut).toMatchObject({ piece: 1, of: 9, picture: 1, pictures: 2 });
    const rows = canvasPictureFiles('/projects/x', 'x', 'X', picturesFromNodes([{ ...node, variants: out } as PipelineNode]));
    expect(rows.filter((r) => /_cut_0\d\.png$/.test(r.name)).length).toBe(18);
  });
  it('the same picture cut in ANOTHER project: `_cut_01-2.png`, never `_cut_01_2` (\"piece 1 of 2\")', async () => {
    const src = await sharp({ create: { width: 100, height: 100, channels: 3, background: '#123456' } }).png().toBuffer();
    const req: CutRunRequest = { source: { dataUrl: `data:image/png;base64,${src.toString('base64')}`, name: 'shared' }, params: { cuts: [grid(1, 2)] }, projectId: 'proj-one' };
    const one = await runCut(req);
    const two = await runCut({ ...req, projectId: 'proj-two' });
    const three = await runCut({ ...req, projectId: 'proj-one' });
    expect(one.pieces.map((p) => p.fileName)).toEqual(['shared_cut_01.png', 'shared_cut_02.png']);
    expect(two.pieces.map((p) => p.fileName)).toEqual(['shared_cut_01-2.png', 'shared_cut_02-2.png']);
    expect(three.pieces.map((p) => [p.fileName, p.reused])).toEqual([['shared_cut_01.png', true], ['shared_cut_02.png', true]]);
    const owner = JSON.parse(await fs.readFile(path.join(LIB(), '.shared_cut_01-2.png.owner.json'), 'utf8'));
    expect(owner.projectId).toBe('proj-two');
    // Other bytes under a taken name (same project) also get -2.
    const other = await sharp({ create: { width: 100, height: 100, channels: 3, background: '#654321' } }).png().toBuffer();
    const four = await runCut({ ...req, source: { ...req.source, dataUrl: `data:image/png;base64,${other.toString('base64')}` } });
    expect(four.pieces.map((p) => p.fileName)).toEqual(['shared_cut_01-3.png', 'shared_cut_02-3.png']);
  });
});
