// ─────────────────────────────────────────────────────────────────────────────
// Undo history (lane `layerwright`): each entry = doc snapshot before/after
// (structurally shared, so cheap) + optional pixel patches (ImageData before /
// after per dirty rect, in LAYER surface coordinates). Bytes are accounted from
// the patches' pixel buffers; the oldest entries are evicted past maxBytes or
// maxSteps (the newest entry is always kept).
//
// Surface resizes (merge down, trim) are undoable when the patch covers the whole
// surface: before writing, undo/redo resize the surface to the size the target
// doc's raster layer declares, then write the full-surface ImageData.
// ─────────────────────────────────────────────────────────────────────────────

import type { DrawDoc, Rect, SurfaceStore } from '../types';

export interface PixelPatch { id: string; rect: Rect; before: ImageData; after: ImageData }

export interface History {
  push(e: { label: string; before: DrawDoc; after: DrawDoc; pixels?: PixelPatch[] }): void;
  undo(surfaces: SurfaceStore): DrawDoc | null;
  redo(surfaces: SurfaceStore): DrawDoc | null;
  canUndo(): boolean;
  canRedo(): boolean;
  labels(): { undo: string[]; redo: string[] };
  bytes(): number;
}

interface Entry { label: string; before: DrawDoc; after: DrawDoc; pixels: PixelPatch[]; bytes: number }

/** Fixed per-entry overhead for the doc snapshots (JSON, shared structure). */
const ENTRY_OVERHEAD = 512;

function imageBytes(d: ImageData | { data: { byteLength?: number; length?: number } } | null | undefined): number {
  if (!d) return 0;
  const data = (d as { data: { byteLength?: number; length?: number } }).data;
  return data?.byteLength ?? data?.length ?? 0;
}

export function patchBytes(pixels: PixelPatch[]): number {
  return pixels.reduce((n, p) => n + imageBytes(p.before) + imageBytes(p.after), 0);
}

function applyPatches(surfaces: SurfaceStore, doc: DrawDoc, pixels: PixelPatch[], side: 'before' | 'after') {
  const ordered = side === 'before' ? [...pixels].reverse() : pixels;
  for (const p of ordered) {
    const data = p[side];
    const layer = doc.layers.find((l) => l.id === p.id);
    const cur = surfaces.get(p.id);
    if (layer && layer.kind === 'raster') {
      if (!cur || cur.width !== layer.width || cur.height !== layer.height) surfaces.ensure(p.id, layer.width, layer.height);
    } else if (!cur) {
      surfaces.ensure(p.id, p.rect.x + p.rect.w, p.rect.y + p.rect.h);
    }
    surfaces.write(p.id, p.rect, data);
  }
}

export function createHistory(o?: { maxBytes?: number; maxSteps?: number }): History {
  const maxBytes = o?.maxBytes ?? 256 * 1024 * 1024;
  const maxSteps = Math.max(1, o?.maxSteps ?? 200);
  let undoStack: Entry[] = [];
  let redoStack: Entry[] = [];
  let total = 0;

  const evict = () => {
    while (undoStack.length > 1 && (undoStack.length > maxSteps || total > maxBytes)) {
      const old = undoStack.shift()!;
      total -= old.bytes;
    }
  };

  return {
    push(e) {
      if (e.before === e.after && !e.pixels?.length) return; // no-op op: no entry
      for (const r of redoStack) total -= r.bytes;
      redoStack = [];
      const pixels = e.pixels ?? [];
      const entry: Entry = { label: e.label, before: e.before, after: e.after, pixels, bytes: ENTRY_OVERHEAD + patchBytes(pixels) };
      undoStack.push(entry);
      total += entry.bytes;
      evict();
    },
    undo(surfaces) {
      const e = undoStack.pop();
      if (!e) return null;
      applyPatches(surfaces, e.before, e.pixels, 'before');
      redoStack.push(e);
      return e.before;
    },
    redo(surfaces) {
      const e = redoStack.pop();
      if (!e) return null;
      applyPatches(surfaces, e.after, e.pixels, 'after');
      undoStack.push(e);
      return e.after;
    },
    canUndo: () => undoStack.length > 0,
    canRedo: () => redoStack.length > 0,
    /** Most recent first. */
    labels: () => ({ undo: undoStack.map((e) => e.label).reverse(), redo: redoStack.map((e) => e.label).reverse() }),
    bytes: () => total,
  };
}

/**
 * Capture pixels before an edit and produce patches after it:
 *   const edit = beginPixelEdit(surfaces, [id]); …mutate…; history.push({ …, pixels: edit.commit() })
 * Without `rect` the whole surface is captured (needed when the op resizes the surface).
 * `commit` drops patches whose bytes did not change.
 */
export function beginPixelEdit(surfaces: SurfaceStore, ids: string[], rect?: Rect): { commit(): PixelPatch[] } {
  const befores = ids.map((id) => {
    const s = surfaces.get(id);
    const r = rect ?? (s ? { x: 0, y: 0, w: s.width, h: s.height } : null);
    return { id, rect: r, before: r ? surfaces.read(id, r) : null };
  });
  return {
    commit() {
      const out: PixelPatch[] = [];
      for (const b of befores) {
        const s = surfaces.get(b.id);
        if (!s) continue;
        const afterRect = rect ?? { x: 0, y: 0, w: s.width, h: s.height };
        const after = surfaces.read(b.id, afterRect);
        if (!after) continue;
        if (!b.before || !b.rect) {
          // New surface: "before" is transparent of the same size.
          out.push({ id: b.id, rect: afterRect, before: new ImageData(afterRect.w, afterRect.h), after });
          continue;
        }
        if (rect && sameBytes(b.before, after)) continue;
        out.push({ id: b.id, rect: rect ?? b.rect, before: b.before, after });
      }
      return out;
    },
  };
}

function sameBytes(a: ImageData, b: ImageData): boolean {
  if (a.width !== b.width || a.height !== b.height) return false;
  const x = a.data, y = b.data;
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
}
