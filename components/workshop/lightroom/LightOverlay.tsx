// Light discs (numbered, coloured), aim arrows and the aim handle, drawn over the picture.
// Interactive mode: drag a disc to move it (Alt = no snapping), drag the aim handle to aim it
// (Shift = 15° steps). One `onCommit` per gesture → one undo step.
import React, { useRef, useState } from 'react';
import {
  LIGHT_TYPE_GLYPH, LIGHT_TYPE_LABEL, aimLight, isOffFrame, moveLight, offFrameLabel, snapPos, clampPos,
  type LightSource,
} from '@/lib/lightroom/lights';
import { colorShort, displayHex } from '@/lib/lightroom/color';
import { xWords } from '@/lib/lightroom/prompt';
import s from './LightRoom.module.css';

export function lightAriaLabel(l: LightSource, i: number): string {
  const off = offFrameLabel(l);
  return `Light ${i + 1}, ${LIGHT_TYPE_LABEL[l.type].toLowerCase()}, ${colorShort(l.color)}, power ${l.power}, `
    + `${off || xWords(l.x)}, ${l.height}, ${l.place}${l.on ? '' : ', off'}`;
}

type Drag = { id: string; what: 'move' | 'aim'; pointerId: number; startX: number; startY: number; moved: boolean };

export interface LightOverlayProps {
  lights: LightSource[];
  selectedId: string | null;
  onSelect?: (id: string | null) => void;
  onCommit?: (next: LightSource[]) => void;
  interactive?: boolean;
  /** Wheel over the selected disc: power ±1 (⌥: softness). */
  onWheelEdit?: (id: string, dPower: number, dSoft: number) => void;
}

export const LightOverlay: React.FC<LightOverlayProps> = ({ lights, selectedId, onSelect, onCommit, interactive = false, onWheelEdit }) => {
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [draft, setDraftState] = useState<LightSource[] | null>(null);
  // The ref is the source of truth during a gesture: pointermove renders are batched, so the
  // pointerup handler may run before React re-rendered with the latest draft.
  const draftRef = useRef<LightSource[] | null>(null);
  const setDraft = (next: LightSource[] | null) => { draftRef.current = next; setDraftState(next); };
  const shown = draft ?? lights;

  const toPic = (clientX: number, clientY: number) => {
    const r = box.current!.getBoundingClientRect();
    return { x: (clientX - r.left) / r.width, y: (clientY - r.top) / r.height };
  };

  const down = (e: React.PointerEvent, id: string, what: Drag['what']) => {
    if (!interactive || e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    onSelect?.(id);
    (e.currentTarget as HTMLElement).focus?.();
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    drag.current = { id, what, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, moved: false };
    setDraft(lights);
  };

  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 2) return;
    d.moved = true;
    const p = toPic(e.clientX, e.clientY);
    const base = draftRef.current ?? lights;
    if (d.what === 'move') {
      const x = e.altKey ? p.x : snapPos(p.x);
      const y = e.altKey ? p.y : snapPos(p.y);
      setDraft(moveLight(base, d.id, x, y));
      return;
    }
    const l = base.find((v) => v.id === d.id);
    if (!l) return;
    let ax = p.x; let ay = p.y;
    if (e.shiftKey) {
      const r = box.current!.getBoundingClientRect();
      const dx = (p.x - l.x) * r.width; const dy = (p.y - l.y) * r.height;
      const len = Math.hypot(dx, dy);
      const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 12)) * (Math.PI / 12);
      ax = l.x + (Math.cos(a) * len) / r.width; ay = l.y + (Math.sin(a) * len) / r.height;
    }
    setDraft(aimLight(base, d.id, ax, ay));
  };

  const up = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    drag.current = null;
    const next = draftRef.current;
    setDraft(null);
    if (d.moved && next) onCommit?.(next);
  };

  return (
    <div ref={box} className={s.overlay} data-light-overlay onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      onPointerDown={(e) => { if (interactive && e.target === e.currentTarget) onSelect?.(null); }}>
      <svg className={s.arrows} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
        {shown.map((l) => (
          <line key={l.id} x1={l.x * 100} y1={l.y * 100} x2={l.aimX * 100} y2={l.aimY * 100}
            stroke={displayHex(l.color)} strokeOpacity={l.on ? 0.85 : 0.3} strokeWidth={l.id === selectedId ? 2.5 : 1.5}
            strokeDasharray={l.on ? undefined : '4 3'} vectorEffect="non-scaling-stroke" />
        ))}
      </svg>
      {shown.map((l, i) => {
        const color = displayHex(l.color);
        const sel = l.id === selectedId;
        const off = isOffFrame(l);
        return (
          <React.Fragment key={l.id}>
            <div
              role={interactive ? 'button' : undefined}
              tabIndex={interactive ? 0 : -1}
              aria-label={lightAriaLabel(l, i)}
              aria-pressed={interactive ? sel : undefined}
              data-light-id={l.id}
              title={lightAriaLabel(l, i)}
              className={`${s.disc} ${sel ? s.discSel : ''} ${off ? s.discOff : ''} ${l.on ? '' : s.discDisabled}`}
              style={{ left: `${l.x * 100}%`, top: `${l.y * 100}%`, ['--lc' as string]: color }}
              onPointerDown={(e) => down(e, l.id, 'move')}
              onFocus={() => interactive && onSelect?.(l.id)}
              onWheel={(e) => { if (sel && onWheelEdit) onWheelEdit(l.id, e.altKey ? 0 : (e.deltaY < 0 ? 1 : -1), e.altKey ? (e.deltaY < 0 ? 0.05 : -0.05) : 0); }}
            >
              <span className={s.discNum}>{i + 1}</span>
              <span className={s.discGlyph} aria-hidden>{LIGHT_TYPE_GLYPH[l.type]}</span>
              {off && interactive && <span className={s.offTag}>{offFrameLabel(l)}</span>}
            </div>
            {interactive && sel && (
              <div
                role="button" tabIndex={-1} aria-label={`Aim of light ${i + 1}`} data-aim-handle={l.id}
                className={s.aim} style={{ left: `${clampPos(l.aimX) * 100}%`, top: `${clampPos(l.aimY) * 100}%`, ['--lc' as string]: color }}
                onPointerDown={(e) => down(e, l.id, 'aim')}
              />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
};
