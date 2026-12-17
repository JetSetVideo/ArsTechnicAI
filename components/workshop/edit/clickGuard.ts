// R15 FIX lane SHEET (BRK-04) — the second click of a double-click on an Edit-tab maker must not land on the NEW
// card's panel. The maker swaps the inspector to the new card's Params within the double-click window, so the 2nd
// press used to hit whatever control sat under the pointer (Camera Angle's "Bird's-eye" preset → 2 paid angles,
// folded into the "Added Camera Angle" undo step). After a maker click, presses at the same spot within the
// double-click time are swallowed in the capture phase (before React sees them). A press elsewhere, or later, is a
// real click and goes through.

/** Longest double-click interval we honour (macOS default is 500 ms). */
export const FOLLOW_UP_MS = 500;
/** How far (px) the 2nd press of a double-click may land from the first. */
export const FOLLOW_UP_RADIUS = 8;

export interface PressAt { x: number; y: number; t: number }

/** Pure: is this press the tail of the maker click at `at` (same spot, inside the double-click time)? */
export function isFollowUpPress(at: PressAt | null, press: { x: number; y: number; t: number }, ms = FOLLOW_UP_MS, radius = FOLLOW_UP_RADIUS): boolean {
  if (!at) return false;
  const dt = press.t - at.t;
  if (dt < 0 || dt > ms) return false;
  return Math.hypot(press.x - at.x, press.y - at.y) <= radius;
}

const EVENTS = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick', 'auxclick'] as const;

/**
 * Swallow the rest of a double-click that started a maker at (x, y). Keyboard makes (no pointer position) install
 * nothing. Returns the remover (also runs by itself after FOLLOW_UP_MS).
 */
export function swallowFollowUpClicks(x: number, y: number, win: Window | undefined = typeof window !== 'undefined' ? window : undefined): () => void {
  if (!win || (x === 0 && y === 0)) return () => {};
  const at: PressAt = { x, y, t: performance.now() };
  const stop = (e: Event) => {
    const m = e as MouseEvent;
    if (!isFollowUpPress(at, { x: m.clientX, y: m.clientY, t: performance.now() })) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  for (const type of EVENTS) win.addEventListener(type, stop, true);
  let done = false;
  const remove = () => {
    if (done) return;
    done = true;
    for (const type of EVENTS) win.removeEventListener(type, stop, true);
  };
  win.setTimeout(remove, FOLLOW_UP_MS + 50);
  return remove;
}
