/**
 * Drawable vector shapes (rect / ellipse / arrow) stored as optional metadata on a raster layer.
 * Pixels are painted into the layer surface so compositing stays unchanged; the vector keeps the
 * shape re-editable (corner drag) until the user rasterizes or paints over it.
 */
import type { Rect, VectorShape, VectorShapeForm } from '../types';
import type { Ctx2D } from '../ui/engine';

export function normalizeShapeBox(form: VectorShapeForm, a: { x: number; y: number }, b: { x: number; y: number }, shift = false): Rect {
  if (form === 'arrow') {
    return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
  }
  let x = Math.min(a.x, b.x);
  let y = Math.min(a.y, b.y);
  let w = Math.abs(b.x - a.x);
  let h = Math.abs(b.y - a.y);
  if (shift) {
    const s = Math.max(w, h);
    if (b.x < a.x) x = a.x - s;
    if (b.y < a.y) y = a.y - s;
    w = s;
    h = s;
  }
  return { x, y, w: Math.max(1, w), h: Math.max(1, h) };
}

export function shapeBounds(v: VectorShape): Rect {
  if (v.form === 'arrow') {
    const x0 = Math.min(v.box.x, v.box.x + v.box.w);
    const y0 = Math.min(v.box.y, v.box.y + v.box.h);
    const x1 = Math.max(v.box.x, v.box.x + v.box.w);
    const y1 = Math.max(v.box.y, v.box.y + v.box.h);
    const pad = Math.max(8, v.strokeWidth * 2);
    return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 };
  }
  const pad = Math.max(2, v.strokeWidth);
  return { x: v.box.x - pad, y: v.box.y - pad, w: v.box.w + pad * 2, h: v.box.h + pad * 2 };
}

function drawArrow(ctx: Ctx2D, x0: number, y0: number, x1: number, y1: number, stroke: string, width: number) {
  const ang = Math.atan2(y1 - y0, x1 - x0);
  const head = Math.max(10, width * 4);
  ctx.strokeStyle = stroke;
  ctx.fillStyle = stroke;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x1 - head * Math.cos(ang - Math.PI / 7), y1 - head * Math.sin(ang - Math.PI / 7));
  ctx.lineTo(x1 - head * Math.cos(ang + Math.PI / 7), y1 - head * Math.sin(ang + Math.PI / 7));
  ctx.closePath();
  ctx.fill();
}

/** Paint a vector shape into a layer-local canvas (origin = layer top-left). */
export function paintVectorShape(ctx: Ctx2D, v: VectorShape, originX: number, originY: number): void {
  const ox = -originX;
  const oy = -originY;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  if (v.form === 'arrow') {
    drawArrow(ctx, v.box.x + ox, v.box.y + oy, v.box.x + v.box.w + ox, v.box.y + v.box.h + oy, v.stroke, v.strokeWidth);
    ctx.restore();
    return;
  }
  if (v.fill && v.fill !== 'transparent') {
    ctx.fillStyle = v.fill;
    if (v.form === 'ellipse') {
      ctx.beginPath();
      ctx.ellipse(v.box.x + ox + v.box.w / 2, v.box.y + oy + v.box.h / 2, Math.max(0.5, v.box.w / 2), Math.max(0.5, v.box.h / 2), 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillRect(v.box.x + ox, v.box.y + oy, v.box.w, v.box.h);
    }
  }
  if (v.strokeWidth > 0) {
    ctx.strokeStyle = v.stroke;
    ctx.lineWidth = v.strokeWidth;
    if (v.form === 'ellipse') {
      ctx.beginPath();
      ctx.ellipse(v.box.x + ox + v.box.w / 2, v.box.y + oy + v.box.h / 2, Math.max(0.5, v.box.w / 2), Math.max(0.5, v.box.h / 2), 0, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.strokeRect(v.box.x + ox + 0.5, v.box.y + oy + 0.5, Math.max(0, v.box.w - 1), Math.max(0, v.box.h - 1));
    }
  }
  ctx.restore();
}

export type BooleanOp = 'union' | 'subtract' | 'intersect' | 'exclude';

/** Raster boolean on two same-size (or doc-sized) canvases → new canvas. */
export function booleanRaster(
  a: HTMLCanvasElement | OffscreenCanvas,
  ax: number, ay: number,
  b: HTMLCanvasElement | OffscreenCanvas,
  bx: number, by: number,
  docW: number, docH: number,
  op: BooleanOp,
): { canvas: HTMLCanvasElement; rect: Rect } | null {
  const out = document.createElement('canvas');
  out.width = docW;
  out.height = docH;
  const ctx = out.getContext('2d', { willReadFrequently: true })!;
  ctx.clearRect(0, 0, docW, docH);
  ctx.drawImage(a as CanvasImageSource, ax, ay);
  if (op === 'union') {
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(b as CanvasImageSource, bx, by);
  } else if (op === 'subtract') {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.drawImage(b as CanvasImageSource, bx, by);
  } else if (op === 'intersect') {
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(b as CanvasImageSource, bx, by);
  } else {
    // exclude = XOR
    const tmp = document.createElement('canvas');
    tmp.width = docW; tmp.height = docH;
    const t = tmp.getContext('2d')!;
    t.drawImage(b as CanvasImageSource, bx, by);
    t.globalCompositeOperation = 'destination-out';
    t.drawImage(a as CanvasImageSource, ax, ay);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.drawImage(b as CanvasImageSource, bx, by);
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(tmp, 0, 0);
  }
  // trim
  const data = ctx.getImageData(0, 0, docW, docH).data;
  let x0 = docW, y0 = docH, x1 = -1, y1 = -1;
  for (let y = 0; y < docH; y++) {
    for (let x = 0; x < docW; x++) {
      if (data[(y * docW + x) * 4 + 3] !== 0) {
        if (x < x0) x0 = x;
        if (y < y0) y0 = y;
        if (x > x1) x1 = x;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null;
  const rect = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  const crop = document.createElement('canvas');
  crop.width = rect.w; crop.height = rect.h;
  crop.getContext('2d')!.drawImage(out, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
  return { canvas: crop, rect };
}
