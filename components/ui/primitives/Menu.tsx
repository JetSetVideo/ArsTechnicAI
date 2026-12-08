import * as React from 'react';
import s from './primitives.module.css';
import { useRoving } from './roving';
import { CAT_CODE, cx, guardClick, useMergedRef, type Cat, type Size } from './shared';

export interface MenuProps extends React.HTMLAttributes<HTMLDivElement> {
  /** accessible name (REQUIRED unless aria-labelledby) */
  label?: string;
  /** fixed position (viewport px) — e.g. context menu at the pointer; omit when the caller positions the menu */
  anchor?: { x: number; y: number } | null;
  /** Escape / Tab / item select → close */
  onClose?: () => void;
  /** focus the first enabled item on mount (default true) */
  autoFocus?: boolean;
  /** close after an item's onSelect (default true) */
  closeOnSelect?: boolean;
  size?: Size;
  cat?: Cat;
  level?: 1 | 2 | 3 | 4;
}

interface MenuCtx {
  close: () => void;
  closeOnSelect: boolean;
}
const MenuContext = React.createContext<MenuCtx | null>(null);

/**
 * APG menu: `role="menu"` on a glass Panel (`gn-panel`, glass 4), items roving by real focus (Up/Down/Home/End, wrap),
 * Escape/Tab close, first-letter type-ahead. Keyboard highlight = native :focus-visible (no data-highlighted).
 */
export const Menu = React.forwardRef<HTMLDivElement, MenuProps>(function Menu(
  {
    label,
    anchor,
    onClose,
    autoFocus = true,
    closeOnSelect = true,
    size,
    cat,
    level = 4,
    className,
    style,
    onKeyDown,
    onFocus,
    children,
    ...rest
  },
  ref,
) {
  const local = React.useRef<HTMLDivElement>(null);
  const merged = useMergedRef(ref, local);
  const roving = useRoving(local, { scope: '[role="menu"]', orientation: 'vertical', focusDisabled: true, deps: [children] });
  React.useEffect(() => {
    if (!autoFocus || !local.current) return;
    const first = local.current.querySelector<HTMLElement>('[role^="menuitem"]:not([aria-disabled="true"])');
    first?.focus();
  }, [autoFocus]);
  const close = React.useCallback(() => onClose?.(), [onClose]);
  const ctx = React.useMemo(() => ({ close, closeOnSelect }), [close, closeOnSelect]);
  return (
    <div
      ref={merged}
      role="menu"
      aria-label={label}
      aria-orientation="vertical"
      className={cx('gn-panel', s.menu, className)}
      data-glass={String(level)}
      data-anchored={anchor ? 'true' : undefined}
      data-size={size}
      data-cat={cat}
      style={anchor ? ({ ...style, left: anchor.x, top: anchor.y } as React.CSSProperties) : style}
      onKeyDown={(e) => {
        onKeyDown?.(e);
        if (e.defaultPrevented) return;
        if (e.key === 'Escape' || e.key === 'Tab') {
          if (e.key === 'Escape') e.preventDefault();
          close();
          return;
        }
        if (e.key.length === 1 && /\S/.test(e.key) && !e.metaKey && !e.ctrlKey && local.current) {
          const items = Array.from(local.current.querySelectorAll<HTMLElement>('[role^="menuitem"]'));
          const cur = items.indexOf(document.activeElement as HTMLElement);
          const k = e.key.toLowerCase();
          for (let n = 1; n <= items.length; n++) {
            const el = items[(cur + n) % items.length];
            if ((el.textContent ?? '').trim().toLowerCase().startsWith(k)) {
              el.focus();
              break;
            }
          }
          return;
        }
        roving.onKeyDown(e);
      }}
      onFocus={(e) => {
        onFocus?.(e);
        roving.onFocus(e);
      }}
      {...rest}
    >
      <MenuContext.Provider value={ctx}>{children}</MenuContext.Provider>
    </div>
  );
});

export interface MenuItemProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'onSelect'> {
  label?: React.ReactNode;
  icon?: React.ReactNode;
  shortcut?: string;
  danger?: boolean;
  /** boolean → menuitemcheckbox (aria-checked); with `radio` → menuitemradio */
  checked?: boolean;
  radio?: boolean;
  /** empty-state row (data-state~="empty"; still interactive) */
  empty?: boolean;
  /** disabled items stay focusable (aria-disabled) per APG */
  disabled?: boolean;
  onSelect?: (e: React.MouseEvent<HTMLButtonElement>) => void;
}

/** `<button class="gn-menu-item" role="menuitem|menuitemcheckbox|menuitemradio">` (hot 100 ms family). */
export const MenuItem = React.forwardRef<HTMLButtonElement, MenuItemProps>(function MenuItem(
  { label, icon, shortcut, danger, checked, radio, empty, disabled, onSelect, onClick, className, children, ...rest },
  ref,
) {
  const m = React.useContext(MenuContext);
  const role = checked === undefined ? 'menuitem' : radio ? 'menuitemradio' : 'menuitemcheckbox';
  const handle = (e: React.MouseEvent<HTMLButtonElement>) => {
    onClick?.(e);
    if (e.defaultPrevented) return;
    onSelect?.(e);
    if (m?.closeOnSelect && checked === undefined) m.close();
  };
  return (
    <button
      ref={ref}
      type="button"
      role={role}
      tabIndex={-1}
      aria-checked={checked === undefined ? undefined : checked}
      aria-disabled={disabled || undefined}
      aria-keyshortcuts={shortcut || undefined}
      data-variant={danger ? 'danger' : undefined}
      data-state={empty ? 'empty' : undefined}
      className={cx('gn-menu-item', s.menuItem, className)}
      onClick={guardClick(!!disabled, handle)}
      {...rest}
    >
      {checked !== undefined ? (
        <span className={s.menuCheck} aria-hidden="true">
          {checked ? (radio ? '●' : '✓') : ''}
        </span>
      ) : null}
      {icon ? (
        <span className={s.icon} aria-hidden="true">
          {icon}
        </span>
      ) : null}
      <span className={s.menuLabel}>{label ?? children}</span>
      {shortcut ? <kbd className={s.menuShortcut}>{shortcut}</kbd> : null}
    </button>
  );
});

export function MenuSeparator() {
  return <div role="separator" className={s.menuSeparator} />;
}

export interface MenuGroupProps extends React.HTMLAttributes<HTMLDivElement> {
  label: React.ReactNode;
  cat?: Cat;
  /** code badge before the label (DESIGN_CODES §3 menu group header); default = category code when cat is set */
  code?: string | false;
}

/** `role="group"` with a visible label; items inherit the hue (data-cat) on hover/selected only. */
export function MenuGroup({ label, cat, code, className, children, ...rest }: MenuGroupProps) {
  const id = React.useId();
  const badge = code === false ? null : (code ?? (cat ? CAT_CODE[cat] : null));
  return (
    <div role="group" aria-labelledby={id} data-cat={cat} className={className} {...rest}>
      <div id={id} className={s.menuGroupLabel}>
        {badge ? (
          <span className={s.code} aria-hidden="true">
            {badge}
          </span>
        ) : null}
        {label}
      </div>
      {children}
    </div>
  );
}
