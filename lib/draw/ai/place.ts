/**
 * Place a generation result back into the document (lane `genfill`).
 * - decode, stretch back to the region (doc px);
 * - CLIENT-MASK at doc resolution with the selection mask (and, for replace-layer, the layer's alpha) so a
 *   provider can never paint outside the selection, whatever it returned;
 * - new-layer / selection-fill: a new raster layer above the active one, sized to the region,
 *   named 'AI · <prompt first 24 chars>', origin { by:'ai', prompt, model, at, fromLayerId };
 * - replace-layer: pixels of the target layer replaced inside the mask (soft edges blend), PixelPatch for undo.
 */
import type { DrawDoc, GenRequest, GenResult, Layer, RasterLayer, Rect, SurfaceStore } from '../types';
import type { PixelPatch } from '../doc/history';
import { addLayer, updateLayer } from '../doc/doc';
import { GenError } from './errors';
import { ctx2d, decodeDataUrl, makeCanvas, type AnyCanvas } from './canvas';
import { effectiveSelection, regionLayerAlphaMask, regionSelectionMask } from './region';

export function aiLayerName(prompt: string): string {
  const p = prompt.trim().replace(/\s+/g, ' ');
  return `AI · ${p.slice(0, 24)}${p.length > 24 ? '…' : ''}`;
}

function intersect(a: Rect, b: Rect): Rect | null {
  const x0 = Math.max(a.x, b.x), y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.w, b.x + b.w), y1 = Math.min(a.y + a.h, b.y + b.h);
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

function emptyImageData(w: number, h: number): ImageData {
  return new ImageData(w, h);
}

/** The editable-area alpha mask for the region at doc scale, or null when everything is editable. */
function clipMask(doc: DrawDoc, surfaces: SurfaceStore, req: GenRequest, layer: RasterLayer | undefined): AnyCanvas | null {
  const { region } = req;
  const sel = effectiveSelection(doc, req.target);
  let mask: AnyCanvas | null = sel ? regionSelectionMask(doc, surfaces, sel, region, region.w, region.h, 'alpha') : null;
  if (layer) {
    const alpha = regionLayerAlphaMask(layer, surfaces, region, region.w, region.h, 'alpha');
    if (mask) {
      const ctx = ctx2d(mask);
      ctx.globalCompositeOperation = 'destination-in';
      ctx.drawImage(alpha as CanvasImageSource, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
    } else {
      mask = alpha;
    }
  }
  return mask;
}

export async function placeResult(doc: DrawDoc, surfaces: SurfaceStore, req: GenRequest, result: GenResult): Promise<{ doc: DrawDoc; layerId: string; pixels?: PixelPatch[] }> {
  const region = {
    x: Math.round(req.region.x), y: Math.round(req.region.y),
    w: Math.max(1, Math.round(req.region.w)), h: Math.max(1, Math.round(req.region.h)),
  };
  const r = { ...req, region };
  let img: CanvasImageSource;
  try {
    img = await decodeDataUrl(result.dataUrl);
  } catch (e) {
    throw new GenError('PROVIDER', `The model returned an image the browser cannot decode (${e instanceof Error ? e.message : String(e)}).`);
  }

  const target: Layer | undefined = req.target.mode === 'replace-layer'
    ? doc.layers.find((l) => l.id === (req.target.layerId ?? doc.activeLayerId))
    : undefined;
  if (req.target.mode === 'replace-layer' && (!target || target.kind !== 'raster')) {
    throw new GenError('UNSUPPORTED', 'The layer to re-generate is gone or is not a raster layer.');
  }
  const rasterTarget = target as RasterLayer | undefined;

  // Result stretched to the region, then clipped (client mask).
  const out = makeCanvas(region.w, region.h);
  const octx = ctx2d(out);
  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = 'high';
  octx.drawImage(img, 0, 0, region.w, region.h);
  const mask = clipMask(doc, surfaces, r, rasterTarget);
  if (mask) {
    octx.globalCompositeOperation = 'destination-in';
    octx.drawImage(mask as CanvasImageSource, 0, 0);
    octx.globalCompositeOperation = 'source-over';
  }

  const at = Date.now();
  const fromLayerId = req.target.layerId ?? doc.activeLayerId ?? undefined;
  const origin = { by: 'ai' as const, prompt: req.prompt, model: result.model, at, ...(fromLayerId ? { fromLayerId } : {}) };

  if (rasterTarget) {
    // Replace pixels of the layer inside the mask: out = old·(1−m) + result·m (premultiplied, exact with 'lighter').
    const layerRect = { x: rasterTarget.x, y: rasterTarget.y, w: rasterTarget.width, h: rasterTarget.height };
    const hit = intersect(region, layerRect);
    if (!hit) throw new GenError('UNSUPPORTED', 'The region does not overlap the layer.');
    const rectL = { x: hit.x - rasterTarget.x, y: hit.y - rasterTarget.y, w: hit.w, h: hit.h };
    surfaces.ensure(rasterTarget.id, rasterTarget.width, rasterTarget.height);
    const before = surfaces.read(rasterTarget.id, rectL) ?? emptyImageData(rectL.w, rectL.h);
    const work = makeCanvas(rectL.w, rectL.h);
    const wctx = ctx2d(work);
    wctx.putImageData(before, 0, 0);
    const dx = region.x - hit.x, dy = region.y - hit.y;
    if (mask) {
      wctx.globalCompositeOperation = 'destination-out';
      wctx.drawImage(mask as CanvasImageSource, dx, dy);
      wctx.globalCompositeOperation = 'lighter';
    } else {
      wctx.clearRect(0, 0, rectL.w, rectL.h);
    }
    wctx.drawImage(out as CanvasImageSource, dx, dy);
    wctx.globalCompositeOperation = 'source-over';
    const after = wctx.getImageData(0, 0, rectL.w, rectL.h);
    surfaces.write(rasterTarget.id, rectL, after);
    const next = updateLayer(doc, rasterTarget.id, { origin } as Partial<Layer>);
    return { doc: next, layerId: rasterTarget.id, pixels: [{ id: rasterTarget.id, rect: rectL, before, after }] };
  }

  const above = doc.activeLayerId ?? undefined;
  const { doc: next, layer } = addLayer(doc, 'raster', {
    name: aiLayerName(req.prompt),
    origin,
    x: region.x, y: region.y, width: region.w, height: region.h,
  }, above ? { above } : undefined);
  const surf = surfaces.ensure(layer.id, region.w, region.h);
  const sctx = ctx2d(surf as AnyCanvas);
  sctx.clearRect(0, 0, region.w, region.h);
  const after = octx.getImageData(0, 0, region.w, region.h);
  surfaces.write(layer.id, { x: 0, y: 0, w: region.w, h: region.h }, after);
  return {
    doc: next,
    layerId: layer.id,
    pixels: [{ id: layer.id, rect: { x: 0, y: 0, w: region.w, h: region.h }, before: emptyImageData(region.w, region.h), after }],
  };
}
