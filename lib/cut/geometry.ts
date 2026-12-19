// R19 CUT-ENGINE — pure geometry for the Cut node: unit converters (the % / short-side rule), border-to-border
// lines, grid lines, convex cell splitting, polygon clipping, areas and boxes. No DOM, no sharp.
import type { Box, CutGrid, CutLine, CutShape, CutShapeKind, Pt, Size } from './types';
import { GRID_MAX } from './types';

const EPS = 1e-9;
export const ELLIPSE_SEGMENTS = 96;

export const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
export const shortSide = (s: Size) => Math.max(1, Math.min(s.w, s.h));
export const gridCount = (v: unknown) => Math.max(1, Math.min(GRID_MAX, Math.round(Number(v) || 1)));

// ── units ────────────────────────────────────────────────────────────────────

/** px → stored line (fractions of w / h). */
export function lineFromPx(id: string, a: Pt, b: Pt, size: Size): CutLine {
  return { id, kind: 'line', a: { x: a.x / size.w, y: a.y / size.h }, b: { x: b.x / size.w, y: b.y / size.h } };
}

/**
 * The line in px, EXTENDED to both borders of the picture (what is drawn and what cuts). Horizontal / vertical
 * lines land on whole pixels so their pieces are pixel-exact. null = degenerate (both points the same).
 */
export function linePx(line: Pick<CutLine, 'a' | 'b'>, size: Size): [Pt, Pt] | null {
  let A = { x: line.a.x * size.w, y: line.a.y * size.h };
  let B = { x: line.b.x * size.w, y: line.b.y * size.h };
  if (Math.abs(A.x - B.x) < EPS && Math.abs(A.y - B.y) < EPS) return null;
  if (Math.abs(A.y - B.y) < EPS) { const y = Math.round(A.y); return [{ x: 0, y }, { x: size.w, y }]; }
  if (Math.abs(A.x - B.x) < EPS) { const x = Math.round(A.x); return [{ x, y: 0 }, { x, y: size.h }]; }
  // Clip the infinite line to the picture rectangle (Liang–Barsky on a long segment).
  const dx = B.x - A.x; const dy = B.y - A.y;
  const big = (size.w + size.h) * 4 / Math.hypot(dx, dy);
  A = { x: A.x - dx * big, y: A.y - dy * big };
  const d = { x: dx * 2 * big, y: dy * 2 * big };
  let t0 = 0; let t1 = 1;
  const edges: [number, number][] = [[-d.x, A.x], [d.x, size.w - A.x], [-d.y, A.y], [d.y, size.h - A.y]];
  for (const [p, q] of edges) {
    if (Math.abs(p) < EPS) { if (q < 0) return null; continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; }
  }
  return [{ x: A.x + d.x * t0, y: A.y + d.y * t0 }, { x: A.x + d.x * t1, y: A.y + d.y * t1 }];
}

/** A grid's lines in px (whole pixels: x = round(i·w / cols), y = round(j·h / rows)). */
export function gridLinesPx(grid: Pick<CutGrid, 'rows' | 'cols'>, size: Size): [Pt, Pt][] {
  const rows = gridCount(grid.rows); const cols = gridCount(grid.cols);
  const out: [Pt, Pt][] = [];
  for (let i = 1; i < cols; i += 1) { const x = Math.round((i * size.w) / cols); out.push([{ x, y: 0 }, { x, y: size.h }]); }
  for (let j = 1; j < rows; j += 1) { const y = Math.round((j * size.h) / rows); out.push([{ x: 0, y }, { x: size.w, y }]); }
  return out;
}

/**
 * px box (+ freehand px points) → stored shape. The box is the shape's bounding box on THIS picture; the centre is
 * stored relative to w / h, the size relative to the short side.
 */
export function shapeFromPx(id: string, kind: CutShapeKind, keep: boolean, box: Box, size: Size, pointsPx?: Pt[]): CutShape {
  const s = shortSide(size);
  if (kind === 'freehand' && pointsPx && pointsPx.length >= 3) {
    const b = boxOf(pointsPx);
    const cx = b.x + b.w / 2; const cy = b.y + b.h / 2;
    return {
      id, kind, keep, cx: cx / size.w, cy: cy / size.h, w: b.w / s, h: b.h / s,
      points: pointsPx.map((p) => ({ x: (p.x - cx) / s, y: (p.y - cy) / s })),
    };
  }
  return { id, kind, keep, cx: (box.x + box.w / 2) / size.w, cy: (box.y + box.h / 2) / size.h, w: box.w / s, h: box.h / s };
}

/** Stored shape → its px box on a picture of `size` (may reach outside the picture; pieces clip it). */
export function shapeBoxPx(shape: Pick<CutShape, 'cx' | 'cy' | 'w' | 'h'>, size: Size): Box {
  const s = shortSide(size);
  const w = shape.w * s; const h = shape.h * s;
  return { x: shape.cx * size.w - w / 2, y: shape.cy * size.h - h / 2, w, h };
}

/** Stored shape → px outline polygon. Rectangles land on whole pixels (exact pieces); ellipses = 96-gon (plan only —
 *  the server draws the true ellipse). */
export function shapePolygonPx(shape: CutShape, size: Size, segments = ELLIPSE_SEGMENTS): Pt[] {
  const b = shapeBoxPx(shape, size);
  if (shape.kind === 'rect') {
    const x0 = Math.round(b.x); const y0 = Math.round(b.y); const x1 = Math.round(b.x + b.w); const y1 = Math.round(b.y + b.h);
    return [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  }
  if (shape.kind === 'ellipse') {
    const cx = b.x + b.w / 2; const cy = b.y + b.h / 2; const rx = b.w / 2; const ry = b.h / 2;
    return Array.from({ length: segments }, (_, i) => {
      const t = (i / segments) * Math.PI * 2;
      return { x: cx + rx * Math.cos(t), y: cy + ry * Math.sin(t) };
    });
  }
  const s = shortSide(size);
  const cx = shape.cx * size.w; const cy = shape.cy * size.h;
  return (shape.points ?? []).map((p) => ({ x: cx + p.x * s, y: cy + p.y * s }));
}

// ── polygons ─────────────────────────────────────────────────────────────────

export function boxOf(pts: Pt[]): Box {
  if (!pts.length) return { x: 0, y: 0, w: 0, h: 0 };
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** |shoelace area| in px². */
export function areaOf(pts: Pt[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i += 1) { const p = pts[i]; const q = pts[(i + 1) % pts.length]; a += p.x * q.y - q.x * p.y; }
  return Math.abs(a) / 2;
}

/** Whole-pixel box that covers a px box, clipped to the picture. */
export function pixelBox(b: Box, size: Size): Box {
  const x0 = Math.max(0, Math.floor(b.x + 1e-6)); const y0 = Math.max(0, Math.floor(b.y + 1e-6));
  const x1 = Math.min(size.w, Math.ceil(b.x + b.w - 1e-6)); const y1 = Math.min(size.h, Math.ceil(b.y + b.h - 1e-6));
  return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
}

const side = (a: Pt, b: Pt, p: Pt) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);

function cross(a: Pt, b: Pt, p: Pt, q: Pt): Pt {
  const sp = side(a, b, p); const sq = side(a, b, q);
  const t = sp / (sp - sq);
  return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t };
}

/** Keep the part of `poly` on the left (`sign` = 1) or right (-1) of the line a→b (Sutherland–Hodgman, one edge). */
export function clipHalf(poly: Pt[], a: Pt, b: Pt, sign: 1 | -1): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < poly.length; i += 1) {
    const p = poly[i]; const q = poly[(i + 1) % poly.length];
    const ip = sign * side(a, b, p) >= -EPS; const iq = sign * side(a, b, q) >= -EPS;
    if (ip) out.push(p);
    if (ip !== iq) out.push(cross(a, b, p, q));
  }
  return out;
}

/** Split every convex polygon by the infinite line a→b; polygons it misses stay whole. Degenerate halves dropped. */
export function splitByLine(polys: Pt[][], a: Pt, b: Pt): Pt[][] {
  const out: Pt[][] = [];
  for (const poly of polys) {
    let pos = false; let neg = false;
    for (const p of poly) { const s = side(a, b, p); if (s > 1e-7) pos = true; else if (s < -1e-7) neg = true; }
    if (!(pos && neg)) { out.push(poly); continue; }
    for (const sign of [1, -1] as const) {
      const half = clipHalf(poly, a, b, sign);
      if (half.length >= 3 && areaOf(half) > 1e-6) out.push(half);
    }
  }
  return out;
}

/** Clip any simple polygon (shape) by a CONVEX polygon (cell), counter- or clockwise. */
export function clipByConvex(subject: Pt[], convex: Pt[]): Pt[] {
  if (subject.length < 3 || convex.length < 3) return [];
  // Orientation of the convex polygon decides which side is "inside".
  let s = 0;
  for (let i = 0; i < convex.length; i += 1) { const p = convex[i]; const q = convex[(i + 1) % convex.length]; s += p.x * q.y - q.x * p.y; }
  const sign: 1 | -1 = s >= 0 ? 1 : -1;
  let out = subject;
  for (let i = 0; i < convex.length && out.length; i += 1) out = clipHalf(out, convex[i], convex[(i + 1) % convex.length], sign);
  return out;
}

/** Even-odd point-in-polygon (Drawing Studio's rule). */
export function pointInPolygon(p: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const a = poly[i]; const b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** True when the polygon is exactly its (whole-pixel) bounding box → a plain extract, no mask. */
export function isPixelRect(poly: Pt[]): boolean {
  const b = boxOf(poly);
  const whole = [b.x, b.y, b.x + b.w, b.y + b.h].every((v) => Math.abs(v - Math.round(v)) < 1e-6);
  return whole && b.w > 0 && b.h > 0 && Math.abs(areaOf(poly) - b.w * b.h) < 1e-3;
}

export const boxesTouch = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
