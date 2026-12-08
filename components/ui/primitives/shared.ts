/**
 * Shared vocabulary of the primitives (docs/swarm/h1/PRIMITIVES.md).
 * The state contract is docs/swarm/h1/STATES.md §2: ARIA first, `data-state` token list only for states that have no ARIA
 * attribute (suggested, empty, ancestor) or for roots without a matching role. Hover/active/focus stay native pseudo-classes.
 */
import * as React from 'react';

export type Cat =
  | 'create' | 'sources' | 'write' | 'generate' | 'edit'
  | 'sequence' | 'sound' | 'publish' | 'library' | 'system';
export type Size = 'sm' | 'md' | 'lg';
export type State = 'rest' | 'on' | 'loading' | 'error' | 'disabled';

/** Two-letter design codes (DESIGN_CODES §2). */
export const CAT_CODE: Record<Cat, string> = {
  create: 'CR', sources: 'SR', write: 'WR', generate: 'GN', edit: 'ED',
  sequence: 'SQ', sound: 'SD', publish: 'PB', library: 'LB', system: 'SY',
};

/** Props every primitive accepts. `size`/`cat` are emitted only when given: both inherit from any ancestor
 * (STATES §2), so a group parent sets them once and the siblings share one scale (H1). Absent = md / create. */
export interface CommonProps {
  size?: Size;
  cat?: Cat;
  /** 1:1 map to ARIA/data attributes; the explicit booleans (selected, busy, invalid, disabled) win over it. */
  state?: State;
}

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export interface ResolvedState {
  on: boolean | undefined;
  busy: boolean;
  invalid: boolean;
  disabled: boolean;
}

/** Resolve `state` + convenience booleans. `on` stays undefined when neither says anything (non-toggle control). */
export function resolveState(
  state: State | undefined,
  b: { selected?: boolean; busy?: boolean; invalid?: boolean; disabled?: boolean },
): ResolvedState {
  return {
    on: b.selected ?? (state === 'on' ? true : state === undefined ? undefined : false),
    busy: b.busy ?? state === 'loading',
    invalid: b.invalid ?? state === 'error',
    disabled: b.disabled ?? state === 'disabled',
  };
}

/** `data-state` token list (space separated, matched with `~=`). Returns undefined when empty. */
export function dataState(tokens: Array<string | false | null | undefined>): string | undefined {
  const t = tokens.filter(Boolean).join(' ');
  return t || undefined;
}

/** Common data-* attributes. */
export function dataAttrs(p: { size?: Size; cat?: Cat; variant?: string }) {
  return {
    'data-size': p.size,
    'data-cat': p.cat,
    'data-variant': p.variant,
  } as const;
}

/** Controlled/uncontrolled value (React docs pattern). */
export function useControllable<T>(
  value: T | undefined,
  defaultValue: T,
  onChange?: (v: T) => void,
): [T, (v: T) => void] {
  const [inner, setInner] = React.useState<T>(defaultValue);
  const controlled = value !== undefined;
  const current = controlled ? (value as T) : inner;
  const set = React.useCallback(
    (v: T) => {
      if (!controlled) setInner(v);
      onChange?.(v);
    },
    [controlled, onChange],
  );
  return [current, set];
}

/** Merge refs (forwarded + local). */
export function useMergedRef<T>(...refs: Array<React.Ref<T> | undefined>): React.RefCallback<T> {
  return React.useCallback(
    (node: T | null) => {
      for (const r of refs) {
        if (!r) continue;
        if (typeof r === 'function') r(node);
        else (r as React.MutableRefObject<T | null>).current = node;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    refs,
  );
}

/** Guard for aria-disabled / busy controls: they stay focusable but must not act. */
export function guardClick<E extends React.SyntheticEvent>(
  blocked: boolean,
  handler: ((e: E) => void) | undefined,
): ((e: E) => void) | undefined {
  if (!blocked) return handler;
  return (e: E) => {
    e.preventDefault();
    e.stopPropagation();
  };
}
