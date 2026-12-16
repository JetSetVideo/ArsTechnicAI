// R13 Film — dock ruler maths and zoom anchoring (pure).

/** Nice major-tick steps (seconds); the first one ≥ MIN_MAJOR_PX apart on screen wins. */
const STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
const MIN_MAJOR_PX = 72;
/** Screen px a label needs left of the film-end label (that one is drawn left of its tick). */
export const END_LABEL_ROOM_PX = 104;

export interface RulerTicks {
  step: number;
  /** Labelled ticks (seconds). */
  major: number[];
  /** Unlabelled ticks between them (seconds). */
  minor: number[];
}

/** Ticks visible between `fromSec` and `toSec` (clamped to the film), at `pxPerSec`. */
export function rulerTicks(totalSec: number, pxPerSec: number, fromSec = 0, toSec = totalSec): RulerTicks {
  const step = STEPS.find((s) => s * pxPerSec >= MIN_MAJOR_PX) ?? STEPS[STEPS.length - 1];
  const sub = step * pxPerSec >= 160 ? 10 : step * pxPerSec >= 100 ? 5 : 2;
  const minorStep = step / sub;
  const lo = Math.max(0, fromSec);
  const hi = Math.min(totalSec, toSec);
  const major: number[] = [];
  const minor: number[] = [];
  const first = Math.floor(lo / minorStep);
  for (let i = first; i * minorStep <= hi + 1e-9; i += 1) {
    const sec = Math.round(i * minorStep * 1000) / 1000;
    if (sec < lo - 1e-9) continue;
    if (i % sub === 0) major.push(sec); else minor.push(sec);
  }
  return { step, major, minor };
}

/** scrollLeft that keeps time `anchorSec` at the same screen x after a zoom from `oldPx` to `newPx`. */
export function anchoredScroll(scrollLeft: number, anchorSec: number, oldPx: number, newPx: number, padPx: number): number {
  const screenX = padPx + anchorSec * oldPx - scrollLeft;
  return Math.max(0, padPx + anchorSec * newPx - screenX);
}
