// ─────────────────────────────────────────────────────────────────────────────
// Pixel storage for the Drawing Studio (lane `layerwright`).
// One canvas per layer id (OffscreenCanvas when available, else a detached
// <canvas>). Contexts are created with willReadFrequently so read() (undo
// snapshots, selection maths) stays on the CPU path without GPU readbacks.
// ─────────────────────────────────────────────────────────────────────────────

import type { Rect, SurfaceStore } from '../types';

export type Surface = HTMLCanvasElement | OffscreenCanvas;
export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** A blank canvas: OffscreenCanvas when the runtime has one, else a document canvas. */
export function createCanvas(width: number, height: number, prefer: 'offscreen' | 'dom' = 'offscreen'): Surface {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  if (prefer === 'offscreen' && typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  throw new Error('No canvas implementation in this runtime');
}

/** The one 2D context of a surface (always requested with the same attributes). */
export function ctx2d(canvas: Surface): Ctx2D {
  const ctx = (canvas as HTMLCanvasElement).getContext('2d', { willReadFrequently: true }) as Ctx2D | null;
  if (!ctx) throw new Error('2D context unavailable');
  return ctx;
}

export function createSurfaceStore(): SurfaceStore {
  const map = new Map<string, Surface>();
  return {
    get: (id) => map.get(id),
    /** Returns the surface, creating it, or resizing it (content kept at the top-left) when the size differs. */
    ensure(id, width, height) {
      const w = Math.max(1, Math.round(width));
      const h = Math.max(1, Math.round(height));
      const cur = map.get(id);
      if (cur && cur.width === w && cur.height === h) return cur;
      const next = createCanvas(w, h);
      if (cur) ctx2d(next).drawImage(cur as CanvasImageSource, 0, 0);
      map.set(id, next);
      return next;
    },
    delete(id) {
      const cur = map.get(id);
      if (cur) { cur.width = 1; cur.height = 1; } // release backing store early
      map.delete(id);
    },
    read(id, rect) {
      const c = map.get(id);
      const w = Math.round(rect.w), h = Math.round(rect.h);
      if (!c || w <= 0 || h <= 0) return null;
      return ctx2d(c).getImageData(Math.round(rect.x), Math.round(rect.y), w, h);
    },
    write(id, rect, data) {
      const c = map.get(id);
      if (!c) return;
      ctx2d(c).putImageData(data, Math.round(rect.x), Math.round(rect.y));
    },
    ids: () => [...map.keys()],
  };
}

/** Full-surface rect in surface coordinates. */
export function surfaceRect(c: Surface): Rect {
  return { x: 0, y: 0, w: c.width, h: c.height };
}

/** Copy a surface into a new canvas (for duplicateLayer's idMap). */
export function copySurfaces(store: SurfaceStore, idMap: Record<string, string>): void {
  for (const [from, to] of Object.entries(idMap)) {
    const src = store.get(from);
    if (!src) continue;
    const dst = store.ensure(to, src.width, src.height);
    const ctx = ctx2d(dst);
    ctx.clearRect(0, 0, dst.width, dst.height);
    ctx.drawImage(src as CanvasImageSource, 0, 0);
  }
}
