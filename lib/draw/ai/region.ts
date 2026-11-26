/**
 * Region & mask preparation for generative fill (lane `genfill`).
 *
 * new-layer / selection-fill with a selection: region = selection bbox (+feather) + padding, clamped to the doc;
 *   image scaled so the long side ≤ maxSide (1024) and both sides are multiples of 8;
 *   source = composite of the region (default, so the model sees context) or the active layer only;
 *   mask = selection mask cropped + scaled (white = edit, black = keep, opaque).
 * new-layer without a selection: the whole doc, no mask. selection-fill without a selection: UNSUPPORTED.
 * replace-layer: region = layer content bbox (∩ selection bbox when there is one) + padding;
 *   source = the layer's pixels over neutral grey (#808080); mask = layer alpha (∩ selection).
 */
import type { DrawDoc, GenTarget, Layer, RasterLayer, Rect, Selection, SurfaceStore } from '../types';
import type { TextRenderer } from '../doc/composite';
import { flattenToPng } from '../doc/composite';
import { selectionBBox, selectionMask } from '../doc/selection';
import { GenError } from './errors';
import { alphaBBox, alphaToWhiteMask, planRegion, type RegionPlan } from './math';
import { canvasToPng, ctx2d, decodeDataUrl, makeCanvas, type AnyCanvas } from './canvas';

export const NEUTRAL_GREY = '#808080';

/** target.selection undefined → the doc's selection; null → explicitly none. */
export function effectiveSelection(doc: DrawDoc, target: GenTarget): Selection | null {
  return target.selection === undefined ? doc.selection : target.selection;
}

function findLayer(doc: DrawDoc, id: string | null | undefined): Layer | undefined {
  return id ? doc.layers.find((l) => l.id === id) : undefined;
}

/** Doc-space bbox of what the selection can touch (feather widens it; inverted = whole doc). */
export function selectionReach(sel: Selection, docW: number, docH: number): Rect {
  if (sel.inverted) return { x: 0, y: 0, w: docW, h: docH };
  const b = selectionBBox(sel);
  const f = Math.max(0, sel.feather || 0);
  return { x: b.x - f, y: b.y - f, w: b.w + 2 * f, h: b.h + 2 * f };
}

function intersect(a: Rect, b: Rect): Rect | null {
  const x0 = Math.max(a.x, b.x), y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.w, b.x + b.w), y1 = Math.min(a.y + a.h, b.y + b.h);
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

/** Doc-space content bbox of a raster layer (alpha > 0), or null when empty. */
export function layerContentBBox(layer: RasterLayer, surfaces: SurfaceStore): Rect | null {
  const surf = surfaces.get(layer.id);
  if (!surf) return null;
  const data = surfaces.read(layer.id, { x: 0, y: 0, w: surf.width, h: surf.height });
  if (!data) return null;
  const b = alphaBBox(data.data, data.width, data.height);
  return b ? { x: b.x + layer.x, y: b.y + layer.y, w: b.w, h: b.h } : null;
}

/**
 * Draw the selection mask for `region` into a w×h canvas.
 * `as`: 'white' = opaque white-on-black (what we send), 'alpha' = alpha = selectedness (what we clip with).
 */
export function regionSelectionMask(doc: DrawDoc, surfaces: SurfaceStore, sel: Selection, region: Rect, w: number, h: number, as: 'white' | 'alpha'): AnyCanvas {
  const full = selectionMask(sel, doc.width, doc.height, surfaces);
  const c = makeCanvas(w, h);
  const ctx = ctx2d(c);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(full as CanvasImageSource, region.x, region.y, region.w, region.h, 0, 0, w, h);
  return normaliseMask(c, as);
}

/** Selection masks may be white-on-transparent or white-on-black: normalise via luminance × alpha. */
export function normaliseMask(c: AnyCanvas, as: 'white' | 'alpha'): AnyCanvas {
  const ctx = ctx2d(c);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.round(((0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) * d[i + 3]) / 255);
    if (as === 'white') { d[i] = v; d[i + 1] = v; d[i + 2] = v; d[i + 3] = 255; }
    else { d[i] = 255; d[i + 1] = 255; d[i + 2] = 255; d[i + 3] = v; }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** The layer's alpha inside `region`, scaled to w×h, as 'white' or 'alpha' mask. */
export function regionLayerAlphaMask(layer: RasterLayer, surfaces: SurfaceStore, region: Rect, w: number, h: number, as: 'white' | 'alpha'): AnyCanvas {
  const c = makeCanvas(w, h);
  const ctx = ctx2d(c);
  const surf = surfaces.get(layer.id);
  if (surf) {
    const sx = w / region.w, sy = h / region.h;
    ctx.setTransform(sx, 0, 0, sy, (layer.x - region.x) * sx, (layer.y - region.y) * sy);
    ctx.drawImage(surf as CanvasImageSource, 0, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  const img = ctx.getImageData(0, 0, w, h);
  if (as === 'alpha') {
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) { d[i] = 255; d[i + 1] = 255; d[i + 2] = 255; }
  } else {
    img.data.set(alphaToWhiteMask(img.data));
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** Multiply mask `a` by mask `b` (both alpha masks of the same size) into `a`. */
function intersectAlpha(a: AnyCanvas, b: AnyCanvas): AnyCanvas {
  const ctx = ctx2d(a);
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(b as CanvasImageSource, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  return a;
}

/** Alpha mask → opaque white-on-black PNG data URL. */
async function alphaToWhitePng(a: AnyCanvas): Promise<string> {
  const c = makeCanvas(a.width, a.height);
  const ctx = ctx2d(c);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(a as CanvasImageSource, 0, 0); // alpha mask is white RGB → white where editable
  return canvasToPng(c);
}

async function scaledPng(png: string, w: number, h: number, underlay?: string): Promise<string> {
  const img = await decodeDataUrl(png);
  const c = makeCanvas(w, h);
  const ctx = ctx2d(c);
  if (underlay) { ctx.fillStyle = underlay; ctx.fillRect(0, 0, w, h); }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);
  return canvasToPng(c);
}

/** Region plan for a target (pure-ish: reads surfaces only for replace-layer). Exported for the UI preview. */
export function planTarget(doc: DrawDoc, surfaces: SurfaceStore, target: GenTarget, o: { maxSide?: number; padding?: number } = {}): { plan: RegionPlan; sel: Selection | null; layer?: RasterLayer } {
  const sel = effectiveSelection(doc, target);
  const docRect = { x: 0, y: 0, w: doc.width, h: doc.height };
  if (target.mode === 'replace-layer') {
    const layer = findLayer(doc, target.layerId ?? doc.activeLayerId);
    if (!layer) throw new GenError('UNSUPPORTED', 'Pick a layer to re-generate.');
    if (layer.kind !== 'raster') throw new GenError('UNSUPPORTED', `"${layer.name}" is a ${layer.kind} layer — rasterize it first to re-generate its pixels.`);
    let bbox = layerContentBBox(layer, surfaces);
    if (!bbox) throw new GenError('UNSUPPORTED', `"${layer.name}" is empty — nothing to re-generate.`);
    if (sel) {
      const hit = intersect(bbox, selectionReach(sel, doc.width, doc.height));
      if (!hit) throw new GenError('UNSUPPORTED', 'The selection does not touch this layer.');
      bbox = hit;
    }
    const plan = planRegion(bbox, doc.width, doc.height, o);
    if (!plan) throw new GenError('UNSUPPORTED', 'The layer is outside the document.');
    return { plan, sel, layer };
  }
  if (!sel && target.mode === 'selection-fill') throw new GenError('UNSUPPORTED', 'Make a selection first (generative fill works inside a selection).');
  const bbox = sel ? selectionReach(sel, doc.width, doc.height) : docRect;
  const plan = planRegion(bbox, doc.width, doc.height, sel ? o : { ...o, padding: 0 });
  if (!plan) throw new GenError('UNSUPPORTED', 'The selection is outside the document.');
  return { plan, sel };
}

export async function prepareRegion(
  doc: DrawDoc,
  surfaces: SurfaceStore,
  target: GenTarget,
  o: { text: TextRenderer; maxSide?: number; padding?: number; context?: 'layer' | 'composite' },
): Promise<{ sourcePng: string; maskPng?: string; region: Rect }> {
  const { plan, sel, layer } = planTarget(doc, surfaces, target, o);
  const { region, outW, outH } = plan;

  if (target.mode === 'replace-layer' && layer) {
    const layerPng = await flattenToPng(doc, surfaces, { text: o.text, region, only: [layer.id] });
    const sourcePng = await scaledPng(layerPng, outW, outH, NEUTRAL_GREY);
    const alpha = regionLayerAlphaMask(layer, surfaces, region, outW, outH, 'alpha');
    if (sel) intersectAlpha(alpha, regionSelectionMask(doc, surfaces, sel, region, outW, outH, 'alpha'));
    return { sourcePng, maskPng: await alphaToWhitePng(alpha), region };
  }

  const context = o.context ?? 'composite';
  const only = context === 'layer' ? [target.layerId ?? doc.activeLayerId].filter((x): x is string => !!x) : undefined;
  const regionPng = await flattenToPng(doc, surfaces, { text: o.text, region, ...(only && only.length ? { only } : {}) });
  const sourcePng = await scaledPng(regionPng, outW, outH, context === 'layer' ? NEUTRAL_GREY : undefined);
  if (!sel) return { sourcePng, region };
  const mask = regionSelectionMask(doc, surfaces, sel, region, outW, outH, 'white');
  return { sourcePng, maskPng: await canvasToPng(mask), region };
}
