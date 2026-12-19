// R19 CUT-ENGINE — the Cut plan: params → spec, pieces of one picture (the combine rule), plan over N pictures,
// item keys (no duplicate files on re-run), file names, card sentence and facts line. Pure: the card face, the panel,
// the runner and the server all read THIS (one rule, written on the panel — CUT-DESIGN §3 "How shapes and lines combine").
//
// THE COMBINE RULE
//   1. Lines and grids divide the picture into cells (convex; border-to-border lines only in R19).
//   2. Keep shapes present → each keep shape is its own piece (+ "the rest" when ticked); the cells then divide those
//      further (a keep shape crossed by a line = one piece per side). Overlapping keep shapes stay separate pieces,
//      each with its full inside.
//   3. No keep shapes → each cell is a piece (no lines either → the whole picture is one piece).
//   4. A remove shape cuts a hole in every piece it touches.
//   5. "One picture" (combine) → ONE piece per source picture: the union of the keep shapes (the whole picture when
//      none), minus the remove shapes. Lines are not used then (warned).
//   6. Pieces with no pixels are skipped and counted; ticked "skip" pieces are left out. Numbers count what is saved.
import type { Box, CutFit, CutFormat, CutMark, CutPiece, CutPicturePlan, CutPlan, CutShape, CutSpec, Pt, SentenceWord, Size } from './types';
import { CUT_NAME_TEMPLATE, CUT_PIECES_MAX, CUT_VARIANT_CAP } from './types';
import {
  areaOf, boxesTouch, boxOf, clamp01, clipByConvex, gridCount, gridLinesPx, isPixelRect, linePx, pixelBox, shapeBoxPx,
  shapePolygonPx, splitByLine,
} from './geometry';

type Params = Record<string, unknown>;
const HEX = /^#[0-9a-f]{6}$/i;
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

// ── spec ─────────────────────────────────────────────────────────────────────

function cleanMark(raw: unknown, i: number): CutMark | null {
  if (!raw || typeof raw !== 'object') return null;
  const m = raw as Record<string, unknown>;
  const id = typeof m.id === 'string' && m.id ? m.id : `c${i + 1}`;
  const pt = (v: unknown): Pt | null => {
    const p = v as { x?: unknown; y?: unknown } | null;
    return p && typeof p.x === 'number' && typeof p.y === 'number' && Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: p.x, y: p.y } : null;
  };
  if (m.kind === 'line') {
    const a = pt(m.a); const b = pt(m.b);
    return a && b && (a.x !== b.x || a.y !== b.y) ? { id, kind: 'line', a, b } : null;
  }
  if (m.kind === 'grid') return { id, kind: 'grid', rows: gridCount(m.rows), cols: gridCount(m.cols) };
  if (m.kind === 'rect' || m.kind === 'ellipse' || m.kind === 'freehand') {
    const w = Math.abs(num(m.w)); const h = Math.abs(num(m.h));
    const shape: CutShape = { id, kind: m.kind, keep: m.keep !== false, cx: num(m.cx, 0.5), cy: num(m.cy, 0.5), w, h };
    if (m.kind === 'freehand') {
      const pts = Array.isArray(m.points) ? m.points.map(pt).filter((p): p is Pt => !!p) : [];
      if (pts.length < 3) return null;
      shape.points = pts;
    } else if (!(w > 0 && h > 0)) return null;
    return shape;
  }
  return null;
}

/** Node params → the spec every surface uses. Unknown / broken marks are dropped, counts clamped (1–12). */
export function specFromParams(params: Params = {}): CutSpec {
  const marks = (Array.isArray(params.cuts) ? params.cuts : []).map(cleanMark).filter((m): m is CutMark => !!m);
  const format: CutFormat = params.format === 'jpg' || params.format === 'webp' ? params.format : 'png';
  const bg = typeof params.background === 'string' && HEX.test(params.background) ? params.background.toLowerCase() : 'transparent';
  return {
    marks,
    rest: params.rest === true,
    combine: params.combine === true,
    fit: params.fit === 'in-place' ? 'in-place' : 'trim',
    // JPG has no transparency: transparent → white (said in the facts line).
    background: format === 'jpg' && bg === 'transparent' ? '#ffffff' : bg,
    format,
    quality: Math.max(60, Math.min(100, Math.round(num(params.quality, 92)))),
    skip: (Array.isArray(params.skip) ? params.skip : []).filter((n): n is number => Number.isInteger(n) && n > 0),
  };
}

export const isShape = (m: CutMark): m is CutShape => m.kind === 'rect' || m.kind === 'ellipse' || m.kind === 'freehand';
export const keepShapes = (spec: CutSpec) => spec.marks.filter(isShape).filter((m) => m.keep);
export const removeShapes = (spec: CutSpec) => spec.marks.filter(isShape).filter((m) => !m.keep);
export const lineMarks = (spec: CutSpec) => spec.marks.filter((m) => m.kind === 'line' || m.kind === 'grid');

// ── pieces of one picture ────────────────────────────────────────────────────

/** Every cut line of the spec in px (lines extended border to border + grid lines). */
export function cutLinesPx(spec: CutSpec, size: Size): [Pt, Pt][] {
  const out: [Pt, Pt][] = [];
  for (const m of spec.marks) {
    if (m.kind === 'line') { const l = linePx(m, size); if (l) out.push(l); }
    if (m.kind === 'grid') out.push(...gridLinesPx(m, size));
  }
  return out;
}

const rectPoly = (s: Size): Pt[] => [{ x: 0, y: 0 }, { x: s.w, y: 0 }, { x: s.w, y: s.h }, { x: 0, y: s.h }];

/** Cells made by the lines, in reading order (rows top→bottom, then left→right). */
export function cellsOf(spec: CutSpec, size: Size): Pt[][] {
  let cells: Pt[][] = [rectPoly(size)];
  if (!spec.combine) for (const [a, b] of cutLinesPx(spec, size)) cells = splitByLine(cells, a, b);
  return readingOrder(cells, (c) => boxOf(c));
}

function readingOrder<T>(items: T[], boxFn: (t: T) => Box): T[] {
  return items
    .map((t) => ({ t, b: boxFn(t) }))
    .sort((p, q) => {
      const py = p.b.y + p.b.h / 2; const qy = q.b.y + q.b.h / 2;
      // Same row when their vertical middles sit inside each other's band.
      const sameRow = Math.abs(py - qy) < Math.min(p.b.h, q.b.h) / 2;
      if (!sameRow) return py - qy;
      return p.b.x + p.b.w / 2 - (q.b.x + q.b.w / 2);
    })
    .map((x) => x.t);
}

const MIN_AREA = 0.5; // px² — below this a piece has no pixels

/**
 * R19 FIX Q6 (BRK-05): area of a polygon filled with the NON-ZERO rule (what the server paints). The shoelace sum
 * cancels the lobes of a self-crossing outline (a figure-8 = 0) — a scanline of winding numbers does not. Used for
 * freehand only (rects/ellipses are simple: the shoelace is exact and stays the number it always was).
 */
export function filledArea(poly: Pt[]): number {
  if (poly.length < 3) return 0;
  const b = boxOf(poly);
  if (!(b.h > 0) || !(b.w > 0)) return 0;
  const rows = Math.min(512, Math.max(16, Math.ceil(b.h)));
  const step = b.h / rows;
  let sum = 0;
  const hits: { x: number; d: number }[] = [];
  for (let r = 0; r < rows; r += 1) {
    const y = b.y + (r + 0.5) * step;
    hits.length = 0;
    for (let i = 0; i < poly.length; i += 1) {
      const p = poly[i]; const q = poly[(i + 1) % poly.length];
      if ((p.y <= y) === (q.y <= y)) continue;
      hits.push({ x: p.x + ((y - p.y) / (q.y - p.y)) * (q.x - p.x), d: q.y > p.y ? 1 : -1 });
    }
    hits.sort((u, v) => u.x - v.x);
    let wind = 0;
    for (let i = 0; i < hits.length; i += 1) {
      const before = wind;
      wind += hits[i].d;
      if (before !== 0 && i > 0) sum += hits[i].x - hits[i - 1].x;
    }
  }
  return Math.max(areaOf(poly), sum * step);
}
/** Area of a shape's (clipped) outline: non-zero rule for freehand, shoelace for the simple shapes. */
const shapeArea = (kind: CutShape['kind'], poly: Pt[]) => (kind === 'freehand' ? filledArea(poly) : areaOf(poly));

/**
 * The pieces of ONE picture (client geometry, no pixels read). Skipped ("skip this piece") and empty pieces are
 * counted, not returned. `piece` numbers count only what will be saved.
 */
export function piecesOf(spec: CutSpec, size: Size): CutPicturePlan {
  const W = Math.max(1, Math.round(size.w)); const H = Math.max(1, Math.round(size.h));
  const sz = { w: W, h: H };
  const keeps = keepShapes(spec);
  const removes = removeShapes(spec);
  const polys = new Map<string, Pt[]>();
  for (const s of [...keeps, ...removes]) polys.set(s.id, shapePolygonPx(s, sz));
  // A remove shape is a hole in a piece when it covers some of the piece's box (the server draws it exactly).
  const holesFor = (box: Box) => removes
    .filter((r) => { const rp = polys.get(r.id)!; return boxesTouch(boxOf(rp), box) && shapeArea(r.kind, clipByConvex(rp, boxPoly(box))) > MIN_AREA; })
    .map((r) => r.id);
  type Draft = Omit<CutPiece, 'piece' | 'of'>;
  const drafts: Draft[] = [];
  let empty = 0;
  const picture = rectPoly(sz);
  if (spec.combine) {
    const union = keeps.filter((k) => polys.get(k.id)!.length >= 3);
    const clippedOf = union.map((k) => ({ k, p: clipByConvex(polys.get(k.id)!, picture) })).filter((c) => c.p.length >= 3);
    const clipped = clippedOf.map((c) => c.p);
    const pts = clipped.flat();
    const area = keeps.length ? clippedOf.reduce((a, c) => a + shapeArea(c.k.kind, c.p), 0) : W * H;
    if (keeps.length && area <= MIN_AREA) empty += 1;
    else {
      const box = pixelBox(keeps.length ? boxOf(pts) : { x: 0, y: 0, w: W, h: H }, sz);
      const holes = holesFor(box);
      const plainRect = keeps.length === 1 && keeps[0].kind === 'rect' && isPixelRect(clipped[0]);
      drafts.push({
        cell: picture, keep: null, keeps: keeps.map((k) => k.id), holes, box,
        shape: keeps.length === 1 ? keeps[0].kind : keeps.length ? 'freehand' : 'picture',
        masked: holes.length > 0 || (keeps.length > 0 && !plainRect), area,
      });
    }
  } else {
    const cells = cellsOf(spec, sz);
    const byTopLeft = [...keeps].sort((a, b) => {
      const pa = boxOf(polys.get(a.id)!); const pb = boxOf(polys.get(b.id)!);
      return Math.abs(pa.y - pb.y) > 0.5 ? pa.y - pb.y : pa.x - pb.x;
    });
    if (keeps.length) {
      for (const k of byTopLeft) {
        let made = 0;
        for (const cell of cells) {
          const part = clipByConvex(polys.get(k.id)!, cell);
          const area = part.length >= 3 ? shapeArea(k.kind, part) : 0;
          if (area <= MIN_AREA) continue; // this cell misses the shape: not a piece
          made += 1;
          const box = pixelBox(boxOf(part), sz);
          const holes = holesFor(box);
          drafts.push({ cell, keep: k.id, holes, box, shape: k.kind, masked: holes.length > 0 || !isPixelRect(part), area });
        }
        if (!made) empty += 1; // the shape lies outside this picture
      }
      if (spec.rest) {
        for (const cell of cells) {
          const cellArea = areaOf(cell);
          // Approximate (overlapping keeps are counted twice) — the server counts the real pixels.
          const kept = keeps.reduce((a, k) => a + shapeArea(k.kind, clipByConvex(polys.get(k.id)!, cell)), 0);
          const area = Math.max(0, cellArea - kept);
          if (area <= MIN_AREA) { empty += 1; continue; }
          const box = pixelBox(boxOf(cell), sz);
          drafts.push({ cell, keep: 'rest', holes: holesFor(box), box, shape: 'rest', masked: true, area });
        }
      }
    } else {
      for (const cell of cells) {
        const area = areaOf(cell);
        if (area <= MIN_AREA) { empty += 1; continue; }
        const box = pixelBox(boxOf(cell), sz);
        const holes = holesFor(box);
        const one = cells.length === 1;
        drafts.push({ cell, keep: null, holes, box, shape: one ? 'picture' : lineMarks(spec).some((m) => m.kind === 'line') ? 'line' : 'grid', masked: holes.length > 0 || !isPixelRect(cell), area });
      }
    }
  }
  const skip = new Set(spec.skip);
  const kept = drafts.filter((_, i) => !skip.has(i + 1));
  const skipped = drafts.length - kept.length;
  const pieces = kept.map((d, i) => ({ ...d, piece: i + 1, of: kept.length }));
  return { size: sz, pieces, empty, skipped };
}

const boxPoly = (b: Box): Pt[] => [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y }, { x: b.x + b.w, y: b.y + b.h }, { x: b.x, y: b.y + b.h }];

// ── plan over N pictures ─────────────────────────────────────────────────────

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** R19 FIX Q5: the refusal for a picture that would give more than CUT_PIECES_MAX pieces (≤ 60 chars, toolbar style). */
export const tooManyPieces = (n: number) => `too many pieces: ${n} on one picture, at most ${CUT_PIECES_MAX}`;

/**
 * Upper bound of the pieces ONE picture can give with this spec, without geometry (n lines cut a rectangle into at
 * most 1 + n + n(n−1)/2 cells; each keep shape is cut by every cell). Lets the toolbar skip the exact count.
 */
export function piecesUpperBound(spec: CutSpec): number {
  if (spec.combine) return 1;
  let n = 0;
  for (const m of spec.marks) { if (m.kind === 'line') n += 1; if (m.kind === 'grid') n += m.rows - 1 + m.cols - 1; }
  const cells = 1 + n + (n * (n - 1)) / 2;
  const keeps = keepShapes(spec).length;
  return keeps ? (keeps + (spec.rest ? 1 : 0)) * cells : cells;
}

/** R19 FIX Q5: the "too many pieces" refusal for these picture sizes, or undefined (exact count only when needed). */
export function piecesBlocker(spec: CutSpec, sizes: Size[]): string | undefined {
  if (piecesUpperBound(spec) <= CUT_PIECES_MAX) return undefined;
  const seen = new Set<string>();
  let most = 0;
  for (const s of sizes) {
    const k = `${Math.round(s.w)}x${Math.round(s.h)}`;
    if (seen.has(k) || seen.size >= 8) continue;
    seen.add(k);
    most = Math.max(most, piecesOf(spec, s).pieces.length);
  }
  return most > CUT_PIECES_MAX ? tooManyPieces(most) : undefined;
}

/**
 * R19 FIX Q4 (BRK-09): what a Cut cuts for one version — pixel for pixel. An imported picture's `image` is the ≤ 2048-px
 * WebP working copy; its original bytes are `meta.masterUrl` (sizes `meta.originalWidth/Height`, already upright).
 * Masters sharp may not read (HEIC, SVG, unknown) fall back to the working copy (`original: false`). `fallback` = the
 * working copy, for a master the server could not read after all. Pure (card face, panel, runner, toolbar).
 */
const READABLE_MASTER = new Set(['png', 'jpg', 'jpeg', 'webp', 'tif', 'tiff', 'gif', 'avif']);
export interface CutPictureSource { src: string; w: number; h: number; original: boolean; fallback: string }
export function cutSourceOf(v: { image?: unknown; meta?: Record<string, unknown> } | undefined): CutPictureSource | undefined {
  const image = typeof v?.image === 'string' && v.image ? v.image : '';
  if (!image) return undefined;
  const m = v?.meta ?? {};
  const px = (x: unknown) => (Number(x) > 0 ? Math.round(Number(x)) : 0);
  const master = typeof m.masterUrl === 'string' && m.masterUrl.startsWith('/generated/') ? m.masterUrl : '';
  const fmt = String(typeof m.masterFormat === 'string' && m.masterFormat ? m.masterFormat : master.split('?')[0].split('.').pop() ?? '').toLowerCase();
  if (master && master !== image && READABLE_MASTER.has(fmt)) {
    return { src: master, w: px(m.originalWidth), h: px(m.originalHeight), original: true, fallback: image };
  }
  return { src: image, w: px(m.width), h: px(m.height), original: false, fallback: image };
}

/** Why nothing can run, or undefined. */
export function cutBlocker(spec: CutSpec, sizes: Size[]): string | undefined {
  if (!sizes.length) return 'wire a picture';
  if (!spec.marks.length) return 'draw a line or a shape';
  return undefined;
}

/** The plan over every wired picture (same relative cuts on each). `sizes` in wire/version order. */
export function cutPlan(spec: CutSpec, sizes: Size[]): CutPlan {
  const blocker = cutBlocker(spec, sizes);
  const pictures = blocker ? [] : sizes.map((s) => piecesOf(spec, s));
  const total = pictures.reduce((a, p) => a + p.pieces.length, 0);
  const counts = new Set(pictures.map((p) => p.pieces.length));
  const empty = pictures.reduce((a, p) => a + p.empty, 0);
  const warnings: string[] = [];
  const masked = pictures.some((p) => p.pieces.some((x) => x.masked));
  if (spec.format === 'jpg' && masked) warnings.push(`JPG has no transparency — filled with ${spec.background === '#ffffff' ? 'white' : spec.background}`);
  if (empty) warnings.push(empty === 1 ? '1 piece is empty — skipped' : `${empty} pieces are empty — skipped`);
  for (const g of spec.marks) {
    if (g.kind !== 'grid' || spec.combine || !sizes.length) continue;
    const s = sizes[0];
    const parts = [s.w % g.cols ? `${s.w} ÷ ${g.cols}` : '', s.h % g.rows ? `${s.h} ÷ ${g.rows}` : ''].filter(Boolean);
    if (parts.length) { warnings.push(`pieces differ by 1 px (${parts.join(', ')})`); break; }
  }
  if (spec.combine && lineMarks(spec).length) warnings.push('lines are not used for one picture');
  // R19 FIX Q5 (BRK-11) + integrate P-CUT-1: the card shows its latest 256; the Pieces port hands on ALL (piece list).
  if (total > CUT_VARIANT_CAP) warnings.push(`${total} pieces · the card shows the latest ${CUT_VARIANT_CAP} — all ${total} are saved and go on`);
  // R19 FIX Q5 (BRK-03): more pieces than one picture may give = refused before running (never cut off silently).
  const most = pictures.reduce((a, p) => Math.max(a, p.pieces.length), 0);
  const tooMany = !blocker && most > CUT_PIECES_MAX ? tooManyPieces(most) : undefined;
  const why = blocker ?? tooMany;
  return {
    spec, pictures, total, perPicture: counts.size === 1 ? [...counts][0] : null, empty,
    overCap: total > CUT_VARIANT_CAP, warnings, ...(why ? { blocker: why } : {}),
  };
}

// ── words ────────────────────────────────────────────────────────────────────

/** "a 3 × 3 grid" / "2 lines" / "a 3 × 3 grid and 1 line". */
export function cutsWords(spec: CutSpec): string {
  const grids = spec.marks.filter((m) => m.kind === 'grid');
  const lines = spec.marks.filter((m) => m.kind === 'line').length;
  const parts = grids.map((g) => `a ${g.rows} × ${g.cols} grid`);
  if (lines) parts.push(plural(lines, 'line'));
  return parts.join(' and ');
}

function shapesWords(list: CutShape[]): string {
  const by = new Map<string, number>();
  for (const s of list) by.set(s.kind, (by.get(s.kind) ?? 0) + 1);
  const name = (k: string) => (k === 'rect' ? 'rectangle' : k);
  return [...by].map(([k, n]) => plural(n, name(k), k === 'freehand' ? 'freehands' : undefined)).join(', ');
}

const fitWord = (f: CutFit) => (f === 'in-place' ? 'in place' : 'trimmed');
const bgWord = (bg: string) => (bg === 'transparent' ? 'transparent' : bg === '#ffffff' ? 'white' : bg);

/**
 * The card sentence (CUT-DESIGN §2): chips carry `field`, defaults are `dim`, empty states `ask`.
 * `source` = the wired picture's name (or undefined), `count` = how many pictures are wired.
 */
export function cutSentence(spec: CutSpec, plan: CutPlan, source: { name?: string; count: number }): SentenceWord[] {
  const w: SentenceWord[] = [{ text: 'Cut' }];
  const fmt = spec.format.toUpperCase();
  if (!source.count) {
    w.push({ text: 'what? — wire a picture', field: 'source', ask: true });
    if (!spec.marks.length) w.push({ text: '·' }, { text: 'draw a line or a shape', field: 'cuts', ask: true });
    return w;
  }
  w.push({ text: source.count > 1 ? plural(source.count, 'picture') : (source.name || 'the picture'), field: 'source' });
  if (!spec.marks.length) { w.push({ text: '·' }, { text: 'draw a line or a shape', field: 'cuts', ask: true }); return w; }
  const keeps = keepShapes(spec); const removes = removeShapes(spec); const lines = cutsWords(spec);
  if (keeps.length) w.push({ text: ': keep' }, { text: shapesWords(keeps), field: 'cuts' });
  else if (removes.length && !lines) w.push({ text: ': remove' }, { text: shapesWords(removes), field: 'cuts' });
  if (lines && !spec.combine) w.push({ text: 'along' }, { text: lines, field: 'cuts' });
  const per = plan.perPicture;
  const one = spec.combine || (!keeps.length && !lines);
  const piecesText = one ? (source.count > 1 ? '1 picture each' : '1 picture')
    : per !== null ? (source.count > 1 ? `${per} pieces each` : plural(per, 'piece')) : plural(plan.total, 'piece');
  w.push({ text: '→' }, { text: piecesText, field: 'pieces' });
  if (source.count > 1 && !one) w.push({ text: `(${plan.total})` });
  w.push({ text: '·' });
  const masked = plan.pictures.some((p) => p.pieces.some((x) => x.masked));
  if (removes.length && one && !keeps.length) w.push({ text: 'hole' });
  if (masked) w.push({ text: bgWord(spec.background), field: 'background', dim: spec.background === 'transparent' }, { text: '·' });
  w.push({ text: fitWord(spec.fit), field: 'fit', dim: spec.fit === 'trim' }, { text: fmt, field: 'format', dim: spec.format === 'png' });
  return w;
}

export const sentenceText = (words: SentenceWord[]) => words.map((x) => x.text).join(' ').replace(/ ([:,)])/g, '$1').replace(/\( /g, '(');

/** Facts line: "600 × 800 → 9 pieces · 200 × 267 each · free — no model" (+ warnings). */
export function cutFacts(plan: CutPlan): string {
  if (plan.blocker) return plan.blocker === 'wire a picture' ? 'Wire a picture · free — no model' : 'Draw a line or a shape · free — no model';
  const first = plan.pictures[0];
  const head = plan.pictures.length > 1
    ? `${plural(plan.pictures.length, 'picture')} → ${plural(plan.total, 'piece')}`
    : `${first.size.w} × ${first.size.h} → ${plural(plan.total, 'piece')}`;
  const sizes = new Set(first?.pieces.map((p) => `${p.box.w} × ${p.box.h}`));
  const each = plan.pictures.length === 1 && first.pieces.length > 1 && sizes.size === 1 ? ` · ${[...sizes][0]} each`
    : plan.pictures.length === 1 && first.pieces.length === 1 ? ` · ${first.pieces[0].box.w} × ${first.pieces[0].box.h}` : '';
  return [`${head}${each} · free — no model`, ...plan.warnings].join(' · ');
}

// ── names + keys ─────────────────────────────────────────────────────────────

/** Zero-pad to the picture's piece count (at least 2 digits): 01…09, 001…144. */
export const pieceNumber = (piece: number, of: number) => String(piece).padStart(Math.max(2, String(of).length), '0');

/** File stem for one piece: `{name}_cut_{piece}` (+ `{node}`, `{of}`). `{name}` = the source picture's name stem. */
export function pieceStem(template: unknown, t: { name: string; node?: string; piece: number; of: number }): string {
  const tpl = typeof template === 'string' && template.trim() ? template.trim() : CUT_NAME_TEMPLATE;
  const name = String(t.name || 'picture').replace(/\.[a-z0-9]{2,5}$/i, '');
  let stem = tpl
    .replace(/\{name\}/g, name)
    .replace(/\{node\}/g, String(t.node ?? 'cut').toLowerCase())
    .replace(/\{of\}/g, String(t.of))
    .replace(/\{piece\}/g, pieceNumber(t.piece, t.of));
  // A template without {piece} would give every piece the same name: add it.
  if (!/\{piece\}/.test(tpl)) stem = `${stem}_${pieceNumber(t.piece, t.of)}`;
  return stem;
}

/** Small stable string hash (FNV-1a 32, hex) — keys only, never security. */
export function hashText(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

/** A picture's content identity: `imp:<sha>` of an imported file, else a hash of its URL / data URL (Resize I19). */
export function cutPictureIdentity(src: string | undefined): string | undefined {
  if (!src) return undefined;
  const imp = /(?:^|\/)imp-([0-9a-f]{16})-/.exec(src.split('?')[0]);
  if (imp) return `imp:${imp[1]}`;
  // Data URLs: hash the head + tail + length (cheap and stable; collisions need same length + both ends).
  const s = src.length > 4096 ? `${src.length}:${src.slice(0, 2048)}${src.slice(-2048)}` : src;
  return `src:${hashText(s)}${hashText(`~${s}`)}`;
}

/** What decides the pixels (never names, folders or the save place) — re-run with the same key = 0 new files. */
export function cutSpecKey(spec: CutSpec): string {
  return hashText(JSON.stringify({
    m: spec.marks, r: spec.rest, c: spec.combine, f: spec.fit, b: spec.background, o: spec.format,
    q: spec.format === 'png' ? 0 : spec.quality, s: [...spec.skip].sort((a, b) => a - b),
  }));
}

/** Item key of one piece: picture identity + spec + piece number. */
export const cutItemKey = (identity: string, spec: CutSpec, piece: number) => `cut:${identity}:${cutSpecKey(spec)}:${piece}`;

export { clamp01 };
