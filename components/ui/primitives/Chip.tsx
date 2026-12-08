import * as React from 'react';
import s from './primitives.module.css';
import { useRoving } from './roving';
import { isSelected, nextSelection, pickHint, type ChipMode } from './selection';
import { cx, dataState, guardClick, resolveState, useControllable, useMergedRef, type Cat, type CommonProps, type Size } from './shared';

interface GroupCtx {
  mode: ChipMode;
  isOn: (v: string) => boolean;
  activate: (v: string) => void;
}
const ChipGroupContext = React.createContext<GroupCtx | null>(null);

export interface ChipProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'value'>,
    CommonProps {
  /** identity inside a ChipGroup (required there) */
  value?: string;
  /** standalone toggle → aria-pressed. Inside a ChipGroup the group decides. */
  selected?: boolean;
  /** DESIGN_CODES §1: dashed white edge + "+" + the word SUGGESTED (data-state~="suggested") */
  suggested?: boolean;
  /** word shown for the suggested state (i18n) */
  suggestedText?: string;
  busy?: boolean;
  invalid?: boolean;
  focusableWhenDisabled?: boolean;
  icon?: React.ReactNode;
  count?: number;
  /** hide the ✓ box mark (e.g. a filter chip whose state is shown otherwise) — default: shown on toggles */
  noMark?: boolean;
}

/**
 * `gn-chip`. Toggle chip = `<button aria-pressed>`; inside `<ChipGroup mode="one">` = `role="radio" aria-checked` with
 * roving tabindex. The non-colour mark (✓ in a filled box, 650 weight from the token layer) is rendered here.
 */
export const Chip = React.forwardRef<HTMLButtonElement, ChipProps>(function Chip(
  {
    value,
    selected,
    suggested,
    suggestedText = 'Suggested',
    busy,
    invalid,
    disabled,
    focusableWhenDisabled,
    icon,
    count,
    noMark,
    size,
    cat,
    state,
    className,
    children,
    onClick,
    ...rest
  },
  ref,
) {
  const group = React.useContext(ChipGroupContext);
  const inGroup = !!group && value !== undefined;
  const groupOn = inGroup ? group!.isOn(value!) : undefined;
  const st = resolveState(state, { selected: inGroup ? groupOn : selected, busy, invalid, disabled });
  const radio = inGroup && group!.mode === 'one';
  const isToggle = st.on !== undefined;
  const ariaDisabled = st.disabled && focusableWhenDisabled;
  const showSuggested = !!suggested && !st.on;
  const handle = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (inGroup) group!.activate(value!);
    onClick?.(e);
  };
  return (
    <button
      ref={ref}
      type="button"
      className={cx('gn-chip', className)}
      role={radio ? 'radio' : undefined}
      aria-checked={radio ? !!st.on : undefined}
      aria-pressed={!radio && isToggle ? st.on : undefined}
      aria-busy={st.busy || undefined}
      aria-invalid={st.invalid || undefined}
      aria-disabled={ariaDisabled ? true : undefined}
      disabled={st.disabled && !focusableWhenDisabled ? true : undefined}
      data-state={dataState([showSuggested && 'suggested'])}
      data-value={value}
      data-size={size}
      data-cat={cat}
      onClick={guardClick(!!ariaDisabled || st.busy, handle)}
      {...rest}
    >
      {showSuggested ? (
        <span className={s.chipPlus} aria-hidden="true">
          +
        </span>
      ) : isToggle && !noMark ? (
        <span className={s.chipMark} data-on={st.on ? 'true' : 'false'} data-kind={radio ? 'radio' : 'box'} aria-hidden="true">
          {st.on ? '✓' : ''}
        </span>
      ) : null}
      {icon ? (
        <span className={s.icon} aria-hidden="true">
          {icon}
        </span>
      ) : null}
      {children}
      {count !== undefined ? <span className={s.chipCount}>{count}</span> : null}
      {showSuggested ? <span className={s.chipSuggested}>{suggestedText}</span> : null}
    </button>
  );
});

export interface RemovableChipProps extends React.HTMLAttributes<HTMLSpanElement> {
  /** accessible name of the remove button, e.g. "Remove reference Moodboard 2" (default "Remove " + text children) */
  removeLabel?: string;
  onRemove: () => void;
  icon?: React.ReactNode;
  size?: CommonProps['size'];
  cat?: CommonProps['cat'];
  invalid?: boolean;
  busy?: boolean;
}

/**
 * Non-toggle chip with a remove action (HOME reference chips): `<span class="gn-chip">label<button aria-label>×</button></span>`.
 * The chip itself is not a control (no nested interactive content inside a button); only × is focusable.
 */
export const RemovableChip = React.forwardRef<HTMLSpanElement, RemovableChipProps>(function RemovableChip(
  { removeLabel, onRemove, icon, size, cat, invalid, busy, className, children, ...rest },
  ref,
) {
  const name = removeLabel ?? `Remove ${typeof children === 'string' ? children : ''}`.trim();
  return (
    <span
      ref={ref}
      className={cx('gn-chip', className)}
      data-removable=""
      data-size={size}
      data-cat={cat}
      aria-invalid={invalid || undefined}
      aria-busy={busy || undefined}
      {...rest}
    >
      {icon ? (
        <span className={s.icon} aria-hidden="true">
          {icon}
        </span>
      ) : null}
      <span className={s.label}>{children}</span>
      <button type="button" className={s.chipRemove} aria-label={name} title={name} onClick={onRemove}>
        <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
          <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </button>
    </span>
  );
});

interface ChipGroupBase extends Omit<React.FieldsetHTMLAttributes<HTMLFieldSetElement>, 'defaultValue' | 'onChange'> {
  /** the group header; also the accessible name */
  legend: React.ReactNode;
  /** visually hide the legend (still named) */
  legendHidden?: boolean;
  /** hint after the legend; default "Pick one" / "Pick any" / "Pick up to N"; false hides it */
  hint?: React.ReactNode | false;
  size?: Size;
  cat?: Cat;
  /** 'one' only: allow clearing by clicking the selected chip */
  allowEmpty?: boolean;
  /** 'any' only */
  max?: number;
}
export interface ChipGroupOneProps extends ChipGroupBase {
  mode: 'one';
  value?: string | null;
  defaultValue?: string | null;
  onValueChange?: (v: string | null) => void;
}
export interface ChipGroupAnyProps extends ChipGroupBase {
  mode?: 'any';
  value?: string[];
  defaultValue?: string[];
  onValueChange?: (v: string[]) => void;
}
export type ChipGroupProps = ChipGroupOneProps | ChipGroupAnyProps;

/**
 * `<fieldset>` + `<legend>` + hint. mode "any" → toggles (aria-pressed), each a tab stop; mode "one" → APG radiogroup
 * (role radiogroup, one tab stop, arrows move focus AND select). Put data-size/data-cat here: siblings share one scale (H1).
 */
export const ChipGroup = React.forwardRef<HTMLFieldSetElement, ChipGroupProps>(function ChipGroup(props, ref) {
  const {
    mode = 'any',
    legend,
    legendHidden,
    hint,
    size,
    cat,
    allowEmpty,
    max,
    value,
    defaultValue,
    onValueChange,
    className,
    children,
    onKeyDown,
    onFocus,
    ...rest
  } = props as ChipGroupBase & {
    mode?: ChipMode;
    value?: string | string[] | null;
    defaultValue?: string | string[] | null;
    onValueChange?: (v: string | string[] | null) => void;
  };
  const [cur, setCur] = useControllable<string | string[] | null>(
    value,
    defaultValue ?? (mode === 'one' ? null : []),
    onValueChange,
  );
  const ctx = React.useMemo<GroupCtx>(
    () => ({
      mode,
      isOn: (v) => isSelected(mode, cur, v),
      activate: (v) => {
        const next =
          mode === 'one'
            ? nextSelection('one', cur as string | null, v, { allowEmpty })
            : nextSelection('any', cur as string[], v, { max });
        setCur(next);
      },
    }),
    [mode, cur, setCur, allowEmpty, max],
  );
  const local = React.useRef<HTMLFieldSetElement>(null);
  const merged = useMergedRef(ref, local);
  const uid = React.useId();
  const legendId = `${uid}-legend`;
  const hintId = `${uid}-hint`;
  const roving = useRoving(local, {
    scope: '[role="radiogroup"]',
    orientation: 'both',
    deps: [cur, children],
    onMove: (el) => {
      if (mode !== 'one') return;
      const v = el.getAttribute('data-value');
      if (v !== null && !isSelected('one', cur, v)) setCur(v);
    },
  });
  const hintText = hint === false ? null : (hint ?? pickHint(mode, max));
  return (
    <fieldset
      ref={merged}
      className={cx('gn-chip-group', s.chipGroup, className)}
      role={mode === 'one' ? 'radiogroup' : undefined}
      aria-labelledby={legendId}
      aria-describedby={hintText ? hintId : undefined}
      data-mode={mode}
      data-size={size}
      data-cat={cat}
      onKeyDown={(e) => {
        onKeyDown?.(e);
        if (mode === 'one') roving.onKeyDown(e);
      }}
      onFocus={(e) => {
        onFocus?.(e);
        if (mode === 'one') roving.onFocus(e);
      }}
      {...rest}
    >
      <legend id={legendId} className={cx(s.legend, legendHidden && s.srOnly)}>
        {legend}
      </legend>
      {hintText ? (
        <span id={hintId} className={cx(s.hint, legendHidden && s.srOnly)}>
          {hintText}
        </span>
      ) : null}
      <div className={s.chipRow}>
        <ChipGroupContext.Provider value={ctx}>{children}</ChipGroupContext.Provider>
      </div>
    </fieldset>
  );
});
