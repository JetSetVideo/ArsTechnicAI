// R13 Film — playhead lookups for the in-app player (SPEC D7). Pure; the player owns the rAF clock.

import type { FilmClip, FilmLayout } from './model';

export interface PlayheadHit {
  clip: FilmClip;
  index: number;
  /** Seconds into the clip. */
  localSec: number;
  /** Video: where the <video> element should be (inF + local), in seconds. Stills: undefined. */
  videoSec?: number;
}

/** The clip under time `tSec` (start inclusive, end exclusive; the film end shows the last clip). Null when empty. */
export function clipAt(layout: FilmLayout, tSec: number): PlayheadHit | null {
  const clips = layout.clips;
  if (clips.length === 0 || layout.totalF === 0) return null;
  const f = Math.max(0, Math.min(tSec * layout.fps, layout.totalF));
  let lo = 0;
  let hi = clips.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (clips[mid].startF <= f) lo = mid; else hi = mid - 1;
  }
  // Zero-length clips cannot happen (min length), but an exact end lands on the next clip.
  const clip = clips[lo];
  const localSec = (f - clip.startF) / layout.fps;
  return {
    clip,
    index: lo,
    localSec,
    ...(clip.media === 'video' ? { videoSec: (clip.inF ?? 0) / layout.fps + localSec } : {}),
  };
}

/** Start (seconds) of the clip after / before the one at `tSec` (J/L keys). */
export function nextClipStart(layout: FilmLayout, tSec: number): number {
  const hit = clipAt(layout, tSec);
  if (!hit) return 0;
  const next = layout.clips[hit.index + 1];
  return (next ? next.startF : layout.totalF) / layout.fps;
}

export function prevClipStart(layout: FilmLayout, tSec: number): number {
  const hit = clipAt(layout, tSec);
  if (!hit) return 0;
  const f = tSec * layout.fps;
  // Inside a clip (past its first frame): back to its start; on its start: the previous clip.
  if (f - hit.clip.startF > 0.5) return hit.clip.startF / layout.fps;
  const prev = layout.clips[hit.index - 1];
  return (prev ? prev.startF : 0) / layout.fps;
}
