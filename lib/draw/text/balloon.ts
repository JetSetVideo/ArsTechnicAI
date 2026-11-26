/**
 * Comic balloon outlines (lane `typesetter`). PURE path maths: returns SVG path data usable by Path2D.
 * `box` = the text block to enclose; the balloon adds `b.padding` around it, then a shape:
 * - speech / whisper: rounded superellipse (|x/a|³+|y/b|³=1, encloses the padded box) + a curved tail
 *   whose tip is exactly `b.tail`; whisper is the same outline, dashed by the renderer.
 * - thought: cloud of semicircular bumps + 2–3 trailing bubbles, the last centred on `b.tail`.
 * - shout: spiky burst; the spike nearest the tail is stretched to touch `b.tail`.
 * - caption: rectangle (optional wedge pointer toward the tail).  none: ''.
 */
import type { BalloonStyle, Point, Rect } from '../types';

type P = Point;
const f = (n: number) => (Math.round(n * 100) / 100).toString();
const pt = (p: P) => `${f(p.x)} ${f(p.y)}`;
const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);
const lerp = (a: P, b: P, t: number): P => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

interface Frame { c: P; a: number; b: number; r: Rect }

function frameOf(box: Rect, pad: number): Frame {
  const p = Math.max(0, pad || 0);
  const r = { x: box.x - p, y: box.y - p, w: Math.max(1, box.w + 2 * p), h: Math.max(1, box.h + 2 * p) };
  const k = Math.cbrt(2); // superellipse n=3 through the rect corners
  return { c: { x: r.x + r.w / 2, y: r.y + r.h / 2 }, a: Math.max(4, (r.w / 2) * k), b: Math.max(4, (r.h / 2) * k), r };
}

/** N samples of the superellipse, clockwise on screen (y down), starting at angle 0 (right). */
function ring(fr: Frame, n = 72, scale = 1): P[] {
  const out: P[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    const c = Math.cos(t), s = Math.sin(t);
    out.push({
      x: fr.c.x + fr.a * scale * Math.sign(c) * Math.pow(Math.abs(c), 2 / 3),
      y: fr.c.y + fr.b * scale * Math.sign(s) * Math.pow(Math.abs(s), 2 / 3),
    });
  }
  return out;
}

function nearestIndexByAngle(pts: P[], c: P, target: P): number {
  const phi = Math.atan2(target.y - c.y, target.x - c.x);
  let best = 0, bestD = Infinity;
  pts.forEach((p, i) => {
    let d = Math.abs(Math.atan2(p.y - c.y, p.x - c.x) - phi);
    if (d > Math.PI) d = 2 * Math.PI - d;
    if (d < bestD) { bestD = d; best = i; }
  });
  return best;
}

/** Tail is drawn only when the tip lies clearly outside the outline. */
function tailOutside(pts: P[], c: P, tail: P | null): tail is P {
  if (!tail || !Number.isFinite(tail.x) || !Number.isFinite(tail.y)) return false;
  const k = nearestIndexByAngle(pts, c, tail);
  return dist(c, tail) > dist(c, pts[k]) + 2;
}

/** Catmull-Rom through pts[i0..i1] (indices modulo the ring) as cubic Béziers; no leading M. */
function smoothRun(pts: P[], i0: number, i1: number): string {
  const n = pts.length;
  const at = (i: number) => pts[((i % n) + n) % n];
  let d = '';
  for (let i = i0; i < i1; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    d += ` C ${pt(c1)} ${pt(c2)} ${pt(p2)}`;
  }
  return d;
}

function bboxOf(points: P[]): Rect {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of points) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export interface BalloonGeometry { d: string; bounds: Rect | null }

function speech(fr: Frame, tail: P | null): BalloonGeometry {
  const pts = ring(fr);
  const n = pts.length;
  if (!tailOutside(pts, fr.c, tail)) {
    return { d: `M ${pt(pts[0])}${smoothRun(pts, 0, n)} Z`, bounds: bboxOf(pts) };
  }
  const k = nearestIndexByAngle(pts, fr.c, tail);
  // tail base ≈ 30 % of the short semi-axis on each side, at least one sample
  const step = dist(pts[0], pts[1]) || 1;
  const s = Math.max(1, Math.min(Math.floor(n / 8), Math.round((Math.min(fr.a, fr.b) * 0.3) / step)));
  const start = k + s, end = k + n - s;            // run the long way round
  const B2 = pts[start % n], B1 = pts[end % n];    // B1 = before the tail, B2 = after
  const len = dist(lerp(B1, B2, 0.5), tail);
  const dir = { x: (tail.x - fr.c.x) / (dist(fr.c, tail) || 1), y: (tail.y - fr.c.y) / (dist(fr.c, tail) || 1) };
  const perp = { x: -dir.y, y: dir.x };
  const bend = len * 0.18;                           // curved, slightly swept tail
  const m1 = lerp(B1, tail, 0.55), m2 = lerp(tail, B2, 0.45);
  const q1 = { x: m1.x + perp.x * bend, y: m1.y + perp.y * bend };
  const q2 = { x: m2.x + perp.x * bend * 0.6, y: m2.y + perp.y * bend * 0.6 };
  const d = `M ${pt(B2)}${smoothRun(pts, start, end)} Q ${pt(q1)} ${pt(tail)} Q ${pt(q2)} ${pt(B2)} Z`;
  return { d, bounds: bboxOf([...pts, tail]) };
}

function circle(c: P, r: number): string {
  return ` M ${f(c.x + r)} ${f(c.y)} A ${f(r)} ${f(r)} 0 1 0 ${f(c.x - r)} ${f(c.y)} A ${f(r)} ${f(r)} 0 1 0 ${f(c.x + r)} ${f(c.y)} Z`;
}

function thought(fr: Frame, tail: P | null): BalloonGeometry {
  const dense = ring(fr, 144, 1.02);
  // arc-length resample into M bump anchors
  const cum: number[] = [0];
  for (let i = 1; i <= dense.length; i++) cum.push(cum[i - 1] + dist(dense[i - 1], dense[i % dense.length]));
  const per = cum[cum.length - 1];
  const bumpLen = Math.max(18, Math.min(fr.a, fr.b) * 0.55);
  const M = Math.max(8, Math.min(28, Math.round(per / bumpLen)));
  const anchors: P[] = [];
  let j = 0;
  for (let m = 0; m < M; m++) {
    const target = (m / M) * per;
    while (j < dense.length - 1 && cum[j + 1] < target) j++;
    const t = (target - cum[j]) / Math.max(1e-9, cum[j + 1] - cum[j]);
    anchors.push(lerp(dense[j], dense[(j + 1) % dense.length], t));
  }
  let d = `M ${pt(anchors[0])}`;
  const ext: P[] = [];
  for (let m = 0; m < M; m++) {
    const a = anchors[m], b = anchors[(m + 1) % M];
    const r = dist(a, b) / 2;
    d += ` A ${f(r)} ${f(r)} 0 0 1 ${pt(b)}`;       // sweep 1 = clockwise on screen = bulges outward
    const mid = lerp(a, b, 0.5);
    const out = { x: mid.x - fr.c.x, y: mid.y - fr.c.y };
    const L = Math.hypot(out.x, out.y) || 1;
    ext.push({ x: mid.x + (out.x / L) * r, y: mid.y + (out.y / L) * r }, a);
  }
  d += ' Z';
  if (tailOutside(dense, fr.c, tail)) {
    const k = nearestIndexByAngle(dense, fr.c, tail);
    const S = dense[k];
    const r1 = Math.max(4, Math.min(18, Math.min(fr.a, fr.b) * 0.16));
    const span = dist(S, tail);
    const bubbles: [number, number][] = span > r1 * 5 ? [[0.32, r1], [0.66, r1 * 0.65], [1, r1 * 0.4]] : [[0.5, r1 * 0.65], [1, r1 * 0.4]];
    for (const [t, r] of bubbles) {
      const c = lerp(S, tail, t);
      d += circle(c, r);
      ext.push({ x: c.x - r, y: c.y - r }, { x: c.x + r, y: c.y + r });
    }
  }
  return { d, bounds: bboxOf(ext) };
}

/** Deterministic jitter so a burst does not change shape between renders. */
const jit = (i: number) => {
  const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};

function shout(fr: Frame, tail: P | null): BalloonGeometry {
  const dense = ring(fr, 240);
  let per = 0;
  for (let i = 0; i < dense.length; i++) per += dist(dense[i], dense[(i + 1) % dense.length]);
  const spike = Math.max(10, Math.min(42, Math.min(fr.a, fr.b) * 0.38));
  const K = Math.max(10, Math.min(30, Math.round(per / (spike * 1.6))));
  const pts: P[] = [];
  for (let j = 0; j < 2 * K; j++) {
    const base = dense[Math.floor((j / (2 * K)) * dense.length)];
    if (j % 2 === 0) { pts.push(base); continue; }   // valley on the outline
    const v = { x: base.x - fr.c.x, y: base.y - fr.c.y };
    const L = Math.hypot(v.x, v.y) || 1;
    const len = spike * (0.7 + 0.6 * jit(j));
    pts.push({ x: base.x + (v.x / L) * len, y: base.y + (v.y / L) * len });
  }
  if (tail && tailOutside(dense, fr.c, tail)) {
    const peaks = pts.map((p, i) => ({ p, i })).filter((o) => o.i % 2 === 1);
    const phi = Math.atan2(tail.y - fr.c.y, tail.x - fr.c.x);
    let best = peaks[0], bd = Infinity;
    for (const o of peaks) {
      let d = Math.abs(Math.atan2(o.p.y - fr.c.y, o.p.x - fr.c.x) - phi);
      if (d > Math.PI) d = 2 * Math.PI - d;
      if (d < bd) { bd = d; best = o; }
    }
    if (dist(fr.c, tail) > dist(fr.c, best.p)) pts[best.i] = { x: tail.x, y: tail.y };
    else pts.splice(best.i, 1, { x: tail.x, y: tail.y });
  }
  const d = `M ${pt(pts[0])}${pts.slice(1).map((p) => ` L ${pt(p)}`).join('')} Z`;
  return { d, bounds: bboxOf(pts) };
}

function caption(fr: Frame, tail: P | null): BalloonGeometry {
  const { x, y, w, h } = fr.r;
  const tl = { x, y }, tr = { x: x + w, y }, br = { x: x + w, y: y + h }, bl = { x, y: y + h };
  const corners: P[] = [tl, tr, br, bl];
  if (tail && Number.isFinite(tail.x) && Number.isFinite(tail.y)) {
    const side = tail.y > y + h ? 2 : tail.y < y ? 0 : tail.x > x + w ? 1 : tail.x < x ? 3 : -1;
    if (side >= 0) {
      const a = corners[side], b = corners[(side + 1) % 4];
      const horizontal = side % 2 === 0;
      const edgeLen = horizontal ? w : h;
      const half = Math.min(12, edgeLen / 4);
      const lo = horizontal ? Math.min(a.x, b.x) : Math.min(a.y, b.y);
      const along = Math.max(lo + half, Math.min(lo + edgeLen - half, horizontal ? tail.x : tail.y));
      const forward = horizontal ? (b.x > a.x ? 1 : -1) : (b.y > a.y ? 1 : -1);
      const mk = (v: number): P => (horizontal ? { x: v, y: a.y } : { x: a.x, y: v });
      const wedge = [mk(along - half * forward), { x: tail.x, y: tail.y }, mk(along + half * forward)];
      const poly = [...corners.slice(0, side + 1), ...wedge, ...corners.slice(side + 1)];
      return { d: `M ${pt(poly[0])}${poly.slice(1).map((p) => ` L ${pt(p)}`).join('')} Z`, bounds: bboxOf(poly) };
    }
  }
  return { d: `M ${pt(tl)} L ${pt(tr)} L ${pt(br)} L ${pt(bl)} Z`, bounds: { ...fr.r } };
}

export function balloonGeometry(box: Rect, b: BalloonStyle): BalloonGeometry {
  if (!b || b.shape === 'none') return { d: '', bounds: null };
  const fr = frameOf(box, b.padding);
  switch (b.shape) {
    case 'speech':
    case 'whisper': return speech(fr, b.tail);
    case 'thought': return thought(fr, b.tail);
    case 'shout': return shout(fr, b.tail);
    case 'caption': return caption(fr, b.tail);
    default: return { d: '', bounds: null };
  }
}

export function balloonPath(box: Rect, b: BalloonStyle): string {
  return balloonGeometry(box, b).d;
}
