import * as React from 'react';
import s from './primitives.module.css';
import { cx, guardClick, resolveState, type CommonProps } from './shared';

export interface IconButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'aria-label'>,
    CommonProps {
  /** REQUIRED accessible name → aria-label + title (tooltip). */
  label: string;
  icon: React.ReactNode;
  /** toggle → aria-pressed */
  pressed?: boolean;
  tone?: 'neutral' | 'danger';
  busy?: boolean;
  invalid?: boolean;
  focusableWhenDisabled?: boolean;
  /** hide the native tooltip (e.g. the parent already shows one) */
  noTitle?: boolean;
  type?: 'button' | 'submit' | 'reset';
}

type FamilyProps = IconButtonProps & { shortcut?: string };

function renderIconish(family: 'gn-icon-btn' | 'gn-tool', p: FamilyProps, ref: React.Ref<HTMLButtonElement>) {
  const {
    label,
    icon,
    pressed,
    tone = 'neutral',
    busy,
    invalid,
    disabled,
    focusableWhenDisabled,
    noTitle,
    shortcut,
    size,
    cat,
    state,
    type = 'button',
    className,
    onClick,
    children,
    title,
    ...rest
  } = p;
  const st = resolveState(state, { selected: pressed, busy, invalid, disabled });
  const ariaDisabled = st.disabled && focusableWhenDisabled;
  const tip = noTitle ? undefined : (title ?? (shortcut ? `${label} (${shortcut})` : label));
  return (
    <button
      ref={ref}
      type={type}
      className={cx(family, family === 'gn-tool' && s.tool, className)}
      aria-label={label}
      title={tip}
      aria-keyshortcuts={shortcut || undefined}
      data-variant={tone === 'danger' ? 'danger' : undefined}
      data-size={size}
      data-cat={cat}
      aria-pressed={st.on}
      aria-busy={st.busy || undefined}
      aria-invalid={st.invalid || undefined}
      aria-disabled={ariaDisabled ? true : undefined}
      disabled={st.disabled && !focusableWhenDisabled ? true : undefined}
      onClick={guardClick(!!ariaDisabled || st.busy, onClick)}
      {...rest}
    >
      {icon}
      {children}
      {shortcut ? (
        <kbd className={s.kbd} aria-hidden="true">
          {shortcut}
        </kbd>
      ) : null}
    </button>
  );
}

/** Square icon action, `gn-icon-btn` (160 ms family). Use `tone="danger"` for destructive icon actions. */
export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(props, ref) {
  return renderIconish('gn-icon-btn', props, ref);
});

export interface ToolButtonProps extends IconButtonProps {
  /** keyboard shortcut: rendered as <kbd>, added to the title and to aria-keyshortcuts */
  shortcut?: string;
}

/** Tool rail / toolbar tool, `gn-tool` (hot 100 ms family, keyboard focus instant). */
export const ToolButton = React.forwardRef<HTMLButtonElement, ToolButtonProps>(function ToolButton(props, ref) {
  return renderIconish('gn-tool', props, ref);
});
