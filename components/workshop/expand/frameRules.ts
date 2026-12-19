// ─────────────────────────────────────────────────────────────────────────────
// R18 lane PANEL (N6) — PURE rules of the Resize frame editor and panel. Client-safe, value-free (no React, no store).
//
//   • Four modes, chosen explicitly (N2): Extend (model) · Fit (free) · Zoom (free) · Scale (free). The mode ↔ params
//     mapping belongs to lane PLAN (lib/expand/plan.ts `resizeMode` / `modePatch`, stored in `fit`).
//   • A drag never changes the mode (N2). Extend: drag the PICTURE inside the frame (corner handles resize it, ratio
//     locked) → `placement`. Fit (cut): drag the FRAME over the picture → `anchor:'free'` + `focusX/focusY`; Fit (bands):
//     drag the picture inside the frame, snapped to the 9 anchors → `anchor`. Zoom: drag the focus area (the frame);
//     corner handles resize it, locked to the frame's ratio → `focusX/focusY/zoom` (PLAN's `focusFromRect`). Scale:
//     nothing to drag (the picture IS the frame).
//   • Geometry for Fit/Zoom works in picture units (u: 0..1 across the picture) so the editor's look never depends on a
//     layout re-run mid-drag; the result is turned back into the stored `placement` / `anchor`.
// ─────────────────────────────────────────────────────────────────────────────

import * as resizeLib from '@/lib/expand/resize';
import { modePatch, resizeMode } from '@/lib/expand/plan';
import type { Placement, Rect, Size } from '@/lib/expand/geometry';

export type ResizeMode = 'extend' | 'fit' | 'zoom' | 'scale';

export const RESIZE_MODES: readonly { value: ResizeMode; label: string; word: string; help: string }[] = [
  { value: 'extend', label: 'Extend', word: 'AI', help: 'Add new picture around yours with a model (paid).' },
  { value: 'fit', label: 'Fit', word: 'free', help: 'Trim the picture to the new format (or keep it all with bands). No model — free.' },
  { value: 'zoom', label: 'Zoom', word: 'free', help: 'Crop in on the area you drag. No model — free.' },
  { value: 'scale', label: 'Scale', word: 'free', help: 'Same shape, other size. No model — free.' },
] as const;

/** The card's mode (lane PLAN's rule: stored `fit` — extend · crop|fit → Fit · zoom · scale). */
export function resizeModeOf(params: Record<string, unknown> | undefined): ResizeMode {
  return resizeMode(params);
}

/** The ONE params patch that switches the card to `mode` (PLAN's `modePatch`; Fit keeps its cut/bands choice). */
export function resizeModePatch(mode: ResizeMode, params: Record<string, unknown> | undefined): Record<string, unknown> {
  return modePatch(params, mode);
}

export const modeLabel = (m: ResizeMode): string => RESIZE_MODES.find((x) => x.value === m)?.label ?? 'Fit';
export const isFreeMode = (m: ResizeMode): boolean => m !== 'extend';

// ── Shape swap (landscape ↔ portrait) ───────────────────────────────────────

/** "16:9" → "9:16"; custom W:H swaps; square/keep → null (nothing to turn). */
export function swapRatioPatch(params: Record<string, unknown> | undefined): Record<string, unknown> | null {
  const p = params ?? {};
  const r = typeof p.ratio === 'string' ? p.ratio : '16:9';
  if (r === 'custom') {
    const w = Number(p.customRatioW ?? 3);
    const h = Number(p.customRatioH ?? 4);
    return w === h ? null : { customRatioW: h, customRatioH: w };
  }
  const m = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(r);
  if (!m || m[1] === m[2]) return null;
  const turned = `${m[2]}:${m[1]}`;
  const known = (resizeLib.SHAPE_RATIOS as readonly { value: string }[]).some((x) => x.value === turned);
  if (known) return { ratio: turned };
  // 2.39:1 has no listed portrait twin: keep the shape exact through Custom W:H.
  return { ratio: 'custom', customRatioW: Number(m[2]), customRatioH: Number(m[1]) };
}

/** "portrait" / "landscape" / "square" of a canvas. */
export const orientationOf = (s: Size): 'portrait' | 'landscape' | 'square' => (s.w > s.h ? 'landscape' : s.w < s.h ? 'portrait' : 'square');

// ── Editor geometry ─────────────────────────────────────────────────────────

export type DragKind = 'picture' | 'frame' | 'none';

/** What the mouse drags in this mode (and whether corner handles exist). */
export function dragKindOf(mode: ResizeMode, canvas: Size, rect: Rect): { kind: DragKind; handles: boolean } {
  if (mode === 'scale') return { kind: 'none', handles: false };
  if (mode === 'extend') return { kind: 'picture', handles: true };
  if (mode === 'zoom') return { kind: 'frame', handles: true };
  // Fit: the picture covers the frame (cut) → drag the frame over it; bands (picture inside) → drag the picture.
  const covers = rect.w >= canvas.w - 0.5 && rect.h >= canvas.h - 0.5;
  return { kind: covers ? 'frame' : 'picture', handles: false };
}

/** The frame in picture units (0..1 across / down the picture). */
export function frameInPicture(canvas: Size, rect: Rect): Rect {
  return { x: -rect.x / rect.w, y: -rect.y / rect.h, w: canvas.w / rect.w, h: canvas.h / rect.h };
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Keep a frame (picture units) inside the picture. */
export function clampFrame(f: Rect): Rect {
  let { w, h } = f;
  if (w > 1 || h > 1) { const k = Math.max(w, h); w /= k; h /= k; }
  return { x: clamp(f.x, 0, 1 - w), y: clamp(f.y, 0, 1 - h), w, h };
}

/** Frame (picture units) → the picture's rect in canvas pixels. */
export function rectFromFrame(canvas: Size, src: Size, f: Rect): Rect {
  const w = canvas.w / f.w;
  const h = w * (src.h / Math.max(1, src.w));
  return { x: -f.x * w, y: -f.y * h, w, h };
}

/** Move the frame by (du, dv) picture units, clamped. */
export function moveFrame(f: Rect, du: number, dv: number): Rect {
  return clampFrame({ ...f, x: f.x + du, y: f.y + dv });
}

export type Corner = 'nw' | 'ne' | 'sw' | 'se';

/** Resize the frame from a corner (opposite corner stays), ratio locked, min 5 % of the picture, inside the picture. */
export function resizeFrame(f: Rect, corner: Corner, du: number, dv: number): Rect {
  const right = corner === 'ne' || corner === 'se';
  const bottom = corner === 'sw' || corner === 'se';
  const ax = right ? f.x : f.x + f.w;
  const ay = bottom ? f.y : f.y + f.h;
  const aspect = f.w / f.h; // in picture units
  const maxW = Math.min(right ? 1 - ax : ax, (bottom ? 1 - ay : ay) * aspect);
  // The axis the pointer moved more along wins (a horizontal-only drag can shrink as well as grow).
  const byW = right ? f.w + du : f.w - du;
  const byH = (bottom ? f.h + dv : f.h - dv) * aspect;
  const wantW = Math.abs(byW - f.w) >= Math.abs(byH - f.w) ? byW : byH;
  const w = clamp(wantW, Math.min(0.05, maxW), maxW);
  const h = w / aspect;
  return { x: right ? ax : ax - w, y: bottom ? ay : ay - h, w, h };
}

/** Resize the picture (Extend) from a corner, ratio locked, at least `min` canvas px wide. */
export function resizePicture(r: Rect, corner: Corner, dx: number, dy: number, min = 8): Rect {
  const right = corner === 'ne' || corner === 'se';
  const bottom = corner === 'sw' || corner === 'se';
  const ax = right ? r.x : r.x + r.w;
  const ay = bottom ? r.y : r.y + r.h;
  const aspect = r.w / r.h;
  const byW = right ? r.w + dx : r.w - dx;
  const byH = (bottom ? r.h + dy : r.h - dy) * aspect;
  const w = Math.max(min, Math.abs(byW - r.w) >= Math.abs(byH - r.w) ? byW : byH);
  const h = w / aspect;
  return { x: right ? ax : ax - w, y: bottom ? ay : ay - h, w, h };
}

/** The stored placement for a picture rect (centre in canvas units, size relative to the layout's base scale). */
export function placementOf(canvas: Size, src: Size, r: Rect, base: number): Placement {
  const scale = r.w / Math.max(1, src.w) / Math.max(1e-9, base);
  return {
    x: clamp((r.x + r.w / 2) / canvas.w, 0, 1),
    y: clamp((r.y + r.h / 2) / canvas.h, 0, 1),
    scale: clamp(scale, 0.05, 16),
  };
}

const ANCHOR_GRID = [['tl', 't', 'tr'], ['l', 'c', 'r'], ['bl', 'b', 'br']] as const;

/** Fit: the nearest of the 9 anchors for a frame position (picture units) or a picture inside the frame (bands). */
export function nearestAnchor(slackX: number, posX: number, slackY: number, posY: number): string {
  const cell = (slack: number, pos: number) => (slack <= 1e-6 ? 1 : clamp(Math.round((pos / slack) * 2), 0, 2));
  return ANCHOR_GRID[cell(slackY, posY)][cell(slackX, posX)];
}

/** Fit anchor from a frame in picture units (cut) — frame at the left edge = 'l'… */
export function anchorFromFrame(f: Rect): string {
  return nearestAnchor(1 - f.w, f.x, 1 - f.h, f.y);
}
/** Fit anchor from a picture rect inside the canvas (bands). */
export function anchorFromPicture(canvas: Size, r: Rect): string {
  return nearestAnchor(canvas.w - r.w, r.x, canvas.h - r.h, r.y);
}

/** Arrow-key step for an anchor (Fit): one cell. */
export function stepAnchor(anchor: string, dx: number, dy: number): string {
  let row = 1;
  let col = 1;
  ANCHOR_GRID.forEach((rowA, ri) => rowA.forEach((a, ci) => { if (a === anchor) { row = ri; col = ci; } }));
  // Cut mode: the frame moves → frame right = anchor right. Same sign for bands (the picture moves right).
  return ANCHOR_GRID[clamp(row + dy, 0, 2)][clamp(col + dx, 0, 2)];
}

/** Undo labels (one per gesture). */
export function dragLabel(mode: ResizeMode, what: 'move' | 'resize', title: string): string {
  const card = title || 'Resize';
  if (mode === 'extend') return what === 'move' ? `Moved the picture on ${card}` : `Resized the picture on ${card}`;
  if (mode === 'zoom') return what === 'move' ? `Moved the focus area on ${card}` : `Resized the focus area on ${card}`;
  return `Moved the frame on ${card}`;
}

/** Union box of the frame and the picture (what the stage must show). */
export function viewBox(canvas: Size, r: Rect): Rect {
  const x0 = Math.min(0, r.x);
  const y0 = Math.min(0, r.y);
  const x1 = Math.max(canvas.w, r.x + r.w);
  const y1 = Math.max(canvas.h, r.y + r.h);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

// ── Panel words ─────────────────────────────────────────────────────────────

/** Stored `saveTo` → the word on screen. `library` (Resize) and `project` (Generate alias) = "Project folder". */
export function saveToWord(v: unknown): string {
  if (v === 'library' || v === 'project' || v === undefined || v === null || v === '') return 'Project folder';
  if (v === 'same') return 'Same folder as the original';
  if (v === 'subfolder') return 'A sub-folder beside the original';
  if (v === 'folder') return 'Another folder';
  return String(v);
}

/** The folded Output header: "PNG · Project folder · next X.png". */
export function resizeOutputSummary(a: { format?: unknown; where: string; next?: string }): string {
  const f = String(a.format ?? 'same');
  const fmt = f === 'same' ? 'same format' : f === 'jpg' ? 'JPEG' : f === 'tif' ? 'TIFF' : f.toUpperCase();
  return [fmt, a.where, a.next ? `next ${a.next}` : ''].filter(Boolean).join(' · ');
}

/** The folded Model header: "Nano Banana 3 · keep original pixels · 1 each". */
export function resizeModelSummary(a: { model?: string; originalPixels?: unknown; count?: number }): string {
  const px = a.originalPixels === 'keep' ? 'original kept' : a.originalPixels === 'redetail' ? 'original redrawn' : '';
  return [a.model, px, a.count && a.count > 1 ? `${a.count} each` : ''].filter(Boolean).join(' · ');
}

/** The folded Frame & mode header: "Fit · 16:9 · 2K". */
export function frameSummary(mode: ResizeMode, params: Record<string, unknown> | undefined): string {
  const p = params ?? {};
  const shape = p.ratio === 'keep' ? 'own shape' : p.ratio === 'custom' ? `${p.customRatioW ?? 3}:${p.customRatioH ?? 4}` : String(p.ratio ?? '16:9');
  const size = p.outputSize === 'source' ? 'source pixels' : p.outputSize === 'exact' ? `${p.exactWidth ?? 2048} × ${p.exactHeight ?? 2048}` : String(p.outputSize ?? '2K');
  return [modeLabel(mode), mode === 'scale' ? '' : shape, size].filter(Boolean).join(' · ');
}

/** Sections of the Resize panel, in order (N6); first open = What will be made + Frame & mode (≤ 2 screens at 1440). */
export const RESIZE_SECTIONS = [
  { key: 'made', title: 'What will be made' },
  { key: 'source', title: 'Source' },
  { key: 'frame', title: 'Frame & mode' },
  { key: 'model', title: 'Model' },
  { key: 'output', title: 'Output' },
] as const;
export type ResizeSectionKey = typeof RESIZE_SECTIONS[number]['key'];
export const RESIZE_SECTION_OPEN: Record<ResizeSectionKey, boolean> = { made: true, source: false, frame: true, model: false, output: false };

/** Params the Resize panel never shows (do-not-add list, N3/I12): Creativity and Seed are not sent any more. */
export const HIDDEN_PARAMS = new Set(['temperature', 'seed', 'seedLock']);

/** "Can't show it here — <reason>" for a picture that fails to load (server JSON error, else a plain reason). */
export function cantShowText(reason?: string): string {
  const r = (reason ?? '').trim();
  return `Can't show it here — ${r || 'the file could not be loaded'}`;
}

// ── Face word → panel field (a reveal, not a fold choice) ───────────────────

/** The section that holds a field a card-face word asks for (FACE's `openResizeField`). */
export function sectionOfResizeField(field: string): ResizeSectionKey | undefined {
  if (['mode', 'fit', 'ratio', 'outputSize', 'zoom', 'scalePct', 'exactWidth', 'exactHeight', 'placement', 'focus'].includes(field)) return 'frame';
  if (['model', 'originalPixels', 'variantCount', 'fillMode', 'prompt'].includes(field)) return 'model';
  if (field === 'sources' || field === 'image' || field === 'recursive') return 'source';
  if (['saveTo', 'folder', 'nameTemplate', 'format', 'subfolder', 'output'].includes(field)) return 'output';
  return undefined;
}

type FieldRequest = { nodeId: string; field: string; at: number };
let fieldRequest: FieldRequest | null = null;
const fieldListeners = new Set<() => void>();
/** Ask the Resize panel to open the section holding `field` (the panel then mounts it; callers focus it). */
export function requestResizeField(nodeId: string, field: string): void {
  fieldRequest = { nodeId, field, at: Date.now() };
  fieldListeners.forEach((fn) => fn());
}
export const currentResizeField = (): FieldRequest | null => fieldRequest;
export function subscribeResizeField(fn: () => void): () => void {
  fieldListeners.add(fn);
  return () => { fieldListeners.delete(fn); };
}
