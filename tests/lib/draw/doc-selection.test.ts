import { describe, it, expect } from 'vitest';
import { pointInSelection, selectionBBox, selectionBBoxIn, intersectRect } from '@/lib/draw/doc/selection';
import { createHistory, patchBytes, type PixelPatch } from '@/lib/draw/doc/history';
import { createDoc, addLayer, updateLayer } from '@/lib/draw/doc/doc';
import { compositeOp } from '@/lib/draw/doc/composite';
import type { Rect, Selection, SurfaceStore } from '@/lib/draw/types';

const sel = (s: Partial<Selection>): Selection => ({ kind: 'rect', bbox: { x: 10, y: 10, w: 20, h: 10 }, feather: 0, inverted: false, ...s });

describe('pointInSelection (pure)', () => {
  it('rect: half-open bounds', () => {
    const s = sel({});
    expect(pointInSelection(s, { x: 10, y: 10 })).toBe(true);
    expect(pointInSelection(s, { x: 29.9, y: 19.9 })).toBe(true);
    expect(pointInSelection(s, { x: 30, y: 15 })).toBe(false);
    expect(pointInSelection(s, { x: 9.9, y: 15 })).toBe(false);
  });
  it('ellipse: centre in, bbox corner out, axis ends on the boundary', () => {
    const s = sel({ kind: 'ellipse', bbox: { x: 0, y: 0, w: 40, h: 20 } });
    expect(pointInSelection(s, { x: 20, y: 10 })).toBe(true);
    expect(pointInSelection(s, { x: 1, y: 1 })).toBe(false);
    expect(pointInSelection(s, { x: 0, y: 10 })).toBe(true);
    expect(pointInSelection(s, { x: 39.9, y: 10 })).toBe(true);
    expect(pointInSelection(s, { x: 20, y: 20.1 })).toBe(false);
    expect(pointInSelection(sel({ kind: 'ellipse', bbox: { x: 0, y: 0, w: 0, h: 10 } }), { x: 0, y: 5 })).toBe(false);
  });
  it('lasso: even-odd (a self-intersecting bow-tie and a concave U)', () => {
    // Concave "U": the notch is outside.
    const U = sel({ kind: 'lasso', polygon: [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 30 }, { x: 20, y: 30 }, { x: 20, y: 10 }, { x: 10, y: 10 }, { x: 10, y: 30 }, { x: 0, y: 30 }] });
    expect(pointInSelection(U, { x: 5, y: 20 })).toBe(true);
    expect(pointInSelection(U, { x: 15, y: 20 })).toBe(false);
    expect(pointInSelection(U, { x: 15, y: 5 })).toBe(true);
    // Star (pentagram): even-odd leaves the centre pentagon OUT.
    const star = [0, 2, 4, 1, 3].map((k) => ({ x: 50 + 40 * Math.sin((k * 2 * Math.PI) / 5), y: 50 - 40 * Math.cos((k * 2 * Math.PI) / 5) }));
    const S = sel({ kind: 'lasso', polygon: star });
    expect(pointInSelection(S, { x: 50, y: 50 })).toBe(false);
    expect(pointInSelection(S, { x: 50, y: 15 })).toBe(true); // inside the top point
    expect(pointInSelection(S, { x: 5, y: 95 })).toBe(false);
    // A degenerate lasso falls back to its bbox.
    expect(pointInSelection(sel({ kind: 'lasso', polygon: [{ x: 0, y: 0 }] }), { x: 12, y: 12 })).toBe(true);
  });
  it('inverted negates every kind; mask tests its bbox', () => {
    expect(pointInSelection(sel({ inverted: true }), { x: 15, y: 15 })).toBe(false);
    expect(pointInSelection(sel({ inverted: true }), { x: 0, y: 0 })).toBe(true);
    expect(pointInSelection(sel({ kind: 'ellipse', bbox: { x: 0, y: 0, w: 10, h: 10 }, inverted: true }), { x: 5, y: 5 })).toBe(false);
    expect(pointInSelection(sel({ kind: 'mask', maskSurfaceId: 'm' }), { x: 15, y: 15 })).toBe(true);
    expect(pointInSelection(sel({ kind: 'mask', maskSurfaceId: 'm', inverted: true }), { x: 15, y: 15 })).toBe(false);
  });
});

describe('selection bbox', () => {
  it('grows by the feather; lasso uses its polygon', () => {
    expect(selectionBBox(sel({ feather: 4 }))).toEqual({ x: 6, y: 6, w: 28, h: 18 });
    expect(selectionBBox(sel({ kind: 'lasso', bbox: { x: 0, y: 0, w: 0, h: 0 }, polygon: [{ x: 5, y: 7 }, { x: 9, y: 1 }, { x: 2, y: 3 }] }))).toEqual({ x: 2, y: 1, w: 7, h: 6 });
  });
  it('selectionBBoxIn clamps to integer bounds; inverted → all bounds; disjoint → null', () => {
    const B: Rect = { x: 0, y: 0, w: 25, h: 100 };
    expect(selectionBBoxIn(sel({ bbox: { x: 10.4, y: 10.6, w: 20, h: 10 } }), B)).toEqual({ x: 10, y: 10, w: 15, h: 11 });
    expect(selectionBBoxIn(sel({ inverted: true }), B)).toEqual(B);
    expect(selectionBBoxIn(sel({ bbox: { x: 200, y: 0, w: 5, h: 5 } }), B)).toBeNull();
    expect(intersectRect({ x: 0, y: 0, w: 5, h: 5 }, { x: 5, y: 0, w: 5, h: 5 })).toBeNull();
  });
});

describe('compositeOp', () => {
  it('maps normal to source-over and passes the rest through', () => {
    expect(compositeOp('normal')).toBe('source-over');
    expect(compositeOp('multiply')).toBe('multiply');
    expect(compositeOp('color-dodge')).toBe('color-dodge');
  });
});

// ───────────── history with fake ImageData-like objects ─────────────

const fakeImage = (bytes: number) => ({ width: 1, height: bytes / 4, data: new Uint8ClampedArray(bytes), colorSpace: 'srgb' }) as unknown as ImageData;
const patch = (id: string, bytes: number): PixelPatch => ({ id, rect: { x: 0, y: 0, w: 1, h: bytes / 4 }, before: fakeImage(bytes), after: fakeImage(bytes) });

function fakeSurfaces(): SurfaceStore & { writes: { id: string; data: ImageData }[] } {
  const writes: { id: string; data: ImageData }[] = [];
  return {
    writes,
    get: () => undefined,
    ensure: () => ({ width: 1, height: 1 }) as unknown as OffscreenCanvas,
    delete: () => {},
    read: () => null,
    write: (id, _r, data) => { writes.push({ id, data }); },
    ids: () => [],
  };
}

describe('history', () => {
  const d0 = createDoc({ width: 10, height: 10 });
  const d1 = addLayer(d0, 'raster').doc;
  const d2 = updateLayer(d1, d1.activeLayerId!, { opacity: 0.5 });
  const d3 = updateLayer(d2, d1.activeLayerId!, { blend: 'screen' });

  it('undo/redo walks doc snapshots and writes before/after patches', () => {
    const h = createHistory();
    const s = fakeSurfaces();
    const p = patch('x', 400);
    h.push({ label: 'Add layer', before: d0, after: d1 });
    h.push({ label: 'Brush stroke', before: d1, after: d2, pixels: [p] });
    expect(h.labels()).toEqual({ undo: ['Brush stroke', 'Add layer'], redo: [] });
    expect(h.undo(s)).toBe(d1);
    expect(s.writes.at(-1)!.data).toBe(p.before);
    expect(h.canRedo()).toBe(true);
    expect(h.redo(s)).toBe(d2);
    expect(s.writes.at(-1)!.data).toBe(p.after);
    expect(h.undo(s)).toBe(d1);
    expect(h.undo(s)).toBe(d0);
    expect(h.undo(s)).toBeNull();
    expect(h.canUndo()).toBe(false);
    expect(h.labels().redo).toEqual(['Add layer', 'Brush stroke']);
  });
  it('a new push clears redo and its bytes', () => {
    const h = createHistory();
    h.push({ label: 'a', before: d0, after: d1, pixels: [patch('x', 1000)] });
    const withA = h.bytes();
    h.undo(fakeSurfaces());
    h.push({ label: 'b', before: d0, after: d2 });
    expect(h.canRedo()).toBe(false);
    expect(h.bytes()).toBeLessThan(withA);
    expect(h.labels().undo).toEqual(['b']);
  });
  it('a no-op push (same doc, no pixels) adds nothing', () => {
    const h = createHistory();
    h.push({ label: 'noop', before: d1, after: d1 });
    expect(h.canUndo()).toBe(false);
  });
  it('evicts the oldest entries past maxBytes (keeps the newest)', () => {
    const h = createHistory({ maxBytes: 10_000 });
    for (let i = 0; i < 6; i++) h.push({ label: `s${i}`, before: d1, after: d2, pixels: [patch('x', 1000)] }); // ~2.5 kB each
    expect(patchBytes([patch('x', 1000)])).toBe(2000);
    expect(h.bytes()).toBeLessThanOrEqual(10_000);
    expect(h.labels().undo).toEqual(['s5', 's4', 's3']); // 4 × 2512 B > 10 000
    const big = createHistory({ maxBytes: 100 });
    big.push({ label: 'huge', before: d0, after: d1, pixels: [patch('x', 4000)] });
    expect(big.labels().undo).toEqual(['huge']);
    big.push({ label: 'huge2', before: d1, after: d2, pixels: [patch('x', 4000)] });
    expect(big.labels().undo).toEqual(['huge2']);
  });
  it('evicts past maxSteps', () => {
    const h = createHistory({ maxSteps: 3 });
    for (const [i, [a, b]] of ([[d0, d1], [d1, d2], [d2, d3], [d3, d0]] as const).entries()) h.push({ label: `s${i}`, before: a, after: b });
    expect(h.labels().undo).toEqual(['s3', 's2', 's1']);
  });
  it('undo applies multiple patches in reverse order', () => {
    const h = createHistory();
    const s = fakeSurfaces();
    const a = patch('a', 40), b = patch('b', 40);
    h.push({ label: 'Layer via Cut', before: d0, after: d1, pixels: [a, b] });
    h.undo(s);
    expect(s.writes.map((w) => w.id)).toEqual(['b', 'a']);
  });
});
