import * as React from 'react';
import s from './primitives.module.css';
import { useRoving, type Orientation } from './roving';
import { cx, useMergedRef, type Size, type Cat } from './shared';

export interface ToolbarProps extends React.HTMLAttributes<HTMLDivElement> {
  /** REQUIRED accessible name (APG toolbar) */
  label: string;
  orientation?: Exclude<Orientation, 'both'>;
  size?: Size;
  cat?: Cat;
  /** allow wrapping (equal gap kept in both axes) */
  wrap?: boolean;
  /** arrows wrap around (default true) */
  loop?: boolean;
}

const SCOPE = '[role="toolbar"]';

/**
 * APG toolbar: `role="toolbar"`, one tab stop (roving tabindex), arrows/Home/End move focus, aria-disabled items stay
 * reachable. Owns spacing (ruling 7): `gap: var(--gn-z-gap)` from the inherited data-size; children carry no margins.
 */
export const Toolbar = React.forwardRef<HTMLDivElement, ToolbarProps>(function Toolbar(
  { label, orientation = 'horizontal', size, cat, wrap, loop = true, className, onKeyDown, onFocus, children, ...rest },
  ref,
) {
  const local = React.useRef<HTMLDivElement>(null);
  const merged = useMergedRef(ref, local);
  const roving = useRoving(local, { scope: SCOPE, orientation, loop, focusDisabled: true, deps: [children] });
  return (
    <div
      ref={merged}
      role="toolbar"
      aria-label={label}
      aria-orientation={orientation}
      className={cx('gn-toolbar', s.toolbar, className)}
      data-size={size}
      data-cat={cat}
      data-wrap={wrap ? 'true' : undefined}
      onKeyDown={(e) => {
        onKeyDown?.(e);
        roving.onKeyDown(e);
      }}
      onFocus={(e) => {
        onFocus?.(e);
        roving.onFocus(e);
      }}
      {...rest}
    >
      {children}
    </div>
  );
});

export interface ToolbarSeparatorProps extends React.HTMLAttributes<HTMLDivElement> {
  /** orientation of the RULE; default = perpendicular to a horizontal toolbar (vertical rule) */
  orientation?: 'vertical' | 'horizontal';
}

/** Group boundary inside a Toolbar: 1 px rule, zero margin → group gap = G + 1 + G. */
export const ToolbarSeparator = React.forwardRef<HTMLDivElement, ToolbarSeparatorProps>(function ToolbarSeparator(
  { orientation = 'vertical', className, ...rest },
  ref,
) {
  return (
    <div
      ref={ref}
      role="separator"
      aria-orientation={orientation}
      className={cx('gn-toolbar-sep', s.separator, className)}
      {...rest}
    />
  );
});

/** Flexible push-apart space inside a Toolbar (e.g. right-aligned group). Not focusable, no role. */
export function ToolbarSpacer() {
  return <div aria-hidden="true" className={s.spacer} />;
}
