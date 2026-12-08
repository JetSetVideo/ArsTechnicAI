import * as React from 'react';
import s from './primitives.module.css';
import { cx, guardClick, resolveState, type CommonProps } from './shared';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export interface ButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'type'>,
    CommonProps {
  /** absent = secondary (STATES §7). primary/danger are actions, never toggles (ruling 4). */
  variant?: ButtonVariant;
  /** toggle state → aria-pressed. Ignored (dev warning) on primary/danger. */
  pressed?: boolean;
  busy?: boolean;
  invalid?: boolean;
  /** disabled but still focusable (aria-disabled), e.g. "Coming later" */
  focusableWhenDisabled?: boolean;
  icon?: React.ReactNode;
  iconPosition?: 'start' | 'end';
  type?: 'button' | 'submit' | 'reset';
}

/** `<button class="gn-btn" data-variant …>` — family btn-{primary,secondary,ghost,danger}. */
export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'secondary',
    size,
    cat,
    state,
    pressed,
    busy,
    invalid,
    disabled,
    focusableWhenDisabled,
    icon,
    iconPosition = 'start',
    type = 'button',
    className,
    children,
    onClick,
    ...rest
  },
  ref,
) {
  const st = resolveState(state, { selected: pressed, busy, invalid, disabled });
  const toggleAllowed = variant !== 'primary' && variant !== 'danger';
  if (!toggleAllowed && pressed !== undefined && process.env.NODE_ENV !== 'production') {
    // eslint-disable-next-line no-console
    console.warn(`[primitives] Button variant="${variant}" cannot be a toggle (H1B ruling 4); use Chip, secondary, ghost or ToolButton.`);
  }
  const ariaDisabled = st.disabled && focusableWhenDisabled;
  const iconEl = icon ? (
    <span className={s.icon} aria-hidden="true">
      {icon}
    </span>
  ) : null;
  return (
    <button
      ref={ref}
      type={type}
      className={cx('gn-btn', className)}
      data-variant={variant}
      data-size={size}
      data-cat={cat}
      aria-pressed={toggleAllowed && st.on !== undefined ? st.on : undefined}
      aria-busy={st.busy || undefined}
      aria-invalid={st.invalid || undefined}
      aria-disabled={ariaDisabled ? true : undefined}
      disabled={st.disabled && !focusableWhenDisabled ? true : undefined}
      onClick={guardClick(!!ariaDisabled || st.busy, onClick)}
      {...rest}
    >
      {iconPosition === 'start' && iconEl}
      {children}
      {iconPosition === 'end' && iconEl}
    </button>
  );
});
