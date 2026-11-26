// ─────────────────────────────────────────────────────────────────────────────
// Selections (lane `layerwright`): rect / ellipse / lasso (even-odd polygon) /
// mask, inverted, feathered; Layer via Cut (⇧⌘J) / Layer via Copy (⌘J);
// selection from layer alpha (⌘-click thumbnail); trim.
// pointInSelection / selectionBBox / selectionBBoxIn are PURE (hard edge, no feather).
// Masks are canvases in document space: white, alpha = selection amount.
// ─────────────────────────────────────────────────────────────────────────────

import type { DrawDoc, Point, RasterLayer, Rect, Selection, SurfaceStore } from '../types';
import { addLayer, getLayer, newId, replaceLayer } from './doc';
import { alphaBBox, layerContentCanvas, storeInto } from './composite';
import { createCanvas, ctx2d, type Ctx2D, type Surface } from './surfaces';
import type { PixelPatch } from './history';

// ───────────────────────────── pure geometry ─────────────────────────────

function polygonBBox(pts: Point[]): Rect {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  return pts.length ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : { x: 0, y: 0, w: 0, h: 0 };
}

/**
 * Bounds of the selected SHAPE, grown by the feather. For an inverted selection this is still the
 * shape's bounds (the doc size is unknown here) — use selectionBBoxIn() to get the clamped region.
 */
export function selectionBBox(sel: Selection): Rect {
  const b = sel.kind === 'lasso' && sel.polygon?.length ? polygonBBox(sel.polygon) : sel.bbox;
  const f = Math.max(0, sel.feather || 0);
  return { x: b.x - f, y: b.y - f, w: b.w + 2 * f, h: b.h + 2 * f };
}

export function intersectRect(a: Rect, b: Rect): Rect | null {
  const x0 = Math.max(a.x, b.x), y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.w, b.x + b.w), y1 = Math.min(a.y + a.h, b.y + b.h);
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

/** Integer region the selection can affect inside `bounds` (inverted → all of bounds). */
export function selectionBBoxIn(sel: Selection, bounds: Rect): Rect | null {
  const r = sel.inverted ? bounds : intersectRect(selectionBBox(sel), bounds);
  if (!r) return null;
  const x0 = Math.floor(r.x), y0 = Math.floor(r.y);
  const x1 = Math.ceil(r.x + r.w), y1 = Math.ceil(r.y + r.h);
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

function inPolygon(pts: Point[], p: Point): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Hard-edged hit test (feather ignored; a mask selection tests its bbox). Pass pixel centres (x+0.5). */
export function pointInSelection(sel: Selection, p: Point): boolean {
  const b = sel.bbox;
  let hit: boolean;
  if (sel.kind === 'ellipse') {
    const rx = b.w / 2, ry = b.h / 2;
    if (rx <= 0 || ry <= 0) hit = false;
    else {
      const dx = (p.x - (b.x + rx)) / rx, dy = (p.y - (b.y + ry)) / ry;
      hit = dx * dx + dy * dy <= 1;
    }
  } else if (sel.kind === 'lasso' && sel.polygon && sel.polygon.length >= 3) {
    hit = inPolygon(sel.polygon, p);
  } else {
    hit = p.x >= b.x && p.x < b.x + b.w && p.y >= b.y && p.y < b.y + b.h;
  }
  return sel.inverted ? !hit : hit;
}

// ───────────────────────────── masks ─────────────────────────────

function supportsCtxFilter(ctx: Ctx2D): boolean {
  const proto = Object.getPrototypeOf(ctx) as object;
  return !!proto && 'filter' in proto;
}

/** Separable 3-pass box blur on the alpha channel (≈ gaussian σ = radius/2). Fallback for Safari. */
function blurAlpha(ctx: Ctx2D, w: number, h: number, radius: number) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const a = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) a[i] = d[i * 4 + 3];
  const r = Math.max(1, Math.round(radius / 2));
  const tmp = new Float32Array(w * h);
  const pass = (src: Float32Array, dst: Float32Array, horizontal: boolean) => {
    const n = horizontal ? w : h, lines = horizontal ? h : w;
    for (let line = 0; line < lines; line++) {
      let acc = 0;
      const at = (k: number) => (horizontal ? line * w + k : k * w + line);
      for (let k = -r; k <= r; k++) if (k >= 0 && k < n) acc += src[at(k)];
      for (let k = 0; k < n; k++) {
        dst[at(k)] = acc / (2 * r + 1);
        const add = k + r + 1, sub = k - r;
        if (add < n) acc += src[at(add)];
        if (sub >= 0) acc -= src[at(sub)];
      }
    }
  };
  for (let it = 0; it < 3; it++) { pass(a, tmp, true); pass(tmp, a, false); }
  for (let i = 0; i < w * h; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255; d[i * 4 + 3] = Math.round(a[i]); }
  ctx.putImageData(img, 0, 0);
}

function drawShape(ctx: Ctx2D, sel: Selection, surfaces?: SurfaceStore) {
  ctx.fillStyle = '#ffffff';
  const b = sel.bbox;
  if (sel.kind === 'rect') ctx.fillRect(b.x, b.y, b.w, b.h);
  else if (sel.kind === 'ellipse') {
    if (b.w > 0 && b.h > 0) { ctx.beginPath(); ctx.ellipse(b.x + b.w / 2, b.y + b.h / 2, b.w / 2, b.h / 2, 0, 0, Math.PI * 2); ctx.fill(); }
  } else if (sel.kind === 'lasso') {
    const pts = sel.polygon ?? [];
    if (pts.length >= 3) {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y);
      ctx.closePath();
      ctx.fill('evenodd');
    } else ctx.fillRect(b.x, b.y, b.w, b.h);
  } else {
    const m = sel.maskSurfaceId && surfaces ? surfaces.get(sel.maskSurfaceId) : undefined;
    if (m) {
      ctx.drawImage(m as CanvasImageSource, 0, 0);
      ctx.globalCompositeOperation = 'source-in'; // force white, keep alpha
      ctx.fillRect(0, 0, m.width, m.height);
      ctx.globalCompositeOperation = 'source-over';
    }
  }
}

/** Mask for the document `region` (canvas of region size; pixel (0,0) = doc (region.x, region.y)). */
export function selectionMaskRegion(sel: Selection, region: Rect, surfaces?: SurfaceStore): Surface {
  const f = Math.max(0, sel.feather || 0);
  const pad = Math.ceil(f * 2);
  const W = Math.max(1, Math.round(region.w)), H = Math.max(1, Math.round(region.h));
  const pw = W + 2 * pad, ph = H + 2 * pad;
  const shape = createCanvas(pw, ph);
  const sctx = ctx2d(shape);
  sctx.setTransform(1, 0, 0, 1, pad - region.x, pad - region.y);
  drawShape(sctx, sel, surfaces);
  sctx.setTransform(1, 0, 0, 1, 0, 0);
  const out = createCanvas(W, H);
  const octx = ctx2d(out);
  if (f > 0) {
    if (supportsCtxFilter(octx)) {
      octx.filter = `blur(${f / 2}px)`;
      octx.drawImage(shape as CanvasImageSource, -pad, -pad);
      octx.filter = 'none';
    } else {
      blurAlpha(sctx, pw, ph, f);
      octx.drawImage(shape as CanvasImageSource, -pad, -pad);
    }
  } else {
    octx.drawImage(shape as CanvasImageSource, -pad, -pad);
  }
  if (sel.inverted) {
    octx.globalCompositeOperation = 'xor';
    octx.fillStyle = '#ffffff';
    octx.fillRect(0, 0, W, H);
    octx.globalCompositeOperation = 'source-over';
  }
  return out;
}

/** Doc-sized mask, white = selected (alpha = amount), feathered. */
export function selectionMask(sel: Selection, width: number, height: number, surfaces?: SurfaceStore): HTMLCanvasElement | OffscreenCanvas {
  return selectionMaskRegion(sel, { x: 0, y: 0, w: width, h: height }, surfaces);
}

// ───────────────────────────── layer via cut / copy ─────────────────────────────

function layerRect(l: RasterLayer): Rect {
  return { x: l.x, y: l.y, w: l.width, h: l.height };
}

const noText = () => {};

function extract(doc: DrawDoc, surfaces: SurfaceStore, layerId: string, sel: Selection, cut: boolean) {
  let cur = doc;
  const src = getLayer(cur, layerId);
  if (!src) throw new Error(`No layer ${layerId}`);
  if (src.kind === 'group') throw new Error('Select a pixel or text layer, not a group');
  if (cut && src.locked) throw new Error('Layer is locked');
  if (src.kind === 'text') {
    // Text has no pixels: rasterising needs a TextRenderer this signature does not carry.
    // The studio calls rasterizeLayer(doc, surfaces, id, renderTextLayer) first.
    throw new Error('Rasterize the text layer first');
  }
  const L = src as RasterLayer;
  const surf = surfaces.get(L.id);
  const R = selectionBBoxIn(sel, layerRect(L));
  if (!surf || !R) throw new Error('The selected area is empty');
  const mask = selectionMaskRegion(sel, R, surfaces);
  const inLayer = { x: R.x - L.x, y: R.y - L.y, w: R.w, h: R.h };
  const piece = createCanvas(R.w, R.h);
  const pctx = ctx2d(piece);
  pctx.drawImage(surf as CanvasImageSource, -inLayer.x, -inLayer.y);
  pctx.globalCompositeOperation = 'destination-in';
  pctx.drawImage(mask as CanvasImageSource, 0, 0);
  pctx.globalCompositeOperation = 'source-over';
  if (!alphaBBox(piece)) throw new Error('The selected area is empty');

  const pixels: PixelPatch[] = [];
  if (cut) {
    const before = surfaces.read(L.id, inLayer)!;
    const sctx = ctx2d(surf);
    sctx.save();
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.globalAlpha = 1;
    sctx.globalCompositeOperation = 'destination-out';
    sctx.drawImage(mask as CanvasImageSource, inLayer.x, inLayer.y);
    sctx.restore();
    pixels.push({ id: L.id, rect: inLayer, before, after: surfaces.read(L.id, inLayer)! });
  }
  const now = Date.now();
  const added = addLayer(cur, 'raster', {
    name: `${L.name} · ${cut ? 'cut' : 'copy'}`, x: R.x, y: R.y, width: R.w, height: R.h,
    origin: { by: cut ? 'cut' : 'copy', at: now, fromLayerId: L.id },
  }, { above: L.id });
  cur = added.doc;
  storeInto(surfaces, added.layer.id, piece, { x: 0, y: 0, w: R.w, h: R.h });
  if (cut) {
    const full = { x: 0, y: 0, w: R.w, h: R.h };
    pixels.push({ id: added.layer.id, rect: full, before: new ImageData(R.w, R.h), after: surfaces.read(added.layer.id, full)! });
  }
  return { doc: cur, layerId: added.layer.id, pixels };
}

/** Layer via Cut (⇧⌘J): selected pixels move to a new raster layer directly above; returns undo patches. */
export function cutToNewLayer(doc: DrawDoc, surfaces: SurfaceStore, layerId: string, sel: Selection): { doc: DrawDoc; layerId: string; pixels: PixelPatch[] } {
  return extract(doc, surfaces, layerId, sel, true);
}

/** Layer via Copy (⌘J): selected pixels copied to a new raster layer directly above. */
export function copyToNewLayer(doc: DrawDoc, surfaces: SurfaceStore, layerId: string, sel: Selection): { doc: DrawDoc; layerId: string } {
  const r = extract(doc, surfaces, layerId, sel, false);
  return { doc: r.doc, layerId: r.layerId };
}

/** ⌘-click a thumbnail: a mask selection from the layer's alpha (mask stored in `surfaces`). Text → its box. */
export function selectionFromLayerAlpha(doc: DrawDoc, surfaces: SurfaceStore, layerId: string): Selection {
  const l = getLayer(doc, layerId);
  if (!l) throw new Error(`No layer ${layerId}`);
  if (l.kind === 'text' && !surfaces.get(l.id)) return { kind: 'rect', bbox: { ...l.box }, feather: 0, inverted: false };
  const src = layerContentCanvas(doc, surfaces, layerId, noText);
  const id = `selmask-${newId()}`;
  const m = surfaces.ensure(id, doc.width, doc.height);
  const ctx = ctx2d(m);
  ctx.clearRect(0, 0, m.width, m.height);
  if (src) {
    ctx.drawImage(src as CanvasImageSource, 0, 0);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, m.width, m.height);
    ctx.globalCompositeOperation = 'source-over';
  }
  const bbox = alphaBBox(m) ?? { x: 0, y: 0, w: 0, h: 0 };
  return { kind: 'mask', bbox, feather: 0, inverted: false, maskSurfaceId: id };
}

/** Shrink a raster layer's surface to its content bbox (position kept). Empty/already-tight → same doc. */
export function trimLayer(doc: DrawDoc, surfaces: SurfaceStore, layerId: string): DrawDoc {
  const l = getLayer(doc, layerId);
  if (!l || l.kind !== 'raster') return doc;
  const s = surfaces.get(l.id);
  if (!s) return doc;
  const b = alphaBBox(s);
  if (!b || (b.x === 0 && b.y === 0 && b.w === s.width && b.h === s.height)) return doc;
  const copy = createCanvas(s.width, s.height);
  ctx2d(copy).drawImage(s as CanvasImageSource, 0, 0);
  storeInto(surfaces, l.id, copy, b);
  return replaceLayer(doc, { ...l, x: l.x + b.x, y: l.y + b.y, width: b.w, height: b.h });
}

