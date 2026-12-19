// R19 CUT-ENGINE — the Cut node's data model (CUT-DESIGN §1, §3, §4, §5). Pure types, no imports.
//
// UNITS (the "% rule", CUT-DESIGN §5): every mark is stored RELATIVE so one set of cuts fits every picture of an
// Import of N. Fractions 0…1 (the UI shows them ×100 as %):
//   • lines: both points as fractions of the picture's width (x) and height (y) → same relative place on every picture;
//   • grids: a count (rows × columns) → adapts to every size;
//   • shapes: centre (cx, cy) as fractions of width / height, size (w, h) as fractions of the picture's SHORT side
//     → a circle drawn on a 4:3 picture stays a circle on a 9:16 one (the short-side rule). Freehand points are
//     offsets from that centre, also in short-side units.
// Converters px ⇄ stored units live in lib/cut/geometry.ts (`lineFromPx`, `shapeFromPx`, `shapeBoxPx`, `linePx`…).

/** Picture size in px. */
export interface Size { w: number; h: number }
/** A point. In stored marks: fractions (see above); in px helpers: pixels. */
export interface Pt { x: number; y: number }
/** Axis-aligned box in px (integers when it is a piece box). */
export interface Box { x: number; y: number; w: number; h: number }

export type CutKind = 'line' | 'grid' | 'rect' | 'ellipse' | 'freehand';
export type CutShapeKind = 'rect' | 'ellipse' | 'freehand';

/** A straight cut from border to border through `a` and `b` (fractions of w / h). Any angle. */
export interface CutLine { id: string; kind: 'line'; a: Pt; b: Pt }
/** ‹rows› × ‹columns› equal pieces over the whole picture (1–12 each). */
export interface CutGrid { id: string; kind: 'grid'; rows: number; cols: number }
/**
 * A drawn shape. `keep: true` = its inside becomes its own piece; `keep: false` = it cuts a hole in every piece it
 * touches. `cx, cy` = centre as fractions of w / h; `w, h` = size as fractions of the SHORT side.
 * Freehand: `points` = corner/outline points as offsets from the centre in short-side units (closed polygon,
 * even-odd); its `w, h` = the points' box (kept in sync by `shapeFromPx`).
 */
export interface CutShape {
  id: string;
  kind: CutShapeKind;
  keep: boolean;
  cx: number; cy: number; w: number; h: number;
  points?: Pt[];
}
export type CutMark = CutLine | CutGrid | CutShape;

export type CutFit = 'trim' | 'in-place';
export type CutFormat = 'png' | 'webp' | 'jpg';

/** Everything that decides the pixels of a Cut run (node params, normalised by `specFromParams`). */
export interface CutSpec {
  marks: CutMark[];
  /** Also the part outside every keep shape, as more pieces (off by default). */
  rest: boolean;
  /** One picture: all kept parts in ONE picture per source picture (lines are then not used). */
  combine: boolean;
  fit: CutFit;
  /** 'transparent' or '#rrggbb'. JPG always fills (default white). */
  background: string;
  format: CutFormat;
  quality: number;
  /** Piece numbers (1-based, per picture) the user ticked "skip this piece". */
  skip: number[];
}

/** What a piece is made of. `keep` = the keep shape id, 'rest' = outside every keep shape, null = the whole cell. */
export type PieceSource = { keep: string } | { keep: 'rest' } | { keep: null };

/** One output picture of ONE source picture, before any pixel is read (client geometry). */
export interface CutPiece {
  /** 1-based, reading order (rows top→bottom, left→right; keep shapes by their top-left, then the rest). */
  piece: number;
  /** Pieces of this picture (non-empty, not skipped). */
  of: number;
  /** The convex cell the lines/grids made (px polygon). The whole picture when there are no lines. */
  cell: Pt[];
  /** keep shape id / 'rest' / null (whole cell). In `combine` mode: null and `keeps` lists the union. */
  keep: string | 'rest' | null;
  /** combine mode: every keep shape in the union (empty = the whole picture). */
  keeps?: string[];
  /** Remove shapes that touch this piece (holes). */
  holes: string[];
  /** Pixel box in the source (integers). For 'rest' / holes the server may trim it further to the real pixels. */
  box: Box;
  /** What the card shows as the piece's kind (meta.cut.shape). */
  shape: CutKind | 'rest' | 'picture';
  /** True when the piece is not a plain rectangle → transparent pixels (or the background colour). */
  masked: boolean;
  /** Approximate px area (for warnings; the server counts the real pixels). */
  area: number;
}

/** The plan for one source picture. */
export interface CutPicturePlan {
  size: Size;
  pieces: CutPiece[];
  /** Pieces with no pixels (skipped, said in the facts line). */
  empty: number;
  /** Pieces the user skipped. */
  skipped: number;
}

/** Plan over every wired picture (Import of N → the same cuts on each, CUT-DESIGN §5). */
export interface CutPlan {
  spec: CutSpec;
  pictures: CutPicturePlan[];
  /** Pieces that will be saved over all pictures. */
  total: number;
  /** Same piece count on every picture → that count, else null. */
  perPicture: number | null;
  empty: number;
  /** Over the card's versions cap (256): the card shows the latest 256; all are saved and go on (piece list). */
  overCap: boolean;
  /** Plain warnings, in order: JPG fill, empty pieces, 1-px differences, lines unused in one-picture mode… */
  warnings: string[];
  /** Why nothing can run (≤ 60 chars, lower-case start — toolbar `blockerShort` style), else undefined. */
  blocker?: string;
}

/** Per-version record (CUT-DESIGN §4): `meta.cut`. */
export interface CutMeta {
  piece: number;
  of: number;
  source: { nodeId?: string; variantId?: string };
  /** px box in the source picture. */
  box: Box;
  shape: CutPiece['shape'];
  fit: CutFit;
  /** R19 FIX Q7: which source picture of the run (1-based) and how many — strip "Picture 2 · piece 3 of 9". */
  picture?: number;
  pictures?: number;
}

/** One word of the card sentence (CUT-DESIGN §2). `field` = the panel field the chip opens; no field = plain text. */
export interface SentenceWord {
  text: string;
  field?: 'source' | 'cuts' | 'pieces' | 'fit' | 'background' | 'format';
  /** printed default (dim) */
  dim?: boolean;
  /** neutral-grey question (empty states) */
  ask?: boolean;
}

export const CUT_TYPE = 'cut';
/** Versions kept on a Cut card (Import keeps 300; every other card 24). Proposal for the store: SPEND lane. */
export const CUT_VARIANT_CAP = 256;
export const CUT_NAME_TEMPLATE = '{name}_cut_{piece}';
/**
 * R19 FIX Q5 (BRK-03): most pieces ONE picture may give. A plan above it is refused before anything runs (plan blocker,
 * toolbar blocker, server 400) — never a silent cut-off.
 */
export const CUT_PIECES_MAX = 1024;
export const GRID_MAX = 12;
