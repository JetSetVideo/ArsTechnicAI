// R13 Film — the preview clock: ONE per Film id (module level), shared by the card face and the dock (SPEC D7, R6/RC5).
//
// Time is derived from wall-clock deltas (`now()` at play + elapsed), never accumulated per frame, so a throttled
// requestAnimationFrame (hidden tab, busy main thread) never slows the film down — it only draws fewer frames.
// Each tick is scheduled on BOTH rAF and a setTimeout fallback (whichever fires first wins), and the last timeout is
// aimed at the exact end, so the clock stops on time even when rAF never fires.

export interface ClockState {
  /** Playhead (seconds). */
  t: number;
  playing: boolean;
  /** Film length (seconds), fed by the layout. */
  total: number;
}

export interface ClockEnv {
  now: () => number;
  raf: (cb: () => void) => number;
  cancelRaf: (id: number) => void;
  setTimer: (cb: () => void, ms: number) => unknown;
  clearTimer: (id: unknown) => void;
}

export interface FilmClock {
  get: () => ClockState;
  subscribe: (listener: () => void) => () => void;
  setTotal: (sec: number) => void;
  play: () => void;
  pause: () => void;
  toggle: () => void;
  seek: (sec: number) => void;
}

/** Longest gap between two ticks when rAF is throttled (ms). */
export const FALLBACK_TICK_MS = 40;

const browserEnv = (): ClockEnv => ({
  now: () => performance.now(),
  raf: (cb) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(cb) : 0),
  cancelRaf: (id) => { if (id && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(id); },
  setTimer: (cb, ms) => setTimeout(cb, ms),
  clearTimer: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
});

export function createFilmClock(env: ClockEnv = browserEnv()): FilmClock {
  let state: ClockState = { t: 0, playing: false, total: 0 };
  const listeners = new Set<() => void>();
  let anchorWall = 0;
  let anchorT = 0;
  let rafId = 0;
  let timerId: unknown = null;

  const emit = (next: ClockState) => {
    if (next.t === state.t && next.playing === state.playing && next.total === state.total) return;
    state = next;
    listeners.forEach((l) => l());
  };
  const unschedule = () => {
    env.cancelRaf(rafId);
    rafId = 0;
    if (timerId !== null) env.clearTimer(timerId);
    timerId = null;
  };
  const schedule = () => {
    unschedule();
    const remainingMs = Math.max(0, (state.total - state.t) * 1000);
    rafId = env.raf(tick);
    timerId = env.setTimer(tick, Math.min(FALLBACK_TICK_MS, remainingMs));
  };
  function tick() {
    unschedule();
    if (!state.playing) return;
    const t = anchorT + (env.now() - anchorWall) / 1000;
    if (t >= state.total) {
      emit({ ...state, t: state.total, playing: false });
      return;
    }
    emit({ ...state, t });
    schedule();
  }

  const clamp = (sec: number) => Math.max(0, Math.min(Number.isFinite(sec) ? sec : 0, state.total));
  const play = () => {
    if (state.playing || state.total <= 0) return;
    // At the end, Play starts again from 0.
    const t = state.t >= state.total ? 0 : state.t;
    anchorWall = env.now();
    anchorT = t;
    emit({ ...state, t, playing: true });
    schedule();
  };
  const pause = () => {
    if (!state.playing) return;
    const t = clamp(anchorT + (env.now() - anchorWall) / 1000);
    unschedule();
    emit({ ...state, t, playing: false });
  };

  return {
    get: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    setTotal: (sec) => {
      const total = Math.max(0, sec);
      if (total === state.total) return;
      if (state.playing && state.t >= total) {
        unschedule();
        emit({ t: total, playing: false, total });
        return;
      }
      emit({ ...state, total, t: Math.min(state.t, total) });
      if (state.playing) schedule();
    },
    play,
    pause,
    toggle: () => (state.playing ? pause() : play()),
    seek: (sec) => {
      const t = clamp(sec);
      anchorWall = env.now();
      anchorT = t;
      emit({ ...state, t });
      if (state.playing) schedule();
    },
  };
}

const clocks = new Map<string, FilmClock>();

/** THE clock of a Film (created on first use, lives for the page). */
export function filmClock(filmId: string): FilmClock {
  let clock = clocks.get(filmId);
  if (!clock) {
    clock = createFilmClock();
    clocks.set(filmId, clock);
  }
  return clock;
}

// Walk / judge handle: read a Film's clock state (`__arsFilmClock(id).get()`).
if (typeof window !== 'undefined') (window as unknown as { __arsFilmClock?: typeof filmClock }).__arsFilmClock = filmClock;
