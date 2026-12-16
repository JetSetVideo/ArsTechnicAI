// R13 Film — React side of the preview clock (SEAMS: useFilmPlayer). One clock per Film id: the card face and the
// dock read and drive the same playhead.
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { useFilmLayout } from '@/lib/film/useFilmLayout';
import { nextClipStart, prevClipStart } from '@/lib/film/playhead';
import { filmClock, type ClockState } from './filmClock';

export interface FilmPlayer {
  /** Playhead (seconds). */
  t: number;
  playing: boolean;
  /** Film length (seconds). */
  total: number;
  play: () => void;
  pause: () => void;
  toggle: () => void;
  seek: (sec: number) => void;
  /** J/L: previous / next clip start (pauses). */
  stepClip: (dir: 1 | -1) => void;
  /** ←/→: one frame at the film fps (pauses). */
  stepFrame: (dir: 1 | -1) => void;
}

/** Keeps the clock's length in step with the live layout; returns the layout for callers that need it. */
function useClockLayout(filmId: string) {
  const layout = useFilmLayout(filmId);
  const clock = filmClock(filmId);
  const total = layout?.totalSec ?? 0;
  useEffect(() => { clock.setTotal(total); }, [clock, total]);
  return { layout, clock };
}

/** Full transport + playhead. Re-renders on every tick while playing: use `useFilmPlaying` for buttons only. */
export function useFilmPlayer(filmId: string): FilmPlayer {
  const { layout, clock } = useClockLayout(filmId);
  const state = useSyncExternalStore(clock.subscribe, clock.get, clock.get);
  const stepClip = useCallback((dir: 1 | -1) => {
    if (!layout) return;
    clock.pause();
    const t = clock.get().t;
    clock.seek(dir > 0 ? nextClipStart(layout, t) : prevClipStart(layout, t));
  }, [clock, layout]);
  const stepFrame = useCallback((dir: 1 | -1) => {
    const fps = layout?.fps ?? 24;
    clock.pause();
    clock.seek((Math.round(clock.get().t * fps) + dir) / fps);
  }, [clock, layout?.fps]);
  return useMemo(() => ({
    t: state.t,
    playing: state.playing,
    total: state.total,
    play: clock.play,
    pause: clock.pause,
    toggle: clock.toggle,
    seek: clock.seek,
    stepClip,
    stepFrame,
  }), [state, clock, stepClip, stepFrame]);
}

/** Playing flag only (no per-frame re-render): Play/Pause buttons. */
export function useFilmPlaying(filmId: string): boolean {
  const { clock } = useClockLayout(filmId);
  const select = useCallback(() => clock.get().playing, [clock]);
  return useSyncExternalStore(clock.subscribe, select, select);
}

/** Raw clock state for non-React readers (tests, walks). */
export function filmClockState(filmId: string): ClockState {
  return filmClock(filmId).get();
}
