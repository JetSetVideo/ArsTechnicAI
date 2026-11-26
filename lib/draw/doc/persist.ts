// ─────────────────────────────────────────────────────────────────────────────
// Persistence (lane `layerwright`): IndexedDB 'ars-draw', object store 'docs'
// (keyPath 'id'). Record = { id, name, updatedAt, source, doc (JSON), blobs:
// { [surfaceId]: PNG Blob } }. Only surfaces of raster layers in the doc (and a
// mask selection's surface) are saved. importImageAsLayer accepts data:, blob:
// and same-origin URLs only, so the canvas never gets tainted.
// ─────────────────────────────────────────────────────────────────────────────

import type { DrawDoc, SurfaceStore } from '../types';
import { addLayer } from './doc';
import { createSurfaceStore, ctx2d, type Surface } from './surfaces';

const DB_NAME = 'ars-draw';
const STORE = 'docs';

interface DocRecord {
  id: string;
  name: string;
  updatedAt: number;
  source?: DrawDoc['source'];
  doc: DrawDoc;
  blobs: Record<string, Blob>;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('IndexedDB unavailable')); return; }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then((db) => new Promise<T>((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = run(t.objectStore(STORE));
    let value: T;
    req.onsuccess = () => { value = req.result; };
    t.oncomplete = () => { db.close(); resolve(value); };
    t.onerror = () => { db.close(); reject(t.error ?? req.error); };
    t.onabort = () => { db.close(); reject(t.error ?? new Error('IndexedDB transaction aborted')); };
  }));
}

export function surfaceToBlob(c: Surface): Promise<Blob> {
  if (typeof (c as OffscreenCanvas).convertToBlob === 'function') return (c as OffscreenCanvas).convertToBlob({ type: 'image/png' });
  return new Promise((resolve, reject) => (c as HTMLCanvasElement).toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png'));
}

async function decode(blob: Blob): Promise<CanvasImageSource & { width: number; height: number; close?: () => void }> {
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  }
  const url = URL.createObjectURL(blob);
  try { return await loadImage(url); } finally { URL.revokeObjectURL(url); }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image failed to load'));
    img.src = src;
  });
}

/** Save (insert or replace) the doc and its layer pixels. */
export async function saveDoc(doc: DrawDoc, surfaces: SurfaceStore): Promise<void> {
  const ids = new Set(doc.layers.filter((l) => l.kind === 'raster').map((l) => l.id));
  if (doc.selection?.maskSurfaceId) ids.add(doc.selection.maskSurfaceId);
  const blobs: Record<string, Blob> = {};
  for (const id of ids) {
    const s = surfaces.get(id);
    if (s) blobs[id] = await surfaceToBlob(s);
  }
  const record: DocRecord = { id: doc.id, name: doc.name, updatedAt: doc.updatedAt, ...(doc.source ? { source: doc.source } : {}), doc, blobs };
  await tx('readwrite', (store) => store.put(record));
}

/** Load a doc and rebuild its SurfaceStore; null when absent. */
export async function loadDoc(id: string): Promise<{ doc: DrawDoc; surfaces: SurfaceStore } | null> {
  const record = await tx<DocRecord | undefined>('readonly', (store) => store.get(id) as IDBRequest<DocRecord | undefined>);
  if (!record) return null;
  const surfaces = createSurfaceStore();
  for (const [sid, blob] of Object.entries(record.blobs ?? {})) {
    const img = await decode(blob);
    const layer = record.doc.layers.find((l) => l.id === sid);
    const w = layer && layer.kind === 'raster' ? layer.width : img.width;
    const h = layer && layer.kind === 'raster' ? layer.height : img.height;
    const c = surfaces.ensure(sid, w, h);
    ctx2d(c).drawImage(img, 0, 0);
    img.close?.();
  }
  // Raster layers saved before they had pixels get an empty surface.
  for (const l of record.doc.layers) if (l.kind === 'raster' && !surfaces.get(l.id)) surfaces.ensure(l.id, l.width, l.height);
  return { doc: record.doc, surfaces };
}

/** Saved docs, most recently updated first (doc metadata only). */
export async function listDocs(): Promise<{ id: string; name: string; updatedAt: number; source?: DrawDoc['source'] }[]> {
  const all = await tx<DocRecord[]>('readonly', (store) => store.getAll() as IDBRequest<DocRecord[]>);
  return (all ?? [])
    .map((r) => ({ id: r.id, name: r.name, updatedAt: r.updatedAt, ...(r.source ? { source: r.source } : {}) }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Remove a saved doc (not in the frozen contract; used by the studio's "delete draft"). */
export async function deleteSavedDoc(id: string): Promise<void> {
  await tx('readwrite', (store) => store.delete(id));
}

/** True for URLs that cannot taint a canvas: data:, blob:, or same-origin. */
export function isCanvasSafeUrl(src: string): boolean {
  if (/^data:image\//i.test(src) || /^blob:/i.test(src)) return true;
  if (typeof location === 'undefined') return false;
  try { return new URL(src, location.href).origin === location.origin; } catch { return false; }
}

/**
 * Import an image as a new raster layer (above `o.above` or the active layer).
 * fit 'contain' (default): whole image inside the doc, centred; 'cover': fills the doc, cropped to it;
 * 'none': natural size, centred. Rejects cross-origin URLs (they would taint the canvas).
 */
export async function importImageAsLayer(doc: DrawDoc, surfaces: SurfaceStore, src: string, o?: { name?: string; fit?: 'contain' | 'cover' | 'none'; above?: string }): Promise<{ doc: DrawDoc; layerId: string }> {
  if (!isCanvasSafeUrl(src)) throw new Error('Only data:, blob: or same-origin images can be imported (cross-origin would taint the canvas)');
  const img = await loadImage(src);
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  if (!iw || !ih) throw new Error('Image has no size');
  const fit = o?.fit ?? 'contain';
  const s = fit === 'none' ? 1 : fit === 'contain' ? Math.min(doc.width / iw, doc.height / ih) : Math.max(doc.width / iw, doc.height / ih);
  const dw = iw * s, dh = ih * s;
  const dx = (doc.width - dw) / 2, dy = (doc.height - dh) / 2;
  // Layer rect: the drawn image, clipped to the doc for 'cover'.
  let x = Math.round(dx), y = Math.round(dy), w = Math.max(1, Math.round(dw)), h = Math.max(1, Math.round(dh));
  if (fit === 'cover') { x = 0; y = 0; w = doc.width; h = doc.height; }
  const fileName = (() => { try { return decodeURIComponent(new URL(src, 'http://x/').pathname.split('/').pop() ?? ''); } catch { return ''; } })();
  const name = o?.name ?? (src.startsWith('data:') || !fileName ? 'Image' : fileName.replace(/\.[a-z0-9]+$/i, ''));
  const added = addLayer(doc, 'raster', { name, x, y, width: w, height: h, origin: { by: 'import', at: Date.now() } }, o?.above ? { above: o.above } : undefined);
  const c = surfaces.ensure(added.layer.id, w, h);
  const ctx = ctx2d(c);
  ctx.clearRect(0, 0, w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, dx - x, dy - y, dw, dh);
  return { doc: added.doc, layerId: added.layer.id };
}
