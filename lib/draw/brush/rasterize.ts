/**
 * Brush rasteriser — stamps planner dabs onto a layer canvas (browser only; checked by selftest.ts).
 *
 * Model (Photoshop/Krita "wash"): dabs are painted at their own alpha (flow) into a per-stroke BUFFER; after each
 * stamp the touched rect of the layer is rebuilt as snapshot(before stroke) ⊕ buffer·opacity. Overlapping dabs inside
 * one stroke therefore never exceed `opacity`; a new stroke (new renderer) builds on top.
 * Porter-Duff: eraser = destination-out, alpha lock = source-atop, selection clip = destination-in on the buffer copy.
 * Grain: procedural tiling patterns (no assets) — texturized = anchored to the layer, moving = anchored to each dab.
 * Wet mix: picks up the colour under the dab (opts.sampleUnder or the layer itself) and carries it (persistence).
 *
 * Direct path: at opacity 1, normal/eraser, no texturized grain, no clip, dabs go straight onto the layer
 * (associative Porter-Duff ⇒ same pixels, no layer-sized buffer snapshot per stamp).
 *
 * One renderer per stroke: it snapshots the layer on the first stamp.
 */
import type { BrushParams, Dab, GrainId, Rect } from '../types';
import { mulberry32, parseColor } from './planner';

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;

export interface BrushRenderer { stamp(dabs: Dab[]): Rect | null }

export interface BrushRendererOpts {
  alphaLock: boolean;
  clip?: CanvasImageSource | null;
  sampleUnder?: (x: number, y: number, radius: number) => [number, number, number, number];
}

// ───────────── canvas helpers ─────────────

export function makeCanvas(w: number, h: number): AnyCanvas {
  const W = Math.max(1, Math.ceil(w)), H = Math.max(1, Math.ceil(h));
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(W, H);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  return c;
}
/** 2D context; `cpu` = willReadFrequently (software-backed). Internal canvases match the target's backing so
 *  drawImage never crosses GPU↔CPU per dab (measured: mixing them made a stroke 10-20× slower). */
const ctx2d = (c: AnyCanvas, cpu = false) => (c as HTMLCanvasElement).getContext('2d', { willReadFrequently: cpu }) as Ctx2D;
/** True when the target context is software-backed (created with willReadFrequently). */
export function isCpuBacked(g: Ctx2D): boolean {
  const attrs = (g as unknown as { getContextAttributes?: () => { willReadFrequently?: boolean } }).getContextAttributes?.();
  return !!attrs?.willReadFrequently;
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const smoothstep = (t: number) => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };
/** Alpha of a tip at normalised radius rn (0 centre, 1 edge) for a given hardness. */
export function falloff(rn: number, hardness: number): number {
  if (rn >= 1) return 0;
  const h = clamp(hardness, 0, 0.999);
  if (rn <= h) return 1;
  return 1 - smoothstep((rn - h) / (1 - h));
}

// ───────────── tip masks (cached) ─────────────

const MASK_CACHE = new Map<string, AnyCanvas>();
const MASK_MAX = 48;
function cachePut<V>(m: Map<string, V>, k: string, v: V, max: number) {
  if (m.size >= max) { const first = m.keys().next().value; if (first !== undefined) m.delete(first); }
  m.set(k, v);
}

/** Quantised mask diameter: exact up to 8 px, then ~10 % steps rounded UP (drawn scaled DOWN to the exact size,
 *  which keeps hard edges crisp). Fewer distinct masks = fewer mask builds when taper/pressure vary the size. */
export function quantizeSize(size: number): number {
  if (size <= 8) return Math.max(1, Math.round(size));
  return Math.ceil(Math.pow(1.1, Math.ceil(Math.log(size) / Math.log(1.1) - 1e-9)));
}

export type TipShape = BrushParams['tip']['shape'];
const FLAT_ASPECT = 0.28;

export function tipMask(shape: TipShape, size: number, hardness: number, antialias: boolean, cpu = false): AnyCanvas {
  const d = quantizeSize(size);
  const hq = Math.round(clamp(hardness, 0, 1) * 20) / 20;
  const key = `${shape}|${d}|${hq}|${antialias ? 1 : 0}|${cpu ? 1 : 0}`;
  const hit = MASK_CACHE.get(key);
  if (hit) return hit;
  const w = d, h = shape === 'flat' ? Math.max(1, Math.round(d * FLAT_ASPECT)) : d;
  const c = makeCanvas(w, h);
  const g = ctx2d(c, cpu);
  const r = d / 2;
  if (shape === 'round' && antialias) {
    // radial gradient falloff; a hard tip keeps a 1-px anti-aliased rim
    const hh = r > 1 ? Math.min(hq, 1 - 1 / r) : 0;
    const grad = g.createRadialGradient(r, r, 0, r, r, r);
    for (let i = 0; i <= 10; i++) {
      const rn = hh + ((1 - hh) * i) / 10;
      grad.addColorStop(clamp(rn, 0, 1), `rgba(255,255,255,${falloff(rn, hh).toFixed(4)})`);
    }
    if (hh > 0) grad.addColorStop(0, 'rgba(255,255,255,1)');
    g.fillStyle = grad;
    g.beginPath(); g.arc(r, r, r, 0, Math.PI * 2); g.fill();
  } else {
    const img = g.createImageData(w, h);
    const rnd = mulberry32(d * 7919 + 17);
    const rowsBristle: number[] = [];
    if (shape === 'texture') {
      const bw = Math.max(1, Math.round(d / 22));
      let v = 0;
      for (let y = 0; y < h; y++) { if (y % bw === 0) v = 0.25 + 0.75 * rnd(); rowsBristle.push(v); }
    }
    const rx = w / 2, ry = h / 2;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dx = (x + 0.5 - rx) / rx, dy = (y + 0.5 - ry) / ry;
      let rn: number;
      if (shape === 'square' || shape === 'flat') rn = Math.max(Math.abs(dx), Math.abs(dy));
      else rn = Math.hypot(dx, dy);
      let a: number;
      if (!antialias) a = rn <= 1 ? 1 : 0;
      else {
        // 1-px anti-aliased rim for hard tips, falloff otherwise
        const px = Math.max(1 / Math.min(rx, ry), 1e-3);
        a = Math.min(falloff(rn, hq), clamp((1 - rn) / px, 0, 1));
      }
      if (shape === 'texture') a *= rowsBristle[y] * (0.7 + 0.3 * rnd());
      const i = (y * w + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = Math.round(clamp(a, 0, 1) * 255);
    }
    g.putImageData(img, 0, 0);
  }
  cachePut(MASK_CACHE, key, c, MASK_MAX);
  return c;
}

// ───────────── grain (procedural, tileable) ─────────────

const GRAIN_N = 256;
const GRAIN_VALUES = new Map<GrainId, Float32Array>();
const GRAIN_CANVAS = new Map<string, AnyCanvas>();

function valueNoise(rnd: () => number, periodX: number, periodY: number): Float32Array {
  const gx = GRAIN_N / periodX, gy = GRAIN_N / periodY;
  const lattice = Array.from({ length: gx * gy }, () => rnd());
  const out = new Float32Array(GRAIN_N * GRAIN_N);
  for (let y = 0; y < GRAIN_N; y++) for (let x = 0; x < GRAIN_N; x++) {
    const fx = x / periodX, fy = y / periodY;
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = smoothstep(fx - x0), ty = smoothstep(fy - y0);
    const L = (i: number, j: number) => lattice[((j % gy) + gy) % gy * gx + (((i % gx) + gx) % gx)];
    const a = L(x0, y0) + (L(x0 + 1, y0) - L(x0, y0)) * tx;
    const b = L(x0, y0 + 1) + (L(x0 + 1, y0 + 1) - L(x0, y0 + 1)) * tx;
    out[y * GRAIN_N + x] = a + (b - a) * ty;
  }
  return out;
}

/** Grain values in [0,1] (1 = paint passes), 256×256, tileable, deterministic. */
export function grainValues(id: GrainId): Float32Array {
  const hit = GRAIN_VALUES.get(id);
  if (hit) return hit;
  const N = GRAIN_N;
  const v = new Float32Array(N * N).fill(1);
  const rnd = mulberry32(0x9e3779b9 ^ id.length * 131);
  if (id === 'noise') for (let i = 0; i < v.length; i++) v[i] = rnd();
  else if (id === 'paper') {
    const o = [valueNoise(rnd, 32, 32), valueNoise(rnd, 16, 16), valueNoise(rnd, 8, 8), valueNoise(rnd, 4, 4)];
    for (let i = 0; i < v.length; i++) {
      const n = o[0][i] * 0.4 + o[1][i] * 0.3 + o[2][i] * 0.2 + o[3][i] * 0.1;
      v[i] = clamp((n - 0.3) / 0.4, 0, 1);
    }
  } else if (id === 'canvas') {
    const n = valueNoise(rnd, 4, 4);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const cell = ((x >> 3) + (y >> 3)) & 1;
      const w = cell ? Math.abs(Math.sin((Math.PI * (x + 0.5)) / 8)) : Math.abs(Math.sin((Math.PI * (y + 0.5)) / 8));
      v[y * N + x] = clamp(0.25 + 0.75 * w * (0.75 + 0.25 * n[y * N + x]), 0, 1);
    }
  } else if (id === 'charcoal') {
    const streak = valueNoise(rnd, 64, 4), fine = valueNoise(rnd, 4, 2);
    for (let i = 0; i < v.length; i++) v[i] = clamp((streak[i] * 0.6 + fine[i] * 0.4 - 0.35) / 0.35, 0, 1);
  } else if (id === 'halftone') {
    // 45° screen, dot pitch 8·√2 px, dot radius 3.6 px
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = Math.round((x + 0.5 + y + 0.5) / 16), w = Math.round((x + 0.5 - (y + 0.5)) / 16);
      const cx = 8 * (u + w), cy = 8 * (u - w);
      const dist = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      v[y * N + x] = clamp(3.6 - dist + 0.5, 0, 1);
    }
  } else if (id === 'hatch') {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const d = (x + y) % 8;
      const dd = Math.min(Math.abs(d + 0.5 - 1.25), Math.abs(d + 0.5 - 1.25 - 8));
      v[y * N + x] = clamp(1.25 - dd + 0.5, 0, 1);
    }
  }
  GRAIN_VALUES.set(id, v);
  return v;
}

export function grainCanvas(id: GrainId, depth: number, cpu = false): AnyCanvas | null {
  if (id === 'none' || depth <= 0) return null;
  const dq = Math.round(clamp(depth, 0, 1) * 20) / 20;
  const key = `${id}|${dq}|${cpu ? 1 : 0}`;
  const hit = GRAIN_CANVAS.get(key);
  if (hit) return hit;
  const vals = grainValues(id);
  const c = makeCanvas(GRAIN_N, GRAIN_N);
  const g = ctx2d(c, cpu);
  const img = g.createImageData(GRAIN_N, GRAIN_N);
  for (let i = 0; i < vals.length; i++) {
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = 255;
    img.data[i * 4 + 3] = Math.round(255 * (1 - dq * (1 - vals[i])));
  }
  g.putImageData(img, 0, 0);
  cachePut(GRAIN_CANVAS, key, c, 32);
  return c;
}

function grainPattern(g: Ctx2D, id: GrainId, depth: number, scale: number, ox: number, oy: number, cpu = false): CanvasPattern | null {
  const src = grainCanvas(id, depth, cpu);
  if (!src) return null;
  const pat = g.createPattern(src as CanvasImageSource, 'repeat');
  if (!pat) return null;
  if (typeof DOMMatrix !== 'undefined' && pat.setTransform) pat.setTransform(new DOMMatrix().translateSelf(ox, oy).scaleSelf(clamp(scale, 0.1, 4)));
  return pat;
}

// ───────────── renderer ─────────────

const BLEND_OP: Record<BrushParams['blend'], GlobalCompositeOperation> = {
  normal: 'source-over', multiply: 'multiply', screen: 'screen', overlay: 'overlay', darken: 'darken', lighten: 'lighten',
  'color-dodge': 'color-dodge', 'color-burn': 'color-burn', 'hard-light': 'hard-light', 'soft-light': 'soft-light',
  difference: 'difference', exclusion: 'exclusion', hue: 'hue', saturation: 'saturation', color: 'color', luminosity: 'luminosity',
};

type RGBA = [number, number, number, number];

export function quantizeColor(c: string, step = 6): string {
  const p = parseColor(c);
  if (!p) return c;
  const q = (v: number) => Math.min(255, Math.round(v / step) * step);
  return `rgb(${q(p[0])},${q(p[1])},${q(p[2])})`;
}

export function createBrushRenderer(target: Ctx2D, params: BrushParams, opts: BrushRendererOpts): BrushRenderer {
  const P = params;
  const W = target.canvas.width, H = target.canvas.height;
  const cpu = isCpuBacked(target);
  let snapshot: AnyCanvas | null = null;
  let buffer: AnyCanvas | null = null;
  let bctx: Ctx2D | null = null;
  const tinted = new WeakMap<AnyCanvas, Map<string, AnyCanvas>>(); // per stroke: grain mode is per brush
  let misses = 0;
  let scratchTip: AnyCanvas | null = null;
  let work: AnyCanvas | null = null;      // per-rect src copy
  let work2: AnyCanvas | null = null;     // alpha-lock blend
  let carry: RGBA | null = null;
  let under: AnyCanvas | null = null;
  let underCtx: Ctx2D | null = null;
  const brushRGBA: RGBA = parseColor('#000') as RGBA;
  const hardness = clamp(P.hardness * (1 - 0.7 * clamp(P.wet.dilution, 0, 1)), 0, 1);
  const pixel = P.pixelPerfect;
  const aa = P.antialias && !pixel;
  const wetMix = clamp(P.wet.mix, 0, 1);
  const persistence = clamp(P.wet.persistence, 0, 1);
  const movingGrain = P.grain.id !== 'none' && P.grain.depth > 0 && P.grain.mode === 'moving';
  const texGrain = P.grain.id !== 'none' && P.grain.depth > 0 && P.grain.mode === 'texturized';
  const varyColor = wetMix > 0 || P.jitter.hue > 0 || P.jitter.saturation > 0 || P.jitter.brightness > 0;
  /** Direct path: at opacity 1 with normal/eraser compositing, no texturized grain and no clip, stamping each dab
   *  straight onto the layer equals buffer-then-composite (source-over and destination-out are associative), and
   *  avoids re-snapshotting a layer-sized buffer on every stamp. */
  const direct = P.opacity >= 0.999 && !texGrain && !opts.clip && (P.blend === 'normal' || P.eraser);
  const directOp: GlobalCompositeOperation = P.eraser ? 'destination-out' : opts.alphaLock ? 'source-atop' : 'source-over';

  function ensure(c: AnyCanvas | null, w: number, h: number): AnyCanvas {
    if (c && c.width >= w && c.height >= h) return c;
    return makeCanvas(Math.max(w, c?.width ?? 0), Math.max(h, c?.height ?? 0));
  }

  function begin() {
    if (direct) bctx = target;
    else {
      snapshot = makeCanvas(W, H);
      ctx2d(snapshot, cpu).drawImage(target.canvas as CanvasImageSource, 0, 0);
      buffer = makeCanvas(W, H);
      bctx = ctx2d(buffer, cpu);
    }
    // wet mix without a caller sampler: copy the layer ONCE into a software canvas and read it in 64-px tiles.
    // Never getImageData on the GPU snapshot/target: Chrome then demotes that canvas to software and every
    // composite becomes a CPU→GPU upload (measured 100× slower on a 1024² layer).
    if (wetMix > 0 && !opts.sampleUnder) {
      under = makeCanvas(W, H);
      underCtx = ctx2d(under, true);
      underCtx.drawImage(target.canvas as CanvasImageSource, 0, 0);
    }
  }

  const TILE = 64;
  const tiles = new Map<number, ImageData>();
  function tileAt(tx: number, ty: number): ImageData {
    const key = ty * 65536 + tx;
    let t = tiles.get(key);
    if (!t) {
      const x0 = tx * TILE, y0 = ty * TILE;
      t = (underCtx ?? target).getImageData(x0, y0, Math.min(TILE, W - x0), Math.min(TILE, H - y0));
      tiles.set(key, t);
    }
    return t;
  }

  function sample(x: number, y: number, r: number): RGBA {
    if (opts.sampleUnder) return opts.sampleUnder(x, y, r);
    const rr = Math.max(1, Math.min(4, Math.round(r * 0.5)));
    const x0 = clamp(Math.round(x) - rr, 0, W - 1), y0 = clamp(Math.round(y) - rr, 0, H - 1);
    const x1 = clamp(Math.round(x) + rr, 0, W - 1), y1 = clamp(Math.round(y) + rr, 0, H - 1);
    let R = 0, G = 0, B = 0, A = 0, n = 0;
    for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
      const t = tileAt(Math.floor(xx / TILE), Math.floor(yy / TILE));
      const i = ((yy % TILE) * t.width + (xx % TILE)) * 4;
      const a = t.data[i + 3] / 255;
      R += t.data[i] * a; G += t.data[i + 1] * a; B += t.data[i + 2] * a; A += a; n++;
    }
    return A > 0 && n > 0 ? [R / A, G / A, B / A, A / n] : [0, 0, 0, 0];
  }

  /** Colour + alpha multiplier after wet mix. */
  function wetColor(d: Dab): { color: string; alphaMul: number } {
    if (wetMix <= 0) return { color: d.color, alphaMul: 1 };
    const s0 = sample(d.x, d.y, d.size / 2);
    // the layer under the dab NOW also holds this stroke's previous dabs (painted with `carry`): model it instead of
    // reading the GPU canvas back — overlap k ≈ dab alpha × (1 − spacing). This is what makes a smear travel.
    const k = carry ? clamp(d.opacity, 0, 1) * clamp(1 - P.spacing, 0, 1) : 0;
    const s: RGBA = carry ? [0, 1, 2, 3].map((i) => s0[i] * (1 - k) + carry![i] * k) as RGBA : s0;
    carry = carry ? [
      carry[0] * persistence + s[0] * (1 - persistence), carry[1] * persistence + s[1] * (1 - persistence),
      carry[2] * persistence + s[2] * (1 - persistence), carry[3] * persistence + s[3] * (1 - persistence),
    ] : s;
    const base = parseColor(d.color) ?? brushRGBA;
    // mix in premultiplied space so a transparent pickup does not darken the brush colour
    const ca = carry[3], ba = 1;
    const wa = (1 - wetMix) * ba + wetMix * ca;
    if (wa <= 1e-4) return { color: d.color, alphaMul: 0 };
    const mixc = [0, 1, 2].map((i) => ((1 - wetMix) * base[i] * ba + wetMix * carry![i] * ca) / wa);
    return { color: `rgb(${mixc.map((v) => Math.round(clamp(v, 0, 255))).join(',')})`, alphaMul: wa };
  }

  function drawDab(d: Dab): Rect | null {
    if (!(d.size > 0) || !(d.opacity > 0)) return null;
    const { color: rawColor, alphaMul } = wetColor(d);
    // per-dab colours (wet mix, colour jitter) are quantised to 6/255 steps so tinted tips get reused
    const color = varyColor ? quantizeColor(rawColor) : rawColor;
    const alpha = clamp(d.opacity * alphaMul, 0, 1);
    if (alpha <= 0) return null;
    const g = bctx!;
    if (pixel) {
      const n = Math.max(1, Math.round(d.size));
      const x0 = Math.floor(d.x - n / 2 + 1e-6), y0 = Math.floor(d.y - n / 2 + 1e-6);
      g.save();
      if (direct) { g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = directOp; }
      g.globalAlpha = alpha; g.fillStyle = color; g.fillRect(x0, y0, n, n);
      g.restore();
      return { x: x0, y: y0, w: n, h: n };
    }
    const mask = tipMask(P.tip.shape, d.size, hardness, aa, cpu);
    const mw = mask.width, mh = mask.height;
    // tinted (and moving-grained) tip, cached per mask+colour: one drawImage per dab in the common case
    let perMask = tinted.get(mask);
    if (!perMask) { perMask = new Map(); tinted.set(mask, perMask); }
    let tip = perMask.get(color);
    if (!tip) {
      // colours that change every dab (wet mix, colour jitter) reuse one scratch canvas instead of caching
      const reuse = ++misses > 32;
      if (reuse) { scratchTip = ensure(scratchTip, mw, mh); tip = scratchTip; } else tip = makeCanvas(mw, mh);
      const s = ctx2d(tip, cpu);
      s.save();
      s.globalCompositeOperation = 'copy';
      s.drawImage(mask as CanvasImageSource, 0, 0);
      s.globalCompositeOperation = 'source-in';
      s.fillStyle = color;
      s.fillRect(0, 0, mw, mh);
      if (movingGrain) {
        const pat = grainPattern(s, P.grain.id, P.grain.depth, P.grain.scale * Math.max(0.25, mw / 64), 0, 0, cpu);
        if (pat) { s.globalCompositeOperation = 'destination-in'; s.fillStyle = pat; s.fillRect(0, 0, mw, mh); }
      }
      s.restore();
      if (!reuse) cachePut(perMask, color, tip, 32);
    }
    const scratch = tip;
    const w = d.size, h = d.size * (mh / mw);
    g.save();
    if (direct) { g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = directOp; }
    g.globalAlpha = alpha;
    g.imageSmoothingEnabled = aa;
    const cx = aa ? d.x : Math.round(d.x), cy = aa ? d.y : Math.round(d.y);
    g.translate(cx, cy);
    g.rotate((d.angle * Math.PI) / 180);
    g.scale(1, clamp(d.roundness, 0.05, 1));
    g.drawImage(scratch as CanvasImageSource, 0, 0, mw, mh, -w / 2, -h / 2, w, h);
    g.restore();
    const ext = d.size / 2 + 2;
    return { x: Math.floor(cx - ext), y: Math.floor(cy - ext), w: Math.ceil(ext * 2) + 1, h: Math.ceil(ext * 2) + 1 };
  }

  function composite(R: Rect) {
    let src: AnyCanvas = buffer!;
    let sx = R.x, sy = R.y;
    if (texGrain || opts.clip) {
      work = ensure(work, R.w, R.h);
      const g = ctx2d(work, cpu);
      g.save();
      g.globalCompositeOperation = 'copy';
      g.globalAlpha = 1;
      g.drawImage(buffer as CanvasImageSource, R.x, R.y, R.w, R.h, 0, 0, R.w, R.h);
      g.globalCompositeOperation = 'destination-in';
      if (texGrain) {
        const pat = grainPattern(g, P.grain.id, P.grain.depth, P.grain.scale, -R.x, -R.y, cpu);
        if (pat) { g.fillStyle = pat; g.fillRect(0, 0, R.w, R.h); }
      }
      if (opts.clip) g.drawImage(opts.clip, R.x, R.y, R.w, R.h, 0, 0, R.w, R.h);
      g.restore();
      src = work; sx = 0; sy = 0;
    }
    const t = target;
    t.save();
    t.setTransform(1, 0, 0, 1, 0, 0);
    t.globalAlpha = 1;
    t.globalCompositeOperation = 'source-over';
    t.clearRect(R.x, R.y, R.w, R.h);
    t.drawImage(snapshot as CanvasImageSource, R.x, R.y, R.w, R.h, R.x, R.y, R.w, R.h);
    t.imageSmoothingEnabled = false;
    const op = BLEND_OP[P.blend] ?? 'source-over';
    if (P.eraser) {
      t.globalCompositeOperation = 'destination-out';
      t.globalAlpha = clamp(P.opacity, 0, 1);
      t.drawImage(src as CanvasImageSource, sx, sy, R.w, R.h, R.x, R.y, R.w, R.h);
    } else if (opts.alphaLock && op !== 'source-over') {
      work2 = ensure(work2, R.w, R.h);
      const g2 = ctx2d(work2, cpu);
      g2.save();
      g2.globalCompositeOperation = 'copy';
      g2.globalAlpha = 1;
      g2.drawImage(snapshot as CanvasImageSource, R.x, R.y, R.w, R.h, 0, 0, R.w, R.h);
      g2.globalCompositeOperation = op;
      g2.globalAlpha = clamp(P.opacity, 0, 1);
      g2.drawImage(src as CanvasImageSource, sx, sy, R.w, R.h, 0, 0, R.w, R.h);
      g2.restore();
      t.globalCompositeOperation = 'source-atop';
      t.drawImage(work2 as CanvasImageSource, 0, 0, R.w, R.h, R.x, R.y, R.w, R.h);
    } else {
      t.globalCompositeOperation = opts.alphaLock ? 'source-atop' : op;
      t.globalAlpha = clamp(P.opacity, 0, 1);
      t.drawImage(src as CanvasImageSource, sx, sy, R.w, R.h, R.x, R.y, R.w, R.h);
    }
    t.restore();
  }

  return {
    stamp(dabs: Dab[]): Rect | null {
      if (!dabs.length) return null;
      if (!snapshot) begin();
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const d of dabs) {
        const r = drawDab(d);
        if (!r) continue;
        x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h);
      }
      if (!Number.isFinite(x0)) return null;
      x0 = clamp(x0, 0, W); y0 = clamp(y0, 0, H); x1 = clamp(x1, 0, W); y1 = clamp(y1, 0, H);
      if (x1 <= x0 || y1 <= y0) return null;
      const R: Rect = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
      if (!direct) composite(R);
      return R;
    },
  };
}
