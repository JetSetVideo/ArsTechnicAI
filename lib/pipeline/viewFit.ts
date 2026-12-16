/**
 * R12 fix NB-04: "Fit whole pipeline in view" fits the cards into the part of the canvas the user can see —
 * left of the docked inspector, above the open Film dock (R13) — using each card's drawn size.
 */

export interface FitBox { x: number; y: number; w: number; h: number }
/** Visible part of the canvas, in canvas px (origin = canvas top-left). */
export interface FitArea { left: number; top: number; width: number; height: number }

export interface FitOptions {
  /** Screen px kept free around the content. */
  pad: number;
  zoomMin: number;
  zoomMax: number;
  /** Scene px added around the content box (plate headers, ports). */
  margin?: { x: number; top: number; bottom: number };
}

/** Union of card boxes; null when there are none. */
export function contentBox(boxes: readonly FitBox[]): FitBox | null {
  if (boxes.length === 0) return null;
  const x0 = Math.min(...boxes.map((b) => b.x));
  const y0 = Math.min(...boxes.map((b) => b.y));
  const x1 = Math.max(...boxes.map((b) => b.x + b.w));
  const y1 = Math.max(...boxes.map((b) => b.y + b.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Viewport that shows `content` centred inside `area` (zoom clamped). */
export function fitViewport(content: FitBox, area: FitArea, options: FitOptions): { x: number; y: number; zoom: number } {
  const m = options.margin ?? { x: 0, top: 0, bottom: 0 };
  const minX = content.x - m.x;
  const minY = content.y - m.top;
  const width = Math.max(1, content.w + m.x * 2);
  const height = Math.max(1, content.h + m.top + m.bottom);
  const room = { w: Math.max(1, area.width - options.pad * 2), h: Math.max(1, area.height - options.pad * 2) };
  const zoom = Math.min(options.zoomMax, Math.max(options.zoomMin, Math.min(room.w / width, room.h / height)));
  return {
    zoom,
    x: area.left + options.pad - minX * zoom + (room.w - width * zoom) / 2,
    y: area.top + options.pad - minY * zoom + (room.h - height * zoom) / 2,
  };
}
