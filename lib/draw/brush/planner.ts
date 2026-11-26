/**
 * Stroke planner — turns pointer samples into dabs. PURE (no DOM, no canvas): testable in node.
 *
 * Pipeline per sample: raw → window average (stabilisation) → streamline (exponential lag) → pull-string (lazy mouse)
 * → distance spacing with sub-sample interpolation of pressure/tilt/speed → dynamics (pressure curves, velocity,
 * tilt, follow-stroke) → seeded jitter (mulberry32) → colour dynamics (HSV) → start taper (by distance) →
 * end-taper lookahead queue (released when the head is far enough, flushed in end()).
 * Pixel-perfect mode: integer Bresenham path with L-corner removal (Aseprite), 1-px step.
 *
 * Determinism: the only randomness is mulberry32(seed); the same inputs + params + seed give identical dabs.
 * Pressure: mouse/touch samples are treated as full pressure (1) — their 0.5/0 report is not a real sensor
 * (Krita does the same); taper still applies to them by distance (Procreate "touch taper").
 */
import type { BrushParams, Dab, StrokeInput } from '../types';
import { evalCurve } from './curves';

export interface StrokePlanner { push(p: StrokeInput): Dab[]; end(): Dab[] }

// ───────────── helpers (exported for tests) ─────────────

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smoothstep = (t: number) => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };

/** Reference length (px) that `taper.start/end = 1` spans for a brush of diameter `size`. */
export function taperLength(size: number, amount: number): number {
  return clamp(size * 12, 60, 600) * clamp(amount, 0, 1);
}

/** Taper factor → size multiplier and opacity multiplier. */
export function taperFactors(t: number): { size: number; opacity: number } {
  const e = smoothstep(t);
  return { size: 0.08 + 0.92 * e, opacity: 0.5 + 0.5 * e };
}

// colour ───────────────────────────────────────────────
type RGBA = [number, number, number, number];
export function parseColor(c: string): RGBA | null {
  const s = c.trim().toLowerCase();
  let m = /^#([0-9a-f]{3,8})$/.exec(s);
  if (m) {
    const h = m[1];
    if (h.length === 3 || h.length === 4) {
      const v = h.split('').map((ch) => parseInt(ch + ch, 16));
      return [v[0], v[1], v[2], h.length === 4 ? v[3] / 255 : 1];
    }
    if (h.length === 6 || h.length === 8) {
      const v = [0, 2, 4, 6].map((i) => parseInt(h.slice(i, i + 2), 16));
      return [v[0], v[1], v[2], h.length === 8 ? v[3] / 255 : 1];
    }
    return null;
  }
  m = /^rgba?\(([^)]+)\)$/.exec(s);
  if (m) {
    const parts = m[1].split(/[\s,/]+/).filter(Boolean).map((p) => (p.endsWith('%') ? parseFloat(p) * 2.55 : parseFloat(p)));
    if (parts.length < 3 || parts.slice(0, 3).some((n) => !Number.isFinite(n))) return null;
    const a = parts.length > 3 && Number.isFinite(parts[3]) ? (m[1].includes('%') && parts[3] > 1 ? parts[3] / 255 : parts[3]) : 1;
    return [clamp(parts[0], 0, 255), clamp(parts[1], 0, 255), clamp(parts[2], 0, 255), clamp(a, 0, 1)];
  }
  return null;
}

export function formatColor([r, g, b, a]: RGBA): string {
  const R = Math.round(r), G = Math.round(g), B = Math.round(b);
  if (a >= 1) return '#' + [R, G, B].map((v) => v.toString(16).padStart(2, '0')).join('');
  return `rgba(${R},${G},${B},${+a.toFixed(3)})`;
}

export function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return [h, max === 0 ? 0 : d / max, max];
}

export function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  h = ((h % 360) + 360) % 360;
  const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
  let rgb: [number, number, number];
  if (h < 60) rgb = [c, x, 0]; else if (h < 120) rgb = [x, c, 0]; else if (h < 180) rgb = [0, c, x];
  else if (h < 240) rgb = [0, x, c]; else if (h < 300) rgb = [x, 0, c]; else rgb = [c, 0, x];
  return [(rgb[0] + m) * 255, (rgb[1] + m) * 255, (rgb[2] + m) * 255];
}

// pixel-perfect ─────────────────────────────────────────
/** Integer line between two pixels, inclusive of both ends. */
export function bresenham(x0: number, y0: number, x1: number, y1: number): [number, number][] {
  const out: [number, number][] = [];
  let dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy, x = x0, y = y0;
  for (let guard = 0; guard < 100000; guard++) {
    out.push([x, y]);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
  }
  return out;
}

/** Aseprite pixel-perfect: drop the middle pixel of every L-shaped corner. */
export function pixelPerfectFilter(pts: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (const p of pts) {
    if (out.length && out[out.length - 1][0] === p[0] && out[out.length - 1][1] === p[1]) continue;
    out.push(p);
    while (out.length >= 3) {
      const a = out[out.length - 3], b = out[out.length - 2], c = out[out.length - 1];
      const ab = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) === 1;
      const bc = Math.abs(b[0] - c[0]) + Math.abs(b[1] - c[1]) === 1;
      const diag = Math.abs(a[0] - c[0]) === 1 && Math.abs(a[1] - c[1]) === 1;
      if (ab && bc && diag) out.splice(out.length - 2, 1);
      else break;
    }
  }
  return out;
}

// ───────────── planner ─────────────

interface Sample { x: number; y: number; p: number; tx: number; ty: number; t: number; pen: boolean }
interface Held { dab: Dab; dist: number; baseSize: number; baseOpacity: number }

const MAX_DABS_PER_CALL = 20000;

export function createStrokePlanner(params: BrushParams, opts: { seed: number; color: string }): StrokePlanner {
  const P = params;
  const rng = mulberry32(opts.seed);
  const baseRGBA = parseColor(opts.color);
  const colorJitter = !!baseRGBA && (P.jitter.hue > 0 || P.jitter.saturation > 0 || P.jitter.brightness > 0);
  const baseHSV = baseRGBA ? rgbToHsv(baseRGBA[0], baseRGBA[1], baseRGBA[2]) : [0, 0, 0];

  const win = Math.round(clamp(P.smoothing.window, 0, 32));
  const streamA = 1 - clamp(P.smoothing.streamline, 0, 1) * 0.92; // per-sample follow factor
  const stringLen = P.smoothing.pullString ? Math.max(3, P.size * 0.5 + P.smoothing.streamline * 30) : 0;
  const pixel = P.pixelPerfect;
  const taperStartLen = taperLength(P.size, P.taper.start);
  const taperEndLen = taperLength(P.size, P.taper.end);

  const rawWin: Sample[] = [];
  let lastRaw: Sample | null = null;
  let sm: Sample | null = null;          // smoothed (streamline) point
  let head: Sample | null = null;        // point the dabs have reached (after pull-string)
  let travelled = 0;                     // along the smoothed path
  let acc = 0;                           // distance since last dab
  let speed = 0;                         // px/ms, smoothed
  let dirAngle = 0;                      // degrees, last stroke direction
  let started = false;
  const held: Held[] = [];
  let released = 0;
  // pixel mode
  let lastPix: [number, number] | null = null;
  let pixQueue: [number, number][] = [];

  const usesTaper = (s: { pen: boolean }) => !(P.taper.pressureLinked && s.pen);

  function pressureOf(s: StrokeInput): number {
    if (s.pointerType !== 'pen') return 1;
    return clamp(Number.isFinite(s.pressure) ? s.pressure : 0.5, 0, 1);
  }

  function dabColor(): string {
    if (!colorJitter || !baseRGBA) return opts.color;
    const [h, s, v] = baseHSV;
    const nh = h + (rng() * 2 - 1) * P.jitter.hue * 180;
    const ns = clamp(s + (rng() * 2 - 1) * P.jitter.saturation, 0, 1);
    const nv = clamp(v + (rng() * 2 - 1) * P.jitter.brightness, 0, 1);
    const [r, g, b] = hsvToRgb(nh, ns, nv);
    return formatColor([r, g, b, baseRGBA[3]]);
  }

  /** Diameter at a point before jitter (used for spacing too). */
  function sizeAt(s: Sample, dist: number): number {
    const pc = evalCurve(P.dynamics.pressureSize, s.p);
    let d = P.size * lerp(clamp(P.minSize, 0, 1), 1, pc);
    const v = clamp(P.dynamics.velocitySize, -1, 1);
    if (v !== 0) d *= clamp(1 + v * clamp(speed / 2, 0, 1), 0.05, 2);
    if (taperStartLen > 0 && usesTaper(s)) d *= taperFactors(dist / taperStartLen).size;
    return Math.max(0.5, d);
  }

  function emitAt(s: Sample, dist: number, dirX: number, dirY: number, out: Held[]) {
    const count = Math.round(clamp(P.jitter.count, 1, 16));
    const diameter = sizeAt(s, dist);
    let startOpacity = 1;
    if (taperStartLen > 0 && usesTaper(s)) startOpacity = taperFactors(dist / taperStartLen).opacity;
    for (let i = 0; i < count; i++) {
      let size = diameter * (1 - clamp(P.jitter.size, 0, 1) * rng());
      let alpha = clamp(P.flow, 0, 1) * evalCurve(P.dynamics.pressureFlow, s.p) * evalCurve(P.dynamics.pressureOpacity, s.p);
      alpha *= 1 - clamp(P.jitter.opacity, 0, 1) * rng();
      alpha *= 1 - 0.6 * clamp(P.wet.dilution, 0, 1);
      alpha *= startOpacity;
      let angle = P.tip.angle;
      if (P.tip.followStroke) angle += dirAngle;
      if (P.dynamics.tiltAngle && s.pen && (s.tx !== 0 || s.ty !== 0)) angle = P.tip.angle + (Math.atan2(s.ty, s.tx) * 180) / Math.PI;
      angle += (rng() * 2 - 1) * clamp(P.jitter.angle, 0, 1) * 180;
      const roundness = clamp(P.tip.roundness * (1 - clamp(P.jitter.roundness, 0, 1) * rng()), 0.05, 1);
      const sc = (rng() * 2 - 1) * clamp(P.jitter.scatter, 0, 2) * diameter;
      const x = s.x + -dirY * sc, y = s.y + dirX * sc;
      const color = dabColor();
      size = Math.max(0.5, size);
      out.push({ dab: { x, y, size, opacity: clamp(alpha, 0, 1), angle: ((angle % 360) + 360) % 360, roundness, color }, dist, baseSize: size, baseOpacity: alpha });
    }
  }

  /** Walk a smoothed segment a→b placing dabs every spacing·diameter. */
  function walk(a: Sample, b: Sample, out: Held[]) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) return;
    const ux = dx / len, uy = dy / len;
    dirAngle = (Math.atan2(uy, ux) * 180) / Math.PI;
    let pos = 0;
    for (let guard = 0; guard < MAX_DABS_PER_CALL; guard++) {
      const f = pos / len;
      const here: Sample = { x: a.x + dx * f, y: a.y + dy * f, p: lerp(a.p, b.p, f), tx: lerp(a.tx, b.tx, f), ty: lerp(a.ty, b.ty, f), t: lerp(a.t, b.t, f), pen: b.pen };
      const step = Math.max(0.5, clamp(P.spacing, 0.01, 2) * sizeAt(here, travelled + pos));
      const need = step - acc;
      if (pos + need > len) { acc += len - pos; break; }
      pos += need; acc = 0;
      const g = pos / len;
      emitAt({ x: a.x + dx * g, y: a.y + dy * g, p: lerp(a.p, b.p, g), tx: lerp(a.tx, b.tx, g), ty: lerp(a.ty, b.ty, g), t: lerp(a.t, b.t, g), pen: b.pen }, travelled + pos, ux, uy, out);
    }
    travelled += len;
  }

  function release(final: boolean): Dab[] {
    const out: Dab[] = [];
    const click = final && travelled < 1;
    while (held.length) {
      const h = held[0];
      const remaining = travelled - h.dist;
      if (!final && remaining < taperEndLen) break;
      held.shift();
      if (final && !click && taperEndLen > 0 && remaining < taperEndLen) {
        const f = taperFactors(remaining / taperEndLen);
        h.dab.size = Math.max(0.5, h.baseSize * f.size);
        h.dab.opacity = clamp(h.baseOpacity * f.opacity, 0, 1);
      }
      out.push(h.dab);
      released++;
    }
    return out;
  }

  // ── pixel mode ──
  function pixelDab(px: number, py: number): Dab {
    return { x: px + 0.5, y: py + 0.5, size: Math.max(1, Math.round(P.size)), opacity: clamp(P.flow, 0, 1), angle: 0, roundness: 1, color: dabColor() };
  }
  function pixelAdvance(to: Sample, final: boolean): Dab[] {
    const nx = Math.floor(to.x), ny = Math.floor(to.y);
    const line: [number, number][] = lastPix ? bresenham(lastPix[0], lastPix[1], nx, ny).slice(1) : [[nx, ny]];
    lastPix = [nx, ny];
    pixQueue = pixelPerfectFilter(pixQueue.concat(line));
    const keep = final ? 0 : 2; // a corner can still be removed until two more pixels arrive
    const emit = pixQueue.splice(0, Math.max(0, pixQueue.length - keep));
    return emit.map(([x, y]) => pixelDab(x, y));
  }

  function smooth(s: Sample): Sample {
    let target = s;
    if (win >= 2) {
      rawWin.push(s);
      if (rawWin.length > win) rawWin.shift();
      const n = rawWin.length;
      target = { ...s, x: rawWin.reduce((a, r) => a + r.x, 0) / n, y: rawWin.reduce((a, r) => a + r.y, 0) / n, p: rawWin.reduce((a, r) => a + r.p, 0) / n };
    }
    if (!sm) sm = { ...target };
    else sm = { ...target, x: lerp(sm.x, target.x, streamA), y: lerp(sm.y, target.y, streamA), p: lerp(sm.p, target.p, streamA) };
    return sm;
  }

  function advanceTo(target: Sample, out: Held[]) {
    if (!head) { head = { ...target }; return; }
    let next = target;
    if (stringLen > 0) {
      const d = Math.hypot(target.x - head.x, target.y - head.y);
      if (d <= stringLen) { head = { ...head, p: target.p, tx: target.tx, ty: target.ty, t: target.t }; return; }
      const k = (d - stringLen) / d;
      next = { ...target, x: head.x + (target.x - head.x) * k, y: head.y + (target.y - head.y) * k };
    }
    walk(head, next, out);
    head = next;
  }

  return {
    push(inp: StrokeInput): Dab[] {
      if (!Number.isFinite(inp.x) || !Number.isFinite(inp.y)) return [];
      const s: Sample = { x: inp.x, y: inp.y, p: pressureOf(inp), tx: inp.tiltX || 0, ty: inp.tiltY || 0, t: Number.isFinite(inp.t) ? inp.t : 0, pen: inp.pointerType === 'pen' };
      if (lastRaw) {
        const dt = s.t - lastRaw.t;
        if (dt > 0) speed = lerp(speed, Math.hypot(s.x - lastRaw.x, s.y - lastRaw.y) / dt, 0.3);
      }
      lastRaw = s;
      const target = smooth(s);
      if (pixel) {
        if (!started) { started = true; lastPix = null; }
        return pixelAdvance(target, false);
      }
      const fresh: Held[] = [];
      if (!started) {
        started = true;
        head = { ...target };
        emitAt(head, 0, 1, 0, fresh);
      } else advanceTo(target, fresh);
      held.push(...fresh);
      return release(false);
    },
    end(): Dab[] {
      if (!started) return [];
      if (pixel) {
        if (lastRaw && !P.smoothing.pullString) return pixelAdvance(lastRaw, false).concat(pixelAdvance(lastRaw, true));
        return pixelAdvance(head ?? lastRaw!, true);
      }
      // catch up with the real pen position (not for pull-string: the string stays slack)
      if (lastRaw && head && !P.smoothing.pullString) {
        const fresh: Held[] = [];
        walk(head, { ...lastRaw }, fresh);
        head = { ...lastRaw };
        held.push(...fresh);
      }
      return release(true);
    },
  };
}
