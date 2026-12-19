// R19 CUT-ENGINE — server side of the Cut node (sharp + fs). Free: no model, no key, no usage record.
//
// One request = ONE source picture → its pieces, each saved through lib/files/saveOutput.ts (the R18 save path:
// typed + real folder checks, agent/app folders refused, `wx` exclusive writes with _2, owner sidecar for project
// files, saved-file ledger for other folders). The plan is re-made HERE from the decoded size (authoritative); the
// client plan (lib/cut/plan.ts) only previews.
//
// Pixels: the source is decoded once to raw RGBA. A piece that is a whole-pixel rectangle with no hole is a plain
// crop. Any other piece (ellipse, freehand, a diagonal cell, "the rest", holes) gets an SVG mask rendered by sharp
// (librsvg, anti-aliased edges) over the piece's box only, multiplied into the alpha channel, then trimmed to the
// pixels that are really left (or placed back at full size for "in place"). A background colour flattens it.
import sharp from 'sharp';
import fs from 'fs/promises';
import { generatedPath, isGeneratedName } from '@/lib/storage/generatedFiles';
import { checkSaveTarget, saveOutput, SaveOutputError, type SaveOutputResult, type SaveTo } from '@/lib/files/saveOutput';
import type { Box, CutPiece, CutShape, CutSpec, Pt, Size } from './types';
import { CUT_VARIANT_CAP } from './types';
import { piecesOf, pieceStem, specFromParams } from './plan';
import { shapeBoxPx, shortSide } from './geometry';

export const CUT_MAX_PIXELS = 80_000_000;
const MAX_BYTES = 40 * 1024 * 1024;

export class CutError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

export interface CutRunRequest {
  /** The picture: a data URL (the runner's usual form) or a library URL `/generated/<name>`. */
  source: { dataUrl?: string; url?: string; name?: string; originPath?: string };
  /** The Cut card's params (specFromParams reads cuts/rest/combine/fit/background/format/quality/skip). */
  params: Record<string, unknown>;
  /** Only these piece numbers (1-based) — the runner leaves out pieces already made. Absent = all. */
  pieces?: number[];
  node?: string;
  nameTemplate?: string;
  saveTo?: SaveTo;
  folder?: string;
  subfolder?: string;
  projectId?: string;
  /** Plan only: sizes + pieces, nothing written. */
  dryRun?: boolean;
}

export interface CutRunPiece {
  piece: number;
  of: number;
  /** Box in the source picture (px) — after trimming to the real pixels. */
  box: Box;
  shape: CutPiece['shape'];
  fileName: string;
  outputPath: string;
  folder: string;
  url?: string;
  thumb?: string;
  library: boolean;
  width?: number;
  height?: number;
  bytes: number;
}

export interface CutRunResult {
  width: number;
  height: number;
  of: number;
  pieces: CutRunPiece[];
  /** Piece numbers whose pixels were all cut away (holes / outside) — skipped, nothing written. */
  empty: number[];
  /** dryRun: the plan's pieces (no files). */
  planned?: { piece: number; of: number; box: Box; shape: CutPiece['shape']; masked: boolean }[];
}

async function sourceBytes(src: CutRunRequest['source']): Promise<Buffer> {
  if (typeof src?.dataUrl === 'string' && src.dataUrl.startsWith('data:')) {
    const m = /^data:[\w/+.-]+;base64,(.+)$/s.exec(src.dataUrl);
    if (!m) throw new CutError('Picture data is not a base64 data URL');
    const buf = Buffer.from(m[1], 'base64');
    if (buf.length > MAX_BYTES) throw new CutError('Picture too large (max 40 MB)', 413);
    return buf;
  }
  if (typeof src?.url === 'string' && src.url.startsWith('/generated/')) {
    const name = decodeURIComponent(src.url.slice('/generated/'.length).split(/[?#]/)[0]);
    if (!isGeneratedName(name)) throw new CutError('Not a library picture');
    try { return await fs.readFile(generatedPath(name)); } catch { throw new CutError('Library picture not found', 404); }
  }
  throw new CutError('Send the picture as dataUrl or url (/generated/…)');
}

/** Decode once: raw RGBA, EXIF-rotated (the size the plan is made for). */
export async function decodeRgba(buf: Buffer): Promise<{ data: Buffer; size: Size }> {
  try {
    const { data, info } = await sharp(buf, { limitInputPixels: CUT_MAX_PIXELS }).rotate().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    return { data, size: { w: info.width, h: info.height } };
  } catch {
    throw new CutError('Not a picture this machine can read', 422);
  }
}

// ── masks ────────────────────────────────────────────────────────────────────

const f = (n: number) => (Math.round(n * 1000) / 1000).toString();
const pathOf = (pts: Pt[]) => (pts.length ? `M${pts.map((p) => `${f(p.x)} ${f(p.y)}`).join(' L')} Z` : '');

/** The shape as an SVG element (true ellipse, not the plan's polygon). Freehand = even-odd. */
export function shapeSvg(shape: CutShape, size: Size, fill: string): string {
  const b = shapeBoxPx(shape, size);
  if (shape.kind === 'rect') {
    const x0 = Math.round(b.x); const y0 = Math.round(b.y);
    return `<rect x="${x0}" y="${y0}" width="${Math.round(b.x + b.w) - x0}" height="${Math.round(b.y + b.h) - y0}" fill="${fill}"/>`;
  }
  if (shape.kind === 'ellipse') return `<ellipse cx="${f(b.x + b.w / 2)}" cy="${f(b.y + b.h / 2)}" rx="${f(b.w / 2)}" ry="${f(b.h / 2)}" fill="${fill}"/>`;
  const s = shortSide(size); const cx = shape.cx * size.w; const cy = shape.cy * size.h;
  const pts = (shape.points ?? []).map((p) => ({ x: cx + p.x * s, y: cy + p.y * s }));
  return `<path d="${pathOf(pts)}" fill="${fill}" fill-rule="evenodd"/>`;
}

/**
 * SVG (in source px, viewBox = the piece's box) whose ALPHA is the piece: inside the cell, inside the keep region,
 * outside every hole. Rendered at 1 px per unit by sharp/librsvg.
 */
export function pieceMaskSvg(piece: CutPiece, spec: CutSpec, size: Size): string {
  const shapes = new Map(spec.marks.filter((m): m is CutShape => m.kind === 'rect' || m.kind === 'ellipse' || m.kind === 'freehand').map((s) => [s.id, s]));
  const full = `<rect x="0" y="0" width="${size.w}" height="${size.h}" fill="#fff"/>`;
  let keep: string;
  if (piece.keep === 'rest') {
    keep = full + [...shapes.values()].filter((s) => s.keep).map((s) => shapeSvg(s, size, '#000')).join('');
  } else if (piece.keep) {
    keep = shapeSvg(shapes.get(piece.keep)!, size, '#fff');
  } else if (piece.keeps && piece.keeps.length) {
    keep = piece.keeps.map((id) => shapes.get(id)).filter((s): s is CutShape => !!s).map((s) => shapeSvg(s, size, '#fff')).join('');
  } else {
    keep = full;
  }
  const holes = piece.holes.map((id) => shapes.get(id)).filter((s): s is CutShape => !!s).map((s) => shapeSvg(s, size, '#000')).join('');
  const b = piece.box;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${b.w}" height="${b.h}" viewBox="${b.x} ${b.y} ${b.w} ${b.h}">`
    + `<defs><clipPath id="c" clipPathUnits="userSpaceOnUse"><path d="${pathOf(piece.cell)}"/></clipPath>`
    + `<mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="${size.w}" height="${size.h}">${keep}${holes}</mask></defs>`
    + `<rect x="0" y="0" width="${size.w}" height="${size.h}" fill="#fff" clip-path="url(#c)" mask="url(#m)"/></svg>`;
}

/** Alpha (0…255) of the piece over its box: one byte per pixel, row-major, box.w × box.h. */
export async function pieceAlpha(piece: CutPiece, spec: CutSpec, size: Size): Promise<Buffer> {
  const svg = Buffer.from(pieceMaskSvg(piece, spec, size));
  const { data, info } = await sharp(svg, { density: 72 }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== piece.box.w || info.height !== piece.box.h) throw new CutError('Mask size mismatch', 500);
  const out = Buffer.alloc(info.width * info.height);
  for (let i = 0, j = info.channels - 1; i < out.length; i += 1, j += info.channels) out[i] = data[j];
  return out;
}

function crop(rgba: Buffer, size: Size, b: Box): Buffer {
  const out = Buffer.alloc(b.w * b.h * 4);
  for (let y = 0; y < b.h; y += 1) rgba.copy(out, y * b.w * 4, ((b.y + y) * size.w + b.x) * 4, ((b.y + y) * size.w + b.x + b.w) * 4);
  return out;
}

/** Pixels of one piece (RGBA over its final box), or null when nothing is left. */
export async function renderPiece(rgba: Buffer, size: Size, piece: CutPiece, spec: CutSpec): Promise<{ data: Buffer; box: Box } | null> {
  if (piece.box.w <= 0 || piece.box.h <= 0) return null;
  let px = crop(rgba, size, piece.box);
  let box = piece.box;
  if (piece.masked) {
    const alpha = await pieceAlpha(piece, spec, size);
    let x0 = box.w; let y0 = box.h; let x1 = -1; let y1 = -1;
    for (let y = 0; y < box.h; y += 1) {
      for (let x = 0; x < box.w; x += 1) {
        const i = y * box.w + x;
        const a = alpha[i];
        px[i * 4 + 3] = Math.round((px[i * 4 + 3] * a) / 255);
        if (a > 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
    }
    if (x1 < 0) return null;
    // Trim to the pixels really left (a "rest" box or a holed box can be smaller than the plan's box).
    if (x0 > 0 || y0 > 0 || x1 < box.w - 1 || y1 < box.h - 1) {
      const inner = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
      px = crop(px, { w: box.w, h: box.h }, inner);
      box = { x: box.x + x0, y: box.y + y0, w: inner.w, h: inner.h };
    }
  }
  return { data: px, box };
}

/** Encode a piece as PNG (trimmed or in place, background applied). */
export async function encodePiece(px: Buffer, box: Box, size: Size, spec: CutSpec): Promise<Buffer> {
  let img = sharp(px, { raw: { width: box.w, height: box.h, channels: 4 } });
  if (spec.fit === 'in-place') {
    const placed = await img.png().toBuffer();
    img = sharp({ create: { width: size.w, height: size.h, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: placed, left: box.x, top: box.y }]);
  }
  if (spec.background !== 'transparent') img = sharp(await img.png().toBuffer()).flatten({ background: spec.background });
  return img.png({ compressionLevel: 6 }).toBuffer();
}

// ── run ──────────────────────────────────────────────────────────────────────

/** Save-folder check only (owner, typed + real folder, write permission) — nothing read or written. */
export function checkCutTarget(req: Pick<CutRunRequest, 'saveTo' | 'folder' | 'subfolder' | 'source'>) {
  return checkSaveTarget({ saveTo: req.saveTo ?? 'project', folder: req.folder, subfolder: req.subfolder, originPath: req.source?.originPath });
}

export interface CutDeps { save?: typeof saveOutput }

export async function runCut(req: CutRunRequest, deps: CutDeps = {}): Promise<CutRunResult> {
  const save = deps.save ?? saveOutput;
  if (!req || typeof req !== 'object' || !req.source) throw new CutError('source is required');
  const spec = specFromParams(req.params ?? {});
  if (!spec.marks.length) throw new CutError('Draw a line or a shape first');
  const saveTo: SaveTo = req.saveTo ?? 'project';
  // R18: a folder this card cannot save into fails BEFORE anything is read or cut.
  if (saveTo !== 'project' && !req.dryRun) await checkCutTarget({ ...req, saveTo });
  const { data, size } = await decodeRgba(await sourceBytes(req.source));
  const plan = piecesOf(spec, size);
  const of = plan.pieces.length;
  if (req.dryRun) {
    return { width: size.w, height: size.h, of, pieces: [], empty: [], planned: plan.pieces.map((p) => ({ piece: p.piece, of: p.of, box: p.box, shape: p.shape, masked: p.masked })) };
  }
  const want = Array.isArray(req.pieces) ? new Set(req.pieces.filter((n) => Number.isInteger(n))) : null;
  const todo = plan.pieces.filter((p) => !want || want.has(p.piece)).slice(0, CUT_VARIANT_CAP * 4);
  const out: CutRunPiece[] = [];
  const empty: number[] = [];
  for (const piece of todo) {
    const r = await renderPiece(data, size, piece, spec);
    if (!r) { empty.push(piece.piece); continue; }
    const png = await encodePiece(r.data, r.box, size, spec);
    let saved: SaveOutputResult;
    try {
      saved = await save({
        kind: 'image', data: `data:image/png;base64,${png.toString('base64')}`,
        stem: pieceStem(req.nameTemplate, { name: req.source.name ?? 'picture', node: req.node, piece: piece.piece, of }),
        format: spec.format, quality: spec.quality, saveTo, folder: req.folder, subfolder: req.subfolder,
        originPath: req.source.originPath, projectId: req.projectId,
        // PNG pieces stay lossless; WebP of a cut is written lossless too (edges + transparency keep exact pixels).
        lossless: true,
      });
    } catch (err) {
      if (err instanceof SaveOutputError) throw new CutError(`${err.message}${out.length ? ` — ${out.length} of ${todo.length} saved` : ''}`, err.status);
      throw err;
    }
    out.push({
      piece: piece.piece, of, box: r.box, shape: piece.shape, fileName: saved.fileName, outputPath: saved.outputPath,
      folder: saved.folder, url: saved.url, thumb: saved.thumb, library: saved.library, width: saved.width, height: saved.height, bytes: saved.bytes,
    });
  }
  return { width: size.w, height: size.h, of, pieces: out, empty };
}
