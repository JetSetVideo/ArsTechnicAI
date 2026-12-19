// R19 lane CUT-UI — pure rules of the Cut editor (CUT-DESIGN §3): tools + keys, px ⇄ stored units, border-to-border
// lines, Shift angles, shapes from a drag (Shift = square / circle, ⌥ = from centre), freehand, snapping, hit tests,
// moves / nudges, and the one undo label per gesture. No React, no store: tests import this file directly.
//
// Units (lib/cut/types.ts, the % rule): line points = fractions of w / h; shape centre = fractions of w / h, size and
// freehand offsets = fractions of the picture's SHORT side. The editor works in picture PX and converts at the edges.
// (Named editorRules.ts, not cutEditor.ts: the Mac disk is case-insensitive and CutEditor.tsx lives beside it.)
import type { Box, CutGrid, CutLine, CutMark, CutShape, CutShapeKind, Pt, Size } from '@/lib/cut/types';
import { lineFromPx, shapeBoxPx, shapeFromPx, shapePolygonPx, shortSide as engineShortSide } from '@/lib/cut/geometry';

export type CutTool = 'select' | 'line' | 'grid' | 'shape' | 'freehand';

/** The one rail of 5 tools (CUT-DESIGN §3). `key` = what the user presses (event.key, lower-case compare). */
export const CUT_TOOLS: { id: CutTool; label: string; key: string; help: string }[] = [
  { id: 'select', label: 'Select', key: 'V', help: 'Click a cut to select it, drag to move it, drag a handle to resize. Shift-click adds.' },
  { id: 'line', label: 'Line', key: '\\', help: 'Drag across the picture: the line runs from border to border and goes level or plumb within 1°. Start at an edge = straight across the way you drag. Shift = 0 / 45 / 90°.' },
  { id: 'grid', label: 'Grid', key: 'G', help: 'Choose rows × columns, then Enter or Add grid.' },
  { id: 'shape', label: 'Shape', key: 'M', help: 'Drag a rectangle or an ellipse. Shift = square / circle, ⌥ = from the centre. Double-click the tool to switch.' },
  { id: 'freehand', label: 'Freehand', key: 'L', help: 'Drag an outline — it closes when you let go. Or click corners and close on the start dot, double-click or Enter.' },
];

/** The tool a key picks (no modifier), else null. */
export function toolForKey(key: string): CutTool | null {
  const k = key.toLowerCase();
  return CUT_TOOLS.find((t) => t.key.toLowerCase() === k)?.id ?? null;
}

/** Snap distance in SCREEN px (CUT-DESIGN §3: 6 px ≈ Photoshop's 4 image px). */
export const SNAP_PX = 6;

// ── units (delegated to the engine's converters — one rule, lib/cut/geometry.ts) ──────────────

export const shortSide = engineShortSide;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Stored line → its two stored points in px (handles; NOT extended — `linePx` draws the border-to-border cut). */
export function linePts(l: CutLine, s: Size): [Pt, Pt] {
  return [{ x: l.a.x * s.w, y: l.a.y * s.h }, { x: l.b.x * s.w, y: l.b.y * s.h }];
}
/** px points → stored line fields. */
export function lineFields(a: Pt, b: Pt, s: Size): Pick<CutLine, 'a' | 'b'> {
  const l = lineFromPx('x', a, b, s);
  return { a: l.a, b: l.b };
}
/** A shape's px box (x, y = top-left). */
export function shapeBox(sh: CutShape, s: Size): Box {
  return shapeBoxPx(sh, s);
}
/** px box → stored shape geometry (centre in fractions of w / h, size in short-side units). */
export function shapeFields(box: Box, s: Size): Pick<CutShape, 'cx' | 'cy' | 'w' | 'h'> {
  const sh = shapeFromPx('x', 'rect', true, { x: Math.min(box.x, box.x + box.w), y: Math.min(box.y, box.y + box.h), w: Math.abs(box.w), h: Math.abs(box.h) }, s);
  return { cx: sh.cx, cy: sh.cy, w: sh.w, h: sh.h };
}
/** Freehand outline in px. */
export function freehandPts(sh: CutShape, s: Size): Pt[] {
  return shapePolygonPx(sh, s);
}
/** px outline → stored freehand fields (centre = the points' box centre; offsets + box size in short-side units). */
export function freehandFields(pts: Pt[], s: Size): Pick<CutShape, 'cx' | 'cy' | 'w' | 'h' | 'points'> {
  const sh = shapeFromPx('x', 'freehand', true, boxOfPts(pts), s, pts);
  return { cx: sh.cx, cy: sh.cy, w: sh.w, h: sh.h, points: sh.points };
}

// ── lines ────────────────────────────────────────────────────────────────────

/** The infinite line through a, b clipped to the picture (border to border). Null when a = b or it misses. */
export function borderToBorder(a: Pt, b: Pt, s: Size): [Pt, Pt] | null {
  const dx = b.x - a.x; const dy = b.y - a.y;
  if (Math.hypot(dx, dy) < 1e-9) return null;
  // Liang–Barsky on t ∈ (−∞, ∞)
  let t0 = -Infinity; let t1 = Infinity;
  const clip = (p: number, q: number): boolean => {
    if (Math.abs(p) < 1e-12) return q >= 0;
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
    return true;
  };
  if (!clip(-dx, a.x) || !clip(dx, s.w - a.x) || !clip(-dy, a.y) || !clip(dy, s.h - a.y)) return null;
  if (!Number.isFinite(t0) || !Number.isFinite(t1) || t1 - t0 < 1e-9) return null;
  const P = (t: number) => ({ x: clamp(a.x + dx * t, 0, s.w), y: clamp(a.y + dy * t, 0, s.h) });
  return [P(t0), P(t1)];
}

/** Shift: the end snaps to 0 / 45 / 90° around the start. */
export function constrainAngle(a: Pt, b: Pt): Pt {
  const dx = b.x - a.x; const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (!len) return b;
  const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
  return { x: a.x + Math.cos(ang) * len, y: a.y + Math.sin(ang) * len };
}

/** R19 FIX ADV-07: lines within this many degrees of level / plumb snap to it (snap on, no ⌘). */
export const LEVEL_DEG = 1;

/**
 * R19 FIX ADV-07: a line within `tolDeg` of 0° / 90° becomes exactly level / plumb, pivoting on `a` (the end the user
 * pressed first stays where it was pressed). Returns the new `b` and which axis it locked to.
 */
export function levelPlumb(a: Pt, b: Pt, tolDeg = LEVEL_DEG): { b: Pt; lock?: 'h' | 'v' } {
  const dx = b.x - a.x; const dy = b.y - a.y;
  if (Math.hypot(dx, dy) < 1e-9) return { b };
  const deg = Math.abs((Math.atan2(dy, dx) * 180) / Math.PI); // 0…180
  const offLevel = Math.min(deg, 180 - deg);
  const offPlumb = Math.abs(90 - deg);
  if (offLevel <= tolDeg) return { b: { x: b.x, y: a.y }, lock: 'h' };
  if (offPlumb <= tolDeg) return { b: { x: a.x, y: b.y }, lock: 'v' };
  return { b };
}

/**
 * R19 FIX ADV-08: a line drag that STARTS in the picture's edge band goes straight across in the direction it is
 * dragged (from the left / right edge → horizontal, from the top / bottom edge → vertical; a corner start follows the
 * longer side of the drag). Null until the drag has a direction.
 */
export function edgeLineAxis(start: Pt, cur: Pt, edge: 'lr' | 'tb' | 'corner'): 'h' | 'v' | null {
  const dx = Math.abs(cur.x - start.x); const dy = Math.abs(cur.y - start.y);
  if (edge === 'lr') return 'h';
  if (edge === 'tb') return 'v';
  if (dx < 1e-9 && dy < 1e-9) return null;
  return dx >= dy ? 'h' : 'v';
}

/** Which edge band a press (screen px inside the stage) starts in, else null. */
export function edgeBandAt(sx: number, sy: number, w: number, h: number, band: number): 'lr' | 'tb' | 'corner' | null {
  const lr = sx <= band || sx >= w - band;
  const tb = sy <= band || sy >= h - band;
  return lr && tb ? 'corner' : lr ? 'lr' : tb ? 'tb' : null;
}

/**
 * R19 FIX ADV-11: a freehand outline closes when the pointer is released — always when the outline was ONE drag from
 * a fresh start (Photoshop / Procreate lasso), or when it ends near the start dot after click corners.
 */
export function closesOnRelease(state: { fluid: boolean; points: number; startedFresh: boolean; nearStart: boolean }): boolean {
  if (!state.fluid || state.points < 3) return false;
  return state.startedFresh || state.nearStart;
}

/** R19 FIX ADV-09: an ellipse whose drawn box is square (± half a pixel) is a circle — its numbers read one diameter. */
export const isCircleBox = (b: { w: number; h: number }) => b.w > 0 && Math.abs(b.w - b.h) <= 0.5;

/**
 * R19 FIX ADV-02 / Q8: ⌘Z / ⇧⌘Z inside a cut number field undoes the FIELD TEXT only (never the browser's text history,
 * whose reverted value would then be committed on blur as a new step). `typed` = what the user typed before the undo.
 */
export function fieldUndo(key: { z: boolean; shift: boolean; mod: boolean }, text: string, saved: string, typed: string | null):
  { act: 'none' } | { act: 'block' } | { act: 'revert'; text: string; typed: string } | { act: 'redo'; text: string } {
  if (!key.mod || !key.z) return { act: 'none' };
  if (!key.shift) return text !== saved ? { act: 'revert', text: saved, typed: text } : { act: 'block' };
  return typed !== null && text === saved ? { act: 'redo', text: typed } : { act: 'block' };
}

/** Angle of a line in degrees, 0…180 (0 = horizontal). */
export function lineAngle(a: Pt, b: Pt): number {
  let d = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  if (d < 0) d += 180;
  if (d >= 180) d -= 180;
  return Math.round(d * 10) / 10;
}

/** Plain orientation for the numeric row: horizontal at y / vertical at x / slanted. */
export function lineOrientation(a: Pt, b: Pt): { kind: 'horizontal'; at: number } | { kind: 'vertical'; at: number } | { kind: 'slanted' } {
  if (Math.abs(a.y - b.y) < 0.5) return { kind: 'horizontal', at: (a.y + b.y) / 2 };
  if (Math.abs(a.x - b.x) < 0.5) return { kind: 'vertical', at: (a.x + b.x) / 2 };
  return { kind: 'slanted' };
}

// ── shapes ───────────────────────────────────────────────────────────────────

/** Box from a drag: Shift = square / circle, ⌥ = drawn from the centre. Clipped to the picture. */
export function boxFromDrag(start: Pt, cur: Pt, mods: { shift?: boolean; alt?: boolean }, s: Size): { x: number; y: number; w: number; h: number } {
  let dx = cur.x - start.x; let dy = cur.y - start.y;
  if (mods.shift) {
    const m = Math.max(Math.abs(dx), Math.abs(dy));
    dx = Math.sign(dx || 1) * m; dy = Math.sign(dy || 1) * m;
  }
  let x0: number; let y0: number; let x1: number; let y1: number;
  if (mods.alt) { x0 = start.x - dx; x1 = start.x + dx; y0 = start.y - dy; y1 = start.y + dy; } else { x0 = start.x; x1 = start.x + dx; y0 = start.y; y1 = start.y + dy; }
  const lx = Math.min(x0, x1); const ly = Math.min(y0, y1);
  const box = { x: lx, y: ly, w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) };
  // a shape may hang over the border (the engine clips); keep it inside a picture-size margin
  return { x: clamp(box.x, -s.w, s.w * 2), y: clamp(box.y, -s.h, s.h * 2), w: box.w, h: box.h };
}

/** Too small to be a shape (a click): < 4 screen px on a side. */
export const tooSmall = (b: { w: number; h: number }, k: number) => b.w * k < 4 || b.h * k < 4;

/** Drop freehand points closer than `min` px to the previous one. */
export function thinPts(pts: Pt[], min: number): Pt[] {
  const out: Pt[] = [];
  for (const p of pts) {
    const q = out[out.length - 1];
    if (!q || Math.hypot(p.x - q.x, p.y - q.y) >= min) out.push(p);
  }
  return out;
}

/** A click near the first freehand point closes the outline. */
export function closesAt(pts: Pt[], p: Pt, tolPx: number): boolean {
  return pts.length >= 3 && Math.hypot(p.x - pts[0].x, p.y - pts[0].y) <= tolPx;
}

// ── snapping ─────────────────────────────────────────────────────────────────

export interface SnapTargets { xs: number[]; ys: number[]; pts: Pt[] }
export interface SnapHit { p: Pt; x?: number; y?: number; pt?: Pt }

/** What a point may snap to: borders, centre lines, grid lines, shape edges/centres, line ends. `skip` = ids being edited. */
export function snapTargets(marks: CutMark[], s: Size, skip: string[] = []): SnapTargets {
  const xs = [0, s.w / 2, s.w]; const ys = [0, s.h / 2, s.h]; const pts: Pt[] = [];
  for (const m of marks) {
    if (skip.includes(m.id)) continue;
    if (m.kind === 'grid') {
      for (let c = 1; c < m.cols; c++) xs.push((s.w * c) / m.cols);
      for (let r = 1; r < m.rows; r++) ys.push((s.h * r) / m.rows);
    } else if (m.kind === 'line') {
      const [a, b] = linePts(m, s);
      pts.push(a, b);
      const o = lineOrientation(a, b);
      if (o.kind === 'horizontal') ys.push(o.at); else if (o.kind === 'vertical') xs.push(o.at);
    } else {
      const bx = m.kind === 'freehand' ? boxOfPts(freehandPts(m, s)) : shapeBox(m, s);
      xs.push(bx.x, bx.x + bx.w / 2, bx.x + bx.w); ys.push(bx.y, bx.y + bx.h / 2, bx.y + bx.h);
    }
  }
  return { xs, ys, pts };
}

/** Snap a px point. `tol` in picture px (SNAP_PX / zoom). Points beat axes; each axis snaps on its own. */
export function snapPoint(p: Pt, t: SnapTargets, tol: number): SnapHit {
  let best: Pt | null = null; let bd = tol;
  for (const q of t.pts) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d <= bd) { bd = d; best = q; } }
  if (best) return { p: { ...best }, pt: best };
  const near = (v: number, list: number[]) => { let b: number | undefined; let d = tol; for (const c of list) { const e = Math.abs(c - v); if (e <= d) { d = e; b = c; } } return b; };
  const x = near(p.x, t.xs); const y = near(p.y, t.ys);
  return { p: { x: x ?? p.x, y: y ?? p.y }, x, y };
}

/** Snap a moving box by its edges / centre (each axis on its own). Returns the shift to apply. */
export function snapBoxShift(b: { x: number; y: number; w: number; h: number }, t: SnapTargets, tol: number): { dx: number; dy: number; x?: number; y?: number } {
  const axis = (cands: number[], list: number[]) => {
    let best: { d: number; at: number } | null = null;
    for (const c of cands) for (const l of list) { const d = l - c; if (Math.abs(d) <= tol && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, at: l }; }
    return best;
  };
  const bx = axis([b.x, b.x + b.w / 2, b.x + b.w], t.xs);
  const by = axis([b.y, b.y + b.h / 2, b.y + b.h], t.ys);
  return { dx: bx?.d ?? 0, dy: by?.d ?? 0, x: bx?.at, y: by?.at };
}

export function boxOfPts(pts: Pt[]): { x: number; y: number; w: number; h: number } {
  if (!pts.length) return { x: 0, y: 0, w: 0, h: 0 };
  const xs = pts.map((p) => p.x); const ys = pts.map((p) => p.y);
  const x = Math.min(...xs); const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

// ── hit tests ────────────────────────────────────────────────────────────────

function distToSeg(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x; const dy = b.y - a.y;
  const L = dx * dx + dy * dy;
  const t = L ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / L, 0, 1) : 0;
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

/** Even-odd point-in-polygon (Drawing Studio's rule). */
export function inPolygon(p: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]; const b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y || 1e-12) + a.x) inside = !inside;
  }
  return inside;
}

/** True when px point p is on / inside the mark (tol in px for strokes). Grids are hit on any of their lines. */
export function hitMark(m: CutMark, p: Pt, s: Size, tol: number): boolean {
  if (m.kind === 'line') { const [a, b] = linePts(m, s); return distToSeg(p, a, b) <= tol; }
  if (m.kind === 'grid') {
    for (let c = 1; c < m.cols; c++) if (Math.abs(p.x - (s.w * c) / m.cols) <= tol) return true;
    for (let r = 1; r < m.rows; r++) if (Math.abs(p.y - (s.h * r) / m.rows) <= tol) return true;
    return false;
  }
  if (m.kind === 'freehand') return inPolygon(p, freehandPts(m, s));
  const b = shapeBox(m, s);
  if (m.kind === 'ellipse') {
    const rx = b.w / 2 + tol; const ry = b.h / 2 + tol;
    const cx = b.x + b.w / 2; const cy = b.y + b.h / 2;
    return ((p.x - cx) / rx) ** 2 + ((p.y - cy) / ry) ** 2 <= 1;
  }
  return p.x >= b.x - tol && p.x <= b.x + b.w + tol && p.y >= b.y - tol && p.y <= b.y + b.h + tol;
}

/** The mark a click picks: the SMALLEST hit shape, lines before shapes (thin targets win), newest first. */
export function pickMark(marks: CutMark[], p: Pt, s: Size, tol: number): string | null {
  const strokes = marks.filter((m) => (m.kind === 'line' || m.kind === 'grid') && hitMark(m, p, s, tol));
  if (strokes.length) return strokes[strokes.length - 1].id;
  const shapes = marks.filter((m): m is CutShape => (m.kind === 'rect' || m.kind === 'ellipse' || m.kind === 'freehand') && hitMark(m, p, s, tol));
  if (!shapes.length) return null;
  const area = (m: CutShape) => m.w * m.h;
  return shapes.reduce((a, b) => (area(b) <= area(a) ? b : a)).id;
}

// ── edits ────────────────────────────────────────────────────────────────────

/** Move a mark by (dx, dy) px. Lines stay border to border; grids do not move (they are a count). */
export function moveMark(m: CutMark, dx: number, dy: number, s: Size): CutMark {
  if (m.kind === 'grid') return m;
  if (m.kind === 'line') {
    const [a, b] = linePts(m, s);
    const e = borderToBorder({ x: a.x + dx, y: a.y + dy }, { x: b.x + dx, y: b.y + dy }, s);
    return e ? { ...m, ...lineFields(e[0], e[1], s) } : m;
  }
  if (m.kind === 'freehand') return { ...m, ...freehandFields(freehandPts(m, s).map((p) => ({ x: p.x + dx, y: p.y + dy })), s) };
  const b = shapeBox(m, s);
  return { ...m, ...shapeFields({ ...b, x: b.x + dx, y: b.y + dy }, s) };
}

export type Handle = 'nw' | 'ne' | 'sw' | 'se' | 'a' | 'b';

/** Resize a shape by a corner handle to px point p (Shift keeps the ratio), or re-angle a line by an end. */
export function dragHandle(m: CutMark, h: Handle, p: Pt, s: Size, shift = false, level = false): CutMark {
  if (m.kind === 'line' && (h === 'a' || h === 'b')) {
    const [a, b] = linePts(m, s);
    const fixed = h === 'a' ? b : a;
    const moved = shift ? constrainAngle(fixed, p) : level ? levelPlumb(fixed, p).b : p;
    const e = borderToBorder(fixed, moved, s);
    return e ? { ...m, ...lineFields(e[0], e[1], s) } : m;
  }
  if (m.kind === 'line' || m.kind === 'grid') return m;
  const b = m.kind === 'freehand' ? boxOfPts(freehandPts(m, s)) : shapeBox(m, s);
  const opp: Pt = { x: h === 'nw' || h === 'sw' ? b.x + b.w : b.x, y: h === 'nw' || h === 'ne' ? b.y + b.h : b.y };
  let nb = boxFromDrag(opp, p, {}, s);
  if (shift && b.w > 0 && b.h > 0) {
    const r = b.w / b.h;
    const w = Math.max(nb.w, nb.h * r); const hh = w / r;
    nb = { x: p.x < opp.x ? opp.x - w : opp.x, y: p.y < opp.y ? opp.y - hh : opp.y, w, h: hh };
  }
  if (nb.w < 1 || nb.h < 1) return m;
  if (m.kind === 'freehand') {
    const sx = nb.w / (b.w || 1); const sy = nb.h / (b.h || 1);
    return { ...m, ...freehandFields(freehandPts(m, s).map((q) => ({ x: nb.x + (q.x - b.x) * sx, y: nb.y + (q.y - b.y) * sy })), s) };
  }
  return { ...m, ...shapeFields(nb, s) };
}

/** Arrow nudge: 1 px, Shift = 10 px (picture px). */
export function nudge(key: string, shift: boolean): { dx: number; dy: number } | null {
  const n = shift ? 10 : 1;
  switch (key) {
    case 'ArrowLeft': return { dx: -n, dy: 0 };
    case 'ArrowRight': return { dx: n, dy: 0 };
    case 'ArrowUp': return { dx: 0, dy: -n };
    case 'ArrowDown': return { dx: 0, dy: n };
    default: return null;
  }
}

export function newId(kind: string): string {
  return `${kind}-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`;
}

export function makeLine(a: Pt, b: Pt, s: Size): CutLine | null {
  const e = borderToBorder(a, b, s);
  return e ? { id: newId('line'), kind: 'line', ...lineFields(e[0], e[1], s) } : null;
}
export function makeGrid(rows: number, cols: number): CutGrid {
  return { id: newId('grid'), kind: 'grid', rows: clamp(Math.round(rows), 1, 12), cols: clamp(Math.round(cols), 1, 12) };
}
export function makeShape(kind: Exclude<CutShapeKind, 'freehand'>, box: { x: number; y: number; w: number; h: number }, s: Size, keep = true): CutShape {
  return { id: newId(kind), kind, keep, ...shapeFields(box, s) };
}
export function makeFreehand(pts: Pt[], s: Size, keep = true): CutShape | null {
  if (pts.length < 3) return null;
  const b = boxOfPts(pts);
  if (b.w < 1 || b.h < 1) return null;
  return { id: newId('freehand'), kind: 'freehand', keep, ...freehandFields(pts, s) };
}

// ── words ────────────────────────────────────────────────────────────────────

const KIND_WORD: Record<CutMark['kind'], string> = { line: 'line', grid: 'grid', rect: 'rectangle', ellipse: 'ellipse', freehand: 'freehand' };

/** \"ellipse 2\" — the n-th mark of its kind in drawing order (grids: \"the 3 × 3 grid\"). */
export function markName(m: CutMark, marks: CutMark[]): string {
  if (m.kind === 'grid') return `${m.rows} × ${m.cols} grid`;
  const same = marks.filter((x) => x.kind === m.kind);
  const n = same.findIndex((x) => x.id === m.id) + 1;
  return same.length > 1 || n > 1 ? `${KIND_WORD[m.kind]} ${n || same.length + 1}` : KIND_WORD[m.kind];
}

export type CutGesture = 'add' | 'move' | 'resize' | 'angle' | 'delete' | 'keep' | 'remove' | 'numbers' | 'grid';

/** One labelled undo step per gesture (P12): \"Added a line on Cut\", \"Moved ellipse 2 on Cut\". */
export function gestureLabel(g: CutGesture, what: string, card: string, count = 1): string {
  const many = count > 1 ? `${count} cuts` : what;
  switch (g) {
    case 'add': return `Added ${/^[aeiou]/i.test(what) ? 'an' : 'a'} ${what} on ${card}`;
    case 'move': return `Moved ${many} on ${card}`;
    case 'resize': return `Resized ${what} on ${card}`;
    case 'angle': return `Turned ${what} on ${card}`;
    case 'delete': return `Removed ${many} from ${card}`;
    case 'keep': return `Kept the inside of ${what} on ${card}`;
    case 'remove': return `Cut a hole with ${what} on ${card}`;
    case 'numbers': return `Changed ${what} on ${card}`;
    case 'grid': return `Changed the ${what} on ${card}`;
    default: return `Edited ${what} on ${card}`;
  }
}

/** Next / previous cut for Tab / Shift+Tab. */
export function cycleSelection(marks: CutMark[], current: string | null, back: boolean): string | null {
  if (!marks.length) return null;
  const i = current ? marks.findIndex((m) => m.id === current) : -1;
  const n = marks.length;
  const j = i < 0 ? (back ? n - 1 : 0) : (i + (back ? -1 : 1) + n) % n;
  return marks[j].id;
}

/** Esc order (Studio habit): drop the drawing in progress → the tool → the selection → close. */
export function escapeStep(state: { drawing: boolean; tool: CutTool; selected: number }): 'drawing' | 'tool' | 'selection' | 'close' {
  if (state.drawing) return 'drawing';
  if (state.tool !== 'select') return 'tool';
  if (state.selected > 0) return 'selection';
  return 'close';
}

/** px ⇄ % for the numeric rows (% of w for x, of h for y). */
export const toPct = (v: number, full: number) => Math.round((v / full) * 1000) / 10;
export const fromPct = (pct: number, full: number) => (pct / 100) * full;
