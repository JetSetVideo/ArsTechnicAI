// R13 Film — what the preview shows at time t (pure): the clip under the playhead, its transition partner while a
// dissolve / fade runs, and the next clip preloaded (opacity 0). Transitions never change the total (R6): the
// blend is centred on the cut, half before and half after it.
import { clipAt } from '@/lib/film/playhead';
import type { FilmClip, FilmLayout } from '@/lib/film/model';

export type Backdrop = 'black' | 'white';

export interface ViewerLayer {
  clip: FilmClip;
  opacity: number;
  /** <video>.currentTime for video clips on screen; undefined = not on screen (preload / still). */
  videoSec?: number;
}

export interface ViewerFrame {
  layers: ViewerLayer[];
  backdrop: Backdrop;
}

const BLENDS = new Set(['dissolve', 'fade-black', 'fade-white']);
/** Transition length when the entry does not set one (catalog Film default). */
export const DEFAULT_TRANSITION_SEC = 0.5;

const videoTime = (clip: FilmClip, fps: number, localSec: number): number | undefined => {
  if (clip.media !== 'video') return undefined;
  const inSec = (clip.inF ?? 0) / fps;
  const outSec = clip.outF !== undefined ? clip.outF / fps : Infinity;
  return Math.max(inSec, Math.min(outSec, inSec + localSec));
};

/** The blend leaving clip `a` (last clip of its block) into the next clip, or null for a cut. */
function blendAfter(layout: FilmLayout, a: FilmClip): { kind: string; sec: number } | null {
  const next = layout.clips[a.index + 1];
  if (!next || next.entryId === a.entryId) return null;
  const block = layout.blocks.find((b) => b.entryId === a.entryId);
  const kind = block?.entry.transition ?? 'cut';
  if (!BLENDS.has(kind)) return null;
  // Never longer than either neighbour.
  const sec = Math.min(block?.entry.transitionSec ?? DEFAULT_TRANSITION_SEC, a.frames / layout.fps, next.frames / layout.fps);
  return sec > 0 ? { kind, sec } : null;
}

export function viewerFrame(layout: FilmLayout | undefined, t: number): ViewerFrame {
  const hit = layout ? clipAt(layout, t) : null;
  if (!layout || !hit) return { layers: [], backdrop: 'black' };
  const { fps } = layout;
  const cut = (clip: FilmClip) => clip.endF / fps;
  const at = (clip: FilmClip, opacity: number): ViewerLayer => ({
    clip, opacity, videoSec: videoTime(clip, fps, t - clip.startF / fps),
  });

  // A blend around the cut before this clip or after it.
  const prev = layout.clips[hit.index - 1];
  const before = prev ? blendAfter(layout, prev) : null;
  const after = blendAfter(layout, hit.clip);
  let pair: { a: FilmClip; b: FilmClip; kind: string; p: number } | null = null;
  if (before && prev && t < cut(prev) + before.sec / 2) {
    pair = { a: prev, b: hit.clip, kind: before.kind, p: (t - (cut(prev) - before.sec / 2)) / before.sec };
  } else if (after && t > cut(hit.clip) - after.sec / 2) {
    const b = layout.clips[hit.index + 1];
    pair = { a: hit.clip, b, kind: after.kind, p: (t - (cut(hit.clip) - after.sec / 2)) / after.sec };
  }

  const preload = (clip: FilmClip | undefined): ViewerLayer[] => (clip ? [{ clip, opacity: 0 }] : []);
  if (!pair) {
    return { layers: [at(hit.clip, 1), ...preload(layout.clips[hit.index + 1])], backdrop: 'black' };
  }
  const p = Math.max(0, Math.min(1, pair.p));
  const tail = preload(layout.clips[pair.b.index + 1]);
  if (pair.kind === 'dissolve') {
    return { layers: [at(pair.a, 1), at(pair.b, p), ...tail], backdrop: 'black' };
  }
  // Fade to black / white: out over the first half, in over the second.
  return {
    layers: [at(pair.a, Math.max(0, 1 - 2 * p)), at(pair.b, Math.max(0, 2 * p - 1)), ...tail],
    backdrop: pair.kind === 'fade-white' ? 'white' : 'black',
  };
}
