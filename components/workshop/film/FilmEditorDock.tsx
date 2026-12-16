// R13 Film — the docked Film editor at the bottom of the canvas (SPEC D7/D8/D12, CONTRACT §5). The ONLY bottom
// overlay: preview, transport, ruler, the dock-size band, zoom (⌘+/⌘−/pinch, `\` fits), snapping (S), total/target
// with Fit to target, Export. Keys inside the dock never reach the canvas.
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ChevronsLeft, ChevronsRight, Magnet, Maximize2, Pause, Play, SkipBack, SkipForward, X, ZoomIn, ZoomOut,
} from 'lucide-react';
import { usePipelineStore } from '@/stores/pipelineStore';
import { filmDocOf, isFilmNode } from '@/lib/film/model';
import { useFilmLayout, useFilmTargetSec } from '@/lib/film/useFilmLayout';
import { filmHeader, fitPxPerSec, fitToTargetLabel } from '@/lib/film/header';
import { formatTime } from '@/lib/film/timecode';
import { editPoints, fitToTarget } from '@/lib/film/timing';
import { focusCard } from '../flow/canvasAnnouncer';
import { revealCards } from './links/revealCards';
import { FilmBand } from './band/FilmBand';
import { BORDER_HIT_PX } from './band/bandModel';
import { FilmExportButton } from './export/FilmExportButton';
import { FilmViewer } from './player/FilmViewer';
import { DockRuler } from './player/DockRuler';
import { useFilmPlayer, type FilmPlayer } from './player/useFilmPlayer';
import { KEY_ZOOM_STEP, useDockZoom } from './player/useDockZoom';
import { anchoredScroll } from './player/ruler';
import { DOCK_MAX_H, DOCK_MIN_H, clampFitPxPerSec, clampPxPerSec, useFilmEditor } from './filmEditorStore';
import styles from './FilmEditorDock.module.css';

/** Timeline side padding (px) = the band's own, so ruler ticks line up with clip edges. */
const PAD = BORDER_HIT_PX / 2;
/** Canvas height kept above the dock at its tallest (px). */
const CANVAS_KEEP = 140;
const TYPING = 'input, textarea, select, [contenteditable="true"]';
const TABBABLE = 'button, input, select, textarea, a[href], [tabindex]';

/** Last control Tab reaches inside `root` (roving groups expose one tab stop). */
function lastTabStop(root: HTMLElement): HTMLElement | undefined {
  const stops = [...root.querySelectorAll<HTMLElement>(TABBABLE)]
    .filter((el) => el.tabIndex >= 0 && !el.hasAttribute('disabled') && el.getClientRects().length > 0);
  return stops[stops.length - 1];
}

const DockPanel: React.FC<{ filmId: string; title: string }> = ({ filmId, title }) => {
  const dockRef = useRef<HTMLElement>(null);
  const timelineRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<{ sec: number; oldPx: number; scrollLeft: number } | null>(null);
  const resizeRef = useRef<{ y: number; h: number } | null>(null);
  const [view, setView] = useState({ width: 0, scrollLeft: 0 });
  const [selectedClipKey, setSelectedClipKey] = useState<string | null>(null);

  const layout = useFilmLayout(filmId);
  const doc = usePipelineStore((s) => filmDocOf(s.nodes.find((n) => n.id === filmId)));
  const targetSec = useFilmTargetSec(filmId);
  const {
    heightPx, pxPerSec: zoom, keepFit, snap, close, setHeight, setPxPerSec, setFittedPxPerSec, setKeepFit, toggleSnap,
  } = useFilmEditor();
  const player = useFilmPlayer(filmId);

  const fps = layout?.fps ?? doc.fps;
  const totalSec = layout?.totalSec ?? 0;
  const totalF = layout?.totalF ?? 0;
  const fitPx = fitPxPerSec(totalSec, view.width, PAD);
  // DF11: Fit may go below the manual floor; once fitted, trims keep the scale unless Fit is toggled on (SB-J7).
  const px = keepFit || zoom === null ? clampFitPxPerSec(fitPx ?? 100) : zoom;
  const header = filmHeader({ fps, totalF, clips: layout?.clips ?? [] }, targetSec);
  const { targetF } = header;
  const fitBlocked = targetF === undefined
    ? 'Give the Film a target length first'
    : header.clips === 0 ? 'The film is empty' : header.status === 'on' ? 'The film already lasts its target' : '';
  const playheadX = PAD + player.t * px;

  const zoomBy = useCallback((factor: number) => {
    const el = timelineRef.current;
    const next = clampPxPerSec(px * factor);
    // Below the manual floor (a long film fitted) zooming out stops there; zooming in jumps to the floor.
    if (!el || next === px || (factor < 1 && next > px)) return;
    anchorRef.current = { sec: player.t, oldPx: px, scrollLeft: el.scrollLeft };
    setPxPerSec(next);
  }, [px, player.t, setPxPerSec]);
  /** `\` / Fit button: toggles "keep fitted"; turning it off keeps the fitted scale. */
  const toggleFit = () => {
    if (keepFit) { setFittedPxPerSec(px); setKeepFit(false); return; }
    setKeepFit(true);
    if (timelineRef.current) timelineRef.current.scrollLeft = 0;
  };
  const fitToTargetNow = () => {
    if (fitBlocked || targetF === undefined) return;
    usePipelineStore.getState().filmEdit(filmId, fitToTargetLabel(title, targetF, fps), (d, l) => fitToTarget(d, l, targetF));
  };
  const closeDock = () => {
    const canvas = dockRef.current?.parentElement ?? null;
    close();
    focusCard(canvas, filmId);
  };
  const seekTo = (sec: number) => { player.pause(); player.seek(sec); };
  const stepEdit = (dir: 1 | -1) => {
    if (!layout) return;
    const f = player.t * fps;
    const points = editPoints(layout);
    const to = dir > 0 ? points.find((p) => p > f + 0.5) : [...points].reverse().find((p) => p < f - 0.5);
    seekTo((to ?? (dir > 0 ? totalF : 0)) / fps);
  };
  const runKey = (e: React.KeyboardEvent, p: FilmPlayer): boolean => {
    switch (e.key) {
      case ' ': case 'k': case 'K': p.toggle(); return true;
      case 'j': case 'J': if (e.shiftKey) seekTo(p.t - 1); else p.stepClip(-1); return true;
      case 'l': case 'L': if (e.shiftKey) seekTo(p.t + 1); else p.stepClip(1); return true;
      case 'ArrowLeft': if (e.shiftKey) seekTo(p.t - 1); else p.stepFrame(-1); return true;
      case 'ArrowRight': if (e.shiftKey) seekTo(p.t + 1); else p.stepFrame(1); return true;
      case 'ArrowUp': stepEdit(-1); return true;
      case 'ArrowDown': stepEdit(1); return true;
      case 'Home': seekTo(0); return true;
      case 'End': seekTo(totalSec); return true;
      case 's': case 'S': toggleSnap(); return true;
      case '\\': toggleFit(); return true;
      case 'Escape': closeDock(); return true;
      default: return false;
    }
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey) return; // ⌘Z / ⇧⌘Z still reach the shared undo; ⌘± belongs to useDockZoom.
    // Tab past the dock's last stop goes back to the Film card (the dock is the canvas's last element: PU-J-7).
    if (e.key === 'Tab' && !e.shiftKey && dockRef.current && e.target === lastTabStop(dockRef.current)) {
      e.preventDefault();
      focusCard(dockRef.current.parentElement, filmId);
      return;
    }
    if (e.key !== 'Tab') e.stopPropagation(); // nothing typed in the dock reaches the canvas (Space, Delete, F…)
    if (e.defaultPrevented || e.altKey || (e.target as HTMLElement).closest(TYPING)) return;
    if (runKey(e, player)) e.preventDefault();
  };
  // Space on a focused dock button plays; it must not also press that button on keyup.
  const onKeyUp = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === ' ' && !(e.target as HTMLElement).closest(TYPING)) e.preventDefault();
  };
  const maxHeight = () => Math.min(DOCK_MAX_H, (dockRef.current?.parentElement?.clientHeight ?? 900) - CANVAS_KEEP);
  const onResizeDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    resizeRef.current = { y: e.clientY, h: heightPx };
  };
  const onResizeMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = resizeRef.current;
    if (start) setHeight(start.h + start.y - e.clientY, maxHeight());
  };
  const onResizeEnd = () => { resizeRef.current = null; };
  const onResizeKey = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 64 : 16;
    if (e.key === 'ArrowUp') setHeight(heightPx + step, maxHeight());
    else if (e.key === 'ArrowDown') setHeight(heightPx - step, maxHeight());
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  useDockZoom({ dockRef, timelineRef, zoomBy });
  // A zoom keeps the playhead where it was on screen.
  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    const el = timelineRef.current;
    anchorRef.current = null;
    if (anchor && el) el.scrollLeft = anchoredScroll(anchor.scrollLeft, anchor.sec, anchor.oldPx, px, PAD);
  }, [px]);
  // Timeline width (fit zoom) and scroll position (visible ruler ticks).
  useEffect(() => {
    const el = timelineRef.current;
    if (!el) return;
    const measure = () => setView({ width: el.clientWidth, scrollLeft: el.scrollLeft });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    el.addEventListener('scroll', measure, { passive: true });
    return () => { observer.disconnect(); el.removeEventListener('scroll', measure); };
  }, []);
  // While playing, the timeline pages along with the playhead.
  useEffect(() => {
    const el = timelineRef.current;
    if (!el || !player.playing) return;
    if (playheadX > el.scrollLeft + el.clientWidth - PAD || playheadX < el.scrollLeft) el.scrollLeft = playheadX - PAD * 2;
  }, [playheadX, player.playing]);
  // The canvas learns the dock height: other bottom-anchored overlays sit above var(--film-dock-h).
  useEffect(() => {
    const canvas = dockRef.current?.parentElement;
    canvas?.style.setProperty('--film-dock-h', `${heightPx}px`);
    return () => { canvas?.style.removeProperty('--film-dock-h'); };
  }, [heightPx]);
  // The first fit is frozen: later trims keep the scale (Fit toggled on refits live).
  useEffect(() => {
    if (zoom === null && !keepFit && fitPx !== null) setFittedPxPerSec(fitPx);
  }, [zoom, keepFit, fitPx, setFittedPxPerSec]);
  // Focus lands in the dock on open, so its keys work at once; the view glides so the Film card sits above it (DF7).
  useEffect(() => {
    dockRef.current?.focus({ preventScroll: true });
    revealCards([filmId]);
  }, [filmId]);

  return (
    <section
      ref={dockRef}
      className={styles.dock}
      style={{ height: heightPx }}
      tabIndex={-1}
      aria-label={`Film editor — ${title}`}
      data-film-editor
      data-film-id={filmId}
      data-canvas-overlay
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.stopPropagation()}
    >
      <div
        className={styles.resize}
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize the Film editor (↑ / ↓)"
        title="Drag to resize the Film editor"
        aria-valuemin={DOCK_MIN_H}
        aria-valuemax={DOCK_MAX_H}
        aria-valuenow={heightPx}
        tabIndex={0}
        onPointerDown={onResizeDown}
        onPointerMove={onResizeMove}
        onPointerUp={onResizeEnd}
        onPointerCancel={onResizeEnd}
        onKeyDown={onResizeKey}
        data-film-dock-resize
      />
      <header className={styles.header}>
        <span className={styles.title} title={title}>{title}</span>
        <div className={styles.group} role="group" aria-label="Transport">
          <button type="button" className={styles.btn} aria-label="Go to start (Home)" title="Go to start (Home)" onClick={() => seekTo(0)}><SkipBack size={14} /></button>
          <button type="button" className={styles.btn} aria-label="Previous clip (J)" title="Previous clip (J)" onClick={() => player.stepClip(-1)}><ChevronsLeft size={14} /></button>
          <button
            type="button"
            className={`${styles.btn} ${styles.play}`}
            aria-label={player.playing ? 'Pause (Space)' : 'Play (Space)'}
            title={player.playing ? 'Pause (Space)' : 'Play (Space)'}
            onClick={player.toggle}
            data-film-play
            data-playing={player.playing || undefined}
          >
            {player.playing ? <Pause size={14} /> : <Play size={14} />}
          </button>
          <button type="button" className={styles.btn} aria-label="Next clip (L)" title="Next clip (L)" onClick={() => player.stepClip(1)}><ChevronsRight size={14} /></button>
          <button type="button" className={styles.btn} aria-label="Go to end (End)" title="Go to end (End)" onClick={() => seekTo(totalSec)}><SkipForward size={14} /></button>
        </div>
        <span className={styles.clock} data-film-dock-time>{formatTime(Math.round(player.t * fps), fps)}</span>
        <span
          className={styles.total}
          data-film-total
          data-delta={header.status === 'none' ? undefined : header.status}
          title={header.status === 'none' ? `Film length — ${header.clipsText}` : `Film length / target — ${header.diffText ?? 'on target'}`}
        >
          {header.totalText}
          {header.targetText && <> / {header.targetText}</>}
          {header.diffText && <span className={styles.delta}>{header.diffText}</span>}
        </span>
        <button
          type="button"
          className={styles.textBtn}
          aria-disabled={fitBlocked ? true : undefined}
          title={fitBlocked || `Scale the unlocked stills so the film lasts ${header.targetText}`}
          onClick={fitToTargetNow}
          data-film-fit-target
        >
          Fit to target
        </button>
        <span className={styles.spacer} />
        <button
          type="button"
          className={styles.btn}
          aria-pressed={snap}
          aria-label="Snapping (S) — hold Shift while dragging to skip it"
          title={`Snapping ${snap ? 'on' : 'off'} (S) — hold Shift while dragging to skip it`}
          onClick={toggleSnap}
          data-film-snap
        >
          <Magnet size={14} />
        </button>
        <div className={styles.group} role="group" aria-label="Band zoom">
          <button type="button" className={styles.btn} aria-label="Zoom out (⌘−)" title="Zoom out (⌘−)" onClick={() => zoomBy(1 / KEY_ZOOM_STEP)}><ZoomOut size={14} /></button>
          <span className={styles.zoom} data-film-zoom title="Band zoom (pixels per second)">{px < 10 ? px.toFixed(1) : Math.round(px)} px/s</span>
          <button type="button" className={styles.btn} aria-label="Zoom in (⌘+)" title="Zoom in (⌘+)" onClick={() => zoomBy(KEY_ZOOM_STEP)}><ZoomIn size={14} /></button>
          <button
            type="button"
            className={styles.btn}
            aria-label="Keep the film fitted to the width (\)"
            title={keepFit ? 'Fitted to the width — press to keep this zoom while you trim (\)' : 'Fit the film to the width and keep it fitted (\)'}
            aria-pressed={keepFit}
            onClick={toggleFit}
            data-film-fit-width
          >
            <Maximize2 size={14} />
          </button>
        </div>
        <FilmExportButton filmId={filmId} />
        <button type="button" className={styles.btn} aria-label="Close Film editor (Esc)" title="Close Film editor (Esc)" onClick={closeDock} data-film-dock-close><X size={14} /></button>
      </header>
      <div className={styles.body}>
        <div className={styles.viewer}><FilmViewer filmId={filmId} size="dock" /></div>
        <div className={styles.timeline} ref={timelineRef} data-film-timeline>
          <div className={styles.track} style={{ width: PAD * 2 + totalSec * px }}>
            <DockRuler
              totalSec={totalSec}
              fps={fps}
              pxPerSec={px}
              padPx={PAD}
              fromSec={Math.max(0, (view.scrollLeft - PAD) / px)}
              toSec={(view.scrollLeft + view.width) / px}
              playheadSec={player.t}
              onScrubStart={player.pause}
              onSeek={player.seek}
            />
            <div className={styles.band}>
              <FilmBand
                filmId={filmId}
                size="dock"
                pxPerSec={px}
                snap={snap}
                playheadSec={player.t}
                onSeek={player.seek}
                selectedClipKey={selectedClipKey}
                onSelectClip={setSelectedClipKey}
              />
            </div>
            <span className={styles.playhead} style={{ left: playheadX }} data-film-dock-playhead aria-hidden />
          </div>
          {layout && layout.clips.length === 0 && (
            <p className={styles.hint}>Wire pictures or clips into the Film card, or select cards and press F.</p>
          )}
        </div>
      </div>
    </section>
  );
};

/** Mounted by WorkshopFlow where the old strip was; renders only while a Film is open (useFilmEditor().open(id)). */
export const FilmEditorDock: React.FC = () => {
  const openFilmId = useFilmEditor((s) => s.openFilmId);
  const close = useFilmEditor((s) => s.close);
  const title = usePipelineStore((s) => {
    const node = openFilmId ? s.nodes.find((n) => n.id === openFilmId) : undefined;
    return node && isFilmNode(node) ? node.title || 'Film' : null;
  });
  // The Film card was deleted (or another project opened): the dock closes.
  useEffect(() => { if (openFilmId && title === null) close(); }, [openFilmId, title, close]);
  if (!openFilmId || title === null) return null;
  return <DockPanel key={openFilmId} filmId={openFilmId} title={title} />;
};
