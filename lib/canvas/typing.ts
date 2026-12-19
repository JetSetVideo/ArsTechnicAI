// ─────────────────────────────────────────────────────────────────────────────
// R16 FIX LOOK · K10 — Space types in every text field (ADV-03).
//
// Two pure decisions, kept DOM-light so vitest (node env) can pin them:
//   • `spaceStartsCanvasPan(target, overCanvas)` — the canvas Space-pan listener (useSpaceKey) asks this before it
//     claims a Space press. Editable targets keep Space EVERYWHERE (inputs, textareas, selects, contenteditable and
//     anything inside one); a control inside a panel that floats over the canvas (inspector, overlays, dialogs)
//     keeps it too, even while the pointer rests over the canvas; elsewhere a focused control keeps Space only when
//     the pointer is off the canvas (click a toolbar button, then Space-drag on the canvas, still pans).
//   • `titleFieldValue(draft, title, shown)` — the inspector title shows the RAW text being typed: the display title
//     is trimmed (`displayTitle`), so binding it to a live input ate every space typed at the end ("Paris street"
//     became "Parisstreet"). The draft wins while it still matches the stored title; an undo or an outside rename
//     (title no longer matches) shows the stored title again.
// ─────────────────────────────────────────────────────────────────────────────

/** Space on these keeps its own meaning (press a button, tick a box, open a select). */
export const SPACE_OWNERS =
  'button, a[href], select, summary, input, textarea, [contenteditable]:not([contenteditable="false"]), [role="button"], [role="checkbox"], [role="radio"], [role="switch"], [role="menuitem"], [role="option"], [role="tab"], [role="slider"], [role="combobox"], [role="textbox"]';

/** Panels that float over (or above) the canvas: their controls always own Space. */
export const SPACE_PANELS = '[data-canvas-overlay], [data-inspector-panel], [role="dialog"], [aria-modal="true"], [role="menu"]';

/** The bits of an Element the decision reads (lets tests pass plain objects). */
export interface SpaceTarget {
  tagName?: string;
  isContentEditable?: boolean;
  closest?: (selector: string) => unknown;
}

/** Text-entry targets: Space is a character there, whatever the pointer is over. */
export function isTextEntry(target: SpaceTarget | null | undefined): boolean {
  if (!target) return false;
  const tag = (target.tagName ?? '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return typeof target.closest === 'function' && !!target.closest('[contenteditable]:not([contenteditable="false"]), [role="textbox"]');
}

/** True = the canvas may take this Space press as "hold to pan" (and preventDefault it). */
export function spaceStartsCanvasPan(target: SpaceTarget | null | undefined, overCanvas: boolean): boolean {
  if (!target) return true;
  if (isTextEntry(target)) return false;
  const closest = typeof target.closest === 'function' ? target.closest.bind(target) : null;
  if (!closest) return true;
  const control = !!closest(SPACE_OWNERS);
  if (control && closest(SPACE_PANELS)) return false;
  if (control && !overCanvas) return false;
  return true;
}

/** The inspector title input's value: the raw draft while it still names the card, else the shown title. */
export function titleFieldValue(draft: string | null, title: string | undefined, shown: string): string {
  if (draft === null) return shown;
  return draft.trim() === (title ?? '').trim() ? draft : shown;
}
