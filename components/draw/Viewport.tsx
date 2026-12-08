/**
 * Viewport — the drawing surface: zoom/pan, pointer input (pressure, tilt, coalesced events),
 * live stroke preview, selection tools with marching ants, text boxes with inline editing.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ZoomIn, ZoomOut, Maximize, Contrast } from 'lucide-react';
import type { Point, Selection, StrokeInput, TextLayer } from '@/lib/draw/types';
import { mods } from '@/lib/draw/ui/modules';
import { useStudio } from '@/lib/draw/ui/useStudio';
import { SelectionBar } from './SelectionBar';
import styles from './DrawingStudio.module.css';

type Drag =
  | { kind: 'pan'; sx: number; sy: number; px: number; py: number }
  | { kind: 'paint' }
  | { kind: 'move'; start: Point }
  | { kind: 'marquee'; shape: 'rect' | 'ellipse'; start: Point; cur: Point }
  | { kind: 'lasso'; pts: Point[] }
  | { kind: 'pick' }
  | { kind: 'tail'; id: string };

function selPath(sel: Selection): string {
  const b = sel.bbox;
  if (sel.kind === 'lasso' && sel.polygon?.length) return `M${sel.polygon.map((p) => `${p.x},${p.y}`).join('L')}Z`;
  if (sel.kind === 'ellipse') {
    const rx = b.w / 2, ry = b.h / 2, cx = b.x + rx, cy = b.y + ry;
    return `M${cx - rx},${cy}a${rx},${ry} 0 1,0 ${b.w},0a${rx},${ry} 0 1,0 ${-b.w},0Z`;
  }
  return `M${b.x},${b.y}h${b.w}v${b.h}h${-b.w}Z`;
}

function cssFont(l: TextLayer): React.CSSProperties {
  const m = mods(); const s = l.style;
  const font = m.fonts?.FONT_CATALOG.find((f) => f.id === s.fontId);
  return {
    fontFamily: font?.stack ?? 'sans-serif', fontWeight: s.weight, fontStyle: s.italic ? 'italic' : 'normal', fontSize: s.size,
    color: s.color, letterSpacing: `${s.letterSpacing}em`, lineHeight: s.lineHeight, textAlign: s.align,
    textTransform: s.transform === 'small-caps' ? 'none' : s.transform, fontVariant: s.transform === 'small-caps' ? 'small-caps' : 'normal',
    textDecoration: [s.underline ? 'underline' : '', s.strike ? 'line-through' : ''].filter(Boolean).join(' ') || 'none',
    WebkitTextStroke: s.stroke ? `${s.stroke.width}px ${s.stroke.color}` : undefined,
    textShadow: [s.glow ? `0 0 ${s.glow.blur}px ${s.glow.color}` : '', s.shadow ? `${s.shadow.dx}px ${s.shadow.dy}px ${s.shadow.blur}px ${s.shadow.color}` : ''].filter(Boolean).join(',') || undefined,
    background: s.background?.color, borderRadius: s.background?.radius,
  };
}

export const Viewport: React.FC<{ onPromptSelection(): void }> = ({ onPromptSelection }) => {
  const { engine, t } = useStudio();
  const doc = engine.doc;
  const vpRef = useRef<HTMLDivElement>(null);
  const hudRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const spaceRef = useRef(false);
  const [draft, setDraft] = useState<Drag | null>(null);
  const [hover, setHover] = useState<Point | null>(null);
  const fittedRef = useRef(false);
  const pixRevRef = useRef(-1);
  const rafRef = useRef(0);

  // Draw the composite whenever pixels or the doc change (one rAF per frame).
  useEffect(() => engine.subscribe(() => {
    if (engine.pixRev === pixRevRef.current) return;
    pixRevRef.current = engine.pixRev;
    if (rafRef.current) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0;
      const c = canvasRef.current; const ctx = c?.getContext('2d', { willReadFrequently: true });
      if (ctx) engine.renderComposite(ctx);
    });
  }), [engine]);
  useEffect(() => {
    const c = canvasRef.current; const ctx = c?.getContext('2d', { willReadFrequently: true });
    if (ctx && doc) engine.renderComposite(ctx);
  }, [engine, doc?.width, doc?.height, doc]);

  // Fit once when the doc is ready, and on viewport resize until the user zooms.
  useEffect(() => {
    const el = vpRef.current; if (!el || !doc) return;
    // The zoom pill floats in the bottom band: fit() keeps the paper above it (R-artist-2 / R-director-15).
    const syncInset = () => { const h = hudRef.current; engine.fitInset.bottom = h ? h.offsetHeight + 16 : 0; };
    const doFit = () => { if (!fittedRef.current) { syncInset(); engine.fit(el.clientWidth, el.clientHeight); } };
    doFit(); fittedRef.current = true;
    const ro = new ResizeObserver(() => { syncInset(); if (engine.view.zoom && !el.dataset.userZoom) engine.fit(el.clientWidth, el.clientHeight); });
    ro.observe(el); if (hudRef.current) ro.observe(hudRef.current);
    return () => ro.disconnect();
  }, [engine, !!doc]); // eslint-disable-line react-hooks/exhaustive-deps

  const local = useCallback((e: { clientX: number; clientY: number }) => {
    const r = vpRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }, []);
  const toDoc = useCallback((e: { clientX: number; clientY: number }) => { const p = local(e); return engine.toDoc(p.x, p.y); }, [engine, local]);

  // Wheel: ctrl/⌘ (and Chrome pinch) zooms at the cursor; plain wheel pans. Non-passive to stop page zoom.
  useEffect(() => {
    const el = vpRef.current; if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = local(e);
      if (e.ctrlKey || e.metaKey) {
        el.dataset.userZoom = '1';
        engine.zoomAt(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0025)), p.x, p.y);
      } else {
        engine.setView({ panX: engine.view.panX - (e.shiftKey ? e.deltaY : e.deltaX), panY: engine.view.panY - (e.shiftKey ? 0 : e.deltaY) });
      }
    };
    // Safari pinch
    let g0 = 1;
    const gs = (e: Event) => { e.preventDefault(); g0 = 1; };
    const gc = (e: Event) => { e.preventDefault(); const s = (e as unknown as { scale: number }).scale; const r = el.getBoundingClientRect(); el.dataset.userZoom = '1'; engine.zoomAt(s / g0, r.width / 2, r.height / 2); g0 = s; };
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('gesturestart', gs as EventListener, { passive: false } as AddEventListenerOptions);
    el.addEventListener('gesturechange', gc as EventListener, { passive: false } as AddEventListenerOptions);
    return () => { el.removeEventListener('wheel', onWheel); el.removeEventListener('gesturestart', gs as EventListener); el.removeEventListener('gesturechange', gc as EventListener); };
  }, [engine, local]);

  // Space = temporary hand.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || engine.editingTextId) return;
      const tg = e.target as HTMLElement | null;
      if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.tagName === 'SELECT' || tg.tagName === 'BUTTON')) return;
      spaceRef.current = true; e.preventDefault();
      if (vpRef.current) vpRef.current.style.cursor = 'grab';
    };
    const up = (e: KeyboardEvent) => { if (e.code === 'Space') { spaceRef.current = false; if (vpRef.current) vpRef.current.style.cursor = ''; } };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, [engine]);

  // Focus the inline editor when text editing starts.
  useEffect(() => {
    if (engine.editingTextId && textRef.current && document.activeElement !== textRef.current) {
      const ta = textRef.current; ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
    }
    engine.textArea = textRef.current;
  });

  const input = (e: PointerEvent | React.PointerEvent): StrokeInput => {
    const p = toDoc(e);
    const pt = (e.pointerType === 'pen' || e.pointerType === 'touch' ? e.pointerType : 'mouse') as StrokeInput['pointerType'];
    return { x: p.x, y: p.y, pressure: e.pressure || (pt === 'mouse' ? 0.5 : 0.5), tiltX: e.tiltX || 0, tiltY: e.tiltY || 0, t: e.timeStamp, pointerType: pt };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 2) return;
    const el = vpRef.current!; el.focus({ preventScroll: true });
    const p = toDoc(e); const tool = engine.tool;
    const target = e.target as Element;
    if (target.closest('[data-text-editor]') || target.closest('[data-sel-bar]') || target.closest('[data-hud]')) return;
    const tailId = (target as HTMLElement).dataset?.tail;
    if (tailId) { dragRef.current = { kind: 'tail', id: tailId }; el.setPointerCapture(e.pointerId); return; }
    if (engine.editingTextId) { engine.endTextEdit(); if (tool !== 'text') return; }
    if (e.button === 1 || spaceRef.current || tool === 'hand') {
      dragRef.current = { kind: 'pan', sx: e.clientX, sy: e.clientY, px: engine.view.panX, py: engine.view.panY };
      el.setPointerCapture(e.pointerId); el.style.cursor = 'grabbing'; return;
    }
    if (tool === 'brush' || tool === 'eraser' || tool === 'smudge') {
      if (engine.beginStroke(input(e))) { dragRef.current = { kind: 'paint' }; el.setPointerCapture(e.pointerId); }
      return;
    }
    if (tool === 'fill') { engine.fillAt(p); return; }
    if (tool === 'eyedropper') { engine.pickColor(p, canvasRef.current); dragRef.current = { kind: 'pick' }; el.setPointerCapture(e.pointerId); return; }
    if (tool === 'move') { if (engine.beginMove()) { dragRef.current = { kind: 'move', start: p }; el.setPointerCapture(e.pointerId); } return; }
    if (tool === 'rect' || tool === 'ellipse') { const d: Drag = { kind: 'marquee', shape: tool, start: p, cur: p }; dragRef.current = d; setDraft(d); el.setPointerCapture(e.pointerId); return; }
    if (tool === 'lasso') { const d: Drag = { kind: 'lasso', pts: [p] }; dragRef.current = d; setDraft(d); el.setPointerCapture(e.pointerId); return; }
    if (tool === 'text') {
      const hit = engine.textLayerAt(p);
      if (hit) engine.editText(hit.id); else engine.createText(p, t('layers.newTextName', { n: (engine.doc?.layers.filter((l) => l.kind === 'text').length ?? 0) + 1 }));
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d) { if (e.pointerType !== 'touch') setHover(local(e)); return; }
    if (d.kind === 'pan') { engine.setView({ panX: d.px + e.clientX - d.sx, panY: d.py + e.clientY - d.sy }); return; }
    if (d.kind === 'paint') {
      const native = e.nativeEvent;
      const list = typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : [];
      engine.pushStroke((list.length ? list : [native]).map((ev) => input(ev)));
      setHover(local(e));
      return;
    }
    const p = toDoc(e);
    if (d.kind === 'pick') { engine.pickColor(p, canvasRef.current); return; }
    if (d.kind === 'move') { engine.dragMove(p.x - d.start.x, p.y - d.start.y); return; }
    if (d.kind === 'marquee') { d.cur = p; setDraft({ ...d }); return; }
    if (d.kind === 'lasso') { const last = d.pts[d.pts.length - 1]; if (Math.hypot(p.x - last.x, p.y - last.y) * engine.view.zoom > 2) { d.pts.push(p); setDraft({ ...d, pts: [...d.pts] }); } return; }
    if (d.kind === 'tail') {
      const l = engine.layer(d.id);
      if (l?.kind === 'text' && l.balloon) engine.patchText(l.id, { balloon: { ...l.balloon, tail: { x: Math.round(p.x), y: Math.round(p.y) } } }, 'Move balloon tail');
    }
  };

  const finish = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current; dragRef.current = null;
    const el = vpRef.current; if (el) { el.style.cursor = spaceRef.current ? 'grab' : ''; try { el.releasePointerCapture(e.pointerId); } catch { /* not captured */ } }
    if (!d) return;
    if (d.kind === 'paint') engine.endStroke();
    else if (d.kind === 'move') engine.endMove();
    else if (d.kind === 'tail') engine.flush();
    else if (d.kind === 'marquee') {
      setDraft(null);
      const x = Math.min(d.start.x, d.cur.x), y = Math.min(d.start.y, d.cur.y), w = Math.abs(d.cur.x - d.start.x), h = Math.abs(d.cur.y - d.start.y);
      if (w * engine.view.zoom < 3 || h * engine.view.zoom < 3) engine.setSelection(null);
      else engine.setSelection({ kind: d.shape, bbox: { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) }, feather: 0, inverted: false });
    } else if (d.kind === 'lasso') {
      setDraft(null);
      if (d.pts.length < 3) { engine.setSelection(null); return; }
      const xs = d.pts.map((p) => p.x), ys = d.pts.map((p) => p.y);
      const x = Math.min(...xs), y = Math.min(...ys);
      engine.setSelection({ kind: 'lasso', bbox: { x: Math.floor(x), y: Math.floor(y), w: Math.ceil(Math.max(...xs) - x), h: Math.ceil(Math.max(...ys) - y) }, polygon: d.pts.map((p) => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 })), feather: 0, inverted: false });
    }
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    if ((e.target as Element).closest('[data-text-editor]')) return;
    const hit = engine.textLayerAt(toDoc(e));
    if (hit) engine.editText(hit.id);
  };

  if (!doc) return <div className={styles.viewportWrap}><div className={styles.viewport} /></div>;

  const { zoom, panX, panY } = engine.view;
  const editing = engine.editingTextId ? engine.layer(engine.editingTextId) as TextLayer | null : null;
  const active = engine.activeLayer;
  const brush = engine.brush;
  const showCursor = hover && brush && engine.paintTool();
  const vpSize = () => ({ w: vpRef.current?.clientWidth ?? 800, h: vpRef.current?.clientHeight ?? 600 });
  const markZoom = () => { if (vpRef.current) vpRef.current.dataset.userZoom = '1'; };
  const statusKey = engine.status;
  const pct = (z: number) => t('view.pct', { pct: Math.round(z * 100) });

  return (
    <div className={styles.viewportWrap}>
      <div
        ref={vpRef}
        className={styles.viewport}
        tabIndex={0}
        role="application"
        aria-roledescription="canvas"
        aria-label={t('view.canvas', { w: doc.width, h: doc.height })}
        data-testid="draw-viewport"
        data-canvas-overlay
        data-tool={engine.tool}
        style={{ cursor: engine.tool === 'hand' ? 'grab' : engine.paintTool() ? 'none' : engine.tool === 'text' ? 'text' : engine.tool === 'move' ? 'move' : 'crosshair' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finish}
        onPointerCancel={finish}
        onPointerLeave={() => setHover(null)}
        onDoubleClick={onDoubleClick}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div className={styles.stage} style={{ transform: `translate(${panX}px, ${panY}px) scale(${zoom})`, width: doc.width, height: doc.height }}>
          <div className={styles.paper} style={{ width: doc.width, height: doc.height, backgroundSize: `${24 / zoom}px ${24 / zoom}px`, backgroundPosition: `0 0, ${12 / zoom}px ${12 / zoom}px` }} />
          <canvas ref={canvasRef} className={`${styles.canvas} ${zoom >= 2 ? styles.pixelated : ''}`} width={doc.width} height={doc.height} style={{ width: doc.width, height: doc.height }} data-testid="draw-composite" />
          <svg className={styles.overlay} width={doc.width} height={doc.height} viewBox={`0 0 ${doc.width} ${doc.height}`} aria-hidden="true">
            {doc.layers.filter((l): l is TextLayer => l.kind === 'text' && (l.id === active?.id) && l.visible).map((l) => {
              let r = l.box;
              try { const mr = mods().textRender?.measureTextLayer(l); if (mr && mr.w > 0 && mr.h > 0 && l.id !== engine.editingTextId) r = mr; } catch { /* keep box */ }
              return (
              <g key={l.id}>
                <rect className={styles.textBox} x={r.x} y={r.y} width={r.w} height={r.h} data-testid="text-bounds" />
                {l.balloon?.tail && l.balloon.shape !== 'none' && (
                  <circle className={styles.tailHandle} data-tail={l.id} cx={l.balloon.tail.x} cy={l.balloon.tail.y} r={8 / zoom} />
                )}
              </g>
              );
            })}
            {doc.selection && (<g data-testid="marching-ants"><path className={styles.ants} d={selPath(doc.selection)} /><path className={styles.antsDark} d={selPath(doc.selection)} /></g>)}
            {draft?.kind === 'marquee' && (() => {
              const x = Math.min(draft.start.x, draft.cur.x), y = Math.min(draft.start.y, draft.cur.y), w = Math.abs(draft.cur.x - draft.start.x), h = Math.abs(draft.cur.y - draft.start.y);
              const s: Selection = { kind: draft.shape, bbox: { x, y, w, h }, feather: 0, inverted: false };
              return <g><path className={styles.ants} d={selPath(s)} /><path className={styles.antsDark} d={selPath(s)} /></g>;
            })()}
            {draft?.kind === 'lasso' && draft.pts.length > 1 && (
              <g><path className={styles.ants} d={`M${draft.pts.map((p) => `${p.x},${p.y}`).join('L')}`} /><path className={styles.antsDark} d={`M${draft.pts.map((p) => `${p.x},${p.y}`).join('L')}`} /></g>
            )}
          </svg>
          {editing && (
            <textarea
              ref={textRef}
              data-text-editor
              data-testid="text-editor"
              className={styles.textEditor}
              aria-label={t('text.editing')}
              placeholder={t('text.placeholder')}
              lang={editing.lang}
              spellCheck
              value={editing.text}
              style={{ left: editing.box.x, top: editing.box.y, width: editing.box.w, minHeight: editing.box.h, height: 'auto', ...cssFont(editing) }}
              rows={Math.max(1, editing.text.split('\n').length)}
              onChange={(e) => engine.setEditingText(e.target.value)}
              onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); engine.endTextEdit(); vpRef.current?.focus(); } }}
              onPointerDown={(e) => e.stopPropagation()}
            />
          )}
        </div>
        {showCursor && hover && (
          <div className={styles.cursorBrush} style={{ left: hover.x, top: hover.y, width: Math.max(4, brush!.size * zoom), height: Math.max(4, brush!.size * zoom) }} />
        )}
        {statusKey && <div className={styles.toast} role="status">{t(statusKey)}</div>}
        <div ref={hudRef} className={styles.hud} data-hud data-size="sm" role="toolbar" aria-label={t('view.zoom', { pct: pct(zoom) })} onPointerDown={(e) => e.stopPropagation()}>
          <button type="button" className="gn-icon-btn" aria-label={t('view.zoomOut')} title={`${t('view.zoomOut')} (⌘−)`} onClick={() => { markZoom(); const s = vpSize(); engine.zoomAt(1 / 1.25, s.w / 2, s.h / 2); }}><ZoomOut /></button>
          <span className={styles.zoomLabel} aria-live="polite" data-testid="zoom-label">{pct(zoom)}</span>
          <button type="button" className="gn-icon-btn" aria-label={t('view.zoomIn')} title={`${t('view.zoomIn')} (⌘+)`} onClick={() => { markZoom(); const s = vpSize(); engine.zoomAt(1.25, s.w / 2, s.h / 2); }}><ZoomIn /></button>
          <button type="button" className="gn-icon-btn" aria-label={t('view.fit')} title={`${t('view.fit')} (⌘0)`} onClick={() => { const s = vpSize(); engine.fit(s.w, s.h); }}><Maximize /></button>
          <button type="button" className="gn-icon-btn" aria-label={t('view.actual')} title={`${t('view.actual')} (⌘1)`} onClick={() => { markZoom(); const s = vpSize(); engine.actualSize(s.w, s.h); }}><span className={styles.actualLabel} aria-hidden="true">{t('view.actualShort')}</span></button>
          <span className={styles.hudSep} aria-hidden="true" />
          <button type="button" className="gn-icon-btn" aria-pressed={engine.surround === 'neutral'} aria-label={t('view.surround')} title={t('view.surround')} data-testid="surround-toggle"
            onClick={() => engine.setSurround(engine.surround === 'neutral' ? 'dark' : 'neutral')}><Contrast /></button>
        </div>
        {doc.selection && (() => {
          // Anchor the contextual bar under the selection (above it when there is no room), clamped to the viewport.
          const vh = vpRef.current?.clientHeight ?? 600;
          const b = doc.selection.bbox;
          const cx = panX + (b.x + b.w / 2) * zoom;
          const below = panY + (b.y + b.h) * zoom + 12;
          const above = panY + b.y * zoom - 12 - 44;
          const top = below + 44 < vh - 56 ? below : above > 8 ? above : 8;
          return <SelectionBar onPrompt={onPromptSelection} anchorX={cx} top={top} />;
        })()}
      </div>
    </div>
  );
};
