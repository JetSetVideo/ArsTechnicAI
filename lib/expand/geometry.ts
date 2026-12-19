// ─────────────────────────────────────────────────────────────────────────────
// Expand Image — pure geometry, size presets and output naming.
//
// Client-safe (no Node APIs). The inspector's placement editor and the server
// pipeline (lib/expand/server.ts) both call these functions, so the frame the
// user arranges is the frame the server renders.
//
// Placement is stored relative, so one setting works for a whole folder of
// pictures with different sizes:
//   x, y   centre of the original, as a fraction of the canvas (0.5 = middle)
//   scale  multiplier of the BASE size: the original at its own pixel size,
//          or shrunk until it fits when the canvas is smaller than it.
// ─────────────────────────────────────────────────────────────────────────────

export interface Size { w: number; h: number }
export interface Rect { x: number; y: number; w: number; h: number }
export interface Placement { x: number; y: number; scale: number }

export const DEFAULT_PLACEMENT: Placement = { x: 0.5, y: 0.5, scale: 1 };
export const MIN_SIDE = 64;
export const MAX_SIDE = 8192;
export const MIN_SCALE = 0.05;
export const MAX_SCALE = 16;

export type SizeGroup = 'ratio' | 'pixels' | 'scale' | 'custom';

export interface SizePreset {
  id: string;
  label: string;
  group: SizeGroup;
  /** ratio: expand the shorter side until the canvas has this ratio (never crops). */
  ratio?: [number, number];
  /** pixels: an exact canvas size. */
  px?: [number, number];
  /** scale: canvas = original × factor on both sides. */
  factor?: number;
}

export const SIZE_GROUP_LABELS: Record<SizeGroup, string> = {
  ratio: 'Aspect ratio — grow the picture to this shape',
  pixels: 'Exact size',
  scale: 'Grow by',
  custom: 'Custom',
};

export const SIZE_PRESETS: SizePreset[] = [
  { id: 'ratio-16-9', label: '16:9 — YouTube, TV, desktop', group: 'ratio', ratio: [16, 9] },
  { id: 'ratio-9-16', label: '9:16 — Reels, TikTok, Stories', group: 'ratio', ratio: [9, 16] },
  { id: 'ratio-1-1', label: '1:1 — Square', group: 'ratio', ratio: [1, 1] },
  { id: 'ratio-4-5', label: '4:5 — Instagram portrait', group: 'ratio', ratio: [4, 5] },
  { id: 'ratio-5-4', label: '5:4 — Large format', group: 'ratio', ratio: [5, 4] },
  { id: 'ratio-4-3', label: '4:3 — Classic', group: 'ratio', ratio: [4, 3] },
  { id: 'ratio-3-4', label: '3:4 — Portrait', group: 'ratio', ratio: [3, 4] },
  { id: 'ratio-3-2', label: '3:2 — Photo landscape', group: 'ratio', ratio: [3, 2] },
  { id: 'ratio-2-3', label: '2:3 — Photo portrait, poster', group: 'ratio', ratio: [2, 3] },
  { id: 'ratio-2-1', label: '2:1 — Panorama', group: 'ratio', ratio: [2, 1] },
  { id: 'ratio-21-9', label: '21:9 — Ultrawide', group: 'ratio', ratio: [21, 9] },
  { id: 'ratio-239-100', label: '2.39:1 — Anamorphic cinema', group: 'ratio', ratio: [239, 100] },
  { id: 'ratio-191-100', label: '1.91:1 — Link preview, LinkedIn, Facebook', group: 'ratio', ratio: [191, 100] },
  { id: 'ratio-1-2', label: '1:2 — Tall banner', group: 'ratio', ratio: [1, 2] },

  { id: 'px-1920x1080', label: '1920 × 1080 — Full HD', group: 'pixels', px: [1920, 1080] },
  { id: 'px-2560x1440', label: '2560 × 1440 — QHD, YouTube channel art', group: 'pixels', px: [2560, 1440] },
  { id: 'px-3840x2160', label: '3840 × 2160 — 4K UHD', group: 'pixels', px: [3840, 2160] },
  { id: 'px-1280x720', label: '1280 × 720 — HD, YouTube thumbnail', group: 'pixels', px: [1280, 720] },
  { id: 'px-1080x1920', label: '1080 × 1920 — Story, Reel, Short', group: 'pixels', px: [1080, 1920] },
  { id: 'px-2160x3840', label: '2160 × 3840 — 4K vertical', group: 'pixels', px: [2160, 3840] },
  { id: 'px-1080x1080', label: '1080 × 1080 — Instagram square', group: 'pixels', px: [1080, 1080] },
  { id: 'px-1080x1350', label: '1080 × 1350 — Instagram portrait', group: 'pixels', px: [1080, 1350] },
  { id: 'px-2048x2048', label: '2048 × 2048 — Square 2K', group: 'pixels', px: [2048, 2048] },
  { id: 'px-1500x500', label: '1500 × 500 — X / Twitter header', group: 'pixels', px: [1500, 500] },
  { id: 'px-1584x396', label: '1584 × 396 — LinkedIn banner', group: 'pixels', px: [1584, 396] },
  { id: 'px-1000x1500', label: '1000 × 1500 — Pinterest pin', group: 'pixels', px: [1000, 1500] },
  { id: 'px-2480x3508', label: '2480 × 3508 — A4 portrait, 300 dpi', group: 'pixels', px: [2480, 3508] },
  { id: 'px-3508x2480', label: '3508 × 2480 — A4 landscape, 300 dpi', group: 'pixels', px: [3508, 2480] },

  { id: 'scale-125', label: '125 % — a little room', group: 'scale', factor: 1.25 },
  { id: 'scale-150', label: '150 %', group: 'scale', factor: 1.5 },
  { id: 'scale-200', label: '200 % — double', group: 'scale', factor: 2 },
  { id: 'scale-300', label: '300 % — triple', group: 'scale', factor: 3 },

  { id: 'custom', label: 'Custom width × height', group: 'custom' },
];

export const DEFAULT_SIZE_ID = 'ratio-16-9';

/** Lookup by strict id equality; unknown/missing ids fall back to `DEFAULT_SIZE_ID`. Never throws. */
export function sizePreset(id: unknown): SizePreset {
  return SIZE_PRESETS.find((p) => p.id === id) ?? SIZE_PRESETS.find((p) => p.id === DEFAULT_SIZE_ID)!;
}

const clampInt = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(v)));
const finite = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

/** Keep both sides inside [MIN_SIDE, MAX_SIDE] without changing the shape more than rounding does. */
function boundSize(w: number, h: number): Size {
  const safeW = Number.isFinite(w) && w > 0 ? w : w === Infinity ? MAX_SIDE : MIN_SIDE;
  const safeH = Number.isFinite(h) && h > 0 ? h : h === Infinity ? MAX_SIDE : MIN_SIDE;
  let k = 1;
  if (Math.max(safeW, safeH) > MAX_SIDE) k = MAX_SIDE / Math.max(safeW, safeH);
  if (Math.min(safeW, safeH) * k < MIN_SIDE) k = MIN_SIDE / Math.min(safeW, safeH);
  return { w: clampInt(safeW * k, MIN_SIDE, MAX_SIDE), h: clampInt(safeH * k, MIN_SIDE, MAX_SIDE) };
}

/**
 * The output canvas for one source picture.
 * Ratio presets only ever ADD space (the original keeps its pixel size); exact sizes
 * and custom sizes are taken as given; scale presets multiply both sides.
 */
export function resolveCanvas(src: Size, sizeId: unknown, custom?: Partial<Size>): Size {
  const preset = sizePreset(sizeId);
  const sw = Math.max(1, finite(src?.w, 1));
  const sh = Math.max(1, finite(src?.h, 1));
  if (preset.group === 'ratio' && preset.ratio) {
    const r = preset.ratio[0] / preset.ratio[1];
    if (sw / sh < r) return boundSize(sh * r, sh);
    return boundSize(sw, sw / r);
  }
  if (preset.group === 'pixels' && preset.px) return boundSize(preset.px[0], preset.px[1]);
  if (preset.group === 'scale' && preset.factor) return boundSize(sw * preset.factor, sh * preset.factor);
  const w = finite(custom?.w, 1920);
  const h = finite(custom?.h, 1080);
  return { w: clampInt(w, MIN_SIDE, MAX_SIDE), h: clampInt(h, MIN_SIDE, MAX_SIDE) };
}

/** Base size factor: the original's own pixels, shrunk only when it would not fit. */
export function baseScale(canvas: Size, src: Size): number {
  const cw = finite(canvas?.w, 0);
  const ch = finite(canvas?.h, 0);
  const sw = Math.max(1, finite(src?.w, 1));
  const sh = Math.max(1, finite(src?.h, 1));
  if (cw <= 0 || ch <= 0) return 1;
  return Math.min(1, cw / sw, ch / sh);
}

/** Factor at which the original exactly fits the canvas (touches two sides). */
export function fitScale(canvas: Size, src: Size): number {
  const cw = finite(canvas?.w, 0);
  const ch = finite(canvas?.h, 0);
  const sw = Math.max(1, finite(src?.w, 1));
  const sh = Math.max(1, finite(src?.h, 1));
  if (cw <= 0 || ch <= 0) return 1;
  return Math.min(cw / sw, ch / sh);
}

/** Coerce any unknown into a valid Placement (`x`/`y` ∈ [0,1], `scale` ∈ [MIN_SCALE, MAX_SCALE]). */
export function normalizePlacement(raw: unknown): Placement {
  const p = (raw && typeof raw === 'object' ? raw : {}) as Partial<Placement>;
  return {
    x: Math.max(0, Math.min(1, finite(p.x, DEFAULT_PLACEMENT.x))),
    y: Math.max(0, Math.min(1, finite(p.y, DEFAULT_PLACEMENT.y))),
    scale: Math.max(MIN_SCALE, Math.min(MAX_SCALE, finite(p.scale, DEFAULT_PLACEMENT.scale))),
  };
}

/** Where the original lands on the canvas, in canvas pixels (may overhang the edges). */
export function placementRect(canvas: Size, src: Size, placement: Placement): Rect {
  const p = normalizePlacement(placement);
  const cw = Math.max(0, finite(canvas?.w, 0));
  const ch = Math.max(0, finite(canvas?.h, 0));
  const sw = Math.max(1, finite(src?.w, 1));
  const sh = Math.max(1, finite(src?.h, 1));
  const s = baseScale({ w: cw, h: ch }, { w: sw, h: sh }) * p.scale;
  const w = Math.max(1, Math.round(sw * s));
  const h = Math.max(1, Math.round(sh * s));
  return {
    x: Math.round(p.x * cw - w / 2),
    y: Math.round(p.y * ch - h / 2),
    w,
    h,
  };
}

/** Inverse of placementRect — used by the editor after a drag or resize. */
export function placementFromRect(canvas: Size, src: Size, rect: Rect): Placement {
  const cw = finite(canvas?.w, 0);
  const ch = finite(canvas?.h, 0);
  const sw = Math.max(1, finite(src?.w, 1));
  const base = baseScale(canvas, src);
  return normalizePlacement({
    x: cw > 0 ? (finite(rect?.x, 0) + finite(rect?.w, 0) / 2) / cw : DEFAULT_PLACEMENT.x,
    y: ch > 0 ? (finite(rect?.y, 0) + finite(rect?.h, 0) / 2) / ch : DEFAULT_PLACEMENT.y,
    scale: base > 0 ? finite(rect?.w, sw) / sw / base : DEFAULT_PLACEMENT.scale,
  });
}

/** Centered placement scaled so `src` touches two opposite sides of `canvas`. */
export function fitPlacement(canvas: Size, src: Size): Placement {
  return normalizePlacement({ x: 0.5, y: 0.5, scale: fitScale(canvas, src) / baseScale(canvas, src) });
}

/** The original at its own pixel size, centred. */
export function nativePlacement(canvas: Size, src: Size): Placement {
  return normalizePlacement({ x: 0.5, y: 0.5, scale: 1 / baseScale(canvas, src) });
}

/** Snap the centre to the middle lines and the edges to the canvas edges within `tol` canvas px. */
export function snapPlacement(canvas: Size, src: Size, placement: Placement, tol: number): Placement {
  const cw = finite(canvas?.w, 0);
  const ch = finite(canvas?.h, 0);
  if (!Number.isFinite(tol) || tol <= 0 || cw <= 0 || ch <= 0) {
    return normalizePlacement(placement);
  }
  const r = placementRect(canvas, src, placement);
  let cx = r.x + r.w / 2;
  let cy = r.y + r.h / 2;
  const xs = [cw / 2, r.w / 2, cw - r.w / 2];
  const ys = [ch / 2, r.h / 2, ch - r.h / 2];
  const near = (v: number, targets: number[]) => targets.find((t) => Math.abs(t - v) <= tol);
  const sx = near(cx, xs);
  const sy = near(cy, ys);
  if (sx !== undefined) cx = sx;
  if (sy !== undefined) cy = sy;
  return normalizePlacement({ x: cx / cw, y: cy / ch, scale: placement.scale });
}

export interface Coverage {
  /** Space added on each side, canvas px. Negative = the original is cropped on that side. */
  pads: { top: number; right: number; bottom: number; left: number };
  /** Share of the canvas the model must invent (0..1). */
  newArea: number;
  /** The original covers the whole canvas: nothing to generate. */
  covered: boolean;
}

/** Pads / uncovered fraction / full-cover flag for `rect` on `canvas` (degenerate canvas → covered). */
export function coverage(canvas: Size, rect: Rect): Coverage {
  const cw = finite(canvas?.w, 0);
  const ch = finite(canvas?.h, 0);
  const rx = finite(rect?.x, 0);
  const ry = finite(rect?.y, 0);
  const rw = finite(rect?.w, 0);
  const rh = finite(rect?.h, 0);
  const pads = {
    top: ry,
    left: rx,
    right: cw - (rx + rw),
    bottom: ch - (ry + rh),
  };
  if (cw <= 0 || ch <= 0) {
    return { pads, newArea: 0, covered: true };
  }
  const ix = Math.max(0, Math.min(cw, rx + rw) - Math.max(0, rx));
  const iy = Math.max(0, Math.min(ch, ry + rh) - Math.max(0, ry));
  const newArea = 1 - (ix * iy) / (cw * ch);
  return {
    pads,
    newArea: Math.max(0, Math.min(1, newArea)),
    covered: rx <= 0 && ry <= 0 && rx + rw >= cw && ry + rh >= ch,
  };
}

/** Part of the placed original that is inside the canvas (canvas px), or null if none. */
export function visiblePart(canvas: Size, rect: Rect): Rect | null {
  if (
    !canvas || !rect ||
    !Number.isFinite(canvas.w) || !Number.isFinite(canvas.h) || canvas.w <= 0 || canvas.h <= 0 ||
    !Number.isFinite(rect.x) || !Number.isFinite(rect.y) || !Number.isFinite(rect.w) || !Number.isFinite(rect.h)
  ) {
    return null;
  }
  const x0 = Math.max(0, rect.x);
  const y0 = Math.max(0, rect.y);
  const x1 = Math.min(canvas.w, rect.x + rect.w);
  const y1 = Math.min(canvas.h, rect.y + rect.h);
  if (x1 <= x0 || y1 <= y0) return null;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

// ── Model frame ─────────────────────────────────────────────────────────────
// Gemini image models only output a fixed set of shapes. The canvas is placed
// inside the closest supported shape (the extra strip is generated too and cut
// off afterwards), so nothing is ever stretched.

export const MODEL_RATIOS: [number, number][] = [
  [1, 1], [2, 3], [3, 2], [3, 4], [4, 3], [4, 5], [5, 4], [9, 16], [16, 9], [21, 9],
];

/**
 * R18 N8: Google's 14 documented ratios for Nano Banana 3 / 2.1 / 2 / Lite (adds 1:4 4:1 1:8 8:1). Nano Banana Pro
 * and Nano Banana (2.5) keep the 10 above. A call without a model keeps the 10 (old requests stay byte-identical).
 */
export const MODEL_RATIOS_14: [number, number][] = [...MODEL_RATIOS, [1, 4], [4, 1], [1, 8], [8, 1]];
const TEN_RATIO_MODELS = new Set(['gemini-3-pro-image', 'gemini-3-pro-image-preview', 'gemini-2.5-flash-image', 'gemini-2.5-flash-image-preview']);
export function modelRatiosFor(model?: string): [number, number][] {
  if (!model || TEN_RATIO_MODELS.has(model)) return MODEL_RATIOS;
  return MODEL_RATIOS_14;
}

export interface ModelFrame {
  ratio: string;
  frame: Size;
  /** Top-left of the canvas inside the frame. */
  offset: { x: number; y: number };
}

/** Closest MODEL_RATIOS enclosing frame for `canvas`, with centered offset. */
export function modelFrame(canvas: Size, model?: string): ModelFrame {
  const cw = typeof canvas?.w === 'number' && Number.isFinite(canvas.w) && canvas.w > 0 ? canvas.w : 1;
  const ch = typeof canvas?.h === 'number' && Number.isFinite(canvas.h) && canvas.h > 0 ? canvas.h : 1;
  let best: ModelFrame | null = null;
  let bestArea = Infinity;
  for (const [a, b] of modelRatiosFor(model)) {
    const r = a / b;
    const frame = cw / ch < r
      ? { w: Math.ceil(ch * r), h: ch }
      : { w: cw, h: Math.ceil(cw / r) };
    const area = frame.w * frame.h;
    if (!best || area < bestArea - 0.5) {
      bestArea = area;
      best = {
        ratio: `${a}:${b}`,
        frame,
        offset: { x: Math.floor((frame.w - cw) / 2), y: Math.floor((frame.h - ch) / 2) },
      };
    }
  }
  return best!;
}

export type ImageSizeTier = '1K' | '2K' | '4K';

/** Smallest model output tier that still covers the frame at full detail. */
export function autoImageSize(frame: Size): ImageSizeTier {
  const long = Math.max(finite(frame?.w, 0), finite(frame?.h, 0));
  if (long <= 1100) return '1K';
  if (long <= 2200) return '2K';
  return '4K';
}

// ── Naming ──────────────────────────────────────────────────────────────────

export const DEFAULT_NAME_TEMPLATE = '{name}_expanded_{w}x{h}';
/** Resize node default (W7 D3 / P-graph-4): `Portrait_resize_v3_1536x2048`. Requests without a template keep the legacy name. */
export const RESIZE_NAME_TEMPLATE = '{name}_{node}_v{v}_{w}x{h}';
export const NAME_TOKENS = ['name', 'node', 'v', 'w', 'h', 'ratio', 'q', 'preset', 'date', 'time', 'model', 'n'] as const;

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.trunc(a));
  let y = Math.abs(Math.trunc(b));
  if (!Number.isFinite(x) || !Number.isFinite(y)) return 1;
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1;
}

/** "16x9" for clean ratios, "2.39x1" otherwise (file-name safe: no colon). */
export function ratioLabel(size: Size): string {
  const w = size?.w;
  const h = size?.h;
  if (typeof w !== 'number' || typeof h !== 'number' || !Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
    return '1x1';
  }
  if (Number.isInteger(w) && Number.isInteger(h)) {
    const g = gcd(w, h);
    const a = w / g;
    const b = h / g;
    if (a <= 32 && b <= 32) return `${a}x${b}`;
  }
  const r = w / h;
  return r >= 1 ? `${r.toFixed(2)}x1` : `1x${(1 / r).toFixed(2)}`;
}

/** Strip characters that are illegal or risky in file names on macOS, Linux and Windows. */
export function sanitizeStem(stem: string): string {
  const raw = typeof stem === 'string' ? stem : '';
  const clean = raw
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/^\.+/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
  return clean || 'image';
}

export interface NameTokens {
  name: string;
  w: number;
  h: number;
  preset?: string;
  model?: string;
  n?: number;
  /** Node title, slugged ({node}). */
  node?: string;
  /** Version number of this node's output ({v}). */
  v?: number;
  /** Output quality / tier label ({q}), e.g. 2K or 92. */
  q?: string | number;
  now?: Date;
}

/** "Resize" → "resize", "Key Visual 2" → "key-visual-2". */
export function nodeSlug(title: unknown): string {
  const s = (typeof title === 'string' ? title : '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return s || 'node';
}

/** Expand `{name|node|v|w|h|ratio|q|preset|date|time|model|n}` from `template` (fallback DEFAULT); sanitize result. */
export function renderName(template: unknown, t: NameTokens): string {
  const tpl = typeof template === 'string' && template.trim() ? template.trim() : DEFAULT_NAME_TEMPLATE;
  const now = t.now ?? new Date();
  const pad = (v: number) => String(v).padStart(2, '0');
  const values: Record<string, string> = {
    name: t.name,
    w: String(t.w),
    h: String(t.h),
    ratio: ratioLabel({ w: t.w, h: t.h }),
    preset: (t.preset ?? '').replace(/^(ratio|px|scale)-/, ''),
    date: `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`,
    time: `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`,
    model: (t.model ?? '').replace(/^models\//, ''),
    n: String(t.n ?? 1),
    node: nodeSlug(t.node ?? 'resize'),
    v: String(t.v ?? 1),
    q: String(t.q ?? ''),
  };
  const out = tpl.replace(/\{(\w+)\}/g, (m, key: string) => (key in values ? values[key] : m));
  return sanitizeStem(out);
}

/** `stem.ext`, then `stem_2.ext`, `stem_3.ext`… — never an existing name. */
export function uniqueName(stem: string, ext: string, exists: (fileName: string) => boolean): string {
  const e = (typeof ext === 'string' ? ext : '')
    .replace(/^\.+/, '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '')
    .trim();
  const suffix = e ? `.${e}` : '';
  if (!exists(`${stem}${suffix}`)) return `${stem}${suffix}`;
  for (let i = 2; i < 10000; i += 1) {
    const candidate = `${stem}_${i}${suffix}`;
    if (!exists(candidate)) return candidate;
  }
  return `${stem}_${Date.now()}${suffix}`;
}

/**
 * Recognise files this node wrote earlier, so re-running a folder does not
 * expand the expanded copies. Built from the template's literal text around {name}.
 */
export function makeOutputMatcher(template: unknown, nodeTitle?: string): (stem: string) => boolean {
  // {node} is literal text for one node ('resize' unless told otherwise), so it counts as a marker.
  const tpl = (typeof template === 'string' && template.trim() ? template.trim() : DEFAULT_NAME_TEMPLATE)
    .replace(/\{node\}/g, nodeSlug(nodeTitle ?? 'resize'));
  const literal = tpl.replace(/\{\w+\}/g, '').replace(/[_\-\s.x]/g, '');
  if (!tpl.includes('{name}') || literal.length < 3) return () => false;
  const escaped = sanitizeStem(tpl)
    .split(/(\{\w+\})/)
    .map((part) => {
      if (part === '{name}') return '(.+)';
      if (/^\{(w|h|n|v)\}$/.test(part)) return '\\d+';
      if (/^\{\w+\}$/.test(part)) return '.*?';
      return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('');
  const re = new RegExp(`^${escaped}(_\\d+)?$`);
  return (stem: string) => re.test(stem);
}

export const OUTPUT_FORMATS = ['same', 'png', 'jpg', 'webp', 'tif'] as const;
export type OutputFormat = (typeof OUTPUT_FORMATS)[number];

/**
 * Extension to write. Explicit `png`/`jpg`/`webp` win; `'same'` or unknown `format`
 * preserves jpg/webp/tif from `sourceExt`, else defaults to `'png'`.
 */
export function outputExtension(format: unknown, sourceExt: string): 'png' | 'jpg' | 'webp' | 'tif' {
  const src = (typeof sourceExt === 'string' ? sourceExt : '').replace(/^\./, '').toLowerCase();
  if (format === 'png' || format === 'webp') return format;
  if (format === 'jpg') return 'jpg';
  if (format === 'tif') return 'tif';
  if (src === 'jpg' || src === 'jpeg') return 'jpg';
  if (src === 'webp') return 'webp';
  if (src === 'tif' || src === 'tiff') return 'tif';
  return 'png';
}
