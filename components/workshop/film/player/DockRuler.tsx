// R13 Film — the dock's time ruler: timecodes at a zoom-aware step; press/drag scrubs the shared playhead.
import React, { useRef } from 'react';
import { formatTime } from '@/lib/film/timecode';
import { END_LABEL_ROOM_PX, rulerTicks } from './ruler';
import styles from './DockRuler.module.css';

interface DockRulerProps {
  totalSec: number;
  fps: number;
  pxPerSec: number;
  padPx: number;
  /** Visible time range (seconds) — only those ticks are drawn. */
  fromSec: number;
  toSec: number;
  playheadSec: number;
  onScrubStart: () => void;
  onSeek: (sec: number) => void;
}

export const DockRuler: React.FC<DockRulerProps> = ({
  totalSec, fps, pxPerSec, padPx, fromSec, toSec, playheadSec, onScrubStart, onSeek,
}) => {
  const scrubbing = useRef(false);
  const ticks = rulerTicks(totalSec, pxPerSec, fromSec, toSec);
  const x = (sec: number) => padPx + sec * pxPerSec;
  const isEnd = (sec: number) => sec > 0 && sec > totalSec - ticks.step / 2;
  const endSec = ticks.major.find(isEnd);
  const secAt = (e: React.PointerEvent<HTMLDivElement>) =>
    (e.clientX - e.currentTarget.getBoundingClientRect().left - padPx) / pxPerSec;

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    scrubbing.current = true;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    onScrubStart();
    onSeek(secAt(e));
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (scrubbing.current) onSeek(secAt(e));
  };
  const stop = () => { scrubbing.current = false; };
  // Slider keys: ←/→ (one frame, ⇧ one second) and Home/End bubble to the dock's transport keys; PageUp/PageDown
  // jump one ruler step here.
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'PageUp' && e.key !== 'PageDown') return;
    e.preventDefault();
    e.stopPropagation();
    onScrubStart();
    onSeek(Math.min(totalSec, Math.max(0, playheadSec + (e.key === 'PageUp' ? -ticks.step : ticks.step))));
  };

  return (
    <div
      className={styles.ruler}
      style={{ width: x(totalSec) + padPx }}
      role="slider"
      tabIndex={0}
      aria-label="Playhead position — press or drag the ruler, or use ← / → (frame), ⇧← / ⇧→ (second), Page Up / Page Down, Home / End"
      aria-valuemin={0}
      aria-valuemax={Math.round(totalSec * 10) / 10}
      aria-valuenow={Math.round(playheadSec * 10) / 10}
      aria-valuetext={`${formatTime(Math.round(playheadSec * fps), fps)} of ${formatTime(Math.round(totalSec * fps), fps)}`}
      data-film-ruler
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={stop}
      onPointerCancel={stop}
      onKeyDown={onKeyDown}
    >
      {ticks.minor.map((sec) => <span key={`m${sec}`} className={styles.minor} style={{ left: x(sec) }} />)}
      {ticks.major.map((sec) => (
        <span key={`M${sec}`} className={styles.major} style={{ left: x(sec) }}>
          {/* The film-end label sits left of its tick so it is never cut off; a label that would run into it is dropped. */}
          {isEnd(sec) ? (
            <span className={`${styles.label} ${styles.labelEnd}`}>{formatTime(Math.round(sec * fps), fps)}</span>
          ) : (endSec === undefined || (endSec - sec) * pxPerSec >= END_LABEL_ROOM_PX) && (
            <span className={styles.label}>{formatTime(Math.round(sec * fps), fps)}</span>
          )}
        </span>
      ))}
    </div>
  );
};
