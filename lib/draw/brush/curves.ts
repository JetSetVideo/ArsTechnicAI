/**
 * Response curves for brush dynamics (pressure → size/opacity/flow).
 * Monotone cubic Hermite interpolation (Fritsch–Carlson): never overshoots between control points,
 * so a monotone set of points gives a monotone curve. PURE.
 */
import type { Curve } from '../types';

export const LINEAR: Curve = { points: [[0, 0], [1, 1]] };

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : Number.isFinite(v) ? v : 0);

/** Sorted, deduplicated points with x in [0,1]; endpoints at x=0 and x=1 are ensured. */
function normalize(c: Curve | null | undefined): [number, number][] {
  const raw = (c?.points ?? []).filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]));
  if (raw.length === 0) return [[0, 0], [1, 1]];
  const pts = raw.map(([x, y]) => [clamp01(x), clamp01(y)] as [number, number]).sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const p of pts) {
    if (out.length && Math.abs(out[out.length - 1][0] - p[0]) < 1e-9) out[out.length - 1] = p;
    else out.push(p);
  }
  if (out[0][0] > 0) out.unshift([0, out[0][1]]);
  if (out[out.length - 1][0] < 1) out.push([1, out[out.length - 1][1]]);
  return out;
}

interface Prepared { xs: number[]; ys: number[]; ms: number[] }
const cache = new WeakMap<Curve, Prepared>();

function prepare(c: Curve): Prepared {
  const hit = cache.get(c);
  if (hit) return hit;
  const pts = normalize(c);
  const n = pts.length;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  const ms: number[] = new Array(n).fill(0);
  if (n === 2) { ms[0] = ms[1] = d[0]; }
  else {
    ms[0] = d[0];
    ms[n - 1] = d[n - 2];
    for (let i = 1; i < n - 1; i++) ms[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
    // Fritsch–Carlson limiter
    for (let i = 0; i < n - 1; i++) {
      if (d[i] === 0) { ms[i] = 0; ms[i + 1] = 0; continue; }
      const a = ms[i] / d[i];
      const b = ms[i + 1] / d[i];
      const s = a * a + b * b;
      if (s > 9) {
        const t = 3 / Math.sqrt(s);
        ms[i] = t * a * d[i];
        ms[i + 1] = t * b * d[i];
      }
    }
  }
  const p = { xs, ys, ms };
  if (c && typeof c === 'object') cache.set(c, p);
  return p;
}

/** Evaluate a curve at x (clamped to [0,1]); result clamped to [0,1]. */
export function evalCurve(c: Curve, x: number): number {
  const { xs, ys, ms } = prepare(c ?? LINEAR);
  const xx = clamp01(x);
  const n = xs.length;
  if (xx <= xs[0]) return clamp01(ys[0]);
  if (xx >= xs[n - 1]) return clamp01(ys[n - 1]);
  let i = 0;
  while (i < n - 2 && xx > xs[i + 1]) i++;
  const h = xs[i + 1] - xs[i];
  const t = (xx - xs[i]) / h;
  const t2 = t * t, t3 = t2 * t;
  const v = (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * ms[i]
    + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * ms[i + 1];
  return clamp01(v);
}

/** Convenience curves used by presets. */
export const CURVES = {
  linear: LINEAR,
  soft: { points: [[0, 0], [0.5, 0.75], [1, 1]] } as Curve,       // light touch reaches more
  firm: { points: [[0, 0], [0.5, 0.3], [1, 1]] } as Curve,        // needs pressure
  sCurve: { points: [[0, 0], [0.3, 0.12], [0.7, 0.88], [1, 1]] } as Curve,
  constant: { points: [[0, 1], [1, 1]] } as Curve,                // ignores pressure
  half: { points: [[0, 0.5], [1, 1]] } as Curve,
};
