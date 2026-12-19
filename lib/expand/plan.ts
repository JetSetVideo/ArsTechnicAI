// ─────────────────────────────────────────────────────────────────────────────
// R18 lane PLAN — the Resize card's plan, ONE pure answer for the toolbar price (PRICE), the card face (FACE) and the
// panel (PANEL): mode, output frame on the picture, focus area, free or paid, model, facts line. Client-safe.
//
// N2: four modes chosen explicitly — Extend (model) · Fit · Zoom · Scale (local sharp, $0, never a model call).
//     Stored in the existing `fit` param so old cards keep their meaning: extend → Extend, crop → Fit (cut),
//     fit → Fit (bands), zoom → Zoom, scale → Scale. Dragging never changes the mode (only `modePatch` does).
// N3: Extend's model = the stored `model`; a card without one ran on Pro before R18 and stays Pro. Creativity
//     (temperature) and Seed are not sent; run keys must ignore them (RESIZE_UNSENT_PARAMS).
// N8: 14 model ratios for NB3 / NB2.1 / NB2 / Lite, 10 for Pro / NB 2.5 (geometry.modelRatiosFor).
// ─────────────────────────────────────────────────────────────────────────────

import { modelRatiosFor, type Rect, type Size } from './geometry';
import { LEGACY_EXPAND_MODEL } from './prompt';
import { planLine, resizeLayout, resizeSettings, type FitMode, type ResizeLayout, type ResizeSettings } from './resize';

/** Same limits as lib/nb3/client.ts (kept local: that module is browser-only). */
const MASK_MIN_SIDE = 512;
const MASK_MAX_PIXELS = 2048 * 2048;

export type ResizeMode = 'extend' | 'fit' | 'zoom' | 'scale';

export const RESIZE_MODES: readonly { value: ResizeMode; label: string; word: string; free: boolean }[] = [
  { value: 'extend', label: 'Extend — add new picture around (model)', word: 'Extend', free: false },
  { value: 'fit', label: 'Fit — fit the picture to the shape (free)', word: 'Fit', free: true },
  { value: 'zoom', label: 'Zoom — crop in on a focus area (free)', word: 'Zoom', free: true },
  { value: 'scale', label: 'Scale — size only (free)', word: 'Scale', free: true },
];

/** Never sent to the model since R18; a run key that read them would re-pay an old card for a knob that does nothing. */
export const RESIZE_UNSENT_PARAMS: readonly string[] = ['temperature', 'seed'];

type Params = Record<string, unknown> | undefined;

const storedFit = (p: Params): FitMode => resizeSettings(p).fit;

/** The mode word from the stored params (legacy cards = Extend). */
export function resizeMode(params: Params): ResizeMode {
  // A pre-W7 card has no `fit` param → 'extend' (resizeSettings' default), so no legacy test is needed here.
  const s = resizeSettings(params);
  if (s.fit === 'crop' || s.fit === 'fit') return 'fit';
  return s.fit;
}

/** Fit's sub-choice: cut the edges (`crop`) or keep it all with bands (`fit`). */
export function fitKeep(params: Params): 'cut' | 'bands' | null {
  if (resizeMode(params) !== 'fit') return null;
  return storedFit(params) === 'fit' ? 'bands' : 'cut';
}

/** Params only (the quote has no picture sizes): only Extend can call a model. */
export function resizeIsFree(params: Params): boolean {
  return resizeMode(params) !== 'extend';
}

/** The model an Extend card calls (API id); null for a free mode. Missing = Pro (the pre-R18 default). */
export function resizeModel(params: Params): string | null {
  if (resizeIsFree(params)) return null;
  const m = params?.model;
  return typeof m === 'string' && m.trim() ? m : LEGACY_EXPAND_MODEL;
}

/** Shapes a model can make as its frame (for greying shape chips). */
export function ratiosForModel(model: string | null | undefined): string[] {
  return modelRatiosFor(model ?? undefined).map(([a, b]) => `${a}:${b}`);
}

/**
 * The ONE param write for a mode switch. Fit keeps the card's cut/bands choice (`bands` asks for bands explicitly).
 * Nothing else changes: frame, focus, model and size stay as they were.
 */
export function modePatch(params: Params, mode: ResizeMode, opts: { bands?: boolean } = {}): Record<string, unknown> {
  if (mode === 'fit') {
    const bands = opts.bands ?? (storedFit(params) === 'fit');
    return { fit: bands ? 'fit' : 'crop' };
  }
  const patch: Record<string, unknown> = { fit: mode };
  // A legacy card (no outputSize) switching to a free mode gets the new geometry; Extend keeps the legacy one.
  if (mode !== 'extend' && (params?.outputSize === undefined || params?.outputSize === null)) patch.outputSize = '2K';
  return patch;
}

export interface ResizePlan {
  mode: ResizeMode;
  fitKeep: 'cut' | 'bands' | null;
  isFree: boolean;
  needsModel: boolean;
  model: string | null;
  canvas: Size;
  /** Where the scaled source sits on the output canvas (output px). */
  rect: Rect;
  /** The output frame drawn on the SOURCE picture (source px; can reach outside it for Extend / bands). */
  frame: Rect;
  /** `frame` / source size — for a CSS overlay in %. */
  frameNorm: Rect;
  /** Zoom / Fit cut: the part of the source that is kept (source px). Null when nothing is cut. */
  focus: Rect | null;
  enlarge: number;
  modelRatio: string | null;
  tier: ResizeLayout['tier'] | null;
  facts: string;
  legacy: boolean;
  settings: ResizeSettings;
  layout: ResizeLayout;
}

const r3 = (v: number) => Math.round(v * 1000) / 1000 || 0;
/** Frame px on the source: 0.1 px (the canvas rect is rounded to whole output px). */
const r1 = (v: number) => Math.round(v * 10) / 10 || 0;

export function resizePlan(src: Size, params: Params, opts: { model?: string; resolution?: unknown } = {}): ResizePlan {
  const sw = Math.max(1, src.w);
  const sh = Math.max(1, src.h);
  const settings = resizeSettings(params);
  const mode = resizeMode(params);
  const model = opts.model ?? resizeModel(params);
  const layout = resizeLayout({ w: sw, h: sh }, settings, opts.resolution ?? params?.resolution, model ?? undefined);
  const k = Math.max(1e-9, layout.rect.w / sw);
  const ky = Math.max(1e-9, layout.rect.h / sh);
  const frame: Rect = { x: r1(-layout.rect.x / k), y: r1(-layout.rect.y / ky), w: r1(layout.canvas.w / k), h: r1(layout.canvas.h / ky) };
  const frameNorm: Rect = { x: r3(frame.x / sw), y: r3(frame.y / sh), w: r3(frame.w / sw), h: r3(frame.h / sh) };
  const cuts = (mode === 'fit' && settings.fit === 'crop') || mode === 'zoom';
  const focus: Rect | null = cuts
    ? (() => {
      const x = Math.max(0, frame.x); const y = Math.max(0, frame.y);
      return { x, y, w: r1(Math.min(sw, frame.x + frame.w) - x), h: r1(Math.min(sh, frame.y + frame.h) - y) };
    })()
    : null;
  const needsModel = layout.needsModel;
  return {
    mode, fitKeep: fitKeep(params), isFree: !needsModel, needsModel,
    model: needsModel ? model : null,
    canvas: layout.canvas, rect: layout.rect, frame, frameNorm, focus,
    enlarge: layout.enlarge,
    modelRatio: needsModel ? layout.frameRatio : null,
    tier: needsModel ? layout.tier : null,
    facts: planLine({ w: sw, h: sh }, settings, layout),
    legacy: settings.legacy, settings, layout,
  };
}

/**
 * A focus area dragged on the source (source px, any size) → the Zoom params. The area is ratio-locked to the
 * output shape (its width wins), clamped inside the picture; zoom = largest crop of the shape / area width.
 */
export function focusFromRect(src: Size, params: Params, area: Rect): { focusX: number; focusY: number; zoom: number } {
  const sw = Math.max(1, src.w);
  const sh = Math.max(1, src.h);
  const s = resizeSettings({ ...(params ?? {}), fit: 'crop' });
  const cover = resizeLayout({ w: sw, h: sh }, { ...s, anchor: 'c' });
  // Largest crop of the shape, in source px.
  const fullW = Math.min(sw, (cover.canvas.w / cover.rect.w) * sw);
  const ratio = cover.canvas.w / cover.canvas.h;
  const w = Math.max(8, Math.min(fullW, area.w));
  const h = w / ratio;
  const cx = Math.min(sw - w / 2, Math.max(w / 2, area.x + area.w / 2));
  const cy = Math.min(sh - h / 2, Math.max(h / 2, area.y + area.h / 2));
  return { focusX: r3(cx / sw), focusY: r3(cy / sh), zoom: Math.max(1, Math.round((fullW / w) * 100) / 100) };
}

// ── R18 FIX MONEY ────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * O3: params Extend never reads (Zoom focus, Scale %, Fit's band colour). They stay out of an Extend item's key, so a
 * trip through Zoom / Fit / Scale and back to Extend re-pays nothing. Free modes keep every param (they cost $0).
 */
export const EXTEND_UNREAD_PARAMS: readonly string[] = ['zoom', 'focusX', 'focusY', 'scalePct', 'fitColour'];

/** The params this card's mode does not read (never in its item keys). */
export function resizeKeyIgnores(params: Params): readonly string[] {
  return resizeMode(params) === 'extend' ? EXTEND_UNREAD_PARAMS : [];
}

/** The NB3 API id (kept literal: lib/nb3/ops is the source; this module stays dependency-light). */
export const NB3_EXTEND_MODEL = 'gemini-nano-banana-3';

export interface ExtendCall {
  /** Nano Banana 3 hard-mask edit (Interactions, base + mask, result ≤ 2K): the original stays pixel-exact. */
  masked: boolean;
  /** The size asked of the model: 2K for a masked edit (masked outputs bill at 2K), else the layout tier. */
  imageSize: '1K' | '2K' | '4K';
  /** Why an NB3 Extend is NOT masked (plain words), when it is not. */
  plainBecause?: string;
}

/**
 * O2 — the ONE answer for "what does this Extend send?", used by the server (what it sends) and the quote (what it
 * prices). Nano Banana 3 at ≤ 2K whose canvas fits the mask budget = the hard mask, priced as a masked 2K edit; above
 * 2K (or a shape the mask cannot take) = a plain picture edit at the chosen size, priced at that size. Other models =
 * a plain edit at the tier. `canvas`/`rect` unknown (picture size unknown) → judged by the tier only.
 */
export function extendCall(model: string | null | undefined, tier: '1K' | '2K' | '4K', canvas?: Size, rect?: Rect): ExtendCall {
  if (model !== NB3_EXTEND_MODEL) return { masked: false, imageSize: tier };
  if (tier === '4K') return { masked: false, imageSize: '4K', plainBecause: 'above 2K the mask is not available — the model repaints the original' };
  if (canvas && rect) {
    const m = nb3MaskPlan(canvas, rect);
    if (!m.ok) return { masked: false, imageSize: tier, plainBecause: m.reason };
  }
  return { masked: true, imageSize: '2K' };
}

/**
 * O2: the claim the chip / face may make for an Extend card — "pixel-exact" only when the mask is really sent.
 * Unknown picture size = judged by the size chosen (4K/8K = repaints).
 */
export function extendClaim(params: Params, src?: Size): { masked: boolean; words: string } | null {
  if (resizeIsFree(params)) return null;
  const model = resizeModel(params);
  let call: ExtendCall;
  if (src) {
    const p = resizePlan(src, params);
    if (!p.needsModel) return null;
    call = extendCall(model, p.layout.tier, p.layout.canvas, p.layout.rect);
  } else {
    const o = params?.outputSize;
    const tier = o === '1K' || o === '2K' ? o : '4K';
    call = extendCall(model, tier);
  }
  return call.masked
    ? { masked: true, words: 'keeps your picture pixel-exact (mask)' }
    : {
      masked: false,
      words: model !== NB3_EXTEND_MODEL ? 'your picture is pasted back and the seam blended'
        : call.imageSize === '4K' ? 'repaints the original (no mask above 2K)' : 'repaints the original (this shape cannot take the mask)',
    };
}

/**
 * NB3 hard-mask Extend limits (IDEAS §1, lib/nb3/client.ts): the base picture (= the output canvas, scaled) must be
 * ≥ 512 px per side, inside the 2K patch budget (2048² px), and no longer than 8:1; the mask has the same size. The
 * result comes back at 2K at most, so 4K/8K Extend = scale up after (or a later Upscale call).
 */
export function nb3MaskPlan(canvas: Size, rect: Rect): { ok: boolean; base: Size; scale: number; mask: Rect; reason?: string } {
  const w = Math.max(1, canvas.w);
  const h = Math.max(1, canvas.h);
  const long = Math.max(w, h) / Math.min(w, h);
  let scale = 1;
  if (w * h > MASK_MAX_PIXELS) scale = Math.sqrt(MASK_MAX_PIXELS / (w * h));
  if (Math.min(w, h) * scale < MASK_MIN_SIDE) scale = MASK_MIN_SIDE / Math.min(w, h);
  const base = { w: Math.round(w * scale), h: Math.round(h * scale) };
  const mask = { x: Math.round(rect.x * scale), y: Math.round(rect.y * scale), w: Math.round(rect.w * scale), h: Math.round(rect.h * scale) };
  if (long > 8) return { ok: false, base, scale, mask, reason: 'The shape is longer than 8:1 — Nano Banana 3 cannot extend it by mask' };
  if (base.w * base.h > MASK_MAX_PIXELS * 1.001) {
    return { ok: false, base, scale, mask, reason: 'Too long and thin for the 2K mask budget at 512 px per side' };
  }
  return { ok: true, base, scale, mask };
}
