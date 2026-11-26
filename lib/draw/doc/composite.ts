// ─────────────────────────────────────────────────────────────────────────────
// Compositing (lane `layerwright`): blend modes, opacity, groups (isolated or
// pass-through), clipping masks, text via an injected TextRenderer, region +
// scale rendering for the viewport, and the raster ops built on it (flatten,
// merge down, rasterise, thumbnails).
//
// Semantics (Photoshop):
// • BlendMode names are canvas globalCompositeOperation names; 'normal' → 'source-over'.
// • A group renders into an isolated buffer and is composited with its own blend/opacity,
//   unless passThrough: its children then blend straight into the backdrop, and the group's
//   opacity fades the result toward the backdrop.
// • Clipping: a run of clipToBelow layers sits on the nearest non-clipped layer below in the same
//   parent (the base). Clipped layers are masked by the base's alpha and blend within the clipping
//   group ("Blend Clipped Layers as Group", the Photoshop default); the base's blend/opacity then
//   apply to the whole group. A hidden base hides its clipped layers. A clipped layer with no base
//   (bottom of its parent) renders unclipped.
// • Hidden layers and layers under a hidden group are skipped.
// ─────────────────────────────────────────────────────────────────────────────

import type { BlendMode, DrawDoc, GroupLayer, Layer, RasterLayer, Rect, SurfaceStore, TextLayer } from '../types';
import { childrenOf, getLayer, removeLayers, replaceLayer, siblingBelow, subtreeIds } from './doc';
import { createCanvas, ctx2d, type Ctx2D, type Surface } from './surfaces';

export type TextRenderer = (ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, layer: TextLayer) => void;

export function compositeOp(blend: BlendMode): GlobalCompositeOperation {
  return blend === 'normal' ? 'source-over' : (blend as GlobalCompositeOperation);
}

// ───────────────────────────── render environment ─────────────────────────────

interface Env {
  doc: DrawDoc;
  surfaces: SurfaceStore;
  text: TextRenderer;
  scale: number;
  region: Rect;
  W: number;
  H: number;
  /** null = everything; else the ids allowed to render (subtrees of `only` + their ancestors). */
  allowed: Set<string> | null;
  excluded: Set<string>;
  /** Render even when hidden (thumbnails). */
  forced: Set<string>;
  pool: Surface[];
}

function makeEnv(doc: DrawDoc, surfaces: SurfaceStore, text: TextRenderer, o: { scale?: number; region?: Rect; only?: string[]; exclude?: string[]; forced?: string[] }): Env {
  const region = o.region ?? { x: 0, y: 0, w: doc.width, h: doc.height };
  const scale = o.scale && o.scale > 0 ? o.scale : 1;
  let allowed: Set<string> | null = null;
  if (o.only) {
    allowed = new Set();
    const byId = new Map(doc.layers.map((l) => [l.id, l] as const));
    for (const id of o.only) {
      for (const s of subtreeIds(doc, id)) allowed.add(s);
      let p = byId.get(id)?.parentId ?? null;
      while (p !== null && !allowed.has(p)) { allowed.add(p); p = byId.get(p)?.parentId ?? null; }
    }
  }
  const excluded = new Set<string>();
  for (const id of o.exclude ?? []) for (const s of subtreeIds(doc, id)) excluded.add(s);
  return {
    doc, surfaces, text, scale, region,
    W: Math.max(1, Math.ceil(region.w * scale)), H: Math.max(1, Math.ceil(region.h * scale)),
    allowed, excluded, forced: new Set(o.forced ?? []), pool: [],
  };
}

/** A cleared output-sized buffer whose context maps document px → buffer px. */
function acquire(env: Env): { canvas: Surface; ctx: Ctx2D } {
  const canvas = env.pool.pop() ?? createCanvas(env.W, env.H);
  const ctx = ctx2d(canvas);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, env.W, env.H);
  ctx.setTransform(env.scale, 0, 0, env.scale, -env.region.x * env.scale, -env.region.y * env.scale);
  ctx.imageSmoothingEnabled = true;
  if (env.scale < 1) ctx.imageSmoothingQuality = 'high';
  return { canvas, ctx };
}
function release(env: Env, canvas: Surface) {
  if (env.pool.length < 8) env.pool.push(canvas);
}

/** Draw buffer `src` (same size) onto `dst` in device pixels. */
function blit(dst: Ctx2D, src: Surface, op: GlobalCompositeOperation, alpha: number) {
  dst.save();
  dst.setTransform(1, 0, 0, 1, 0, 0);
  dst.globalCompositeOperation = op;
  dst.globalAlpha = alpha;
  dst.drawImage(src as CanvasImageSource, 0, 0);
  dst.restore();
}

function shown(env: Env, l: Layer): boolean {
  if (env.excluded.has(l.id)) return false;
  if (env.allowed && !env.allowed.has(l.id)) return false;
  return l.visible || env.forced.has(l.id);
}

function intersects(a: Rect, b: Rect) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** Draw a raster layer's surface, reading only the part that lands in the rendered region. */
function drawRaster(env: Env, ctx: Ctx2D, s: Surface, l: RasterLayer) {
  if (s.width !== l.width || s.height !== l.height) { ctx.drawImage(s as CanvasImageSource, l.x, l.y, l.width, l.height); return; }
  const m = env.scale < 1 ? Math.ceil(2 / env.scale) : 2; // margin for the smoothing kernel
  const x0 = Math.max(l.x, Math.floor(env.region.x) - m), y0 = Math.max(l.y, Math.floor(env.region.y) - m);
  const x1 = Math.min(l.x + l.width, Math.ceil(env.region.x + env.region.w) + m), y1 = Math.min(l.y + l.height, Math.ceil(env.region.y + env.region.h) + m);
  if (x1 <= x0 || y1 <= y0) return;
  ctx.drawImage(s as CanvasImageSource, x0 - l.x, y0 - l.y, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
}

/** The layer's own pixels (no opacity/blend) in an output buffer. Groups render isolated. */
function content(env: Env, l: Layer): Surface {
  const { canvas, ctx } = acquire(env);
  if (l.kind === 'raster') {
    const s = env.surfaces.get(l.id);
    if (s && intersects({ x: l.x, y: l.y, w: l.width, h: l.height }, env.region)) drawRaster(env, ctx, s, l);
  } else if (l.kind === 'text') {
    ctx.save();
    try { env.text(ctx, l); } catch (e) { if (typeof console !== 'undefined') console.warn('[draw] text renderer failed', e); }
    ctx.restore();
  } else {
    renderList(env, ctx, childrenOf(env.doc, l.id));
  }
  return canvas;
}

/** Composite one layer (any kind) onto `target` with its blend/opacity × mult. */
function drawLayer(env: Env, target: Ctx2D, l: Layer, mult: number) {
  const alpha = Math.max(0, Math.min(1, l.opacity)) * mult;
  if (alpha <= 0) return;
  if (l.kind === 'raster') {
    const s = env.surfaces.get(l.id);
    if (!s || !intersects({ x: l.x, y: l.y, w: l.width, h: l.height }, env.region)) return;
    target.save();
    target.globalAlpha = alpha;
    target.globalCompositeOperation = compositeOp(l.blend);
    drawRaster(env, target, s, l);
    target.restore();
    return;
  }
  if (l.kind === 'group' && (l as GroupLayer).passThrough) {
    const kids = childrenOf(env.doc, l.id);
    if (l.opacity >= 1) { renderList(env, target, kids, mult); return; }
    // Pass-through at <100%: result = lerp(backdrop, backdrop+children, opacity).
    const backdrop = acquire(env);
    blit(backdrop.ctx, target.canvas as Surface, 'copy', 1);
    renderList(env, target, kids, mult);
    const after = acquire(env);
    blit(after.ctx, target.canvas as Surface, 'copy', 1);
    blit(target, backdrop.canvas, 'copy', 1);
    blit(target, after.canvas, 'source-over', Math.max(0, Math.min(1, l.opacity)));
    release(env, backdrop.canvas);
    release(env, after.canvas);
    return;
  }
  const buf = content(env, l);
  blit(target, buf, compositeOp(l.blend), alpha);
  release(env, buf);
}

/** Render siblings (bottom → top) onto `target`, resolving clipping runs. */
function renderList(env: Env, target: Ctx2D, list: Layer[], mult = 1) {
  let i = 0;
  while (i < list.length) {
    const base = list[i];
    let j = i + 1;
    while (j < list.length && list[j].clipToBelow) j++;
    const run = list.slice(i + 1, j).filter((c) => shown(env, c));
    i = j;
    const baseShown = shown(env, base);
    if (!baseShown) {
      // Hidden base hides its clipped run; a base merely filtered out by `only` lets them render plainly.
      if (base.visible || env.forced.has(base.id)) for (const c of run) drawLayer(env, target, c, mult);
      continue;
    }
    if (!run.length) { drawLayer(env, target, base, mult); continue; }
    const baseBuf = content(env, base);
    const group = acquire(env);
    blit(group.ctx, baseBuf, 'source-over', 1);
    for (const c of run) {
      const a = Math.max(0, Math.min(1, c.opacity));
      if (a <= 0) continue;
      const cb = content(env, c);
      const cctx = ctx2d(cb);
      blit(cctx, baseBuf, 'destination-in', 1);
      blit(group.ctx, cb, compositeOp(c.blend), a);
      release(env, cb);
    }
    release(env, baseBuf);
    const baseAlpha = Math.max(0, Math.min(1, base.opacity)) * mult;
    if (base.kind === 'group' && base.passThrough) blit(target, group.canvas, 'source-over', baseAlpha);
    else blit(target, group.canvas, compositeOp(base.blend), baseAlpha);
    release(env, group.canvas);
  }
}

function renderInto(env: Env, root: { canvas: Surface; ctx: Ctx2D }, background: boolean) {
  if (background && env.doc.background) {
    root.ctx.save();
    root.ctx.fillStyle = env.doc.background;
    root.ctx.fillRect(0, 0, env.doc.width, env.doc.height);
    root.ctx.restore();
  }
  renderList(env, root.ctx, childrenOf(env.doc, null));
}

/**
 * Render the document into `ctx`. The output covers (0,0)–(region.w·scale, region.h·scale) in ctx's
 * CURRENT transform (the area is cleared first); document point (region.x, region.y) maps to (0,0).
 */
export function renderDoc(doc: DrawDoc, surfaces: SurfaceStore, ctx: CanvasRenderingContext2D, o: {
  text: TextRenderer; scale?: number; region?: Rect; only?: string[]; exclude?: string[]; background?: boolean;
}): void {
  const env = makeEnv(doc, surfaces, o.text, o);
  const root = acquire(env);
  renderInto(env, root, o.background !== false);
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, env.W, env.H);
  ctx.drawImage(root.canvas as CanvasImageSource, 0, 0);
  ctx.restore();
}

/** Render to a fresh canvas (offscreen when possible). Exported for the ai lane / studio. */
export function renderToCanvas(doc: DrawDoc, surfaces: SurfaceStore, o: {
  text: TextRenderer; scale?: number; region?: Rect; only?: string[]; exclude?: string[]; background?: boolean;
}): Surface {
  const env = makeEnv(doc, surfaces, o.text, o);
  const root = acquire(env);
  renderInto(env, root, o.background !== false);
  return root.canvas;
}

export async function canvasToDataUrl(c: Surface, type = 'image/png'): Promise<string> {
  if (typeof (c as HTMLCanvasElement).toDataURL === 'function') return (c as HTMLCanvasElement).toDataURL(type);
  const blob = await (c as OffscreenCanvas).convertToBlob({ type });
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/** PNG data URL of the composite (region at scale 1; background included). */
export async function flattenToPng(doc: DrawDoc, surfaces: SurfaceStore, o: { text: TextRenderer; region?: Rect; only?: string[] }): Promise<string> {
  return canvasToDataUrl(renderToCanvas(doc, surfaces, { text: o.text, region: o.region, only: o.only }));
}

// ───────────────────────────── raster ops ─────────────────────────────

/** Alpha bounding box of a canvas (null when fully transparent). */
export function alphaBBox(c: Surface): Rect | null {
  const { width: w, height: h } = c;
  const data = ctx2d(c).getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    for (let x = 0; x < w; x++) {
      if (data[row + x * 4 + 3] !== 0) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        y1 = y;
      }
    }
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** Put `src` (cropped by `crop`, in src px) into the surface `id`, resized to the crop. */
export function storeInto(surfaces: SurfaceStore, id: string, src: Surface, crop: Rect) {
  const dst = surfaces.ensure(id, crop.w, crop.h);
  const ctx = ctx2d(dst);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, dst.width, dst.height);
  ctx.drawImage(src as CanvasImageSource, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h);
}

function asRaster(l: Layer, rect: Rect): RasterLayer {
  const { id, name, parentId, visible, locked, alphaLocked, opacity, clipToBelow, color, origin, createdAt, updatedAt } = l;
  const blend = l.kind === 'group' && l.passThrough ? 'normal' : l.blend;
  return {
    id, name, parentId, visible, locked, alphaLocked, opacity, blend, clipToBelow, createdAt, updatedAt,
    ...(color ? { color } : {}), ...(origin ? { origin } : {}),
    kind: 'raster', x: rect.x, y: rect.y, width: rect.w, height: rect.h,
  };
}

/** Text → raster (trimmed to its pixels); a group → one raster of its isolated render. Raster: unchanged. */
export function rasterizeLayer(doc: DrawDoc, surfaces: SurfaceStore, id: string, text: TextRenderer): DrawDoc {
  const l = getLayer(doc, id);
  if (!l || l.kind === 'raster') return doc;
  const region = { x: 0, y: 0, w: doc.width, h: doc.height };
  const env = makeEnv(doc, surfaces, text, { region });
  const buf = content(env, l);
  const bbox = alphaBBox(buf) ?? (l.kind === 'text' ? { x: Math.max(0, Math.round(l.box.x)), y: Math.max(0, Math.round(l.box.y)), w: 1, h: 1 } : { x: 0, y: 0, w: 1, h: 1 });
  storeInto(surfaces, id, buf, bbox);
  let next = doc;
  if (l.kind === 'group') next = removeLayers(next, subtreeIds(doc, id).slice(1));
  next = replaceLayer(next, asRaster(l, bbox));
  return next.activeLayerId === null ? { ...next, activeLayerId: id } : next;
}

/**
 * Merge Down (⌘E): composite `id` onto the layer directly below it in the same parent, with the upper
 * layer's blend & opacity (and its clip to that layer when clipToBelow). The result keeps the LOWER
 * layer's id and properties; its surface grows to the union of both bounds. Text below is rasterised
 * first; an upper text/group is rendered first. Refused (same doc) when there is no layer below,
 * the layer below is a group, either is locked, or the upper layer is hidden.
 */
export function mergeDown(doc: DrawDoc, surfaces: SurfaceStore, id: string, text: TextRenderer): DrawDoc {
  const upper = getLayer(doc, id);
  let lower = siblingBelow(doc, id);
  if (!upper || !lower || lower.kind === 'group' || upper.locked || lower.locked || !upper.visible) return doc;
  let cur = doc;
  if (lower.kind === 'text') {
    cur = rasterizeLayer(cur, surfaces, lower.id, text);
    lower = getLayer(cur, lower.id)!;
  }
  const lo = lower as RasterLayer;
  // Upper content in document space, cropped to the doc ∪ both layers.
  const upRect = upper.kind === 'raster' ? { x: upper.x, y: upper.y, w: upper.width, h: upper.height } : { x: 0, y: 0, w: cur.width, h: cur.height };
  const x0 = Math.min(lo.x, upRect.x), y0 = Math.min(lo.y, upRect.y);
  const U = { x: x0, y: y0, w: Math.max(lo.x + lo.width, upRect.x + upRect.w) - x0, h: Math.max(lo.y + lo.height, upRect.y + upRect.h) - y0 };
  const env = makeEnv(cur, surfaces, text, { region: U });
  const out = acquire(env);
  const loSurf = surfaces.get(lo.id);
  if (loSurf) out.ctx.drawImage(loSurf as CanvasImageSource, lo.x, lo.y, lo.width, lo.height);
  const up = content(env, upper);
  if (upper.clipToBelow && !lo.clipToBelow) {
    const mask = acquire(env);
    if (loSurf) mask.ctx.drawImage(loSurf as CanvasImageSource, lo.x, lo.y, lo.width, lo.height);
    blit(ctx2d(up), mask.canvas, 'destination-in', 1);
    release(env, mask.canvas);
  }
  blit(out.ctx, up, compositeOp(upper.blend), Math.max(0, Math.min(1, upper.opacity)));
  storeInto(surfaces, lo.id, out.canvas, { x: 0, y: 0, w: U.w, h: U.h });
  let next = removeLayers(cur, [upper.id]);
  next = replaceLayer(next, { ...lo, x: U.x, y: U.y, width: U.w, height: U.h });
  return { ...next, activeLayerId: lo.id };
}

/** Thumbnail data URL: the layer's own content (full opacity, even when hidden), doc aspect, longest side = size. */
export function layerThumbnail(doc: DrawDoc, surfaces: SurfaceStore, id: string, size: number, text: TextRenderer): string {
  const l = getLayer(doc, id);
  if (!l || typeof document === 'undefined') return '';
  const scale = Math.max(1e-3, size / Math.max(doc.width, doc.height));
  const env = makeEnv(doc, surfaces, text, { scale });
  const buf = content(env, l);
  const out = createCanvas(env.W, env.H, 'dom') as HTMLCanvasElement;
  out.getContext('2d')!.drawImage(buf as CanvasImageSource, 0, 0);
  return out.toDataURL('image/png');
}

/** The layer's own pixels in document space as a doc-sized canvas (for selections / ai). */
export function layerContentCanvas(doc: DrawDoc, surfaces: SurfaceStore, id: string, text: TextRenderer, region?: Rect): Surface | null {
  const l = getLayer(doc, id);
  if (!l) return null;
  const env = makeEnv(doc, surfaces, text, { region });
  return content(env, l);
}
