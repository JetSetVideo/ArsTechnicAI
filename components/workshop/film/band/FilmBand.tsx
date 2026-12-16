// ─────────────────────────────────────────────────────────────────────────────
// R13 Film band (lane BAND) — the horizontal track of a Film: clips width ∝ duration, blocks, borders, timestamps,
// group brackets, playhead. Used by the Film card face (size 'card', fit to width) and the docked editor ('dock').
// SPEC D5–D7/D12, CONTRACT §5, SEAMS `<FilmBand …/>`.
//
//   • Reads ONLY useFilmLayout + filmDocOf; writes ONLY filmEdit / removeFilmEntry, once per gesture END.
//     During a drag the band draws a local preview layout (lib/film relayoutFilm), never a store write per move.
//   • Borders: 8 px drawn / 28 px hit. Outer border drag = ripple (⌥ roll); inner border = roll inside the block
//     (block length kept → manual; ⌥ ripples the block). ⌥ on a video clip's START border (or the first clip's start
//     handle) trims its in point (DF9). Block header / clip drag = reorder blocks.
//   • Timestamp click / Enter → "Ends at" field (the border time); clip label double-click / ⇧Enter → "Length" (DF2).
//     Typed values and [ ] steps that would leave a clip < 0.2 s are refused with the reason, nothing written (DF1).
//   • Keys (one Tab stop, roving over clips): ←/→ clip, ⌥←/⌥→ move block, [ ] trim ∓/± 0.1 s (⇧ 1 s), Delete/⌫
//     remove, Space/K play, J/L previous/next clip, Home/End, Esc clip → band → card/dock (DF12). Handled keys never
//     reach the canvas (preventDefault + stopPropagation; the global Delete would delete the Film card).
//   • pointerdown never reaches the card (no card drag / marquee); double-click on the card band opens the editor.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Equal } from 'lucide-react';
import { usePipelineStore } from '@/stores/pipelineStore';
import { useFilmLayout } from '@/lib/film/useFilmLayout';
import { filmDocOf, type FilmDoc, type FilmLayout } from '@/lib/film/model';
import { formatDuration, formatTime, secToFrames } from '@/lib/film/timecode';
import { nextClipStart, prevClipStart } from '@/lib/film/playhead';
import {
  defaultBorderMode, dragBorder, editPoints, evenOut, hideClip, isVideoClip, moveEntry, relayoutFilm, trimVideoIn,
  trySetBorderTime, trySetLength, type BorderMode,
} from '@/lib/film/timing';
import { clipsLabel, fitPxPerSec } from '@/lib/film/header';
import { announce } from '../../flow/canvasAnnouncer';
import { filmClock } from '../player/filmClock';
import { useFilmPlayer } from '../player/useFilmPlayer';
import { useFilmEditor } from '../filmEditorStore';
import {
  BORDER_HIT_PX, DRAG_SLOP_PX, borderEditLabel, borderModeFor, borderName, clipName, clipPath, dropIndex, framesToPx,
  inPointLabel, inPointName, lengthEditLabel, previewBorderDrag, pxToFrames, timestampName, trimAnnouncement,
  visibleTimestamps,
} from './bandModel';
import { TimeField } from './TimeField';
import { filmMoveLabel } from '../links/filmActions';
import styles from './FilmBand.module.css';

export interface FilmBandProps {
  filmId: string;
  size: 'card' | 'dock';
  /** Dock zoom; the card fits the film to its width. */
  pxPerSec?: number;
  /** Playhead from the owner; unset = the shared film clock. */
  playheadSec?: number;
  onSeek?: (sec: number) => void;
  snap?: boolean;
  selectedClipKey?: string | null;
  onSelectClip?: (key: string | null) => void;
}

/** Inner padding so the first / last border keeps its whole 24 px hit area inside the band. */
const PAD = BORDER_HIT_PX / 2;
const TIMESTAMP_PX = 40;
const STEP_SEC = 0.1;
/** Block width that holds the label, the "manual" badge and a worded Even out; below it the button is an icon. */
const EVEN_OUT_FULL_PX = 132;
/** Below this the "manual" badge gives way to the (icon) Even out button. */
const BADGE_MIN_PX = 96;
const BIG_STEP_SEC = 1;

/** `border` −1 = the START of the first clip (a video's in point handle, DF9). */
type Drag =
  | { kind: 'border'; border: number; x0: number; scale: number; dx: number; alt: boolean; shift: boolean }
  | { kind: 'block'; entryId: string; clipIndex: number | null; x0: number; scale: number; dx: number; moved: boolean; bandLeft: number };

/** The video clip whose in point a drag on `border` trims: the first clip's start handle, or ⌥ on a video's start border. */
function inPointClip(layout: FilmLayout, border: number, alt: boolean): number | null {
  const clip = layout.clips[border + 1];
  if (!clip || !isVideoClip(clip)) return null;
  return border < 0 || alt ? border + 1 : null;
}

/** trySetLength as a filmEdit op (the doc unchanged when refused). */
function trySetLengthOr(doc: FilmDoc, layout: FilmLayout, index: number, frames: number, mode: BorderMode): FilmDoc {
  const r = trySetLength(doc, layout, index, frames, mode);
  return r.ok ? r.doc : doc;
}

const filmTitle = (filmId: string) => usePipelineStore.getState().nodes.find((n) => n.id === filmId)?.title ?? 'Film';

/** Playhead line on the shared clock (re-renders alone, not the band). */
function ClockPlayhead({ filmId, fps, pxPerSec }: { filmId: string; fps: number; pxPerSec: number }) {
  const { t } = useFilmPlayer(filmId);
  return <PlayheadLine x={framesToPx(t * fps, fps, pxPerSec)} />;
}

function PlayheadLine({ x }: { x: number }) {
  return <div className={styles.playhead} style={{ left: PAD + x }} data-film-playhead aria-hidden />;
}

export function FilmBand({
  filmId, size, pxPerSec: zoom, playheadSec, onSeek, snap = false, selectedClipKey, onSelectClip,
}: FilmBandProps) {
  // ── selectors ──
  const layout = useFilmLayout(filmId);
  const doc = usePipelineStore((s) => filmDocOf(s.nodes.find((n) => n.id === filmId)));

  // ── local state ──
  const rootRef = useRef<HTMLDivElement>(null);
  const clipRefs = useRef(new Map<number, HTMLButtonElement>());
  const pendingFocusKey = useRef<string | null>(null);
  const [width, setWidth] = useState(0);
  const [focusIndex, setFocusIndex] = useState(0);
  const [editing, setEditing] = useState<number | null>(null);
  const [lengthEditing, setLengthEditing] = useState<number | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  dragRef.current = drag;

  // ── derived ──
  const fps = layout?.fps ?? 24;
  const totalF = layout?.totalF ?? 0;
  const pps = size === 'card' || !zoom ? fitPxPerSec(totalF / fps, width, PAD) ?? 0 : zoom;
  const preview = useMemo((): { layout: FilmLayout; doc: FilmDoc; deltaF: number; mode: BorderMode } | null => {
    if (!layout || !drag) return null;
    if (drag.kind === 'border') {
      const inClip = inPointClip(layout, drag.border, drag.alt);
      if (inClip !== null) {
        const next = trimVideoIn(doc, layout, inClip, pxToFrames(drag.dx, fps, pps));
        return { layout: next === doc ? layout : relayoutFilm(layout, next), doc: next, deltaF: 0, mode: 'ripple' };
      }
      const mode = borderModeFor(layout, drag.border, drag.alt);
      const points = snap && !drag.shift
        ? [...editPoints(layout).filter((f) => f !== layout.clips[drag.border]?.endF), ...(playheadSec !== undefined ? [secToFrames(playheadSec, fps)] : [])]
        : [];
      const p = previewBorderDrag(doc, layout, drag.border, drag.dx, pps, mode, points);
      return { ...p, mode };
    }
    if (!drag.moved) return null;
    const block = layout.blocks.find((b) => b.entryId === drag.entryId);
    if (!block) return null;
    const x = framesToPx(block.startF, fps, pps) + drag.dx + framesToPx(block.endF - block.startF, fps, pps) / 2;
    const to = dropIndex(layout, drag.entryId, x, pps);
    const next = moveEntry(doc, drag.entryId, to);
    return { layout: next === doc ? layout : relayoutFilm(layout, next), doc: next, deltaF: 0, mode: 'ripple' };
  }, [layout, drag, doc, pps, snap, playheadSec, fps]);
  const view = preview?.layout ?? layout;
  const stamps = useMemo(() => (view ? visibleTimestamps(view, pps, TIMESTAMP_PX) : []), [view, pps]);
  const hasBrackets = !!view?.blocks.some((b) => b.brackets.length > 0);
  const clipCount = view?.clips.length ?? 0;
  const focused = Math.min(focusIndex, Math.max(0, clipCount - 1));

  // ── handlers ──
  const commit = useCallback((label: string, op: (d: FilmDoc, l: FilmLayout) => FilmDoc, after?: FilmLayout) => {
    const ok = usePipelineStore.getState().filmEdit(filmId, label, op);
    if (ok) announce(after ? trimAnnouncement(after, label) : `${label}.`);
    return ok;
  }, [filmId]);

  const seek = useCallback((sec: number) => {
    if (onSeek) onSeek(sec); else filmClock(filmId).seek(sec);
  }, [filmId, onSeek]);

  const focusClip = useCallback((index: number) => {
    if (!layout || layout.clips.length === 0) return;
    const i = Math.max(0, Math.min(layout.clips.length - 1, index));
    setFocusIndex(i);
    clipRefs.current.get(i)?.focus({ preventScroll: size === 'card' });
    onSelectClip?.(layout.clips[i].key);
  }, [layout, onSelectClip, size]);

  const trimBy = useCallback((index: number, deltaSec: number) => {
    if (!layout) return;
    const clip = layout.clips[index];
    if (!clip) return;
    const mode = defaultBorderMode(layout, index);
    const frames = clip.frames + secToFrames(deltaSec, fps);
    // DF1: a step that would leave < 0.2 s (or more than a video holds) is refused, said aloud, nothing written.
    const res = trySetLength(doc, layout, index, frames, mode);
    if (!res.ok) { announce(`${res.error}.`); return; }
    if (res.doc === doc) return;
    const after = relayoutFilm(layout, res.doc);
    commit(lengthEditLabel(layout, after, index, mode), (d, l) => trySetLengthOr(d, l, index, frames, mode), after);
  }, [layout, doc, fps, commit]);

  const moveBlock = useCallback((index: number, dir: 1 | -1) => {
    if (!layout) return;
    const clip = layout.clips[index];
    if (!clip) return;
    const from = doc.entries.findIndex((e) => e.id === clip.entryId);
    const to = from + dir;
    if (from < 0 || to < 0 || to >= doc.entries.length) return;
    const block = layout.blocks.find((b) => b.entryId === clip.entryId);
    pendingFocusKey.current = clip.key;
    const ok = usePipelineStore.getState().filmEdit(filmId, filmMoveLabel(layout.blocks, clip.entryId, to), (d) => moveEntry(d, clip.entryId, to));
    if (ok) announce(`Moved ${block?.label ?? clip.label} to place ${to + 1} of ${doc.entries.length}.`);
  }, [layout, doc, filmId]);

  const removeAt = useCallback((index: number) => {
    if (!layout) return;
    const clip = layout.clips[index];
    if (!clip) return;
    const block = layout.blocks.find((b) => b.entryId === clip.entryId);
    const left = layout.clips.length - (block && block.clips.length > 1 ? 1 : block?.clips.length ?? 1);
    const title = filmTitle(filmId);
    if (block && block.clips.length > 1) {
      usePipelineStore.getState().filmEdit(filmId, `Removed ${clip.label} from ${title}`, (d) => hideClip(d, clip.entryId, clip.key));
      announce(`Removed ${clip.label} from ${title}. ${clipsLabel(left)} left.`);
    } else {
      usePipelineStore.getState().removeFilmEntry(filmId, clip.entryId);
      announce(`Removed ${block?.label ?? clip.label} from ${title}. ${clipsLabel(left)} left.`);
    }
    const nextIndex = Math.max(0, Math.min(index, left - 1));
    setFocusIndex(nextIndex);
    window.setTimeout(() => {
      const el = clipRefs.current.get(nextIndex);
      if (el) el.focus({ preventScroll: true }); else rootRef.current?.focus({ preventScroll: true });
    }, 0);
  }, [layout, filmId]);

  /** "Ends at" field (DF2: the border time). Returns the reason when refused (DF1): the field stays open. */
  const commitTimestamp = useCallback((border: number, sec: number): string | void => {
    if (!layout) return;
    const timeF = secToFrames(sec, fps);
    const mode = defaultBorderMode(layout, border);
    const res = trySetBorderTime(doc, layout, border, timeF, mode);
    if (!res.ok) return res.error;
    // Focus goes back to the clip BEFORE the field unmounts: a key pressed right after never lands on <body>.
    clipRefs.current.get(border)?.focus({ preventScroll: true });
    setEditing(null);
    if (res.doc !== doc) {
      const after = relayoutFilm(layout, res.doc);
      commit(borderEditLabel(layout, after, border, mode), (d, l) => {
        const r = trySetBorderTime(d, l, border, timeF, mode);
        return r.ok ? r.doc : d;
      }, after);
    }
  }, [layout, doc, fps, commit]);

  /** "Length" field of a clip (DF2): ripple, refused below 0.2 s (DF1). */
  const commitLength = useCallback((index: number, sec: number): string | void => {
    if (!layout) return;
    const frames = secToFrames(sec, fps);
    const res = trySetLength(doc, layout, index, frames, 'ripple');
    if (!res.ok) return res.error;
    clipRefs.current.get(index)?.focus({ preventScroll: true });
    setLengthEditing(null);
    if (res.doc !== doc) {
      const after = relayoutFilm(layout, res.doc);
      commit(lengthEditLabel(layout, after, index, 'ripple'), (d, l) => trySetLengthOr(d, l, index, frames, 'ripple'), after);
    }
  }, [layout, doc, fps, commit]);

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!layout) return;
    const target = event.target as HTMLElement;
    if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') return;
    if (event.metaKey || event.ctrlKey) return;
    const clock = filmClock(filmId);
    const n = layout.clips.length;
    const big = event.shiftKey;
    let handled = true;
    switch (event.code === 'BracketLeft' || event.code === 'BracketRight' ? event.code : event.key) {
      case 'ArrowLeft':
      case 'ArrowRight': {
        const dir = event.key === 'ArrowRight' ? 1 : -1;
        if (event.altKey) moveBlock(focused, dir); else focusClip(focused + dir);
        break;
      }
      case 'BracketLeft': if (n) trimBy(focused, -(big ? BIG_STEP_SEC : STEP_SEC)); break;
      case 'BracketRight': if (n) trimBy(focused, big ? BIG_STEP_SEC : STEP_SEC); break;
      case 'Enter': if (n) { if (big) setLengthEditing(focused); else setEditing(focused); } break;
      case 'Delete':
      case 'Backspace': if (n) removeAt(focused); break;
      case ' ':
      case 'k':
      case 'K': clock.toggle(); break;
      case 'j':
      case 'J': clock.pause(); seek(big ? Math.max(0, clock.get().t - 1) : prevClipStart(layout, clock.get().t)); break;
      case 'l':
      case 'L': clock.pause(); seek(big ? Math.min(layout.totalSec, clock.get().t + 1) : nextClipStart(layout, clock.get().t)); break;
      case 'Home': seek(0); break;
      case 'End': seek(layout.totalSec); break;
      case 'Escape': {
        // DF12: Esc on a clip → the band root; Esc on the root → the card (card band) or on to the dock, which closes.
        if (target !== rootRef.current) rootRef.current?.focus({ preventScroll: true });
        else if (size === 'card') (rootRef.current.closest('[data-node]') as HTMLElement | null)?.focus?.({ preventScroll: true });
        else handled = false;
        break;
      }
      default: handled = false;
    }
    if (handled) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  const startBorder = (event: React.PointerEvent, border: number) => {
    if (event.button !== 0 || !rootRef.current) return;
    event.preventDefault();
    const rect = rootRef.current.getBoundingClientRect();
    const scale = rootRef.current.offsetWidth ? rect.width / rootRef.current.offsetWidth : 1;
    const focusAt = Math.max(0, border);
    setFocusIndex(focusAt);
    // Focus leaves any text field (inspector Length…) so ⌘Z after the drag is the canvas undo (RC-J7).
    clipRefs.current.get(focusAt)?.focus({ preventScroll: true });
    setDrag({ kind: 'border', border, x0: event.clientX, scale: scale || 1, dx: 0, alt: event.altKey, shift: event.shiftKey });
  };

  const startBlock = (event: React.PointerEvent, entryId: string, clipIndex: number | null) => {
    if (event.button !== 0 || !rootRef.current) return;
    const rect = rootRef.current.getBoundingClientRect();
    const scale = rootRef.current.offsetWidth ? rect.width / rootRef.current.offsetWidth : 1;
    setDrag({ kind: 'block', entryId, clipIndex, x0: event.clientX, scale: scale || 1, dx: 0, moved: false, bandLeft: rect.left });
  };

  const onBandDoubleClick = (event: React.MouseEvent) => {
    if (size !== 'card') return;
    if ((event.target as HTMLElement).closest('[data-film-timestamp], [data-time-field], [data-film-even-out]')) return;
    event.stopPropagation();
    useFilmEditor.getState().open(filmId);
  };

  // ── effects ──
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Pointer gestures: window listeners while a drag is live (commit on pointerup only).
  const active = !!drag;
  useEffect(() => {
    if (!active) return;
    const move = (event: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const dx = (event.clientX - d.x0) / d.scale;
      if (d.kind === 'border') setDrag({ ...d, dx, alt: event.altKey, shift: event.shiftKey });
      else setDrag({ ...d, dx, moved: d.moved || Math.abs(dx) >= DRAG_SLOP_PX });
    };
    const up = () => {
      const d = dragRef.current;
      setDrag(null);
      if (!d || !layout) return;
      if (d.kind === 'border') {
        const inClip = inPointClip(layout, d.border, d.alt);
        if (inClip !== null) {
          const deltaF = pxToFrames(d.dx, fps, pps);
          const next = trimVideoIn(doc, layout, inClip, deltaF);
          if (next === doc) return;
          const after = relayoutFilm(layout, next);
          commit(inPointLabel(after, inClip), (dd, ll) => trimVideoIn(dd, ll, inClip, deltaF), after);
          return;
        }
        const mode = borderModeFor(layout, d.border, d.alt);
        const points = snap && !d.shift
          ? [...editPoints(layout).filter((f) => f !== layout.clips[d.border]?.endF), ...(playheadSec !== undefined ? [secToFrames(playheadSec, fps)] : [])]
          : [];
        const p = previewBorderDrag(doc, layout, d.border, d.dx, pps, mode, points);
        if (p.doc === doc) return;
        const deltaF = p.deltaF;
        commit(borderEditLabel(layout, p.layout, d.border, mode), (dd, ll) => dragBorder(dd, ll, d.border, deltaF, mode), p.layout);
        return;
      }
      if (!d.moved) {
        if (d.clipIndex !== null) {
          focusClip(d.clipIndex);
          seek((layout.clips[d.clipIndex]?.startF ?? 0) / fps);
        }
        return;
      }
      const block = layout.blocks.find((b) => b.entryId === d.entryId);
      if (!block) return;
      const x = framesToPx(block.startF, fps, pps) + d.dx + framesToPx(block.endF - block.startF, fps, pps) / 2;
      const to = dropIndex(layout, d.entryId, x, pps);
      if (doc.entries.findIndex((e) => e.id === d.entryId) === to) return;
      if (d.clipIndex !== null) pendingFocusKey.current = layout.clips[d.clipIndex]?.key ?? null;
      const ok = usePipelineStore.getState().filmEdit(filmId, filmMoveLabel(layout.blocks, d.entryId, to), (dd) => moveEntry(dd, d.entryId, to));
      if (ok) announce(`Moved ${block.label} to place ${to + 1} of ${doc.entries.length}.`);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, [active, layout, doc, pps, snap, playheadSec, fps, filmId, commit, focusClip, seek]);

  // Focus follows a moved clip (⌥←/→, block drag).
  useEffect(() => {
    const key = pendingFocusKey.current;
    if (!key || !layout) return;
    pendingFocusKey.current = null;
    const i = layout.clips.findIndex((c) => c.key === key);
    if (i < 0) return;
    setFocusIndex(i);
    window.setTimeout(() => clipRefs.current.get(i)?.focus({ preventScroll: true }), 0);
  }, [layout]);

  // The card face announces clips added from anywhere (F, chip, wire) — once per film, not by the dock too.
  // A change that came from the shared Undo/Redo says what it undid instead (FT-J5): "Undid Removed p2 from Film."
  const seenRef = useRef<{ count: number; undo: number; redo: number; redoLabel: string | null } | null>(null);
  useEffect(() => {
    if (size !== 'card' || !layout) return;
    const { undoDepth, redoDepth, undoLabel, redoLabel } = usePipelineStore.getState();
    const prev = seenRef.current;
    seenRef.current = { count: layout.clips.length, undo: undoDepth, redo: redoDepth, redoLabel };
    if (!prev) return;
    const film = `${filmTitle(filmId)} is ${formatDuration(layout.totalF, layout.fps)}, ${clipsLabel(layout.clips.length)}.`;
    if (redoDepth > prev.redo && undoDepth < prev.undo) { announce(`Undid ${redoLabel ?? 'the last edit'}. ${film}`); return; }
    // A new edit also empties the redo stack: Redo is told apart by the label it re-applied.
    if (redoDepth === prev.redo - 1 && undoDepth > prev.undo && undoLabel === prev.redoLabel) { announce(`Redid ${undoLabel ?? 'the edit'}. ${film}`); return; }
    if (layout.clips.length > prev.count) {
      const added = layout.clips.length - prev.count;
      announce(`Added ${clipsLabel(added)} to ${filmTitle(filmId)}. ${clipsLabel(layout.clips.length)}, ${formatTime(layout.totalF, layout.fps)} seconds.`);
    }
  }, [size, layout, filmId]);

  // ── render ──
  if (!view) return null;
  const x = (f: number) => PAD + framesToPx(f, fps, pps);
  const trackW = framesToPx(view.totalF, fps, pps) + 2 * PAD;
  const dragBorderIndex = drag?.kind === 'border' ? drag.border : null;
  const movingEntry = drag?.kind === 'block' && drag.moved ? drag.entryId : null;

  return (
    <div
      ref={rootRef}
      className={styles.band}
      data-size={size}
      data-film-band
      data-film-id={filmId}
      data-px-per-sec={pps ? pps.toFixed(3) : '0'}
      data-dragging={drag ? drag.kind : undefined}
      role="group"
      aria-roledescription="film band"
      aria-label={`Film band, ${clipsLabel(view.clips.length)}, ${formatTime(view.totalF, fps)} seconds. Arrows pick a clip, brackets trim, Enter types the end time, Shift+Enter the length, Delete removes, Space plays, Escape leaves.`}
      tabIndex={view.clips.length === 0 ? 0 : -1}
      onKeyDown={onKeyDown}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={onBandDoubleClick}
    >
      {view.clips.length === 0 ? (
        <p className={styles.bandEmpty}>No clips yet — wire pictures or clips into this Film.</p>
      ) : (
        <div className={styles.track} style={{ width: trackW }} data-has-brackets={hasBrackets ? '' : undefined}>
          {/* Block headers: label, timing badge, Even out; press-drag reorders the block. */}
          <div className={styles.blockRow}>
            {view.blocks.filter((b) => b.clips.length > 0).map((b) => {
              const w = framesToPx(b.endF - b.startF, fps, pps);
              const multi = b.clips.length > 1;
              const manual = multi && b.timing === 'manual';
              return (
                <div
                  key={b.entryId}
                  className={styles.block}
                  data-film-block
                  data-entry-id={b.entryId}
                  data-timing={b.timing}
                  data-moving={movingEntry === b.entryId ? '' : undefined}
                  style={{ left: x(b.startF), width: w }}
                  title={`${b.label} — drag to move this block`}
                  onPointerDown={(e) => startBlock(e, b.entryId, null)}
                >
                  <span className={styles.blockLabel}>{b.label}{multi ? ` · ${b.clips.length}` : ''}</span>
                  {manual && w >= BADGE_MIN_PX && <span className={styles.badge} title="Clips keep their own times">manual</span>}
                  {/* Narrow blocks keep an icon-only Even out (same name) instead of losing it (SB-J9). */}
                  {manual && (
                    <button
                      type="button"
                      className={styles.evenOut}
                      data-film-even-out
                      data-compact={w < EVEN_OUT_FULL_PX ? '' : undefined}
                      aria-label={`Even out ${b.label} — every picture gets the same time`}
                      title={`Even out ${b.label} — every picture gets the same time`}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => {
                        const after = relayoutFilm(view, evenOut(doc, view, b.entryId));
                        commit(`Evened out ${b.label}`, (d, l) => evenOut(d, l, b.entryId), after);
                      }}
                    >
                      {w < EVEN_OUT_FULL_PX ? <Equal size={14} aria-hidden /> : 'Even out'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Clips: one roving Tab stop. */}
          <div className={styles.clipRow}>
            {view.clips.map((c, i) => (
              <button
                key={c.key}
                ref={(el) => { if (el) clipRefs.current.set(i, el); else clipRefs.current.delete(i); }}
                type="button"
                className={styles.clip}
                data-film-clip
                data-clip-key={c.key}
                data-clip-index={i}
                data-media={c.media}
                data-selected={selectedClipKey === c.key ? '' : undefined}
                data-block-start={view.clips[i - 1]?.entryId !== c.entryId ? '' : undefined}
                style={{ left: x(c.startF), width: Math.max(2, framesToPx(c.frames, fps, pps)) }}
                tabIndex={i === focused ? 0 : -1}
                aria-label={clipName(view, i)}
                title={`${clipPath(c)} · ${formatTime(c.frames, fps)} s`}
                onFocus={() => setFocusIndex(i)}
                onPointerDown={(e) => startBlock(e, c.entryId, i)}
              >
                {c.thumb || c.media === 'image'
                  ? <img src={c.thumb ?? c.src} alt="" draggable={false} className={styles.thumb} />
                  : <span className={styles.thumbVideo} aria-hidden>▶</span>}
                <span className={styles.clipLabel} data-film-clip-label
                  onDoubleClick={(e) => { e.stopPropagation(); setFocusIndex(i); setLengthEditing(i); }}>{c.label}</span>
                <span className={styles.clipDur}>{formatTime(c.frames, fps)}</span>
              </button>
            ))}
            {lengthEditing !== null && view.clips[lengthEditing] && (
              <TimeField
                key={`len:${view.clips[lengthEditing].key}`}
                className={styles.lengthField}
                style={{ left: Math.min(Math.max(x(view.clips[lengthEditing].startF), 0), Math.max(0, trackW - 112)) }}
                valueSec={view.clips[lengthEditing].frames / fps}
                fps={fps}
                caption="Length"
                label={`Length of ${view.clips[lengthEditing].label}`}
                autoFocus
                onCommit={(sec) => commitLength(lengthEditing, sec)}
                onCancel={() => { clipRefs.current.get(lengthEditing)?.focus({ preventScroll: true }); setLengthEditing(null); }}
              />
            )}
          </div>

          {/* Subgroup brackets under their clips. */}
          {hasBrackets && (
            <div className={styles.bracketRow}>
              {view.blocks.flatMap((b) => b.brackets.map((r) => {
                const from = b.clips[r.from];
                const to = b.clips[r.to];
                if (!from || !to) return null;
                return (
                  <div key={`${b.entryId}:${r.label}:${r.from}`} className={styles.bracket} data-film-bracket
                    style={{ left: x(from.startF), width: framesToPx(to.endF - from.startF, fps, pps) }} title={r.label}>
                    <span>{r.label}</span>
                  </div>
                );
              }))}
            </div>
          )}

          {/* A first clip that is a video gets a start handle: drag = its in point (DF9). */}
          {view.clips[0] && isVideoClip(view.clips[0]) && (
            <button
              type="button"
              tabIndex={-1}
              className={styles.border}
              data-film-border
              data-border-index={-1}
              data-border-mode="in"
              data-active={dragBorderIndex === -1 ? '' : undefined}
              style={{ left: x(0) - BORDER_HIT_PX / 2, width: BORDER_HIT_PX }}
              aria-label={inPointName(view, 0)}
              title={inPointName(view, 0)}
              onPointerDown={(e) => startBorder(e, -1)}
            >
              <span className={styles.borderLine} aria-hidden />
            </button>
          )}

          {/* Borders: 8 px drawn, 28 px hit (tabIndex -1: the keyboard trims with [ ] on the clip). */}
          {view.clips.map((c, i) => {
            const mode = defaultBorderMode(view, i);
            return (
              <button
                key={`b:${c.key}`}
                type="button"
                tabIndex={-1}
                className={styles.border}
                data-film-border
                data-border-index={i}
                data-border-mode={mode}
                data-inner={mode === 'roll' ? '' : undefined}
                data-active={dragBorderIndex === i ? '' : undefined}
                style={{ left: x(c.endF) - BORDER_HIT_PX / 2, width: BORDER_HIT_PX }}
                aria-label={borderName(view, i)}
                title={borderName(view, i)}
                onPointerDown={(e) => startBorder(e, i)}
              >
                <span className={styles.borderLine} aria-hidden />
              </button>
            );
          })}

          {/* Timestamps (end of each clip): click → type the exact time. */}
          <div className={styles.stampRow}>
            {stamps.map((i) => {
              const c = view.clips[i];
              const left = Math.min(Math.max(x(c.endF) - TIMESTAMP_PX / 2, 0), trackW - TIMESTAMP_PX);
              if (editing === i) {
                return (
                  <TimeField
                    key={`t:${c.key}`}
                    className={styles.stampField}
                    style={{ left: Math.min(Math.max(x(c.endF) - 56, 0), trackW - 112) }}
                    valueSec={c.endF / fps}
                    fps={fps}
                    caption="Ends at"
                    label={`${c.label} ends at`}
                    autoFocus
                    onCommit={(sec) => commitTimestamp(i, sec)}
                    onCancel={() => { clipRefs.current.get(i)?.focus({ preventScroll: true }); setEditing(null); }}
                  />
                );
              }
              return (
                <button
                  key={`t:${c.key}`}
                  type="button"
                  tabIndex={-1}
                  className={styles.stamp}
                  data-film-timestamp
                  data-border-index={i}
                  style={{ left, width: TIMESTAMP_PX }}
                  aria-label={timestampName(view, i)}
                  title={timestampName(view, i)}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => { setFocusIndex(i); setEditing(i); }}
                >
                  {formatTime(c.endF, fps)}
                </button>
              );
            })}
            {/* Enter on a clip whose timestamp is thinned out still gets a field. */}
            {editing !== null && !stamps.includes(editing) && view.clips[editing] && (
              <TimeField
                className={styles.stampField}
                style={{ left: Math.min(Math.max(x(view.clips[editing].endF) - 56, 0), trackW - 112) }}
                valueSec={view.clips[editing].endF / fps}
                fps={fps}
                caption="Ends at"
                label={`${view.clips[editing].label} ends at`}
                autoFocus
                onCommit={(sec) => commitTimestamp(editing, sec)}
                onCancel={() => { clipRefs.current.get(editing)?.focus({ preventScroll: true }); setEditing(null); }}
              />
            )}
          </div>

          {playheadSec !== undefined
            ? <PlayheadLine x={framesToPx(playheadSec * fps, fps, pps)} />
            : <ClockPlayhead filmId={filmId} fps={fps} pxPerSec={pps} />}
        </div>
      )}
    </div>
  );
}
