import { describe, it, expect } from 'vitest';
import type { BrushParams, Dab, StrokeInput } from '@/lib/draw/types';
import { LINEAR, evalCurve, CURVES } from '@/lib/draw/brush/curves';
import { createStrokePlanner, mulberry32, pixelPerfectFilter, bresenham, parseColor, taperLength } from '@/lib/draw/brush/planner';
import { BRUSH_PRESETS, BRUSH_PARAM_SPECS, DEFAULT_BRUSH_ID, cloneBrush, getParam, setParam } from '@/lib/draw/brush/presets';

const base = (patch: Partial<BrushParams> = {}): BrushParams => cloneBrush(BRUSH_PRESETS.find((b) => b.id === 'paint-hard-round')!, {
  smoothing: { streamline: 0, window: 0, pullString: false }, taper: { start: 0, end: 0, pressureLinked: false },
  jitter: { size: 0, opacity: 0, angle: 0, roundness: 0, scatter: 0, count: 1, hue: 0, saturation: 0, brightness: 0 },
  grain: { id: 'none', scale: 1, depth: 0, mode: 'texturized' }, ...patch,
});

function line(n: number, x0: number, x1: number, f: (i: number, t: number) => Partial<StrokeInput> = () => ({})): StrokeInput[] {
  return Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1);
    return { x: x0 + (x1 - x0) * t, y: 100, pressure: 1, tiltX: 0, tiltY: 0, t: i * 8, pointerType: 'pen' as const, ...f(i, t) };
  });
}

function run(params: BrushParams, pts: StrokeInput[], seed = 7, color = '#336699'): Dab[] {
  const pl = createStrokePlanner(params, { seed, color });
  const out: Dab[] = [];
  for (const p of pts) out.push(...pl.push(p));
  out.push(...pl.end());
  return out;
}

const variance = (xs: number[]) => { const m = xs.reduce((a, b) => a + b, 0) / xs.length; return xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length; };

describe('curves', () => {
  it('LINEAR is identity and endpoints hold', () => {
    for (const x of [0, 0.25, 0.5, 1]) expect(evalCurve(LINEAR, x)).toBeCloseTo(x, 6);
    expect(evalCurve(CURVES.soft, 0)).toBe(0);
    expect(evalCurve(CURVES.soft, 1)).toBe(1);
  });
  it('clamps x and y to [0,1]', () => {
    expect(evalCurve(LINEAR, -3)).toBe(0);
    expect(evalCurve(LINEAR, 9)).toBe(1);
    expect(evalCurve({ points: [[0, 0], [0.5, 2], [1, 1]] }, 0.5)).toBeLessThanOrEqual(1);
  });
  it('is monotone for monotone points (no overshoot)', () => {
    for (const c of [CURVES.soft, CURVES.firm, CURVES.sCurve, { points: [[0, 0], [0.1, 0.9], [0.2, 0.95], [1, 1]] as [number, number][] }]) {
      let prev = -1;
      for (let i = 0; i <= 200; i++) { const v = evalCurve(c, i / 200); expect(v).toBeGreaterThanOrEqual(prev - 1e-12); prev = v; }
    }
  });
  it('passes through control points', () => {
    expect(evalCurve(CURVES.soft, 0.5)).toBeCloseTo(0.75, 6);
    expect(evalCurve(CURVES.sCurve, 0.3)).toBeCloseTo(0.12, 6);
  });
});

describe('planner', () => {
  it('mulberry32 is deterministic', () => {
    const a = mulberry32(42), b = mulberry32(42);
    for (let i = 0; i < 10; i++) expect(a()).toBe(b());
  });
  it('same input + seed gives identical dabs; another seed differs', () => {
    const p = base({ jitter: { size: 0.5, opacity: 0.5, angle: 1, roundness: 0.5, scatter: 1, count: 3, hue: 0.2, saturation: 0.2, brightness: 0.2 } });
    const pts = line(40, 0, 400, (i) => ({ pressure: 0.3 + (i % 5) / 10 }));
    const a = run(p, pts, 123), b = run(p, pts, 123), c = run(p, pts, 124);
    expect(a.length).toBeGreaterThan(10);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(c));
  });
  it('spacing: dab count ≈ length / (spacing·size) within 10%', () => {
    for (const [size, spacing] of [[20, 0.1], [10, 0.25], [40, 0.05], [8, 1]] as const) {
      const p = base({ size, spacing, minSize: 1 });
      const dabs = run(p, line(60, 0, 600));
      const expected = 600 / (spacing * size) + 1;
      expect(Math.abs(dabs.length - expected) / expected).toBeLessThan(0.1);
    }
  });
  it('pressure 0→1 grows size from minSize·size to size', () => {
    const p = base({ size: 40, minSize: 0.25, dynamics: { ...base().dynamics, pressureSize: LINEAR } });
    const dabs = run(p, line(100, 0, 800, (_i, t) => ({ pressure: t })));
    expect(dabs[0].size).toBeCloseTo(10, 0);
    expect(dabs[dabs.length - 1].size).toBeGreaterThan(39);
    for (let i = 1; i < dabs.length; i++) expect(dabs[i].size).toBeGreaterThanOrEqual(dabs[i - 1].size - 1e-9);
  });
  it('mouse input counts as full pressure', () => {
    const p = base({ size: 40, minSize: 0.25 });
    const dabs = run(p, line(20, 0, 200, () => ({ pointerType: 'mouse', pressure: 0.5 })));
    expect(dabs.every((d) => Math.abs(d.size - 40) < 1e-6)).toBe(true);
  });
  it('taper shrinks the first and last dabs', () => {
    const p = base({ size: 20, minSize: 1, taper: { start: 0.5, end: 0.5, pressureLinked: false } });
    const dabs = run(p, line(80, 0, 800));
    const mid = dabs[Math.floor(dabs.length / 2)];
    expect(mid.size).toBeCloseTo(20, 5);
    expect(dabs[0].size).toBeLessThan(mid.size * 0.2);
    expect(dabs[dabs.length - 1].size).toBeLessThan(mid.size * 0.3);
    expect(dabs[0].opacity).toBeLessThan(mid.opacity);
  });
  it('end taper holds dabs back until end() (lookahead) and end() flushes them', () => {
    const p = base({ size: 20, taper: { start: 0, end: 0.5, pressureLinked: false } });
    const pl = createStrokePlanner(p, { seed: 1, color: '#000' });
    let live = 0;
    for (const s of line(80, 0, 800)) live += pl.push(s).length;
    const flushed = pl.end().length;
    expect(flushed).toBeGreaterThan(0);
    const all = run(p, line(80, 0, 800), 1, '#000').length;
    expect(live + flushed).toBe(all);
  });
  it('pressureLinked taper skips pen input but tapers mouse', () => {
    const p = base({ size: 20, minSize: 1, taper: { start: 0.5, end: 0.5, pressureLinked: true } });
    expect(run(p, line(40, 0, 600))[0].size).toBeCloseTo(20, 5);
    expect(run(p, line(40, 0, 600, () => ({ pointerType: 'mouse' })))[0].size).toBeLessThan(5);
  });
  it('streamline reduces path jitter (variance of y)', () => {
    const rnd = mulberry32(9);
    const noisy = line(200, 0, 1000, () => ({ y: 100 + (rnd() * 2 - 1) * 12 }));
    const raw = run(base({ size: 10, spacing: 0.2 }), noisy);
    const smooth = run(base({ size: 10, spacing: 0.2, smoothing: { streamline: 0.85, window: 0, pullString: false } }), noisy);
    const win = run(base({ size: 10, spacing: 0.2, smoothing: { streamline: 0, window: 8, pullString: false } }), noisy);
    const vr = variance(raw.map((d) => d.y)), vs = variance(smooth.map((d) => d.y)), vw = variance(win.map((d) => d.y));
    expect(vs).toBeLessThan(vr * 0.4);
    expect(vw).toBeLessThan(vr * 0.5);
  });
  it('pull-string ignores movement shorter than the string', () => {
    const p = base({ size: 20, smoothing: { streamline: 0, window: 0, pullString: true } });
    const wobble = Array.from({ length: 30 }, (_, i) => ({ x: 100 + (i % 2) * 4, y: 100, pressure: 1, tiltX: 0, tiltY: 0, t: i * 8, pointerType: 'pen' as const }));
    expect(run(p, wobble).length).toBe(1);
  });
  it('velocity → size: fast strokes thin with negative velocitySize', () => {
    const p = base({ size: 20, minSize: 1, dynamics: { ...base().dynamics, velocitySize: -1 } });
    const slow = run(p, line(100, 0, 100)), fast = run(p, line(10, 0, 1000));
    const avg = (d: Dab[]) => d.reduce((a, b) => a + b.size, 0) / d.length;
    expect(avg(fast)).toBeLessThan(avg(slow) * 0.6);
  });
  it('follow-stroke rotates the tip with direction; tilt drives angle', () => {
    const fs = base({ tip: { shape: 'flat', roundness: 1, angle: 0, followStroke: true } });
    const down = run(fs, line(10, 0, 0, (i) => ({ x: 50, y: i * 20 })));
    expect(down[down.length - 1].angle).toBeCloseTo(90, 3);
    const tilt = base({ dynamics: { ...base().dynamics, tiltAngle: true } });
    expect(run(tilt, line(5, 0, 50, () => ({ tiltX: 0, tiltY: 30 })))[1].angle).toBeCloseTo(90, 3);
  });
  it('colour dynamics stay valid and vary with HSV jitter', () => {
    const p = base({ jitter: { ...base().jitter, hue: 0.3, brightness: 0.2 } });
    const dabs = run(p, line(30, 0, 300), 5, '#cc3344');
    expect(new Set(dabs.map((d) => d.color)).size).toBeGreaterThan(5);
    for (const d of dabs) expect(parseColor(d.color)).not.toBeNull();
    expect(run(base(), line(5, 0, 50), 5, 'tomato')[0].color).toBe('tomato');
  });
  it('pixel-perfect: integer 1-px steps without L-corners', () => {
    expect(pixelPerfectFilter([[0, 0], [1, 0], [1, 1], [2, 1], [2, 2]])).toEqual([[0, 0], [1, 1], [2, 2]]);
    expect(bresenham(0, 0, 3, 0)).toEqual([[0, 0], [1, 0], [2, 0], [3, 0]]);
    const p = BRUSH_PRESETS.find((b) => b.id === 'pixel-1')!;
    const pts = Array.from({ length: 30 }, (_, i) => ({ x: 10 + i * 0.7, y: 10 + i * 0.45, pressure: 1, tiltX: 0, tiltY: 0, t: i * 8, pointerType: 'mouse' as const }));
    const dabs = run(p, pts);
    const pix = dabs.map((d) => [d.x - 0.5, d.y - 0.5]);
    for (const [x, y] of pix) { expect(Number.isInteger(x)).toBe(true); expect(Number.isInteger(y)).toBe(true); }
    for (let i = 2; i < pix.length; i++) {
      const [a, b, c] = [pix[i - 2], pix[i - 1], pix[i]];
      const L = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) === 1 && Math.abs(b[0] - c[0]) + Math.abs(b[1] - c[1]) === 1 && Math.abs(a[0] - c[0]) === 1 && Math.abs(a[1] - c[1]) === 1;
      expect(L).toBe(false);
    }
    for (let i = 1; i < pix.length; i++) expect(Math.max(Math.abs(pix[i][0] - pix[i - 1][0]), Math.abs(pix[i][1] - pix[i - 1][1]))).toBe(1);
  });
  it('taperLength scales with size and clamps', () => {
    expect(taperLength(1, 1)).toBe(60);
    expect(taperLength(1000, 1)).toBe(600);
    expect(taperLength(20, 0)).toBe(0);
  });
});

describe('presets & specs', () => {
  const CATEGORIES = ['pencil', 'ink', 'marker', 'paint', 'watercolor', 'airbrush', 'charcoal', 'texture', 'comic', 'calligraphy', 'pixel', 'smudge', 'eraser'];
  it('≥ 24 presets, unique ids, every category covered, inspiredBy set, default exists', () => {
    expect(BRUSH_PRESETS.length).toBeGreaterThanOrEqual(24);
    expect(new Set(BRUSH_PRESETS.map((b) => b.id)).size).toBe(BRUSH_PRESETS.length);
    for (const c of CATEGORIES) expect(BRUSH_PRESETS.some((b) => b.category === c)).toBe(true);
    for (const b of BRUSH_PRESETS) expect((b.inspiredBy ?? '').length).toBeGreaterThan(3);
    expect(BRUSH_PRESETS.some((b) => b.id === DEFAULT_BRUSH_ID)).toBe(true);
  });
  it('every spec path resolves on every preset and the value is in range', () => {
    for (const b of BRUSH_PRESETS) for (const s of BRUSH_PARAM_SPECS) {
      const v = getParam(b, s.path);
      expect(v, `${b.id} ${s.path}`).not.toBeUndefined();
      if (s.kind === 'range') {
        expect(typeof v).toBe('number');
        expect(v as number, `${b.id} ${s.path}`).toBeGreaterThanOrEqual(s.min!);
        expect(v as number, `${b.id} ${s.path}`).toBeLessThanOrEqual(s.max!);
      } else if (s.kind === 'toggle') expect(typeof v).toBe('boolean');
      else if (s.kind === 'select') expect(s.options!.map((o) => o.value)).toContain(v);
      else if (s.kind === 'curve') {
        const pts = (v as { points: [number, number][] }).points;
        expect(pts[0][0]).toBe(0); expect(pts[pts.length - 1][0]).toBe(1);
        for (let i = 1; i < pts.length; i++) expect(pts[i][0]).toBeGreaterThan(pts[i - 1][0]);
      }
    }
  });
  it('every preset produces dabs for a simple stroke', () => {
    for (const b of BRUSH_PRESETS) expect(run(b, line(30, 0, 300)).length, b.id).toBeGreaterThan(0);
  });
  it('specs: unique paths, en+fr labels and help, valid groups', () => {
    expect(new Set(BRUSH_PARAM_SPECS.map((s) => s.path)).size).toBe(BRUSH_PARAM_SPECS.length);
    for (const s of BRUSH_PARAM_SPECS) {
      expect(s.label.en && s.label.fr && s.help.en && s.help.fr).toBeTruthy();
      expect(['tip', 'dynamics', 'jitter', 'taper', 'smoothing', 'grain', 'wet', 'render']).toContain(s.group);
      if (s.kind === 'range') expect(s.min! < s.max! && s.step! > 0).toBe(true);
    }
  });
  it('setParam is immutable with structural sharing', () => {
    const b = BRUSH_PRESETS[0];
    const snap = JSON.stringify(b);
    const n = setParam(b, 'jitter.scatter', 1.5);
    expect(getParam(n, 'jitter.scatter')).toBe(1.5);
    expect(JSON.stringify(b)).toBe(snap);
    expect(n).not.toBe(b);
    expect(n.jitter).not.toBe(b.jitter);
    expect(n.tip).toBe(b.tip);
    expect(getParam(setParam(b, 'size', 99), 'size')).toBe(99);
  });
  it('cloneBrush deep-copies and merges nested patches', () => {
    const b = BRUSH_PRESETS[0];
    const c = cloneBrush(b, { tip: { ...b.tip, angle: 12 } });
    expect(c.tip.angle).toBe(12);
    expect(c.dynamics.pressureSize).not.toBe(b.dynamics.pressureSize);
    expect(c.dynamics.pressureSize).toEqual(b.dynamics.pressureSize);
  });
});
