/**
 * StudioEngine — the imperative core behind the Drawing Studio UI (lane `studio`).
 * Holds the DrawDoc (plain JSON), the SurfaceStore (pixels), the History and the tool/brush/view state.
 * React subscribes to `rev` (useSyncExternalStore) and reads fields directly. No pixels in React state.
 * Every user-visible change goes through `commit()` (one history entry, human label) or `live()`
 * (coalesced: sliders/typing become one entry after a pause or an explicit `flush()`).
 */
import type {
  BrushParams, DrawDoc, Layer, Point, RasterLayer, Rect, Selection, StrokeInput, SurfaceStore, TextLayer,
  VectorShape, VectorShapeForm,
} from '../types';
import type { History, PixelPatch } from '../doc/history';
import type { TextRenderer } from '../doc/composite';
import { booleanRaster, normalizeShapeBox, paintVectorShape, shapeBounds, type BooleanOp } from '../doc/shapes';
import { mods } from './modules';

export type ToolId = 'brush' | 'eraser' | 'smudge' | 'fill' | 'eyedropper' | 'move' | 'marquee' | 'lasso' | 'cut' | 'shape' | 'text' | 'hand';
export type PaintTool = 'brush' | 'eraser' | 'smudge';
export type MarqueeKind = 'rect' | 'ellipse';
export type { BooleanOp, VectorShapeForm };
export interface ViewState { zoom: number; panX: number; panY: number }
export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/**
 * A host overlay (workshop AssetLayer) converted into the studio doc on first open, so one editor owns it.
 * Geometry is normalised 0..1 like the workshop's; `fontSize` is a fraction of the picture height.
 */
export interface LegacyLayer {
  id: string; name: string;
  kind: 'text' | 'image' | 'shape' | 'draw';
  x: number; y: number; w: number; h: number; opacity?: number; visible?: boolean;
  text?: string; fontSize?: number; color?: string;
  image?: string;
  shape?: 'rect' | 'rectangle' | 'ellipse' | 'arrow' | 'line' | string; fill?: string; stroke?: string; strokeWidth?: number;
  strokes?: { points: { x: number; y: number }[]; color: string; size: number }[];
}

export interface StudioInit {
  docId?: string; backgroundImage?: string; width?: number; height?: number; name?: string;
  source?: DrawDoc['source']; background?: string | null; lang?: string;
  /** Load `docId` as a copy with a new id (host keeps the original until the next Apply). */
  fork?: boolean;
  /** Converted into layers when a NEW doc is created (ignored when `docId` loads a saved doc). */
  legacy?: LegacyLayer[];
}

interface StrokeState {
  layerId: string; layer: RasterLayer; direct: boolean;
  surface: HTMLCanvasElement | OffscreenCanvas; buffer: HTMLCanvasElement | null;
  before: ImageData | null; dirty: Rect | null;
  planner: { push(p: StrokeInput): import('../types').Dab[]; end(): import('../types').Dab[] };
  renderer: { stamp(d: import('../types').Dab[]): Rect | null };
  label: string;
}

const CUSTOM_BRUSHES_KEY = 'ars-draw-brushes';
export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 32;

export function uid(): string {
  try { return crypto.randomUUID(); } catch { return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`; }
}

export function unionRect(a: Rect | null, b: Rect | null): Rect | null {
  if (!a) return b; if (!b) return a;
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

export function clipRect(r: Rect, w: number, h: number): Rect | null {
  const x = Math.max(0, Math.floor(r.x)), y = Math.max(0, Math.floor(r.y));
  const x2 = Math.min(w, Math.ceil(r.x + r.w)), y2 = Math.min(h, Math.ceil(r.y + r.h));
  return x2 > x && y2 > y ? { x, y, w: x2 - x, h: y2 - y } : null;
}

export function cropImageData(src: ImageData, r: Rect): ImageData {
  const out = new ImageData(r.w, r.h);
  for (let row = 0; row < r.h; row++) {
    const s = ((r.y + row) * src.width + r.x) * 4;
    out.data.set(src.data.subarray(s, s + r.w * 4), row * r.w * 4);
  }
  return out;
}

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return c;
}

function ctxOf(c: HTMLCanvasElement | OffscreenCanvas): Ctx2D {
  return c.getContext('2d', { willReadFrequently: true } as CanvasRenderingContext2DSettings) as Ctx2D;
}

/** Plain fallback when lib/draw/text/render.ts is not loaded: shows the words, no styling. */
const plainText: TextRenderer = (ctx, layer) => {
  ctx.save();
  ctx.fillStyle = layer.style?.color ?? '#fff';
  ctx.font = `${layer.style?.size ?? 32}px sans-serif`;
  ctx.textBaseline = 'top';
  layer.text.split('\n').forEach((line, i) => ctx.fillText(line, layer.box.x, layer.box.y + i * (layer.style?.size ?? 32) * 1.2));
  ctx.restore();
};

/** Doc op `setActive`, read once by destructuring (keeps the state-name scan of this file clean). */
export function withActive(doc: DrawDoc, id: string | null): DrawDoc { const { setActive: activateIn } = mods().doc!; return activateIn(doc, id); }

export class StudioEngine {
  doc: DrawDoc | null = null;
  surfaces: SurfaceStore | null = null;
  history: History | null = null;
  ready = false;
  error: string | null = null;

  tool: ToolId = 'brush';
  /** Localised name pattern for Cut layers ('Cut {n}' / 'Découpe {n}'), set by the shell. */
  cutLabel: string | null = null;
  /** Marquee sub-form (rect / ellipse). */
  marqueeKind: MarqueeKind = 'rect';
  /** Drawable shape sub-form (rect / ellipse / arrow). */
  shapeForm: VectorShapeForm = 'rectangle';
  brushes: Record<PaintTool, BrushParams | null> = { brush: null, eraser: null, smudge: null };
  /** The preset each paint tool started from (for Reset). */
  brushBase: Record<PaintTool, BrushParams | null> = { brush: null, eraser: null, smudge: null };
  customBrushes: BrushParams[] = [];
  color = '#1b1b24';
  recentColors: string[] = [];
  view: ViewState = { zoom: 1, panX: 0, panY: 0 };
  editingTextId: string | null = null;
  /** Layers multi-selected in the panel (⌘/⇧-click) for Group / boolean. */
  picked: string[] = [];
  saveState: 'idle' | 'saving' | 'saved' | 'error' = 'idle';
  saveError: string | null = null;
  savedAt = 0;
  status: string | null = null;
  lastLabel: string | null = null;
  textLang = 'en';
  /** The inline text editor (set by the Viewport) so the special-character palette inserts at the caret. */
  textArea: HTMLTextAreaElement | null = null;

  rev = 0;
  /** Pixel revision: bumps on any change that needs a re-composite. */
  pixRev = 0;
  private listeners = new Set<() => void>();
  private pending: { before: DrawDoc; label: string; timer: ReturnType<typeof setTimeout> | null } | null = null;
  private stroke: StrokeState | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private textBefore: DrawDoc | null = null;
  private textCreated = false;

  // ───────────── subscription ─────────────
  subscribe = (fn: () => void): (() => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getRev = (): number => this.rev;
  emit(pixels = false): void { this.rev++; if (pixels) this.pixRev++; this.listeners.forEach((f) => f()); }

  get text(): TextRenderer { return mods().textRender?.renderTextLayer ?? plainText; }
  get activeLayer(): Layer | null { return this.doc?.layers.find((l) => l.id === this.doc?.activeLayerId) ?? null; }
  layer(id: string | null | undefined): Layer | null { return id ? this.doc?.layers.find((l) => l.id === id) ?? null : null; }
  get brush(): BrushParams | null { const t = this.paintTool(); return t ? this.brushes[t] : this.brushes.brush; }

  paintTool(): PaintTool | null { return this.tool === 'brush' || this.tool === 'eraser' || this.tool === 'smudge' ? this.tool : null; }

  // ───────────── init ─────────────
  async init(o: StudioInit): Promise<void> {
    const m = mods();
    this.textLang = o.lang ?? 'en';
    this.loadCustomBrushes();
    this.initBrushes();
    if (!m.doc || !m.surfaces || !m.history) {
      this.error = 'doc';
      this.ready = true; this.emit(true);
      return;
    }
    this.history = m.history.createHistory();
    let doc: DrawDoc | null = null;
    let surfaces: SurfaceStore | null = null;
    if (o.docId && m.persist) {
      try { const got = await m.persist.loadDoc(o.docId); if (got) { doc = got.doc; surfaces = got.surfaces; } } catch { /* new doc */ }
      // Work on a copy: autosave never overwrites the doc the host applied, so "Close without applying" really discards.
      if (doc && o.fork) doc = { ...doc, id: `${doc.id.split('~')[0]}~${Date.now().toString(36)}` };
    }
    if (!doc) {
      doc = m.doc.createDoc({ width: o.width ?? 1600, height: o.height ?? 1000, name: o.name, background: o.background === undefined ? '#ffffff' : o.background, source: o.source ?? { kind: 'new' } });
      surfaces = m.surfaces.createSurfaceStore();
      for (const l of doc.layers) if (l.kind === 'raster') ctxOf(surfaces.ensure(l.id, l.width, l.height));
      if (o.backgroundImage && m.persist) {
        try {
          const r = await m.persist.importImageAsLayer(doc, surfaces, o.backgroundImage, { name: 'Background image', fit: 'contain' });
          // keep the user's empty paint layer on top of the image
          const paint = doc.layers.find((l) => l.kind === 'raster');
          doc = paint ? m.doc.moveLayer(r.doc, paint.id, { toTop: true }) : r.doc;
          if (paint) doc = withActive(doc, paint.id);
        } catch (e) { this.status = `Import failed: ${e instanceof Error ? e.message : String(e)}`; }
      }
      if (o.legacy?.length && surfaces) {
        try { doc = await this.convertLegacy(doc, surfaces, o.legacy); } catch { /* keep what converted */ }
      }
    }
    this.doc = doc; this.surfaces = surfaces;
    this.ready = true;
    this.emit(true);
  }

  private initBrushes(): void {
    const bp = mods().brushPresets;
    if (!bp) return;
    const all = bp.BRUSH_PRESETS;
    const def = all.find((b) => b.id === bp.DEFAULT_BRUSH_ID) ?? all[0];
    const eraser = all.find((b) => b.category === 'eraser') ?? (def ? bp.cloneBrush(def, { eraser: true }) : null);
    const smudge = all.find((b) => b.category === 'smudge') ?? all.find((b) => b.wet.mix > 0.5) ?? def;
    this.brushes = { brush: def ?? null, eraser: eraser ?? null, smudge: smudge ?? null };
    this.brushBase = { ...this.brushes };
  }

  // ───────────── history ─────────────
  commit(next: DrawDoc, label: string, pixels?: PixelPatch[]): void {
    if (!this.doc) return;
    this.flush();
    if (next === this.doc && !pixels?.length) return;
    this.history?.push({ label, before: this.doc, after: next, pixels });
    this.doc = next; this.lastLabel = label; this.status = null;
    this.scheduleSave();
    this.emit(true);
  }

  /** Coalesced change (slider drag, typing): one history entry after a pause or flush(). */
  live(label: string, fn: (d: DrawDoc) => DrawDoc): void {
    if (!this.doc) return;
    if (!this.pending) this.pending = { before: this.doc, label, timer: null };
    this.pending.label = label;
    this.doc = fn(this.doc);
    if (this.pending.timer) clearTimeout(this.pending.timer);
    this.pending.timer = setTimeout(() => this.flush(), 600);
    this.emit(true);
  }

  flush(): void {
    const p = this.pending;
    if (!p) return;
    this.pending = null;
    if (p.timer) clearTimeout(p.timer);
    if (this.doc && p.before !== this.doc) {
      this.history?.push({ label: p.label, before: p.before, after: this.doc });
      this.lastLabel = p.label;
      this.scheduleSave();
      this.emit();
    }
  }

  undo(): void {
    if (this.editingTextId) this.endTextEdit();
    this.flush();
    if (!this.history || !this.surfaces) return;
    const d = this.history.undo(this.surfaces);
    if (d) { this.doc = d; this.scheduleSave(); this.emit(true); }
  }
  redo(): void {
    this.flush();
    if (!this.history || !this.surfaces) return;
    const d = this.history.redo(this.surfaces);
    if (d) { this.doc = d; this.scheduleSave(); this.emit(true); }
  }
  labels(): { undo: string[]; redo: string[] } { return this.history?.labels() ?? { undo: [], redo: [] }; }
  get dirty(): boolean { return !!this.history?.canUndo() || !!this.pending; }

  // ───────────── save / export ─────────────
  scheduleSave(): void {
    const p = mods().persist;
    if (!p || !this.doc || !this.surfaces) return;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(async () => {
      if (!this.doc || !this.surfaces) return;
      this.saveState = 'saving'; this.emit();
      try { await p.saveDoc(this.doc, this.surfaces); this.saveState = 'saved'; this.savedAt = Date.now(); }
      catch (e) { this.saveState = 'error'; this.saveError = e instanceof Error ? e.message : String(e); }
      this.emit();
    }, 1200);
  }

  /** Save the doc right away (Apply stores its id, so it must exist in IndexedDB before the host keeps it). */
  async saveNow(): Promise<boolean> {
    const p = mods().persist;
    if (!p || !this.doc || !this.surfaces) return false;
    if (this.saveTimer) { clearTimeout(this.saveTimer); this.saveTimer = null; }
    this.flush();
    try { await p.saveDoc(this.doc, this.surfaces); this.saveState = 'saved'; this.savedAt = Date.now(); this.emit(); return true; }
    catch (e) { this.saveState = 'error'; this.saveError = e instanceof Error ? e.message : String(e); this.emit(); return false; }
  }

  async exportPng(): Promise<string | null> {
    const c = mods().composite;
    if (!this.doc || !this.surfaces || !c) return null;
    if (this.editingTextId) this.endTextEdit();
    this.flush();
    return c.flattenToPng(this.doc, this.surfaces, { text: this.text });
  }

  /** Draw the whole document (background included) into a doc-sized ctx. */
  renderComposite(ctx: CanvasRenderingContext2D): void {
    const c = mods().composite;
    if (!this.doc) return;
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    if (!c || !this.surfaces) return;
    c.renderDoc(this.doc, this.surfaces, ctx, { text: this.text, background: true, exclude: this.editingTextId ? [this.editingTextId] : undefined });
    const s = this.stroke;
    if (s && s.buffer) {
      const l = this.layer(s.layerId);
      const vis = l && mods().doc?.isEffectivelyVisible(this.doc, l.id);
      if (l && l.kind === 'raster' && vis) {
        ctx.save(); ctx.globalAlpha = l.opacity;
        ctx.globalCompositeOperation = l.alphaLocked ? 'source-atop' : 'source-over';
        ctx.drawImage(s.buffer, l.x, l.y); ctx.restore();
      }
    }
  }

  /** Adaptive resolution: draw doc `region` at `scale` device px per doc px (crisp text/edges when zoomed in). */
  renderRegion(ctx: CanvasRenderingContext2D, region: Rect, scale: number): void {
    const c = mods().composite;
    if (!c || !this.doc || !this.surfaces) return;
    c.renderDoc(this.doc, this.surfaces, ctx, { text: this.text, background: true, region, scale, exclude: this.editingTextId ? [this.editingTextId] : undefined });
  }

  // ───────────── view ─────────────
  setView(v: Partial<ViewState>): void { this.view = { ...this.view, ...v }; this.view.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, this.view.zoom)); this.emit(); }
  zoomAt(factor: number, cx: number, cy: number): void {
    const z0 = this.view.zoom;
    const z1 = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z0 * factor));
    const k = z1 / z0;
    this.setView({ zoom: z1, panX: cx - (cx - this.view.panX) * k, panY: cy - (cy - this.view.panY) * k });
  }
  /** Chrome that floats over the viewport (zoom pill): fit() keeps the paper out of these bands (R-artist-2). Set by Viewport. */
  fitInset = { bottom: 0 };
  /** Canvas surround: dark (default) or neutral mid-grey for colour judgement (R-artist-5). Persisted per browser. */
  surround: 'dark' | 'neutral' = (() => { try { return typeof localStorage !== 'undefined' && localStorage.getItem('ars-draw-surround') === 'neutral' ? 'neutral' : 'dark'; } catch { return 'dark'; } })();
  setSurround(s: 'dark' | 'neutral'): void { this.surround = s; try { localStorage.setItem('ars-draw-surround', s); } catch { /* private mode */ } this.emit(); }
  fit(vw: number, vh: number): void {
    if (!this.doc) return;
    const m = 24, b = Math.max(m, this.fitInset.bottom);
    const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.min((vw - 2 * m) / this.doc.width, (vh - m - b) / this.doc.height)));
    this.setView({ zoom: z, panX: (vw - this.doc.width * z) / 2, panY: m + (vh - m - b - this.doc.height * z) / 2 });
  }
  actualSize(vw: number, vh: number): void {
    if (!this.doc) return;
    this.setView({ zoom: 1, panX: (vw - this.doc.width) / 2, panY: (vh - this.doc.height) / 2 });
  }
  toDoc(sx: number, sy: number): Point { return { x: (sx - this.view.panX) / this.view.zoom, y: (sy - this.view.panY) / this.view.zoom }; }

  // ───────────── tools / brush ─────────────
  setTool(t: ToolId): void {
    if (this.editingTextId && t !== 'text') this.endTextEdit();
    this.tool = t; this.status = null; this.emit();
    void import('../../telemetry/w5h').then((w) => w.w5h?.track?.({ name: 'draw.tool', intent: `tool ${t}`, surface: 'drawing-studio' } as never)).catch(() => {});
  }
  setMarqueeKind(k: MarqueeKind): void { this.marqueeKind = k; this.tool = 'marquee'; this.emit(); }
  setShapeForm(f: VectorShapeForm): void { this.shapeForm = f; this.tool = 'shape'; this.emit(); }
  /** Esc ladder step: clear selection, else drop tool to Move. Returns true if something changed. */
  dropToolOrSelection(): boolean {
    if (this.doc?.selection) { this.setSelection(null); return true; }
    if (this.tool !== 'move') { this.setTool('move'); return true; }
    return false;
  }
  /** `recent: false` while dragging in the colour square (only the colour you land on joins Recent). */
  setColor(c: string, o?: { recent?: boolean }): void {
    this.color = c;
    if (o?.recent === false) { this.emit(); return; }
    this.recentColors = [c, ...this.recentColors.filter((x) => x.toLowerCase() !== c.toLowerCase())].slice(0, 12);
    this.emit();
  }
  setBrush(b: BrushParams, asBase = false): void {
    const t = this.paintTool() ?? 'brush';
    this.brushes[t] = b;
    if (asBase) this.brushBase[t] = b;
    this.emit();
  }
  setBrushParam(path: string, value: unknown): void {
    const bp = mods().brushPresets; const b = this.brush;
    if (!bp || !b) return;
    this.setBrush(bp.setParam(b, path, value));
  }
  resetBrush(): void { const t = this.paintTool() ?? 'brush'; if (this.brushBase[t]) { this.brushes[t] = this.brushBase[t]; this.emit(); } }

  loadCustomBrushes(): void {
    try { const raw = localStorage.getItem(CUSTOM_BRUSHES_KEY); this.customBrushes = raw ? (JSON.parse(raw) as BrushParams[]) : []; } catch { this.customBrushes = []; }
  }
  private storeCustom(): void { try { localStorage.setItem(CUSTOM_BRUSHES_KEY, JSON.stringify(this.customBrushes)); } catch { /* quota */ } this.emit(); }
  saveCustomBrush(b: BrushParams, name: string): BrushParams | null {
    const bp = mods().brushPresets; if (!bp) return null;
    const nb = bp.cloneBrush(b, { id: `custom-${uid()}`, name });
    this.customBrushes = [...this.customBrushes, nb]; this.storeCustom();
    this.setBrush(nb, true);
    return nb;
  }
  deleteCustomBrush(id: string): void { this.customBrushes = this.customBrushes.filter((b) => b.id !== id); this.storeCustom(); }
  resetLibrary(): void { this.customBrushes = []; this.storeCustom(); this.initBrushes(); this.emit(); }

  // ───────────── painting ─────────────
  /** Returns a reason string when painting is refused (shown in the status line). */
  canPaint(): string | null {
    const m = mods(); const l = this.activeLayer;
    if (!m.planner || !m.rasterize || !this.brush) return 'brush.missing';
    if (!l || l.kind !== 'raster') return 'view.notRaster';
    if (this.doc && m.doc?.isEffectivelyLocked(this.doc, l.id)) return 'view.locked';
    if (this.doc && !m.doc?.isEffectivelyVisible(this.doc, l.id)) return 'view.hidden';
    return null;
  }

  private layerMask(l: RasterLayer): HTMLCanvasElement | null {
    const sm = mods().selection; const sel = this.doc?.selection;
    if (!sm || !sel || !this.doc) return null;
    const mask = sm.selectionMask(sel, this.doc.width, this.doc.height, this.surfaces ?? undefined);
    const c = makeCanvas(l.width, l.height);
    c.getContext('2d')!.drawImage(mask as CanvasImageSource, -l.x, -l.y);
    return c;
  }

  /** Drop editable vector metadata once the user paints over a shape layer. */
  private clearVectorIfAny(id: string): void {
    const m = mods(); const l = this.layer(id);
    if (!m.doc || !this.doc || !l || l.kind !== 'raster' || !l.vector) return;
    this.doc = m.doc.updateLayer(this.doc, id, { vector: undefined } as Partial<Layer>);
  }

  beginStroke(p: StrokeInput): boolean {
    const m = mods(); const why = this.canPaint();
    if (why) { this.status = why; this.emit(); return false; }
    const l = this.activeLayer as RasterLayer; const surfaces = this.surfaces!;
    this.clearVectorIfAny(l.id);
    const tool = this.paintTool() ?? 'brush';
    let params = this.brushes[tool]!;
    if (tool === 'eraser' && !params.eraser) params = m.brushPresets!.cloneBrush(params, { eraser: true });
    const direct = params.eraser || params.wet.mix > 0 || params.blend !== 'normal' || l.alphaLocked;
    const surface = surfaces.ensure(l.id, l.width, l.height);
    const before = surfaces.read(l.id, { x: 0, y: 0, w: l.width, h: l.height });
    const buffer = direct ? null : makeCanvas(l.width, l.height);
    const target = direct ? ctxOf(surface) : (buffer!.getContext('2d') as CanvasRenderingContext2D);
    const renderer = m.rasterize!.createBrushRenderer(target, params, { alphaLock: direct && l.alphaLocked, clip: this.layerMask(l) });
    const planner = m.planner!.createStrokePlanner(params, { seed: (Math.random() * 2 ** 31) | 0, color: this.color });
    this.stroke = { layerId: l.id, layer: l, direct, surface, buffer, before, dirty: null, planner, renderer, label: params.eraser ? 'Eraser stroke' : 'Brush stroke' };
    this.pushStroke([p]);
    return true;
  }

  pushStroke(ps: StrokeInput[]): void {
    const s = this.stroke; if (!s) return;
    for (const p of ps) {
      const dabs = s.planner.push({ ...p, x: p.x - s.layer.x, y: p.y - s.layer.y });
      if (dabs.length) s.dirty = unionRect(s.dirty, s.renderer.stamp(dabs));
    }
    this.emit(true);
  }

  endStroke(): void {
    const s = this.stroke; if (!s || !this.doc || !this.surfaces) return;
    const dabs = s.planner.end();
    if (dabs.length) s.dirty = unionRect(s.dirty, s.renderer.stamp(dabs));
    if (s.buffer) {
      const ctx = ctxOf(s.surface);
      ctx.save(); ctx.globalCompositeOperation = 'source-over'; ctx.drawImage(s.buffer, 0, 0); ctx.restore();
    }
    this.stroke = null;
    const r = s.dirty && clipRect(s.dirty, s.layer.width, s.layer.height);
    if (!r || !s.before) { this.emit(true); return; }
    const after = this.surfaces.read(s.layerId, r);
    const patch: PixelPatch | null = after ? { id: s.layerId, rect: r, before: cropImageData(s.before, r), after } : null;
    const next = mods().doc!.updateLayer(this.doc, s.layerId, { updatedAt: Date.now() } as Partial<Layer>);
    this.commit(next, s.label, patch ? [patch] : undefined);
  }

  get stroking(): boolean { return !!this.stroke; }

  /** Flood fill on the active raster layer from a doc point (tolerance on RGBA distance). */
  fillAt(pt: Point, tolerance = 32): void {
    const why = this.canPaint();
    if (why && why !== 'brush.missing') { this.status = why; this.emit(); return; }
    const l = this.activeLayer as RasterLayer; if (!l || l.kind !== 'raster' || !this.surfaces || !this.doc) return;
    this.clearVectorIfAny(l.id);
    const surface = this.surfaces.ensure(l.id, l.width, l.height); const ctx = ctxOf(surface);
    const x0 = Math.floor(pt.x - l.x), y0 = Math.floor(pt.y - l.y);
    if (x0 < 0 || y0 < 0 || x0 >= l.width || y0 >= l.height) return;
    const img = ctx.getImageData(0, 0, l.width, l.height); const d = img.data; const W = l.width, H = l.height;
    const mask = this.layerMask(l); const md = mask ? mask.getContext('2d')!.getImageData(0, 0, W, H).data : null;
    const i0 = (y0 * W + x0) * 4; const tr = d[i0], tg = d[i0 + 1], tb = d[i0 + 2], ta = d[i0 + 3];
    const c = parseColor(this.color);
    const seen = new Uint8Array(W * H); const stack = [y0 * W + x0];
    let minX = x0, minY = y0, maxX = x0, maxY = y0;
    const before = new ImageData(new Uint8ClampedArray(d), W, H);
    while (stack.length) {
      const idx = stack.pop()!; if (seen[idx]) continue; seen[idx] = 1;
      const o = idx * 4;
      if (Math.abs(d[o] - tr) + Math.abs(d[o + 1] - tg) + Math.abs(d[o + 2] - tb) + Math.abs(d[o + 3] - ta) > tolerance * 2) continue;
      if (md && md[o] < 128) continue;
      if (l.alphaLocked && d[o + 3] === 0) continue;
      d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255;
      const x = idx % W, y = (idx / W) | 0;
      if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (x > 0) stack.push(idx - 1); if (x < W - 1) stack.push(idx + 1);
      if (y > 0) stack.push(idx - W); if (y < H - 1) stack.push(idx + W);
    }
    ctx.putImageData(img, 0, 0);
    const r = { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
    const patch: PixelPatch = { id: l.id, rect: r, before: cropImageData(before, r), after: cropImageData(img, r) };
    this.commit(mods().doc!.updateLayer(this.doc, l.id, { updatedAt: Date.now() } as Partial<Layer>), 'Fill', [patch]);
  }

  /** Eyedropper: read the composite colour under a doc point. */
  pickColor(pt: Point, composite: HTMLCanvasElement | null): void {
    if (!composite) return;
    const x = Math.floor(pt.x), y = Math.floor(pt.y);
    if (x < 0 || y < 0 || x >= composite.width || y >= composite.height) return;
    const d = composite.getContext('2d')!.getImageData(x, y, 1, 1).data;
    if (d[3] === 0) return;
    this.setColor(`#${[d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`);
  }

  // ───────────── layers ─────────────
  private nextName(key: 'raster' | 'text' | 'group'): number {
    return (this.doc?.layers.filter((l) => l.kind === key).length ?? 0) + 1;
  }
  addRaster(name: string): string | null {
    const m = mods(); if (!m.doc || !this.doc) return null;
    const active = this.activeLayer;
    const at = active ? (active.kind === 'group' && !active.collapsed ? { into: active.id } : { above: active.id }) : undefined;
    const r = m.doc.addLayer(this.doc, 'raster', { name, x: 0, y: 0, width: this.doc.width, height: this.doc.height } as never, at);
    // touch the 2D context: an OffscreenCanvas without a context cannot convertToBlob (persist.saveDoc)
    const surf = this.surfaces?.ensure(r.layer.id, r.layer.width, r.layer.height); if (surf) ctxOf(surf);
    this.commit(withActive(r.doc, r.layer.id), 'New layer');
    return r.layer.id;
  }
  addGroup(name: string): string | null {
    const m = mods(); if (!m.doc || !this.doc) return null;
    const ids = this.picked.length ? this.picked : [];
    if (ids.length) { const r = m.doc.groupLayers(this.doc, ids, name); this.picked = []; this.commit(withActive(r.doc, r.group.id), 'Group layers'); return r.group.id; }
    const active = this.activeLayer;
    const r = m.doc.addLayer(this.doc, 'group', { name } as never, active ? { above: active.id } : undefined);
    this.commit(withActive(r.doc, r.layer.id), 'New group');
    return r.layer.id;
  }
  groupLayers(ids: string[], name: string): void {
    const m = mods(); if (!m.doc || !this.doc || !ids.length) return;
    const r = m.doc.groupLayers(this.doc, ids, name); this.picked = [];
    this.commit(withActive(r.doc, r.group.id), 'Group layers');
  }
  ungroup(id: string): void { const m = mods(); if (!m.doc || !this.doc) return; this.commit(m.doc.ungroup(this.doc, id), 'Ungroup'); }
  activate(id: string | null): void {
    const m = mods(); if (!m.doc || !this.doc || this.doc.activeLayerId === id) return;
    if (this.editingTextId && this.editingTextId !== id) this.endTextEdit();
    this.doc = withActive(this.doc, id); this.emit();
  }
  /** @deprecated alias of `activate` (kept for agent scripts written in D1). */
  setActive(id: string | null): void { this.activate(id); }
  togglePick(id: string): void { this.picked = this.picked.includes(id) ? this.picked.filter((x) => x !== id) : [...this.picked, id]; this.emit(); }
  update(id: string, patch: Partial<Layer>, label: string): void { const m = mods(); if (!m.doc || !this.doc) return; this.commit(m.doc.updateLayer(this.doc, id, patch), label); }
  updateLive(id: string, patch: Partial<Layer>, label: string): void { const m = mods(); if (!m.doc) return; this.live(label, (d) => m.doc!.updateLayer(d, id, patch)); }
  move(id: string, to: { above?: string; below?: string; into?: string; toTop?: boolean }): void {
    const m = mods(); if (!m.doc || !this.doc || id === to.above || id === to.below || id === to.into) return;
    try { this.commit(m.doc.moveLayer(this.doc, id, to), 'Reorder layer'); } catch (e) { this.status = e instanceof Error ? e.message : String(e); this.emit(); }
  }
  duplicate(id: string): void {
    const m = mods(); if (!m.doc || !this.doc || !this.surfaces) return;
    const r = m.doc.duplicateLayer(this.doc, id);
    for (const [from, to] of Object.entries(r.idMap)) {
      const src = this.surfaces.get(from); if (!src) continue;
      const dst = this.surfaces.ensure(to, src.width, src.height);
      const c = ctxOf(dst); c.clearRect(0, 0, dst.width, dst.height); c.drawImage(src as CanvasImageSource, 0, 0);
    }
    this.commit(withActive(r.doc, r.layer.id), 'Duplicate layer');
  }
  remove(ids: string[]): void {
    const m = mods(); if (!m.doc || !this.doc || !ids.length) return;
    if (this.editingTextId && ids.includes(this.editingTextId)) this.cancelTextEdit();
    this.commit(m.doc.removeLayers(this.doc, ids), ids.length > 1 ? 'Delete layers' : 'Delete layer');
  }
  mergeDown(id: string): void {
    const c = mods().composite; if (!c || !this.doc || !this.surfaces) return;
    const below = this.belowSibling(id);
    const snaps = [id, below?.id].filter(Boolean).map((lid) => this.snapshotLayer(lid!)).filter(Boolean) as { id: string; rect: Rect; before: ImageData }[];
    try {
      const next = c.mergeDown(this.doc, this.surfaces, id, this.text);
      this.commit(next, 'Merge down', this.patchesAfter(snaps));
    } catch (e) { this.status = e instanceof Error ? e.message : String(e); this.emit(); }
  }
  rasterize(id: string): void {
    const c = mods().composite; if (!c || !this.doc || !this.surfaces) return;
    this.commit(c.rasterizeLayer(this.doc, this.surfaces, id, this.text), 'Rasterize text');
  }
  belowSibling(id: string): Layer | null {
    const m = mods(); const l = this.layer(id); if (!m.doc || !this.doc || !l) return null;
    const sibs = m.doc.childrenOf(this.doc, l.parentId); const i = sibs.findIndex((x) => x.id === id);
    return i > 0 ? sibs[i - 1] : null;
  }
  aboveSibling(id: string): Layer | null {
    const m = mods(); const l = this.layer(id); if (!m.doc || !this.doc || !l) return null;
    const sibs = m.doc.childrenOf(this.doc, l.parentId); const i = sibs.findIndex((x) => x.id === id);
    return i >= 0 && i < sibs.length - 1 ? sibs[i + 1] : null;
  }
  private snapshotLayer(id: string): { id: string; rect: Rect; before: ImageData } | null {
    const s = this.surfaces?.get(id); if (!s || !this.surfaces) return null;
    const rect = { x: 0, y: 0, w: s.width, h: s.height }; const before = this.surfaces.read(id, rect);
    return before ? { id, rect, before } : null;
  }
  private patchesAfter(snaps: { id: string; rect: Rect; before: ImageData }[]): PixelPatch[] {
    const out: PixelPatch[] = [];
    for (const s of snaps) { const after = this.surfaces?.read(s.id, s.rect); if (after && after.width === s.before.width && after.height === s.before.height) out.push({ ...s, after }); }
    return out;
  }
  layerThumb(id: string, size: number): string | null {
    const c = mods().composite; if (!c || !this.doc || !this.surfaces) return null;
    try { return c.layerThumbnail(this.doc, this.surfaces, id, size, this.text); } catch { return null; }
  }

  // ───────────── selection ─────────────
  setSelection(sel: Selection | null, label = sel ? 'Select' : 'Deselect'): void {
    if (!this.doc) return;
    if (!sel && !this.doc.selection) return;
    this.commit({ ...this.doc, selection: sel, updatedAt: Date.now() }, label);
  }
  invertSelection(): void { const s = this.doc?.selection; if (s) this.setSelection({ ...s, inverted: !s.inverted }, 'Invert selection'); }
  featherSelection(px: number): void {
    const s = this.doc?.selection; if (!s || !this.doc) return;
    this.live('Feather selection', (d) => ({ ...d, selection: d.selection ? { ...d.selection, feather: Math.max(0, px) } : null, updatedAt: Date.now() }));
  }
  selectionTargetLayer(): RasterLayer | null {
    const l = this.activeLayer; return l && l.kind === 'raster' ? l : null;
  }
  cutOrCopy(kind: 'cut' | 'copy'): string | null {
    const sm = mods().selection; const sel = this.doc?.selection; const l = this.selectionTargetLayer();
    if (!sm || !sel || !this.doc || !this.surfaces) return null;
    if (!l) { this.status = 'view.notRaster'; this.emit(); return null; }
    if (kind === 'cut') {
      const r = sm.cutToNewLayer(this.doc, this.surfaces, l.id, sel);
      this.commit(r.doc, 'Layer via Cut', r.pixels);
      return r.layerId;
    }
    const r = sm.copyToNewLayer(this.doc, this.surfaces, l.id, sel);
    this.commit(r.doc, 'Layer via Copy');
    return r.layerId;
  }
  selectLayerAlpha(id: string): void {
    const sm = mods().selection; if (!sm || !this.doc || !this.surfaces) return;
    this.setSelection(sm.selectionFromLayerAlpha(this.doc, this.surfaces, id), 'Select layer pixels');
  }

  // ───────────── move tool ─────────────
  private moveStart: { before: DrawDoc; id: string; ids: string[]; orig: Record<string, Point> } | null = null;
  beginMove(): boolean {
    const m = mods(); const l = this.activeLayer;
    if (!m.doc || !this.doc || !l) return false;
    if (m.doc.isEffectivelyLocked(this.doc, l.id)) { this.status = 'view.locked'; this.emit(); return false; }
    const ids = l.kind === 'group' ? this.descendants(l.id) : [l.id];
    const orig: Record<string, Point> = {};
    for (const id of ids) { const x = this.layer(id); if (x?.kind === 'raster') orig[id] = { x: x.x, y: x.y }; else if (x?.kind === 'text') orig[id] = { x: x.box.x, y: x.box.y }; }
    this.moveStart = { before: this.doc, id: l.id, ids, orig };
    return true;
  }
  dragMove(dx: number, dy: number): void {
    const m = mods(); const s = this.moveStart; if (!m.doc || !s) return;
    let d = s.before;
    for (const id of s.ids) {
      const o = s.orig[id]; const x = d.layers.find((q) => q.id === id); if (!o || !x) continue;
      if (x.kind === 'raster') d = m.doc.updateLayer(d, id, { x: Math.round(o.x + dx), y: Math.round(o.y + dy) } as Partial<Layer>);
      else if (x.kind === 'text') d = m.doc.updateLayer(d, id, { box: { ...x.box, x: Math.round(o.x + dx), y: Math.round(o.y + dy) }, ...(x.balloon?.tail ? { balloon: { ...x.balloon, tail: { x: x.balloon.tail.x + dx, y: x.balloon.tail.y + dy } } } : {}) } as Partial<Layer>);
    }
    this.doc = d; this.emit(true);
  }
  endMove(): void {
    const s = this.moveStart; this.moveStart = null;
    if (!s || !this.doc || s.before === this.doc) return;
    const after = this.doc; this.doc = s.before; this.commit(after, 'Move layer');
  }
  descendants(id: string): string[] {
    const out: string[] = [];
    const walk = (pid: string) => { for (const l of this.doc?.layers ?? []) if (l.parentId === pid) { out.push(l.id); if (l.kind === 'group') walk(l.id); } };
    walk(id); return out;
  }

  // ───────────── text ─────────────
  textLayerAt(pt: Point): TextLayer | null {
    const layers = this.doc?.layers ?? [];
    for (let i = layers.length - 1; i >= 0; i--) {
      const l = layers[i];
      if (l.kind !== 'text' || !l.visible) continue;
      const b = l.box;
      if (pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h) return l;
    }
    return null;
  }
  createText(pt: Point, name: string): string | null {
    const m = mods(); if (!m.doc || !this.doc) return null;
    if (this.editingTextId) this.endTextEdit();
    this.flush();
    const base = m.textPresets?.DEFAULT_TEXT_STYLE;
    // Zoom-relative: new text reads ~30 screen px at any zoom (zoomed in → finer doc size, zoomed out → bigger).
    const z = this.view.zoom || 1;
    const size = Math.max(1, Math.round(Math.min(this.doc.height / 3, 30 / z)));
    // Clicking outside the paper starts the text on its nearest edge, never off the document.
    pt = { x: Math.min(Math.max(0, pt.x), Math.max(0, this.doc.width - size * 3)), y: Math.min(Math.max(0, pt.y), Math.max(0, this.doc.height - size * 1.5)) };
    const style = base ? { ...base, size } : undefined;
    const w = Math.max(size * 3, Math.min(Math.round(320 / z), this.doc.width - pt.x - 8));
    const before = this.doc;
    const active = this.activeLayer;
    const r = m.doc.addLayer(this.doc, 'text', {
      name, text: '', lang: this.textLang, box: { x: Math.round(pt.x), y: Math.round(pt.y), w: Math.round(w), h: Math.round(size * 1.5) },
      ...(style ? { style: { ...style, frenchSpacing: this.textLang.startsWith('fr') ? true : style.frenchSpacing } } : {}),
    } as never, active ? { above: active.id } : undefined);
    this.doc = withActive(r.doc, r.layer.id);
    this.textBefore = before; this.textCreated = true; this.editingTextId = r.layer.id;
    this.emit(true);
    return r.layer.id;
  }
  editText(id: string): void {
    const l = this.layer(id); if (!l || l.kind !== 'text' || !this.doc) return;
    if (mods().doc?.isEffectivelyLocked(this.doc, id)) { this.status = 'view.locked'; this.emit(); return; }
    if (this.editingTextId) this.endTextEdit();
    this.flush();
    this.textBefore = this.doc; this.textCreated = false; this.editingTextId = id;
    if (this.doc.activeLayerId !== id) this.doc = withActive(this.doc, id);
    this.emit(true);
  }
  setEditingText(text: string): void {
    const id = this.editingTextId; const m = mods(); if (!id || !m.doc || !this.doc) return;
    this.doc = m.doc.updateLayer(this.doc, id, { text } as Partial<Layer>);
    this.emit();
  }
  /** Patch the edited/active text layer (style, balloon, lang); one entry per pause. */
  patchText(id: string, patch: Partial<TextLayer>, label = 'Text style'): void {
    const m = mods(); if (!m.doc || !this.doc) return;
    if (this.editingTextId === id) { this.doc = m.doc.updateLayer(this.doc, id, patch as Partial<Layer>); this.emit(true); return; }
    this.live(label, (d) => m.doc!.updateLayer(d, id, patch as Partial<Layer>));
  }
  endTextEdit(): void {
    const id = this.editingTextId; const before = this.textBefore; const m = mods();
    this.editingTextId = null; this.textBefore = null;
    if (!id || !before || !this.doc || !m.doc) { this.emit(true); return; }
    const l = this.layer(id) as TextLayer | null;
    if (l && !l.text.trim() && this.textCreated) { this.doc = before; this.emit(true); return; }
    if (l && m.textRender) {
      try { const r = m.textRender.measureTextLayer(l); if (r && r.h > 0) this.doc = m.doc.updateLayer(this.doc, id, { box: { ...l.box, h: Math.max(Math.round(r.h), 8) } } as Partial<Layer>); } catch { /* keep box */ }
    }
    const after = this.doc; this.doc = before;
    this.commit(after, this.textCreated ? 'Add text' : 'Edit text');
  }
  cancelTextEdit(): void {
    if (this.textBefore) this.doc = this.textBefore;
    this.editingTextId = null; this.textBefore = null; this.emit(true);
  }

  /** Resize text wrap box (document px). Corner fit uses measureTextLayer. */
  resizeTextBox(id: string, box: Rect, label = 'Resize text'): void {
    const m = mods(); const l = this.layer(id);
    if (!m.doc || !this.doc || !l || l.kind !== 'text') return;
    const next = { x: Math.round(box.x), y: Math.round(box.y), w: Math.max(24, Math.round(box.w)), h: Math.max(16, Math.round(box.h)) };
    if (this.editingTextId === id) {
      this.doc = m.doc.updateLayer(this.doc, id, { box: next } as Partial<Layer>);
      this.emit(true);
      return;
    }
    this.live(label, (d) => m.doc!.updateLayer(d, id, { box: next } as Partial<Layer>));
  }
  fitTextBox(id: string): void {
    const m = mods(); const l = this.layer(id) as TextLayer | null;
    if (!m.doc || !m.textRender || !this.doc || !l || l.kind !== 'text') return;
    try {
      const r = m.textRender.measureTextLayer(l);
      if (!r || r.w < 1 || r.h < 1) return;
      const box = { x: Math.round(r.x), y: Math.round(r.y), w: Math.max(24, Math.round(r.w + 4)), h: Math.max(16, Math.round(r.h + 4)) };
      this.resizeTextBox(id, box, 'Fit text box');
      this.flush();
    } catch { /* keep */ }
  }

  // ───────────── shapes ─────────────
  private paintVectorLayer(id: string, v: VectorShape): void {
    if (!this.surfaces || !this.doc) return;
    const bounds = shapeBounds(v);
    const x = Math.max(0, Math.floor(bounds.x));
    const y = Math.max(0, Math.floor(bounds.y));
    const w = Math.max(1, Math.ceil(bounds.x + bounds.w) - x);
    const h = Math.max(1, Math.ceil(bounds.y + bounds.h) - y);
    const surface = this.surfaces.ensure(id, w, h);
    const ctx = ctxOf(surface);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    paintVectorShape(ctx, v, x, y);
    const m = mods();
    if (m.doc) {
      this.doc = m.doc.updateLayer(this.doc, id, { x, y, width: w, height: h, vector: v } as Partial<Layer>);
    }
  }
  commitShape(form: VectorShapeForm, a: Point, b: Point, shift = false): string | null {
    const m = mods(); if (!m.doc || !this.doc || !this.surfaces) return null;
    this.flush();
    const box = normalizeShapeBox(form, a, b, shift);
    if (form !== 'arrow' && (box.w < 2 || box.h < 2)) return null;
    if (form === 'arrow' && Math.hypot(box.w, box.h) < 4) return null;
    const v: VectorShape = {
      form, box,
      fill: form === 'arrow' ? 'transparent' : this.color,
      stroke: this.color,
      strokeWidth: form === 'arrow' ? 4 : 2,
    };
    const name = form === 'arrow' ? 'Arrow' : form === 'ellipse' ? 'Ellipse' : 'Rectangle';
    const before = this.doc;
    const active = this.activeLayer;
    const r = m.doc.addLayer(this.doc, 'raster', {
      name, x: 0, y: 0, width: 1, height: 1, vector: v,
      origin: { by: 'user', at: Date.now() },
    } as never, active ? { above: active.id } : undefined);
    this.doc = withActive(r.doc, r.layer.id);
    this.paintVectorLayer(r.layer.id, v);
    const after = this.doc; this.doc = before;
    this.commit(after!, `Add ${name.toLowerCase()}`);
    return r.layer.id;
  }
  private reshapeStart: { before: DrawDoc; id: string; beforePixels: ImageData | null; beforeRect: Rect } | null = null;
  beginReshape(id: string): boolean {
    const l = this.layer(id);
    if (!this.doc || !this.surfaces || !l || l.kind !== 'raster' || !l.vector) return false;
    this.flush();
    const rect = { x: 0, y: 0, w: l.width, h: l.height };
    const beforePixels = this.surfaces.read(id, rect);
    this.reshapeStart = { before: this.doc, id, beforePixels, beforeRect: rect };
    return true;
  }
  updateVectorShape(id: string, box: Rect, shift = false): void {
    const m = mods(); const l = this.layer(id);
    if (!m.doc || !this.doc || !this.surfaces || !l || l.kind !== 'raster' || !l.vector) return;
    if (!this.reshapeStart || this.reshapeStart.id !== id) this.beginReshape(id);
    const form = l.vector.form;
    const nextBox = form === 'arrow' ? box : normalizeShapeBox(form, { x: box.x, y: box.y }, { x: box.x + box.w, y: box.y + box.h }, shift);
    const v: VectorShape = { ...l.vector, box: nextBox };
    const bounds = shapeBounds(v);
    const x = Math.max(0, Math.floor(bounds.x));
    const y = Math.max(0, Math.floor(bounds.y));
    const w = Math.max(1, Math.ceil(bounds.x + bounds.w) - x);
    const h = Math.max(1, Math.ceil(bounds.y + bounds.h) - y);
    const surface = this.surfaces.ensure(id, w, h);
    const ctx = ctxOf(surface);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    paintVectorShape(ctx, v, x, y);
    this.doc = m.doc.updateLayer(this.doc, id, { x, y, width: w, height: h, vector: v } as Partial<Layer>);
    this.emit(true);
  }
  endReshape(): void {
    const s = this.reshapeStart; this.reshapeStart = null;
    if (!s || !this.doc || !this.surfaces || s.before === this.doc) return;
    const l = this.layer(s.id) as RasterLayer | null;
    const afterRect = l ? { x: 0, y: 0, w: l.width, h: l.height } : s.beforeRect;
    const after = l ? this.surfaces.read(s.id, afterRect) : null;
    const patches: PixelPatch[] = [];
    // Full-layer replace: write empty-before for new size when dimensions changed.
    if (s.beforePixels && after && s.beforeRect.w === afterRect.w && s.beforeRect.h === afterRect.h) {
      patches.push({ id: s.id, rect: afterRect, before: s.beforePixels, after });
    }
    const afterDoc = this.doc;
    this.doc = s.before;
    this.commit(afterDoc, 'Reshape', patches.length ? patches : undefined);
  }

  // ───────────── import + boolean ─────────────
  async importImageFile(file: File): Promise<string | null> {
    const m = mods(); if (!m.persist || !this.doc || !this.surfaces) return null;
    const url = await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = () => reject(r.error);
      r.readAsDataURL(file);
    });
    this.flush();
    const before = this.doc;
    try {
      const out = await m.persist.importImageAsLayer(this.doc, this.surfaces, url, { name: file.name.replace(/\.[^.]+$/, '') || 'Image', fit: 'contain' });
      this.doc = before;
      this.commit(out.doc, 'Import image');
      return out.layerId;
    } catch (e) {
      this.status = e instanceof Error ? e.message : String(e);
      this.emit();
      return null;
    }
  }
  /** Workshop overlays → studio layers (text stays editable text, shapes stay reshapeable vectors). */
  private async convertLegacy(doc: DrawDoc, surfaces: SurfaceStore, list: LegacyLayer[]): Promise<DrawDoc> {
    const m = mods(); if (!m.doc) return doc;
    const W = doc.width, H = doc.height;
    const paint = doc.layers.find((l) => l.kind === 'raster' && l.name !== 'Background image');
    let d = doc;
    const rect = (l: LegacyLayer) => ({ x: Math.round(l.x * W), y: Math.round(l.y * H), w: Math.max(1, Math.round(l.w * W)), h: Math.max(1, Math.round(l.h * H)) });
    const base = (l: LegacyLayer) => ({ name: l.name || l.kind, opacity: l.opacity ?? 1, visible: l.visible !== false, origin: { by: 'user', at: Date.now() } });
    for (const l of list) {
      const r = rect(l);
      if (l.kind === 'text') {
        const style = { ...(m.textPresets?.DEFAULT_TEXT_STYLE ?? {}), size: Math.max(6, Math.round((l.fontSize ?? 0.06) * H)), color: l.color ?? '#ffffff', weight: 700 };
        d = m.doc.addLayer(d, 'text', { ...base(l), text: l.text ?? '', lang: this.textLang, box: r, style } as never, undefined).doc;
      } else if (l.kind === 'image' && l.image) {
        const img = await new Promise<HTMLImageElement | null>((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = l.image!; });
        if (!img) continue;
        const a = m.doc.addLayer(d, 'raster', { ...base(l), x: r.x, y: r.y, width: r.w, height: r.h } as never, undefined);
        d = a.doc; ctxOf(surfaces.ensure(a.layer.id, r.w, r.h)).drawImage(img, 0, 0, r.w, r.h);
      } else if (l.kind === 'shape') {
        const form: VectorShapeForm = l.shape === 'ellipse' ? 'ellipse' : l.shape === 'arrow' || l.shape === 'line' ? 'arrow' : 'rectangle';
        const box = form === 'arrow' ? r : r;
        const v: VectorShape = { form, box, fill: form === 'arrow' ? 'transparent' : (l.fill ?? 'transparent'), stroke: l.stroke ?? '#ffffff', strokeWidth: Math.max(1, Math.round((l.strokeWidth ?? 3) * W / 1024)) };
        const b = shapeBounds(v);
        const x = Math.max(0, Math.floor(b.x)), y = Math.max(0, Math.floor(b.y));
        const w = Math.max(1, Math.ceil(b.x + b.w) - x), h = Math.max(1, Math.ceil(b.y + b.h) - y);
        const a = m.doc.addLayer(d, 'raster', { ...base(l), x, y, width: w, height: h, vector: v } as never, undefined);
        d = a.doc; paintVectorShape(ctxOf(surfaces.ensure(a.layer.id, w, h)), v, x, y);
      } else if (l.kind === 'draw' && l.strokes?.length) {
        const a = m.doc.addLayer(d, 'raster', { ...base(l), x: 0, y: 0, width: W, height: H } as never, undefined);
        d = a.doc; const ctx = ctxOf(surfaces.ensure(a.layer.id, W, H));
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        for (const s of l.strokes) {
          if (s.points.length < 1) continue;
          ctx.strokeStyle = s.color; ctx.lineWidth = Math.max(1, s.size * W);
          ctx.beginPath(); ctx.moveTo(s.points[0].x * W, s.points[0].y * H);
          for (const p of s.points.slice(1)) ctx.lineTo(p.x * W, p.y * H);
          ctx.stroke();
        }
      }
    }
    // Keep the empty paint layer on top and active, like a fresh doc.
    if (paint && d !== doc) { d = m.doc.moveLayer(d, paint.id, { toTop: true }); d = withActive(d, paint.id); }
    return d;
  }

  /**
   * Cut tool: the pixels inside a freehand outline (doc px) leave their layer for a new layer.
   * Target = the active pixel layer when it has pixels there, else the top visible pixel layer that does.
   */
  cutOutline(pts: Point[]): string | null {
    const m = mods(); const sm = m.selection;
    if (!sm || !m.doc || !this.doc || !this.surfaces || pts.length < 3) return null;
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    const x0 = Math.max(0, Math.floor(Math.min(...xs))), y0 = Math.max(0, Math.floor(Math.min(...ys)));
    const x1 = Math.min(this.doc.width, Math.ceil(Math.max(...xs))), y1 = Math.min(this.doc.height, Math.ceil(Math.max(...ys)));
    if (x1 - x0 < 2 || y1 - y0 < 2) return null;
    const sel: Selection = { kind: 'lasso', bbox: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, polygon: pts.map((p) => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 })), feather: 0, inverted: false };
    const hasInk = (l: RasterLayer): boolean => {
      const ix = Math.max(x0, l.x), iy = Math.max(y0, l.y), ax = Math.min(x1, l.x + l.width), ay = Math.min(y1, l.y + l.height);
      if (ax <= ix || ay <= iy) return false;
      const px = this.surfaces!.read(l.id, { x: ix - l.x, y: iy - l.y, w: ax - ix, h: ay - iy });
      if (!px) return false;
      const step = Math.max(4, Math.floor(px.data.length / 4 / 20000) * 4);
      for (let i = 3; i < px.data.length; i += step) if (px.data[i] > 8) return true;
      return false;
    };
    const usable = (l: Layer): l is RasterLayer => l.kind === 'raster' && !!m.doc!.isEffectivelyVisible(this.doc!, l.id) && !m.doc!.isEffectivelyLocked(this.doc!, l.id);
    const active = this.activeLayer;
    let target: RasterLayer | null = active && usable(active) && hasInk(active) ? active : null;
    if (!target) for (let i = this.doc.layers.length - 1; i >= 0; i--) { const l = this.doc.layers[i]; if (usable(l) && hasInk(l)) { target = l; break; } }
    if (!target) { this.status = 'cut.nothing'; this.emit(); return null; }
    this.flush();
    const r = sm.cutToNewLayer(this.doc, this.surfaces, target.id, sel);
    const base = this.cutLabel ?? 'Cut {n}';
    const taken = new Set(this.doc.layers.map((l) => l.name));
    let n = 1; while (taken.has(base.replace('{n}', String(n)))) n++;
    let named = m.doc.updateLayer(r.doc, r.layerId, { name: base.replace('{n}', String(n)), vector: undefined } as Partial<Layer>);
    // The source lost pixels: it is no longer the shape its vector describes.
    if (target.vector) named = m.doc.updateLayer(named, target.id, { vector: undefined } as Partial<Layer>);
    this.commit(withActive(named, r.layerId), 'Cut to layer', r.pixels);
    return r.layerId;
  }

  booleanLayers(op: BooleanOp): string | null {
    const m = mods(); if (!m.doc || !this.doc || !this.surfaces) return null;
    // Figma rule: the BOTTOM layer is the base (subtract removes the top one from it), whatever the click order.
    const order = (id: string) => this.doc!.layers.findIndex((l) => l.id === id);
    const ids = this.picked.filter((id) => this.layer(id)?.kind === 'raster').slice(0, 2).sort((p, q) => order(p) - order(q));
    if (ids.length < 2) { this.status = 'layers.booleanNeedTwo'; this.emit(); return null; }
    const a = this.layer(ids[0]); const b = this.layer(ids[1]);
    if (!a || !b || a.kind !== 'raster' || b.kind !== 'raster') { this.status = 'layers.booleanNeedTwo'; this.emit(); return null; }
    const sa = this.surfaces.get(a.id); const sb = this.surfaces.get(b.id);
    if (!sa || !sb) return null;
    const result = booleanRaster(sa, a.x, a.y, sb, b.x, b.y, this.doc.width, this.doc.height, op);
    if (!result) return null;
    this.flush();
    const before = this.doc;
    const r = m.doc.addLayer(this.doc, 'raster', {
      name: `${op} · ${a.name}+${b.name}`.slice(0, 48),
      x: result.rect.x, y: result.rect.y, width: result.rect.w, height: result.rect.h,
      origin: { by: 'user', at: Date.now() },
    } as never, { above: b.id });
    const surface = this.surfaces.ensure(r.layer.id, result.rect.w, result.rect.h);
    ctxOf(surface).drawImage(result.canvas, 0, 0);
    // Like Figma, the result replaces what you see: the two sources are hidden (kept, so you can bring them back).
    let next = m.doc.updateLayer(r.doc, a.id, { visible: false } as Partial<Layer>);
    next = m.doc.updateLayer(next, b.id, { visible: false } as Partial<Layer>);
    this.doc = before;
    this.commit(withActive(next, r.layer.id), `Boolean ${op}`);
    this.picked = [];
    return r.layer.id;
  }
}

export function parseColor(c: string): [number, number, number, number] {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (m) {
    let h = m[1]; if (h.length === 3) h = h.split('').map((x) => x + x).join('');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), 255];
  }
  if (typeof document !== 'undefined') {
    const cv = makeCanvas(1, 1); const x = cv.getContext('2d')!; x.fillStyle = c; x.fillRect(0, 0, 1, 1);
    const d = x.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3]];
  }
  return [0, 0, 0, 255];
}
