import * as React from 'react';
import s from './primitives.module.css';
import { cx, dataState, type Cat, type Size } from './shared';

type PanelTag = 'div' | 'section' | 'aside' | 'nav' | 'form' | 'header' | 'footer' | 'article';

export interface PanelProps extends React.HTMLAttributes<HTMLElement> {
  /** polymorphic root tag (default div) */
  as?: PanelTag;
  /** glass level 1–4 → data-glass (paint comes from the token layer; see board Requests @PARENT) */
  level?: 1 | 2 | 3 | 4;
  pad?: 'none' | 'sm' | 'md' | 'lg';
  cat?: Cat;
  size?: Size;
  selected?: boolean;
  invalid?: boolean;
  busy?: boolean;
  disabled?: boolean;
}

/** Glass container, `gn-panel` (220 ms family). Layout belongs to the caller's className. */
export const Panel = React.forwardRef<HTMLElement, PanelProps>(function Panel(
  { as = 'div', level = 2, pad = 'none', cat, size, selected, invalid, busy, disabled, className, ...rest },
  ref,
) {
  return React.createElement(as, {
    ref,
    className: cx('gn-panel', s.panel, className),
    'data-glass': String(level),
    'data-pad': pad === 'none' ? undefined : pad,
    'data-cat': cat,
    'data-size': size,
    'data-state': dataState([selected && 'on', disabled && 'disabled']),
    'aria-invalid': invalid || undefined,
    'aria-busy': busy || undefined,
    ...rest,
  });
});
