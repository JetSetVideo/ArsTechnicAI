// ─────────────────────────────────────────────────────────────────────────────
// Resize node (W7 D1) — pure layout: SHAPE (ratio · fit · anchor · extend) is
// separate from OUTPUT SIZE (source pixels / 1K / 2K / 4K / 8K long edge /
// exact W×H). The canvas is built at the output size and the original is
// scaled UP into it — never shrunk to make room.
//
// Client-safe. The inspector plan line, the placement editor and the server
// (lib/expand/server.ts planExpand) all call `resizeLayout`, so what the user
// reads is what gets rendered.
//
// Old projects (no `outputSize` param) keep the legacy Expand geometry
// (`size` preset + placement) — `settings.legacy === true`.
// ─────────────────────────────────────────────────────────────────────────────

import {
  autoImageSize, baseScale, coverage, fitScale, modelFrame, normalizePlacement, placementRect,
  resolveCanvas, MAX_SIDE, MIN_SIDE, DEFAULT_PLACEMENT,
  type Coverage, type ImageSizeTier, type Placement, type Rect, type Size,
} from './geometry';

export const SHAPE_RATIOS = [
  { value: 'keep', label: 'Keep original' },
  { value: '1:1', label: '1:1 — Square' },
  { value: '4:5', label: '4:5 — Instagram portrait' },
  { value: '3:4', label: '3:4 — Portrait' },
  { value: '2:3', label: '2:3 — Photo portrait, poster' },
  { value: '9:16', label: '9:16 — Reels, Stories' },
  { value: '5:4', label: '5:4 — Large format' },
  { value: '4:3', label: '4:3 — Classic' },
  { value: '3:2', label: '3:2 — Photo landscape' },
  { value: '16:9', label: '16:9 — YouTube, TV' },
  { value: '21:9', label: '21:9 — Ultrawide' },
  { value: '2.39:1', label: '2.39:1 — Anamorphic cinema' },
  // R18 N8: the four extra shapes Google documents for Nano Banana 3 / 2.1 / 2 (banners, tall strips).
  { value: '4:1', label: '4:1 — Banner' },
  { value: '1:4', label: '1:4 — Tall strip' },
  { value: '8:1', label: '8:1 — Wide banner' },
  { value: '1:8', label: '1:8 — Very tall strip' },
  { value: 'custom', label: 'Custom W:H' },
] as const;

/**
 * Stored `fit` values. R18 N2: four modes chosen explicitly — Extend (model) · Fit (cut = `crop`, keep all with bands =
 * `fit`) · Zoom (`zoom`, crop in on a focus area) · Scale (`scale`, size only). Old values keep their meaning.
 */
export const FIT_MODES = [
  { value: 'extend', label: 'Extend — add new picture around (AI)' },
  // R19 FIX Q9 (ADV-04): "trim", never "cut" — Cut is its own node. The stored value stays 'crop'.
  { value: 'crop', label: 'Fit — trim to the format (free, no AI)' },
  { value: 'fit', label: 'Fit — keep it all, add bands (free, no AI)' },
  { value: 'zoom', label: 'Zoom — crop in on a focus area (free, no AI)' },
  { value: 'scale', label: 'Scale — size only, same shape (free, no AI)' },
] as const;

export const OUTPUT_SIZES = [
  { value: 'source', label: 'Source pixels' },
  { value: '1K', label: '1K — 1024 long edge' },
  { value: '2K', label: '2K — 2048 long edge' },
  { value: '4K', label: '4K — 4096 long edge' },
  { value: '8K', label: '8K — 8192 long edge' },
  { value: 'exact', label: 'Exact W × H' },
] as const;

export const ANCHORS = [
  { value: 'auto', label: 'Auto' },
  { value: 'tl', label: 'Top left' }, { value: 't', label: 'Top centre' }, { value: 'tr', label: 'Top right' },
  { value: 'l', label: 'Middle left' }, { value: 'c', label: 'Centre' }, { value: 'r', label: 'Middle right' },
  { value: 'bl', label: 'Bottom left' }, { value: 'b', label: 'Bottom centre' }, { value: 'br', label: 'Bottom right' },
  { value: 'free', label: 'Free — drag in the editor' },
] as const;

export const ORIGINAL_PIXELS = [
  { value: 'auto', label: 'Auto — re-detail when enlarged more than 1.5×' },
  { value: 'redetail', label: 'Re-detail — the model redraws it sharper' },
  { value: 'keep', label: 'Keep exact — paste the enlarged original back' },
] as const;

export type FitMode = 'extend' | 'crop' | 'fit' | 'zoom' | 'scale';
export type OutputSizeId = 'source' | '1K' | '2K' | '4K' | '8K' | 'exact';
export type AnchorId = 'tl' | 't' | 'tr' | 'l' | 'c' | 'r' | 'bl' | 'b' | 'br';

export const LONG_EDGE: Record<'1K' | '2K' | '4K' | '8K', number> = { '1K': 1024, '2K': 2048, '4K': 4096, '8K': 8192 };

export interface ExtendPct { top: number; right: number; bottom: number; left: number }

export interface ResizeSettings {
  legacy: boolean;
  ratio: string;
  customRatio: [number, number];
  fit: FitMode;
  anchor: string;
  extend: ExtendPct;
  outputSize: OutputSizeId;
  exact: Size;
  placement: Placement;
  /** Zoom: ≥ 1 (1 = the largest crop of the shape, like Fit). */
  zoom: number;
  /** Zoom (and Fit cut with anchor Free): centre of the kept area in the source, 0–1. */
  focus: { x: number; y: number };
  /** Scale with Source pixels: percent of the source size (100 = same). */
  scalePct: number;
  /** Legacy only. */
  size?: string;
  custom?: Partial<Size>;
}

const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : d);
const pct = (v: unknown) => Math.max(0, Math.min(400, num(v, 0)));

/** Node params → settings. Missing `outputSize` = a project saved before W7: legacy Expand geometry. */
export function resizeSettings(params: Record<string, unknown> | undefined): ResizeSettings {
  const p = params ?? {};
  const legacy = p.outputSize === undefined || p.outputSize === null;
  const outputSize = (OUTPUT_SIZES.some((o) => o.value === p.outputSize) ? p.outputSize : '2K') as OutputSizeId;
  const fit = (FIT_MODES.some((f) => f.value === p.fit) ? p.fit : 'extend') as FitMode;
  const ratio = SHAPE_RATIOS.some((r) => r.value === p.ratio) ? String(p.ratio) : '16:9';
  return {
    legacy,
    ratio,
    customRatio: [Math.max(1, num(p.customRatioW, 3)), Math.max(1, num(p.customRatioH, 4))],
    fit,
    anchor: typeof p.anchor === 'string' && ANCHORS.some((a) => a.value === p.anchor) ? p.anchor : 'auto',
    extend: { top: pct(p.extendTop), right: pct(p.extendRight), bottom: pct(p.extendBottom), left: pct(p.extendLeft) },
    outputSize,
    exact: { w: num(p.exactWidth, 2048), h: num(p.exactHeight, 2048) },
    placement: normalizePlacement(p.placement ?? DEFAULT_PLACEMENT),
    zoom: Math.max(1, Math.min(16, num(p.zoom, 2))),
    focus: { x: Math.max(0, Math.min(1, num(p.focusX, 0.5))), y: Math.max(0, Math.min(1, num(p.focusY, 0.5))) },
    scalePct: Math.max(1, Math.min(800, num(p.scalePct, 100))),
    size: typeof p.size === 'string' ? p.size : undefined,
    custom: { w: num(p.customWidth, 1920), h: num(p.customHeight, 1080) },
  };
}

/** "3:4" → 0.75; "2.39:1" → 2.39. Unknown → NaN. */
export function parseRatio(r: string): number {
  const m = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(r);
  if (!m) return NaN;
  const a = Number(m[1]);
  const b = Number(m[2]);
  return a > 0 && b > 0 ? a / b : NaN;
}

function hasExtend(s: ResizeSettings): boolean {
  return s.fit === 'extend' && s.ratio === 'keep' && (s.extend.top + s.extend.right + s.extend.bottom + s.extend.left) > 0;
}

/** Width/height the user asked for (before the output size), as a ratio. */
export function shapeRatio(src: Size, s: ResizeSettings): number {
  const sr = Math.max(1, src.w) / Math.max(1, src.h);
  if (hasExtend(s)) {
    return (src.w * (1 + (s.extend.left + s.extend.right) / 100)) / (src.h * (1 + (s.extend.top + s.extend.bottom) / 100));
  }
  if (s.ratio === 'keep' || s.fit === 'scale') return sr; // Scale = size only, never another shape
  if (s.ratio === 'custom') return s.customRatio[0] / s.customRatio[1];
  const r = parseRatio(s.ratio);
  return Number.isFinite(r) ? r : sr;
}

function bound(w: number, h: number): Size {
  let k = 1;
  if (Math.max(w, h) > MAX_SIDE) k = MAX_SIDE / Math.max(w, h);
  if (Math.min(w, h) * k < MIN_SIDE) k = MIN_SIDE / Math.min(w, h);
  const c = (v: number) => Math.max(MIN_SIDE, Math.min(MAX_SIDE, Math.round(v)));
  return { w: c(w * k), h: c(h * k) };
}

/** The output canvas: shape × output size. */
export function resizeCanvas(src: Size, s: ResizeSettings): Size {
  const sw = Math.max(1, src.w);
  const sh = Math.max(1, src.h);
  const r = shapeRatio(src, s);
  if (s.fit === 'scale') {
    // Size only: the source shape at the asked size. Exact W × H = the largest same-shape size inside that box.
    if (s.outputSize === 'exact') { const k = Math.min(s.exact.w / sw, s.exact.h / sh); return bound(sw * k, sh * k); }
    if (s.outputSize === 'source') return bound(sw * s.scalePct / 100, sh * s.scalePct / 100);
  }
  if (s.outputSize === 'exact') return bound(s.exact.w, s.exact.h);
  if (s.outputSize === 'source') {
    if (s.fit === 'zoom') { // the kept area at its own pixels
      const cw = sw / sh > r ? sh * r : sw;
      return bound(cw / s.zoom, cw / r / s.zoom);
    }
    if (hasExtend(s)) return bound(sw * (1 + (s.extend.left + s.extend.right) / 100), sh * (1 + (s.extend.top + s.extend.bottom) / 100));
    if (s.fit === 'crop') return sw / sh > r ? bound(sh * r, sh) : bound(sw, sw / r);
    return sw / sh < r ? bound(sh * r, sh) : bound(sw, sw / r); // grow the shorter side (old Expand behaviour)
  }
  const L = LONG_EDGE[s.outputSize];
  return r >= 1 ? bound(L, L / r) : bound(L * r, L);
}

/** Auto anchor: a portrait original goes to the TOP centre when there is new space below (head → body), else centre. */
export function autoAnchor(src: Size, canvas: Size, rect: { w: number; h: number }): AnchorId {
  const portrait = src.h > src.w;
  return portrait && canvas.h - rect.h > 0.5 ? 't' : 'c';
}

function anchorXY(a: AnchorId, canvas: Size, w: number, h: number): { x: number; y: number } {
  const col = a.endsWith('l') ? 0 : a.endsWith('r') ? 2 : 1;
  const row = a.startsWith('t') ? 0 : a.startsWith('b') ? 2 : 1;
  return {
    x: Math.round(col === 0 ? 0 : col === 2 ? canvas.w - w : (canvas.w - w) / 2),
    y: Math.round(row === 0 ? 0 : row === 2 ? canvas.h - h : (canvas.h - h) / 2),
  };
}

export interface ResizeLayout {
  legacy: boolean;
  canvas: Size;
  rect: Rect;
  fit: FitMode;
  /** Anchor actually used ('free' = placement editor). */
  anchor: AnchorId | 'free';
  /** Original scale factor (1 = its own pixels). */
  enlarge: number;
  coverage: Coverage;
  /** Model frame shape + output tier (only used when `needsModel`). */
  frameRatio: string;
  tier: ImageSizeTier;
  /** Only Extend with uncovered canvas calls the model. */
  needsModel: boolean;
}

/** Base scale of the original in Extend mode: as large as the canvas allows while leaving room to extend. */
export function extendScale(src: Size, canvas: Size, s: ResizeSettings): number {
  const fs = fitScale(canvas, src);
  if (s.outputSize === 'source') return Math.min(1, fs);
  if (hasExtend(s) || s.ratio === 'keep') return fs; // the shape itself says where the new space goes
  // The original's long side spans the canvas's short side (156×210 → 3:4 2K = 1536×2048: 1536/210 = 7.3×),
  // leaving room to continue the subject; never below its own pixels unless it cannot fit at all.
  const room = Math.min(canvas.w, canvas.h) / Math.max(src.w, src.h);
  return Math.min(fs, Math.max(1, room));
}

export function resizeLayout(src: Size, s: ResizeSettings, resolution?: unknown, model?: string): ResizeLayout {
  const sw = Math.max(1, src.w);
  const sh = Math.max(1, src.h);
  if (s.legacy) {
    const canvas = resolveCanvas({ w: sw, h: sh }, s.size, s.custom);
    const rect = placementRect(canvas, { w: sw, h: sh }, s.placement);
    const cov = coverage(canvas, rect);
    const mf = modelFrame(canvas);
    return {
      legacy: true, canvas, rect, fit: 'extend', anchor: 'free',
      enlarge: baseScale(canvas, { w: sw, h: sh }) * s.placement.scale,
      coverage: cov, frameRatio: mf.ratio,
      tier: resolution === '1K' || resolution === '2K' || resolution === '4K' ? resolution : autoImageSize(mf.frame),
      needsModel: !cov.covered,
    };
  }
  const canvas = resizeCanvas({ w: sw, h: sh }, s);
  let scale: number;
  if (s.fit === 'crop') scale = Math.max(canvas.w / sw, canvas.h / sh);
  else if (s.fit === 'zoom') scale = Math.max(canvas.w / sw, canvas.h / sh) * s.zoom;
  else if (s.fit === 'scale') scale = Math.max(canvas.w / sw, canvas.h / sh);
  else if (s.fit === 'fit') scale = fitScale(canvas, { w: sw, h: sh });
  else scale = extendScale({ w: sw, h: sh }, canvas, s);
  let anchor: AnchorId | 'free';
  let rect: Rect;
  if (s.fit === 'zoom' || s.fit === 'scale' || (s.fit === 'crop' && s.anchor === 'free')) {
    // Free modes that keep part of the picture: the focus point (source 0–1) goes to the frame centre, clamped so the
    // picture always covers the whole frame (never an empty band). Scale covers exactly (same shape).
    const w = Math.max(canvas.w, Math.round(sw * scale));
    const h = Math.max(canvas.h, Math.round(sh * scale));
    const f = s.fit === 'scale' ? { x: 0.5, y: 0.5 } : s.focus;
    const x = Math.round(Math.min(0, Math.max(canvas.w - w, canvas.w / 2 - f.x * w)));
    const y = Math.round(Math.min(0, Math.max(canvas.h - h, canvas.h / 2 - f.y * h)));
    rect = { x, y, w, h };
    anchor = s.fit === 'scale' ? 'c' : 'free';
  } else if (s.fit === 'extend' && s.anchor === 'free') {
    scale *= s.placement.scale;
    const w = Math.max(1, Math.round(sw * scale));
    const h = Math.max(1, Math.round(sh * scale));
    rect = { x: Math.round(s.placement.x * canvas.w - w / 2), y: Math.round(s.placement.y * canvas.h - h / 2), w, h };
    anchor = 'free';
  } else {
    const w = Math.max(1, Math.round(sw * scale));
    const h = Math.max(1, Math.round(sh * scale));
    if (hasExtend(s)) {
      // Per-side %: the original sits where the percentages say.
      const gw = 1 + (s.extend.left + s.extend.right) / 100;
      const gh = 1 + (s.extend.top + s.extend.bottom) / 100;
      rect = { x: Math.round((canvas.w * (s.extend.left / 100)) / gw), y: Math.round((canvas.h * (s.extend.top / 100)) / gh), w, h };
      anchor = 'c';
    } else {
      anchor = s.anchor === 'auto' || s.anchor === 'free' ? autoAnchor({ w: sw, h: sh }, canvas, { w, h }) : (s.anchor as AnchorId);
      rect = { ...anchorXY(anchor, canvas, w, h), w, h };
    }
  }
  const cov = coverage(canvas, rect);
  const mf = modelFrame(canvas, model);
  const tier: ImageSizeTier = s.outputSize === '1K' || s.outputSize === '2K' || s.outputSize === '4K'
    ? s.outputSize
    : s.outputSize === '8K' ? '4K' : autoImageSize(mf.frame);
  return {
    legacy: false, canvas, rect, fit: s.fit, anchor, enlarge: scale, coverage: cov,
    frameRatio: mf.ratio, tier, needsModel: s.fit === 'extend' && !cov.covered,
  };
}

/** Re-detail the original area? 'auto' = yes when it is enlarged more than 1.5×. */
export function wantsRedetail(originalPixels: unknown, enlarge: number): boolean {
  if (originalPixels === 'redetail') return true;
  if (originalPixels === 'keep') return false;
  return enlarge > 1.5;
}

const SIDE_WORD: Record<string, string> = { top: 'top', right: 'right', bottom: 'bottom', left: 'left' };

/** "New space: bottom 25 % · sides 13 %" for the inspector. */
export function newSpaceLine(layout: Pick<ResizeLayout, 'canvas' | 'coverage'>): string {
  const { pads } = layout.coverage;
  const { w, h } = layout.canvas;
  const p = (v: number, of: number) => Math.round((Math.max(0, v) / Math.max(1, of)) * 100);
  const parts: string[] = [];
  if (pads.top > 0) parts.push(`${SIDE_WORD.top} ${p(pads.top, h)} %`);
  if (pads.bottom > 0) parts.push(`${SIDE_WORD.bottom} ${p(pads.bottom, h)} %`);
  if (pads.left > 0 && pads.right > 0 && Math.abs(pads.left - pads.right) <= 1) parts.push(`sides ${p(pads.left, w)} %`);
  else {
    if (pads.left > 0) parts.push(`${SIDE_WORD.left} ${p(pads.left, w)} %`);
    if (pads.right > 0) parts.push(`${SIDE_WORD.right} ${p(pads.right, w)} %`);
  }
  return parts.length ? `New space: ${parts.join(' · ')}` : 'No new space — the original covers the canvas';
}

const ANCHOR_WORDS: Record<string, string> = {
  tl: 'top left', t: 'top centre', tr: 'top right', l: 'middle left', c: 'centre', r: 'middle right',
  bl: 'bottom left', b: 'bottom centre', br: 'bottom right', free: 'chosen position',
};
export function anchorWords(a: string): string { return ANCHOR_WORDS[a] ?? 'centre'; }

/** Plan line: "1536 × 2048 px (2K, 3:4) · your picture 156 × 210 → enlarged 7.3× · model frame 3:4 · 2K". */
export function planLine(src: Size, s: ResizeSettings, layout: ResizeLayout): string {
  const size = s.legacy ? 'legacy size' : s.outputSize === 'source' ? 'source pixels' : s.outputSize === 'exact' ? 'exact' : s.outputSize;
  const shape = s.legacy ? '' : `, ${s.ratio === 'keep' ? 'original shape' : s.ratio === 'custom' ? `${s.customRatio[0]}:${s.customRatio[1]}` : s.ratio}`;
  const k = Math.round(layout.enlarge * 10) / 10;
  let verb = k > 1.05 ? `enlarged ${k}×` : k < 0.95 ? `shrunk to ${Math.round(layout.enlarge * 100)} %` : 'at its own size';
  if (layout.fit === 'crop' || layout.fit === 'zoom') {
    // R18: what Fit/Zoom throws away, in plain words. R19 FIX Q9 (ADV-04): "trimmed" — "cut" names the Cut node.
    const kept = (Math.min(layout.canvas.w, layout.rect.w) * Math.min(layout.canvas.h, layout.rect.h)) / Math.max(1, layout.rect.w * layout.rect.h);
    const trimmed = Math.round((1 - kept) * 100);
    verb = `${layout.fit === 'zoom' ? `zoom ×${Math.round(s.zoom * 10) / 10} — ` : ''}${trimmed > 0 ? `${trimmed} % trimmed` : 'nothing trimmed'} · ${verb}`;
  }
  if (k > 1.5 && !layout.needsModel) verb += ' — soft';
  const model = layout.needsModel ? ` · model frame ${layout.frameRatio} · ${layout.tier}` : layout.fit === 'extend' ? ' · no AI call' : ' · free — no model';
  return `${layout.canvas.w} × ${layout.canvas.h} px (${size}${shape}) · your picture ${src.w} × ${src.h} → ${verb}${model}`;
}

/** Absolute paths only: a browser folder import keeps a RELATIVE webkitRelativePath, which says nothing about the disk. */
export function usableOriginPath(p: unknown): string | undefined {
  if (typeof p !== 'string') return undefined;
  const t = p.trim();
  if (!t || t.startsWith('/generated/') || t.startsWith('data:')) return undefined;
  return t.startsWith('/') || t.startsWith('~/') || /^[A-Za-z]:[\\/]/.test(t) || t.startsWith('file://') ? t : undefined;
}

