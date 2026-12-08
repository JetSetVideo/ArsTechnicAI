/**
 * Roving tabindex (WAI-ARIA APG: toolbar, tabs, radiogroup, menu, tree): one tab stop per composite widget, arrow keys
 * move REAL focus (so the keyboard highlight is native :focus-visible — no data-highlighted).
 * `rovingNext` is pure (tested in tests/components/primitives/roving.test.ts); `useRoving` wires it to the DOM.
 */
import * as React from 'react';

export type Orientation = 'horizontal' | 'vertical' | 'both';

export interface RovingOptions {
  orientation?: Orientation;
  /** wrap from last to first (default true; APG toolbar/tabs/radiogroup/menu all wrap) */
  loop?: boolean;
  /** per-index disabled flags: disabled items are skipped by arrows (an aria-disabled item stays focusable if
   * `focusDisabled` is true — APG recommends that for toolbars/menus so users discover unavailable actions). */
  disabled?: readonly boolean[];
  focusDisabled?: boolean;
  /** right-to-left: ArrowLeft moves forward */
  rtl?: boolean;
}

/** Next index for `key`, or null when the key is not a navigation key for this orientation. */
export function rovingNext(current: number, key: string, count: number, opts: RovingOptions = {}): number | null {
  if (count <= 0) return null;
  const { orientation = 'horizontal', loop = true, disabled = [], focusDisabled = false, rtl = false } = opts;
  const h = orientation !== 'vertical';
  const v = orientation !== 'horizontal';
  let step: 1 | -1 | 0 = 0;
  let edge: 'first' | 'last' | null = null;
  if (h && key === 'ArrowRight') step = rtl ? -1 : 1;
  else if (h && key === 'ArrowLeft') step = rtl ? 1 : -1;
  else if (v && key === 'ArrowDown') step = 1;
  else if (v && key === 'ArrowUp') step = -1;
  else if (key === 'Home') edge = 'first';
  else if (key === 'End') edge = 'last';
  else return null;

  const usable = (i: number) => focusDisabled || !disabled[i];
  if (edge === 'first') {
    for (let i = 0; i < count; i++) if (usable(i)) return i;
    return null;
  }
  if (edge === 'last') {
    for (let i = count - 1; i >= 0; i--) if (usable(i)) return i;
    return null;
  }
  let i = current < 0 ? (step > 0 ? -1 : count) : current;
  for (let n = 0; n < count; n++) {
    i += step;
    if (i >= count) {
      if (!loop) return current;
      i = 0;
    } else if (i < 0) {
      if (!loop) return current;
      i = count - 1;
    }
    if (usable(i)) return i;
  }
  return current;
}

/** Which item owns the single tab stop: the current/selected one if usable, else the first usable one. */
export function rovingStop(count: number, preferred: number, disabled: readonly boolean[] = []): number {
  if (preferred >= 0 && preferred < count && !disabled[preferred]) return preferred;
  for (let i = 0; i < count; i++) if (!disabled[i]) return i;
  return count > 0 ? 0 : -1;
}

/** Selector for roving items: any element marked by a primitive, or a plain focusable control placed in a Toolbar. */
export const ROVING_ITEM =
  '[data-roving-item], button, [role="button"], [role="radio"], [role="tab"], [role="menuitem"], ' +
  '[role="menuitemcheckbox"], [role="menuitemradio"], input:not([type="hidden"]), select, a[href]';

function isDisabledEl(el: HTMLElement): boolean {
  return (el as HTMLButtonElement).disabled === true || el.getAttribute('aria-disabled') === 'true';
}

/** Items that belong to THIS composite (not to a nested toolbar/menu/tablist/radiogroup). */
export function collectItems(root: HTMLElement, scopeSelector: string): HTMLElement[] {
  const all = Array.from(root.querySelectorAll<HTMLElement>(ROVING_ITEM));
  return all.filter((el) => el.closest(scopeSelector) === root && !el.closest('[data-roving-skip]'));
}

/**
 * DOM wiring. Keeps exactly one item at tabIndex 0 (the last focused, else the `selected` one, else the first enabled),
 * all others at -1; arrows/Home/End move focus. Returns props to spread on the composite root.
 */
export function useRoving<T extends HTMLElement>(
  rootRef: React.RefObject<T>,
  opts: RovingOptions & {
    scope: string;
    /** called with the newly focused item (Tabs auto-activation, radiogroup selection follows focus) */
    onMove?: (el: HTMLElement, index: number) => void;
    /** recompute tab stops when this changes (e.g. selected value) */
    deps?: readonly unknown[];
  },
) {
  const last = React.useRef<HTMLElement | null>(null);
  const { scope, onMove, deps = [], ...ro } = opts;

  const sync = React.useCallback(() => {
    const root = rootRef.current;
    if (!root) return;
    const items = collectItems(root, scope);
    if (!items.length) return;
    const flags = items.map(isDisabledEl);
    let pref = last.current ? items.indexOf(last.current) : -1;
    if (pref < 0) {
      pref = items.findIndex(
        (el) =>
          el.getAttribute('aria-checked') === 'true' ||
          el.getAttribute('aria-selected') === 'true' ||
          el.getAttribute('aria-pressed') === 'true',
      );
    }
    const stop = rovingStop(items.length, pref, ro.focusDisabled ? [] : flags);
    items.forEach((el, i) => {
      el.tabIndex = i === stop ? 0 : -1;
    });
  }, [rootRef, scope, ro.focusDisabled]);

  React.useEffect(() => {
    sync();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sync, ...deps]);

  const onKeyDown = React.useCallback(
    (e: React.KeyboardEvent<T>) => {
      const root = rootRef.current;
      if (!root || e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey) return;
      const target = e.target as HTMLElement;
      // text fields keep their own arrow keys
      if (target.matches('input[type="text"], input:not([type]), textarea, select, [contenteditable="true"]')) return;
      const items = collectItems(root, scope);
      const cur = items.findIndex((el) => el === target || el.contains(target));
      if (cur < 0) return;
      const next = rovingNext(cur, e.key, items.length, { ...ro, disabled: items.map(isDisabledEl) });
      if (next === null || next === cur) {
        if (next === cur) e.preventDefault();
        return;
      }
      e.preventDefault();
      const el = items[next];
      items.forEach((it, i) => {
        it.tabIndex = i === next ? 0 : -1;
      });
      last.current = el;
      el.focus();
      onMove?.(el, next);
    },
    [rootRef, scope, onMove, ro.orientation, ro.loop, ro.rtl, ro.focusDisabled],
  );

  const onFocus = React.useCallback(
    (e: React.FocusEvent<T>) => {
      const root = rootRef.current;
      if (!root) return;
      const items = collectItems(root, scope);
      const i = items.findIndex((el) => el === e.target);
      if (i < 0) return;
      last.current = items[i];
      items.forEach((it, k) => {
        it.tabIndex = k === i ? 0 : -1;
      });
    },
    [rootRef, scope],
  );

  return { onKeyDown, onFocus };
}
