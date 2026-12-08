/**
 * ChipGroup selection logic (pure). mode 'any' = independent toggles (aria-pressed); mode 'one' = radiogroup
 * (exactly one, or none when `allowEmpty`). Values are strings; 'any' keeps the caller's order and appends new ones.
 */
export type ChipMode = 'any' | 'one';

export interface SelectOptions {
  /** 'one' only: clicking the selected chip clears the group (default false — a radiogroup never empties) */
  allowEmpty?: boolean;
  /** 'any' only: maximum number of selected values; a new pick beyond it is ignored */
  max?: number;
}

export function toSet(mode: ChipMode, value: string | readonly string[] | null | undefined): string[] {
  if (value == null) return [];
  if (typeof value === 'string') return value === '' && mode === 'one' ? [] : [value];
  return mode === 'one' ? value.slice(0, 1) : [...value];
}

export function isSelected(mode: ChipMode, value: string | readonly string[] | null | undefined, v: string): boolean {
  return toSet(mode, value).includes(v);
}

/** Next group value after the user activates chip `v`. 'one' → string | null; 'any' → string[]. */
export function nextSelection(
  mode: 'one',
  current: string | null | undefined,
  v: string,
  opts?: SelectOptions,
): string | null;
export function nextSelection(
  mode: 'any',
  current: readonly string[] | null | undefined,
  v: string,
  opts?: SelectOptions,
): string[];
export function nextSelection(
  mode: ChipMode,
  current: string | readonly string[] | null | undefined,
  v: string,
  opts: SelectOptions = {},
): string | null | string[] {
  if (mode === 'one') {
    const cur = toSet('one', current)[0] ?? null;
    if (cur === v) return opts.allowEmpty ? null : cur;
    return v;
  }
  const set = toSet('any', current);
  const i = set.indexOf(v);
  if (i >= 0) return set.filter((x) => x !== v);
  if (opts.max !== undefined && set.length >= opts.max) return set;
  return [...set, v];
}

/** The hint under the legend (DESIGN_CODES §1: the group says how to pick). */
export function pickHint(mode: ChipMode, max?: number): string {
  if (mode === 'one') return 'Pick one';
  return max !== undefined ? `Pick up to ${max}` : 'Pick any';
}
