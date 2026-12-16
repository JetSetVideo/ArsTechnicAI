// R13 FIX (FX-CORE) — the ONE clip count, fit scale and total/target header model every Film surface reads
// (card face, inspector, dock, export, runner, announcements). Pure.

import { formatDuration, secToFrames } from './timecode';
import type { FilmLayout } from './model';

/** "1 clip" · "0 clips" · "6 clips". */
export function clipsLabel(n: number): string {
  return `${n} clip${n === 1 ? '' : 's'}`;
}

/** DF11: Fit to width may go this low (manual zoom keeps its own 10..400 px/s range). */
export const FIT_MIN_PX_PER_SEC = 0.5;

/** px/s that fits `totalSec` into `widthPx` minus `padPx` on both sides; null when there is nothing to fit. */
export function fitPxPerSec(totalSec: number, widthPx: number, padPx = 0): number | null {
  const room = widthPx - 2 * padPx;
  if (!(totalSec > 0) || !(room > 0)) return null;
  return Math.max(FIT_MIN_PX_PER_SEC, room / totalSec);
}

export interface FilmHeader {
  clips: number;
  clipsText: string;
  totalF: number;
  totalText: string;
  targetF?: number;
  targetText?: string;
  /** totalF − targetF (0 without a target). */
  diffF: number;
  status: 'none' | 'on' | 'over' | 'under';
  /** "2.0 s over the target" / "0.5 s under the target". */
  diffText?: string;
  /** "6 clips · 17.0 s" (no target). */
  line: string;
}

/** Total / target header of a film (SPEC D8): same numbers and words on the card, inspector and dock. */
export function filmHeader(layout: Pick<FilmLayout, 'fps' | 'totalF' | 'clips'>, targetSec?: number): FilmHeader {
  const { fps, totalF } = layout;
  const clips = layout.clips.length;
  const clipsText = clipsLabel(clips);
  const totalText = formatDuration(totalF, fps);
  const base = { clips, clipsText, totalF, totalText, line: `${clipsText} · ${totalText}` };
  if (targetSec === undefined || !(targetSec > 0)) return { ...base, diffF: 0, status: 'none' };
  const targetF = secToFrames(targetSec, fps);
  const diffF = totalF - targetF;
  const status = diffF === 0 ? 'on' : diffF > 0 ? 'over' : 'under';
  return {
    ...base, targetF, targetText: formatDuration(targetF, fps), diffF, status,
    ...(diffF !== 0 ? { diffText: `${formatDuration(Math.abs(diffF), fps)} ${status} the target` } : {}),
  };
}

/** History label of Fit to target (card, inspector and dock say the same). */
export function fitToTargetLabel(filmTitle: string, targetF: number, fps: number): string {
  return `Fitted ${filmTitle} to ${formatDuration(targetF, fps)}`;
}
