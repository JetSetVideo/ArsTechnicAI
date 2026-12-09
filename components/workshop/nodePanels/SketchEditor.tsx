// Sketch editor (W10 lane `authoring`) — the hand-drawing surface of the Sketch node.
// Reuses the Drawing Studio ENGINE (lib/draw/ui/engine.ts: brush rasteriser, eraser, eyedropper, undo/redo history,
// IndexedDB persistence by doc id) behind a focused sketch UI: brush · eraser · straight line · eyedropper (reads the
// underlay), width 1–64, opacity, colour, undo/redo, clear, underlay opacity, ratio-locked canvas, guide/ink role.
// "More brushes…" opens the full Drawing Studio on the SAME doc. Done saves two picture FILES (no data URLs):
// the transparent strokes and the strokes over the underlay. Loaded only in the browser (next/dynamic, ssr:false).
import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import { Brush, Eraser, Minus, Pipette, Undo2, Redo2, Trash2, Check, X, Palette } from 'lucide-react';
import type { PipelineNode } from '@/types/pipeline';
import { StudioEngine } from '@/lib/draw/ui/engine';
import { mods } from '@/lib/draw/ui/modules';
import type { StrokeInput } from '@/lib/draw/types';
import { usePipelineStore } from '@/stores/pipelineStore';
import { useUserStore } from '@/stores/userStore';
import { coverRect, sketchCanvasSize } from '@/lib/pipeline/nodes/sketch';
import { SKETCH_GUIDES_KEY, fitBox, frameGuides, readGuidePrefs } from '@/lib/pipeline/sketchFrame';
import { uploadSketchFile, writeSketchVersion } from './SketchPanel';
import wf from '../WorkshopFlow.module.css';
import styles from './AuthoringPanels.module.css';

const DrawingStudio = dynamic(() => import('../../draw/DrawingStudio').then((m) => m.DrawingStudio), { ssr: false });

type Tool = 'brush' | 'eraser' | 'line' | 'eyedropper';
export const SKETCH_SWATCHES = ['#ff3b5c', '#2f7bff', '#16c47f', '#ffb020', '#111111', '#ffffff'];
const WIDTH_KEY = 'ars-sketch-width';

interface Props {
  node: PipelineNode;
  underlay: string | null;
  underlayFrom: { nodeId: string; variantId: string } | null;
  onClose(): void;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('The underlay picture could not be loaded'));
    img.src = src;
  });
}

function dataUrlToBlob(url: string): Blob {
  const [head, b64] = url.split(',');
  const mime = /data:([^;]+)/.exec(head)?.[1] ?? 'image/png';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

function slug(s: string): string {
  return (s || 'sketch').normalize('NFKD').replace(/[^\w-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'sketch';
}

export default function SketchEditor({ node, underlay, underlayFrom, onClose }: Props) {
  const setParam = usePipelineStore((s) => s.setParam);
  const projectId = useUserStore((s) => s.currentProject?.id);
  const role = node.params.role === 'ink' ? 'ink' : 'guide';
  const underlayOpacity = typeof node.params.underlayOpacity === 'number' ? node.params.underlayOpacity : 0.5;
  const ratio = typeof node.params.ratio === 'string' ? node.params.ratio : 'underlay';
  const front = node.variants.find((v) => v.id === node.activeVariantId) ?? node.variants[0];
  const docId = typeof front?.meta?.drawDocId === 'string' ? front.meta.drawDocId : undefined;

  const [engine, setEngine] = useState<StudioEngine | null>(null);
  const [, bump] = useReducer((x: number) => x + 1, 0);
  const [under, setUnder] = useState<HTMLImageElement | null>(null);
  const [underErr, setUnderErr] = useState<string | null>(null);
  const [tool, setToolState] = useState<Tool>('brush');
  const [width, setWidth] = useState<number>(() => { const v = Number(typeof localStorage !== 'undefined' ? localStorage.getItem(WIDTH_KEY) : NaN); return v >= 1 && v <= 64 ? v : 6; });
  const [opacity, setOpacity] = useState(1);
  const [color, setColor] = useState('#ff3b5c');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<null | 'close' | 'clear'>(null);
  const [studio, setStudio] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [pendingPng, setPendingPng] = useState<string | null>(null);
  // W10 fix (lane reuse): the canvas box is the doc ratio fitted in the stage (never stretched) + optional guides.
  const [guides, setGuides] = useState(() => readGuidePrefs(typeof localStorage !== 'undefined' ? localStorage.getItem(SKETCH_GUIDES_KEY) : null));
  const [stageBox, setStageBox] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const stageRef = useRef<HTMLDivElement>(null);

  const rootRef = useRef<HTMLDivElement>(null);
  const underRef = useRef<HTMLCanvasElement>(null);
  const inkRef = useRef<HTMLCanvasElement>(null);
  const overRef = useRef<HTMLCanvasElement>(null);
  const lineRef = useRef<{ start: StrokeInput; end: StrokeInput } | null>(null);
  const drawing = useRef(false);
  const hover = useRef<{ x: number; y: number } | null>(null);

  // Underlay picture (optional).
  useEffect(() => {
    if (!underlay) { setUnder(null); return; }
    let live = true;
    loadImage(underlay).then((img) => { if (live) setUnder(img); }).catch((e) => { if (live) setUnderErr(e.message); });
    return () => { live = false; };
  }, [underlay]);

  const wanted = useMemo(() => sketchCanvasSize(ratio, under ? { w: under.naturalWidth, h: under.naturalHeight } : null), [ratio, under]);
  const underReady = !underlay || !!under || !!underErr;

  // Engine: reopen the saved doc (same browser), else a fresh transparent canvas of the locked shape.
  useEffect(() => {
    if (!underReady) return;
    const e = new StudioEngine();
    const docName = !node.title || node.title === 'Sketch' ? 'Sketch' : `Sketch · ${node.title}`;
    let live = true;
    void (async () => {
      const fresh = pendingPng
        ? { width: wanted.w, height: wanted.h, background: null, backgroundImage: pendingPng, name: docName }
        : { docId, width: wanted.w, height: wanted.h, background: null, name: docName,
            // Another browser (no doc in IndexedDB): start from the saved strokes file.
            ...(front?.image && !docId ? { backgroundImage: front.image } : {}) };
      await e.init(fresh);
      if (!live) return;
      // A doc id from another browser that did not load: bring the saved strokes in.
      if (docId && !pendingPng && e.doc && e.doc.id !== docId && front?.image && mods().persist && e.surfaces) {
        try {
          const r = await mods().persist!.importImageAsLayer(e.doc, e.surfaces, front.image, { name: 'Saved sketch', fit: 'contain' });
          e.doc = r.doc;
        } catch { /* keep the empty canvas */ }
      }
      // Started from a picture (Drawing Studio result / a sketch saved in another browser): that picture IS the
      // sketch — make it the one paint layer, so the eraser and Clear work on it (no history entry).
      if ((pendingPng || (front?.image && !docId)) && e.doc && mods().doc) {
        const m = mods().doc!;
        const img = e.doc.layers.find((l) => l.kind === 'raster' && l.name === 'Background image');
        const empty = e.doc.layers.filter((l) => l.kind === 'raster' && l.id !== img?.id).map((l) => l.id);
        if (img) {
          let d = empty.length ? m.removeLayers(e.doc, empty) : e.doc;
          d = m.updateLayer(d, img.id, { name: 'Sketch' } as never);
          e.doc = m.setActive(d, img.id);
        }
      }
      setupBrushes(e, width, opacity);
      e.setColor(color);
      e.setTool('brush');
      setEngine(e);
      setPendingPng(null);
    })();
    return () => { live = false; e.flush(); };
  }, [underReady, reloadKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => engine?.subscribe(() => { bump(); paint(); }), [engine]); // eslint-disable-line react-hooks/exhaustive-deps
  // Debug handle for walks (same idea as window.__drawStudio).
  useEffect(() => {
    if (!engine) return;
    const w = window as unknown as { __sketchEditor?: unknown };
    w.__sketchEditor = { engine, modules: mods };
    return () => { if ((w.__sketchEditor as { engine?: unknown } | undefined)?.engine === engine) delete w.__sketchEditor; };
  }, [engine]);

  const docW = engine?.doc?.width ?? wanted.w;
  const docH = engine?.doc?.height ?? wanted.h;

  // Stage content box (minus its padding), re-measured on resize; the paper gets the fitted px size.
  useEffect(() => {
    const el = stageRef.current; if (!el) return;
    const measure = () => {
      const cs = getComputedStyle(el);
      const w = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const h = el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      setStageBox((b) => (b.w === w && b.h === h ? b : { w, h }));
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [engine]);
  const paperBox = fitBox(stageBox, { w: docW, h: docH });
  const toggleGuide = (k: 'thirds' | 'safe') => setGuides((g) => {
    const next = { ...g, [k]: !g[k] };
    try { localStorage.setItem(SKETCH_GUIDES_KEY, JSON.stringify(next)); } catch { /* private mode */ }
    return next;
  });
  const frame = frameGuides();

  // Underlay canvas (cover, centre crop — the same framing the composite file gets).
  useEffect(() => {
    const c = underRef.current; if (!c) return;
    c.width = docW; c.height = docH;
    const ctx = c.getContext('2d')!; ctx.clearRect(0, 0, docW, docH);
    if (under) { const r = coverRect({ w: under.naturalWidth, h: under.naturalHeight }, { w: docW, h: docH }); ctx.drawImage(under, r.x, r.y, r.w, r.h); }
  }, [under, docW, docH, engine]);

  const raf = useRef(0);
  const paint = useCallback(() => {
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => {
      const c = inkRef.current; const e = engineRef.current; if (!c || !e?.doc) return;
      if (c.width !== e.doc.width || c.height !== e.doc.height) { c.width = e.doc.width; c.height = e.doc.height; }
      e.renderComposite(c.getContext('2d')!);
      paintOverlay();
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const engineRef = useRef<StudioEngine | null>(null);
  engineRef.current = engine;
  useEffect(() => { paint(); }, [engine, paint]);

  const toolRef = useRef(tool); toolRef.current = tool;
  const widthRef = useRef(width); widthRef.current = width;
  const colorRef = useRef(color); colorRef.current = color;
  const paintOverlay = () => {
    const c = overRef.current; const e = engineRef.current; if (!c || !e?.doc) return;
    if (c.width !== e.doc.width || c.height !== e.doc.height) { c.width = e.doc.width; c.height = e.doc.height; }
    const ctx = c.getContext('2d')!; ctx.clearRect(0, 0, c.width, c.height);
    const ln = lineRef.current;
    if (ln) {
      ctx.save(); ctx.strokeStyle = colorRef.current; ctx.globalAlpha = opacityRef.current; ctx.lineCap = 'round';
      ctx.lineWidth = widthRef.current; ctx.beginPath(); ctx.moveTo(ln.start.x, ln.start.y); ctx.lineTo(ln.end.x, ln.end.y); ctx.stroke(); ctx.restore();
    }
    const h = hover.current;
    if (h && toolRef.current !== 'eyedropper') {
      const k = c.width / Math.max(1, c.getBoundingClientRect().width);
      ctx.save(); ctx.lineWidth = Math.max(1, k); ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath(); ctx.arc(h.x, h.y, Math.max(widthRef.current / 2, 1.5 * k), 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.beginPath(); ctx.arc(h.x, h.y, Math.max(widthRef.current / 2, 1.5 * k) + k, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
  };
  const opacityRef = useRef(opacity); opacityRef.current = opacity;

  // Tool / brush settings → engine.
  useEffect(() => { if (engine) setupBrushes(engine, width, opacity); try { localStorage.setItem(WIDTH_KEY, String(width)); } catch { /* private */ } }, [engine, width, opacity]);
  useEffect(() => { engine?.setColor(color); }, [engine, color]);
  const setTool = (t: Tool) => {
    setToolState(t);
    engine?.setTool(t === 'line' ? 'brush' : t === 'eyedropper' ? 'eyedropper' : t);
  };

  const toDoc = (e: { clientX: number; clientY: number; pressure?: number; timeStamp?: number; pointerType?: string }): StrokeInput => {
    const c = inkRef.current!; const r = c.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * docW, y: ((e.clientY - r.top) / r.height) * docH,
      pressure: 0.5, tiltX: 0, tiltY: 0, t: e.timeStamp ?? performance.now(),
      pointerType: e.pointerType === 'pen' ? 'pen' : e.pointerType === 'touch' ? 'touch' : 'mouse',
    };
  };

  const pickAt = (p: StrokeInput) => {
    if (!engine) return;
    const c = document.createElement('canvas'); c.width = docW; c.height = docH;
    const ctx = c.getContext('2d')!;
    if (underRef.current) ctx.drawImage(underRef.current, 0, 0);
    if (inkRef.current) ctx.drawImage(inkRef.current, 0, 0);
    engine.pickColor({ x: p.x, y: p.y }, c);
    setColor(engine.color);
    setTool('brush');
  };

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!engine || e.button !== 0 || saving) return;
    const p = toDoc(e);
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    if (tool === 'eyedropper') { pickAt(p); return; }
    if (tool === 'line') { lineRef.current = { start: p, end: p }; drawing.current = true; paintOverlay(); return; }
    if (engine.beginStroke(p)) drawing.current = true;
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = toDoc(e);
    hover.current = { x: p.x, y: p.y };
    if (!drawing.current || !engine) { paintOverlay(); return; }
    if (tool === 'line' && lineRef.current) {
      let end = p;
      if (e.shiftKey) { // snap to 45°
        const s = lineRef.current.start; const dx = p.x - s.x, dy = p.y - s.y;
        const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4); const d = Math.hypot(dx, dy);
        end = { ...p, x: s.x + Math.cos(a) * d, y: s.y + Math.sin(a) * d };
      }
      lineRef.current = { ...lineRef.current, end }; paintOverlay(); return;
    }
    const events = (e.nativeEvent as PointerEvent).getCoalescedEvents?.() ?? [];
    engine.pushStroke(events.length ? events.map((ev) => toDoc(ev)) : [p]);
  };
  const onUp = () => {
    if (!drawing.current || !engine) return;
    drawing.current = false;
    if (tool === 'line' && lineRef.current) {
      const { start, end } = lineRef.current; lineRef.current = null;
      const d = Math.hypot(end.x - start.x, end.y - start.y);
      if (engine.beginStroke(start)) {
        const steps = Math.max(1, Math.ceil(d / 2));
        const pts: StrokeInput[] = [];
        for (let i = 1; i <= steps; i++) pts.push({ ...start, x: start.x + ((end.x - start.x) * i) / steps, y: start.y + ((end.y - start.y) * i) / steps, t: start.t + i });
        engine.pushStroke(pts);
        engine.endStroke();
      }
      paintOverlay();
      return;
    }
    engine.endStroke();
  };

  const clearAll = () => {
    const m = mods(); const e = engine;
    if (!e?.doc || !e.surfaces || !m.doc) return;
    let doc = e.doc;
    const patches = [];
    for (const l of doc.layers) {
      if (l.kind !== 'raster') continue;
      const s = e.surfaces.ensure(l.id, l.width, l.height);
      const ctx = (s as HTMLCanvasElement).getContext('2d') as CanvasRenderingContext2D;
      const rect = { x: 0, y: 0, w: l.width, h: l.height };
      const before = ctx.getImageData(0, 0, l.width, l.height);
      ctx.clearRect(0, 0, l.width, l.height);
      const after = ctx.getImageData(0, 0, l.width, l.height);
      patches.push({ id: l.id, rect, before, after });
      doc = m.doc.updateLayer(doc, l.id, { updatedAt: Date.now() } as never);
    }
    e.commit(doc, 'Clear sketch', patches);
  };

  const isEmpty = (): boolean => {
    const c = inkRef.current; if (!c) return true;
    const small = document.createElement('canvas'); small.width = 256; small.height = Math.max(1, Math.round(256 * c.height / c.width));
    const ctx = small.getContext('2d', { willReadFrequently: true })!; ctx.drawImage(c, 0, 0, small.width, small.height);
    const d = ctx.getImageData(0, 0, small.width, small.height).data;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 8) return false;
    return true;
  };

  const save = async () => {
    if (!engine?.doc) return;
    setSaving(true); setError(null);
    try {
      const m = mods();
      engine.flush();
      if (isEmpty()) { setError('Nothing is drawn yet — draw something first, or Cancel.'); return; }
      if (m.persist && engine.surfaces) await m.persist.saveDoc(engine.doc, engine.surfaces).catch(() => {});
      const strokesPng = await engine.exportPng();
      if (!strokesPng) throw new Error('The sketch could not be exported');
      // Composite: strokes over the underlay at FULL opacity (or over white when there is none).
      const comp = document.createElement('canvas'); comp.width = docW; comp.height = docH;
      const cctx = comp.getContext('2d')!;
      cctx.fillStyle = '#ffffff'; cctx.fillRect(0, 0, docW, docH);
      if (under) { const r = coverRect({ w: under.naturalWidth, h: under.naturalHeight }, { w: docW, h: docH }); cctx.drawImage(under, r.x, r.y, r.w, r.h); }
      const inkImg = await loadImage(strokesPng); cctx.drawImage(inkImg, 0, 0, docW, docH);
      const compositeBlob: Blob = await new Promise((res, rej) => comp.toBlob((b) => (b ? res(b) : rej(new Error('Composite failed'))), 'image/png'));
      const base = slug(node.title || 'sketch');
      const [strokes, composite] = await Promise.all([
        uploadSketchFile(dataUrlToBlob(strokesPng), `${base}-sketch.png`, projectId),
        uploadSketchFile(compositeBlob, `${base}-sketch-over-picture.png`, projectId),
      ]);
      writeSketchVersion(node.id, { strokes, composite, docId: engine.doc.id, width: docW, height: docH }, { role, underlay, from: underlayFrom });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const requestClose = () => { if (engine?.dirty) setConfirm('close'); else onClose(); };
  const discard = () => {
    // Put the doc back as it was when the editor opened (the IndexedDB copy follows), then close.
    const e = engine;
    if (e) { let guard = 500; while (e.history?.canUndo() && guard-- > 0) e.undo(); e.flush(); const m = mods(); if (m.persist && e.doc && e.surfaces) void m.persist.saveDoc(e.doc, e.surfaces).catch(() => {}); }
    onClose();
  };

  // Keys: tools, undo/redo, width. Listens on window in the CAPTURE phase so shortcuts work even when focus fell
  // back to <body> (after a dialog closes), and so the workshop's own window shortcuts (Delete node, canvas ⌘Z)
  // never see a key while the editor is open. Keys typed into a field inside the editor are left alone.
  const studioRef = useRef(false); studioRef.current = studio;
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyRef.current = (e: KeyboardEvent) => {
    const root = rootRef.current; if (!root || studioRef.current) return;
    const t = e.target as HTMLElement | null;
    const inside = !!t && root.contains(t);
    const typing = inside && !!t!.closest?.('input[type="text"], input[type="color"], input:not([type]), textarea, select');
    if (typing) return; // the field gets the key; the workshop does not (its listeners bubble on window)
    e.stopPropagation();
    const k = e.key.toLowerCase();
    if (e.key === 'Escape') { e.preventDefault(); if (confirm) setConfirm(null); else requestClose(); return; }
    if (confirm) return;
    if ((e.metaKey || e.ctrlKey) && k === 'z') { e.preventDefault(); if (e.shiftKey) engine?.redo(); else engine?.undo(); return; }
    if ((e.metaKey || e.ctrlKey) && k === 'y') { e.preventDefault(); engine?.redo(); return; }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (k === 'b') setTool('brush'); else if (k === 'e') setTool('eraser'); else if (k === 'l') setTool('line'); else if (k === 'i') setTool('eyedropper');
    else if (k === '[') setWidth((w) => Math.max(1, w - (w > 10 ? 2 : 1))); else if (k === ']') setWidth((w) => Math.min(64, w + (w >= 10 ? 2 : 1)));
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener('keydown', onKey, true);
    requestAnimationFrame(() => rootRef.current?.focus());
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
  // Focus back into the editor when a confirm closes (else keys go to <body>).
  useEffect(() => { if (!confirm) requestAnimationFrame(() => { if (!rootRef.current?.contains(document.activeElement)) rootRef.current?.focus(); }); }, [confirm]);

  const labels = engine?.labels() ?? { undo: [], redo: [] };
  const tools: { id: Tool; label: string; key: string; icon: React.ReactNode }[] = [
    { id: 'brush', label: 'Brush', key: 'B', icon: <Brush size={16} /> },
    { id: 'eraser', label: 'Eraser', key: 'E', icon: <Eraser size={16} /> },
    { id: 'line', label: 'Line', key: 'L', icon: <Minus size={16} style={{ transform: 'rotate(-35deg)' }} /> },
    { id: 'eyedropper', label: underlay ? 'Pick colour from the picture' : 'Pick colour', key: 'I', icon: <Pipette size={16} /> },
  ];
  const aspect = `${docW} / ${docH}`;

  return createPortal(
    <>
    {/* The full Drawing Studio is its own portal: hide this editor while it is open (state and engine stay). */}
    <div className={styles.modalScrim} data-canvas-overlay style={studio ? { display: 'none' } : undefined}>
      <div ref={rootRef} className={`${styles.modal} ${styles.sketchModal}`} role="dialog" aria-modal="true" aria-label={`Sketch · ${node.title}`} tabIndex={-1} data-sketch-editor>
        <header className={styles.modalHead}>
          <h2 className={styles.modalTitle}>{!node.title || node.title === 'Sketch' ? 'Sketch' : `Sketch · ${node.title}`}</h2>
          <span className={styles.muted}>{docW}×{docH}{underlay ? ' · traced over the wired picture' : ''}</span>
          <div className={styles.seg} role="radiogroup" aria-label="Strokes are">
            <button type="button" role="radio" aria-checked={role === 'guide'} className={styles.segBtn} data-role-btn="guide"
              title="The generator follows the pose / layout, never draws your lines" onClick={() => setParam(node.id, 'role', 'guide')}>Guide (pose / layout)</button>
            <button type="button" role="radio" aria-checked={role === 'ink'} className={styles.segBtn} data-role-btn="ink"
              title="Your lines stay in the picture" onClick={() => setParam(node.id, 'role', 'ink')}>Ink (keep lines)</button>
          </div>
          <button type="button" className={`${wf.tbtn} ${styles.accept}`} disabled={!engine || saving} onClick={() => void save()} data-sketch-done>
            <Check size={14} aria-hidden /> {saving ? 'Saving…' : 'Save sketch'}
          </button>
          <button type="button" className={styles.iconBtn} onClick={requestClose} aria-label="Close without saving" title="Close (Esc)"><X size={16} /></button>
        </header>

        <div className={styles.sketchBody}>
          <div className={styles.sketchRail} role="toolbar" aria-label="Sketch tools" aria-orientation="vertical">
            {tools.map((t) => (
              <button key={t.id} type="button" className={styles.railBtn} aria-pressed={tool === t.id} data-sketch-tool={t.id}
                title={`${t.label} (${t.key})`} aria-label={t.label} onClick={() => setTool(t.id)}>{t.icon}</button>
            ))}
            <span className={styles.railSep} />
            <button type="button" className={styles.railBtn} disabled={!labels.undo.length} onClick={() => engine?.undo()} title="Undo (⌘Z)" aria-label="Undo" data-sketch-undo><Undo2 size={16} /></button>
            <button type="button" className={styles.railBtn} disabled={!labels.redo.length} onClick={() => engine?.redo()} title="Redo (⇧⌘Z)" aria-label="Redo" data-sketch-redo><Redo2 size={16} /></button>
            <button type="button" className={styles.railBtn} onClick={() => setConfirm('clear')} title="Clear the sketch" aria-label="Clear" data-sketch-clear><Trash2 size={16} /></button>
          </div>

          <div ref={stageRef} className={styles.sketchStage}>
            {!engine ? <p className={styles.muted} role="status">Opening the canvas…</p> : engine.error ? (
              <p className={`${styles.muted} ${styles.warn}`} role="alert">The drawing engine did not load in this browser.</p>
            ) : (
              <div className={styles.paper} data-tool={tool} data-sketch-paper
                style={paperBox.w ? { width: paperBox.w, height: paperBox.h } : { aspectRatio: aspect }}>
                <div className={styles.checker} aria-hidden />
                <canvas ref={underRef} className={styles.layerCanvas} style={{ opacity: underlayOpacity }} aria-hidden data-sketch-underlay />
                <canvas ref={inkRef} className={`${styles.layerCanvas} ${styles.inkCanvas}`} data-sketch-canvas
                  aria-label="Sketch canvas: draw with the mouse or a pen"
                  onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
                  onPointerLeave={() => { hover.current = null; paintOverlay(); }} />
                <canvas ref={overRef} className={`${styles.layerCanvas} ${styles.overCanvas}`} aria-hidden />
                {(guides.thirds || guides.safe) && (
                  <svg className={styles.guides} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden data-sketch-guides={`${guides.thirds ? 'thirds' : ''}${guides.safe ? ' safe' : ''}`.trim()}>
                    {guides.thirds && [...frame.thirds.x.map((x) => <line key={`x${x}`} x1={x * 100} x2={x * 100} y1={0} y2={100} />),
                      ...frame.thirds.y.map((y) => <line key={`y${y}`} y1={y * 100} y2={y * 100} x1={0} x2={100} />)]}
                    {guides.safe && frame.safe.map((r) => <rect key={r.label} x={r.x * 100} y={r.y * 100} width={r.w * 100} height={r.h * 100} className={styles.safeRect} />)}
                  </svg>
                )}
              </div>
            )}
            {underErr && <p className={`${styles.muted} ${styles.warn}`}>{underErr}</p>}
          </div>

          <aside className={styles.sketchSide} aria-label="Brush settings">
            <div className={styles.sideGroup}>
              <span className={styles.sideLabel}>Width <b data-sketch-width-value>{width}</b> px</span>
              <input type="range" min={1} max={64} step={1} value={width} onChange={(e) => setWidth(Number(e.target.value))} aria-label="Stroke width" data-sketch-width className={wf.slider} />
            </div>
            <div className={styles.sideGroup}>
              <span className={styles.sideLabel}>Opacity <b>{Math.round(opacity * 100)}</b> %</span>
              <input type="range" min={0.05} max={1} step={0.05} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} aria-label="Stroke opacity" data-sketch-opacity className={wf.slider} />
            </div>
            <div className={styles.sideGroup} role="group" aria-label="Guides (not saved in the sketch)">
              <span className={styles.sideLabel}>Guides <span className={styles.muted}>· not drawn into the sketch</span></span>
              <label className={styles.guideTick}><input type="checkbox" checked={guides.thirds} onChange={() => toggleGuide('thirds')} data-sketch-guide="thirds" /> Rule of thirds</label>
              <label className={styles.guideTick}><input type="checkbox" checked={guides.safe} onChange={() => toggleGuide('safe')} data-sketch-guide="safe" /> Safe frame (93 % / 90 %)</label>
            </div>
            <div className={styles.sideGroup}>
              <span className={styles.sideLabel}>Colour</span>
              <div className={styles.swatches}>
                {SKETCH_SWATCHES.map((c) => (
                  <button key={c} type="button" className={styles.swatch} style={{ background: c }} aria-label={`Colour ${c}`} aria-pressed={color.toLowerCase() === c}
                    onClick={() => { setColor(c); if (tool === 'eyedropper' || tool === 'eraser') setTool('brush'); }} />
                ))}
                <label className={styles.swatchCustom} title="Any colour">
                  <Palette size={13} aria-hidden />
                  <input type="color" value={/^#[0-9a-f]{6}$/i.test(color) ? color : '#ff3b5c'} onChange={(e) => setColor(e.target.value)} aria-label="Custom colour" />
                </label>
              </div>
              <span className={styles.current} data-sketch-color={color}><span style={{ background: color }} /> {color}</span>
            </div>
            <div className={styles.sideGroup}>
              <span className={styles.sideLabel}>Underlay <b>{Math.round(underlayOpacity * 100)}</b> %</span>
              <input type="range" min={0} max={1} step={0.05} value={underlayOpacity} disabled={!underlay} aria-label="Underlay opacity" className={wf.slider}
                onChange={(e) => setParam(node.id, 'underlayOpacity', Number(e.target.value))} data-sketch-underlay-opacity />
              {!underlay && <span className={styles.muted}>Wire a picture into Underlay to trace over it.</span>}
            </div>
            <p className={styles.muted}>
              {role === 'guide' ? 'Guide: Generate follows this pose / layout and never draws these lines.' : 'Ink: these lines stay in the result.'}
            </p>
            <button type="button" className={wf.tbtn} onClick={async () => {
              if (!engine?.doc) return; engine.flush(); const m = mods();
              if (m.persist && engine.surfaces) await m.persist.saveDoc(engine.doc, engine.surfaces).catch(() => {});
              setStudio(true);
            }} title="Open the full Drawing Studio on this sketch (brush library, layers)" data-sketch-studio>More brushes… (Drawing Studio)</button>
            <p className={styles.keys}>B brush · E eraser · L line (⇧ snaps) · I pick · [ ] width · ⌘Z undo</p>
            {error && <p className={`${styles.muted} ${styles.warn}`} role="alert" data-sketch-error>{error}</p>}
          </aside>
        </div>

        {confirm && (
          <div className={styles.confirmScrim}>
            <div className={styles.confirm} role="alertdialog" aria-modal="true" aria-label={confirm === 'clear' ? 'Clear the sketch?' : 'Close without saving?'}>
              <p>{confirm === 'clear' ? 'Clear every stroke? Undo brings them back.' : 'Close without saving? Your new strokes are dropped; the saved sketch stays.'}</p>
              <div className={styles.row}>
                <button type="button" className={wf.tbtn} autoFocus onClick={() => setConfirm(null)}>Keep drawing</button>
                <button type="button" className={`${wf.tbtn} ${styles.danger}`} data-confirm-yes
                  onClick={() => { if (confirm === 'clear') { clearAll(); setConfirm(null); } else discard(); }}>{confirm === 'clear' ? 'Clear' : 'Close'}</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
      {studio && engine?.doc && (
        <DrawingStudio open initial={{ docId: engine.doc.id }} applyLabel="Back to the sketch"
          onApply={({ png }) => { setStudio(false); setPendingPng(png); setEngine(null); setReloadKey((k) => k + 1); }}
          onClose={() => { setStudio(false); setEngine(null); setTimeout(() => setReloadKey((k) => k + 1), 1500); }} />
      )}
    </>,
    document.body,
  );
}

/** Round pen (constant width) + hard eraser at the chosen width / opacity. */
function setupBrushes(e: StudioEngine, width: number, opacity: number): void {
  const bp = mods().brushPresets;
  if (!bp) return;
  const pen = bp.getPreset('ink-technical') ?? bp.BRUSH_PRESETS[0];
  const er = bp.getPreset('eraser-hard') ?? pen;
  if (!pen) return;
  const constant = pen.dynamics;
  e.brushes.brush = bp.cloneBrush(pen, { size: width, minSize: 1, opacity, smoothing: { ...pen.smoothing, streamline: 0.25 } });
  e.brushes.eraser = bp.cloneBrush(er!, { size: width, minSize: 1, opacity: 1, eraser: true, dynamics: { ...er!.dynamics, pressureSize: constant.pressureSize } });
  e.emit();
}
