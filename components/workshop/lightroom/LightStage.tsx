// ─────────────────────────────────────────────────────────────────────────────
// Light Room stage: a modal (portal on <body>, `data-canvas-overlay`) where the
// user drags lights from the palette onto the picture, moves / aims / edits /
// deletes them, and flips between the free approximate Preview, the exact
// light plan sent to Banana 3 (Guide) and the Original. Done only saves —
// spending happens only on the node's Relight button.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import {
  LIGHT_TYPES, LIGHT_TYPE_GLYPH, LIGHT_TYPE_LABEL, MAX_LIGHTS, POS_MAX, POS_MIN, canAdd,
  type ExistingLight, type LightSource, type LightType,
} from '@/lib/lightroom/lights';
import { paintGuide, paintPreview } from '@/lib/lightroom/guide';
import { LightOverlay } from './LightOverlay';
import { LightList } from './LightList';
import { LightProps } from './LightProps';
import { useRigActions } from './useRigActions';
import s from './LightRoom.module.css';

export type StageMode = 'preview' | 'guide' | 'original';
/** Visible off-frame margin around the picture, as a fraction of its size. */
const MARGIN = 0.2;

export interface LightStageProps {
  src: string | null;
  lights: LightSource[];
  existing: ExistingLight;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onCommit: (next: LightSource[]) => void;
  onClose: () => void;
}

function useImage(src: string | null) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    setImg(null);
    if (!src) return;
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => setImg(el);
    el.src = src;
    return () => { el.onload = null; };
  }, [src]);
  return img;
}

export const LightStage: React.FC<LightStageProps> = ({ src, lights, existing, selectedId, onSelect, onCommit, onClose }) => {
  const root = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const pic = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [mode, setMode] = useState<StageMode>('preview');
  const [areaSize, setAreaSize] = useState({ w: 720, h: 520 });
  const [ghost, setGhost] = useState<{ type: LightType; x: number; y: number } | null>(null);
  const img = useImage(src);
  const actions = useRigActions(lights, onCommit, selectedId, onSelect);
  const selected = lights.find((l) => l.id === selectedId) ?? null;
  const selIndex = selected ? lights.indexOf(selected) : -1;

  useEffect(() => { root.current?.focus(); }, []);

  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setAreaSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setAreaSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const ratio = img ? img.naturalWidth / img.naturalHeight : 16 / 9;
  const availW = areaSize.w / (1 + 2 * MARGIN);
  const availH = areaSize.h / (1 + 2 * MARGIN);
  const picW = Math.max(80, Math.min(availW, availH * ratio));
  const picH = picW / ratio;

  useEffect(() => {
    const c = canvas.current;
    if (!c || !img || mode === 'original') return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(picW * dpr); const h = Math.round(picH * dpr);
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    if (mode === 'preview') paintPreview(ctx, img, lights, existing, w, h);
    else paintGuide(ctx, img, lights, w, h);
  }, [img, mode, lights, existing, picW, picH]);

  // ── palette: click = add at centre, drag = add where dropped ──
  const paletteDrag = useRef<{ type: LightType; id: number; x: number; y: number; moved: boolean } | null>(null);
  const picPoint = (clientX: number, clientY: number) => {
    const r = pic.current?.getBoundingClientRect();
    if (!r) return null;
    const x = (clientX - r.left) / r.width; const y = (clientY - r.top) / r.height;
    return x >= -MARGIN && x <= 1 + MARGIN && y >= -MARGIN && y <= 1 + MARGIN ? { x: Math.min(POS_MAX, Math.max(POS_MIN, x)), y: Math.min(POS_MAX, Math.max(POS_MIN, y)) } : null;
  };
  const palDown = (e: React.PointerEvent, type: LightType) => {
    if (e.button !== 0 || !canAdd(lights)) return;
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    paletteDrag.current = { type, id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
  };
  const palMove = (e: React.PointerEvent) => {
    const d = paletteDrag.current;
    if (!d || d.id !== e.pointerId) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return;
    d.moved = true;
    setGhost({ type: d.type, x: e.clientX, y: e.clientY });
  };
  const palUp = (e: React.PointerEvent) => {
    const d = paletteDrag.current;
    if (!d || d.id !== e.pointerId) return;
    paletteDrag.current = null;
    setGhost(null);
    if (!d.moved) { actions.add(d.type); return; }
    const p = picPoint(e.clientX, e.clientY);
    if (p) actions.add(d.type, p.x, p.y);
  };

  const onKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); return; }
    if (e.key === 'Tab' && root.current) {
      const f = [...root.current.querySelectorAll<HTMLElement>('button:not([disabled]), input, select, textarea, [tabindex="0"]')];
      if (f.length) {
        const i = f.indexOf(document.activeElement as HTMLElement);
        const next = e.shiftKey ? (i <= 0 ? f.length - 1 : i - 1) : (i === f.length - 1 ? 0 : i + 1);
        e.preventDefault(); f[next].focus();
      }
      return;
    }
    if (actions.onKey(e)) return;
    // Keep canvas shortcuts (space-pan, letters) from reaching the workshop behind the modal.
    if (!(e.metaKey || e.ctrlKey)) e.stopPropagation();
  }, [actions, onClose]);

  // Focus can fall back to <body> (e.g. the focused disc was deleted): keys still belong to the stage.
  useEffect(() => {
    const onWin = (e: KeyboardEvent) => {
      if (e.target !== document.body && e.target !== document.documentElement) return;
      if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
      if (actions.onKey(e)) root.current?.focus();
    };
    window.addEventListener('keydown', onWin);
    return () => window.removeEventListener('keydown', onWin);
  }, [actions, onClose]);

  // Keep keyboard focus inside the dialog when the focused element disappears (deleted light).
  useEffect(() => {
    if (root.current && (document.activeElement === document.body || !document.activeElement)) root.current.focus();
  }, [lights.length]);

  const full = !canAdd(lights);

  return createPortal(
    <div className={s.backdrop} data-canvas-overlay onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={root} className={s.stage} role="dialog" aria-modal="true" aria-label="Light Room stage" tabIndex={-1}
        data-light-stage onKeyDown={onKeyDown}>
        <header className={s.stageHead}>
          <strong>Light Room — stage</strong>
          <div className={s.segmented} role="radiogroup" aria-label="View">
            {(['preview', 'guide', 'original'] as StageMode[]).map((m) => (
              <button key={m} type="button" role="radio" aria-checked={mode === m} className={mode === m ? s.segOn : s.seg}
                onClick={() => setMode(m)} data-stage-mode={m}>
                {m === 'preview' ? 'Preview ◐' : m === 'guide' ? 'Light plan ▦' : 'Original ▢'}
              </button>
            ))}
          </div>
          <button type="button" className={s.doneBtn} onClick={onClose}>Done</button>
          <button type="button" className={s.iconBtn} onClick={onClose} aria-label="Close stage"><X size={14} /></button>
        </header>
        <div className={s.stageBody}>
          <nav className={s.palette} aria-label="Add a light">
            <div className={s.paletteHead}>{full ? `Max ${MAX_LIGHTS} lights` : 'Drag onto the picture'}</div>
            {LIGHT_TYPES.map((t) => (
              <button key={t} type="button" className={s.palItem} disabled={full} data-palette={t}
                title={full ? `A rig holds max ${MAX_LIGHTS} lights` : `Drag ${LIGHT_TYPE_LABEL[t]} onto the picture, or click to add it at the centre`}
                onPointerDown={(e) => palDown(e, t)} onPointerMove={palMove} onPointerUp={palUp} onPointerCancel={() => { paletteDrag.current = null; setGhost(null); }}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); actions.add(t); } }}>
                <span aria-hidden>{LIGHT_TYPE_GLYPH[t]}</span> {LIGHT_TYPE_LABEL[t]}
              </button>
            ))}
          </nav>
          <div className={s.stageCenter}>
            <div ref={area} className={s.area}>
              {!src ? (
                <div className={s.empty}>Wire a picture into Image</div>
              ) : (
                <div className={s.frame} style={{ width: picW * (1 + 2 * MARGIN), height: picH * (1 + 2 * MARGIN) }}>
                  <div ref={pic} className={s.pic} data-light-picture style={{ width: picW, height: picH, left: picW * MARGIN, top: picH * MARGIN }}>
                    {mode === 'original'
                      ? <img src={src} alt="Original picture" className={s.picImg} draggable={false} />
                      : <canvas ref={canvas} className={s.picImg} aria-label={mode === 'preview' ? 'Approximate preview' : 'Light plan sent to Banana 3'} />}
                    {mode !== 'guide' && (
                      <LightOverlay lights={lights} selectedId={selectedId} onSelect={onSelect} onCommit={onCommit}
                        interactive onWheelEdit={actions.wheel} />
                    )}
                  </div>
                </div>
              )}
            </div>
            <p className={s.hint}>
              {mode === 'preview' ? 'Approximate preview — Relight renders real shadows. ' : mode === 'guide' ? 'Exactly the light plan sent to Banana 3 as a reference picture. ' : ''}
              Drag a light onto the picture · drag to move (⌥ no snap) · drag the ring to aim (⇧ 15°) · arrows nudge 1 % (⇧ 10 %) · Del removes · ⌘D duplicates · ⌘Z undo
            </p>
          </div>
          <aside className={s.side}>
            {selected
              ? <LightProps light={selected} index={selIndex} onChange={(p) => actions.update(selected.id, p)} onType={(t) => actions.setType(selected.id, t)} />
              : <p className={s.muted}>{lights.length ? 'Select a light to edit it.' : 'No lights yet — drag one from the palette.'}</p>}
            <LightList lights={lights} selectedId={selectedId} onSelect={onSelect} onToggle={actions.toggle} onDuplicate={actions.duplicate} onRemove={actions.remove} />
          </aside>
        </div>
        {ghost && (
          <div className={s.ghost} style={{ left: ghost.x, top: ghost.y }} aria-hidden>{LIGHT_TYPE_GLYPH[ghost.type]}</div>
        )}
      </div>
    </div>,
    document.body,
  );
};
