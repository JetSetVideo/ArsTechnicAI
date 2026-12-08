import * as React from 'react';
import s from './primitives.module.css';
import { useRoving } from './roving';
import { cx, useControllable, useMergedRef, type Cat, type Size } from './shared';

interface TabsCtx {
  value: string;
  select: (v: string) => void;
  idBase: string;
  orientation: 'horizontal' | 'vertical';
  activation: 'auto' | 'manual';
}
const TabsContext = React.createContext<TabsCtx | null>(null);
function useTabs(name: string): TabsCtx {
  const c = React.useContext(TabsContext);
  if (!c) throw new Error(`<${name}> must be inside <Tabs>`);
  return c;
}
/** stable, selector-safe id fragment */
export function tabId(base: string, value: string, part: 'tab' | 'panel'): string {
  return `${base}-${part}-${value.replace(/[^A-Za-z0-9_-]/g, '_')}`;
}

export interface TabsProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'defaultValue' | 'onChange'> {
  value?: string;
  defaultValue?: string;
  onValueChange?: (v: string) => void;
  orientation?: 'horizontal' | 'vertical';
  /** APG: 'auto' = arrows select (default, panels are cheap); 'manual' = arrows move focus, Enter/Space selects */
  activation?: 'auto' | 'manual';
  /** id prefix (default React.useId) — set it when tests/DOM hooks need stable ids */
  idBase?: string;
}

/** Compound APG tabs: `<Tabs><TabList label><Tab value/>…</TabList><TabPanel value/>…</Tabs>`. */
export const Tabs = React.forwardRef<HTMLDivElement, TabsProps>(function Tabs(
  { value, defaultValue = '', onValueChange, orientation = 'horizontal', activation = 'auto', idBase, children, ...rest },
  ref,
) {
  const [cur, setCur] = useControllable(value, defaultValue, onValueChange);
  const uid = React.useId().replace(/:/g, '');
  const ctx = React.useMemo<TabsCtx>(
    () => ({ value: cur, select: setCur, idBase: idBase ?? `tabs${uid}`, orientation, activation }),
    [cur, setCur, idBase, uid, orientation, activation],
  );
  return (
    <div ref={ref} {...rest}>
      <TabsContext.Provider value={ctx}>{children}</TabsContext.Provider>
    </div>
  );
});

export interface TabListProps extends React.HTMLAttributes<HTMLDivElement> {
  /** accessible name of the tablist (REQUIRED unless aria-labelledby is given) */
  label?: string;
  size?: Size;
  cat?: Cat;
  /** tabs share the width equally */
  fill?: boolean;
}

export const TabList = React.forwardRef<HTMLDivElement, TabListProps>(function TabList(
  { label, size, cat, fill, className, onKeyDown, onFocus, children, ...rest },
  ref,
) {
  const t = useTabs('TabList');
  const local = React.useRef<HTMLDivElement>(null);
  const merged = useMergedRef(ref, local);
  const roving = useRoving(local, {
    scope: '[role="tablist"]',
    orientation: t.orientation,
    deps: [t.value, children],
    onMove: (el) => {
      if (t.activation !== 'auto') return;
      const v = el.getAttribute('data-value');
      if (v !== null) t.select(v);
    },
  });
  return (
    <div
      ref={merged}
      role="tablist"
      aria-label={label}
      aria-orientation={t.orientation}
      className={cx('gn-tablist', s.tabList, className)}
      data-size={size}
      data-cat={cat}
      data-fill={fill ? 'true' : undefined}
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

export interface TabProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'value' | 'type'> {
  value: string;
  icon?: React.ReactNode;
  /** badge/count after the label */
  count?: number;
  invalid?: boolean;
  busy?: boolean;
}

/** `<button class="gn-tab" role="tab" aria-selected aria-controls tabIndex={selected ? 0 : -1}>` */
export const Tab = React.forwardRef<HTMLButtonElement, TabProps>(function Tab(
  { value, icon, count, invalid, busy, disabled, className, onClick, children, ...rest },
  ref,
) {
  const t = useTabs('Tab');
  const selected = t.value === value;
  return (
    <button
      ref={ref}
      type="button"
      role="tab"
      id={tabId(t.idBase, value, 'tab')}
      aria-controls={tabId(t.idBase, value, 'panel')}
      aria-selected={selected}
      aria-invalid={invalid || undefined}
      aria-busy={busy || undefined}
      disabled={disabled || undefined}
      tabIndex={selected ? 0 : -1}
      data-value={value}
      className={cx('gn-tab', className)}
      onClick={(e) => {
        t.select(value);
        onClick?.(e);
      }}
      {...rest}
    >
      {icon ? (
        <span className={s.icon} aria-hidden="true">
          {icon}
        </span>
      ) : null}
      {children}
      {count !== undefined ? <span className={s.chipCount}>{count}</span> : null}
    </button>
  );
});

export interface TabPanelProps extends React.HTMLAttributes<HTMLDivElement> {
  value: string;
  /** keep the inactive panel mounted (hidden) — default false (unmounted) */
  keepMounted?: boolean;
}

export const TabPanel = React.forwardRef<HTMLDivElement, TabPanelProps>(function TabPanel(
  { value, keepMounted, className, children, ...rest },
  ref,
) {
  const t = useTabs('TabPanel');
  const selected = t.value === value;
  if (!selected && !keepMounted) return null;
  return (
    <div
      ref={ref}
      role="tabpanel"
      id={tabId(t.idBase, value, 'panel')}
      aria-labelledby={tabId(t.idBase, value, 'tab')}
      hidden={!selected}
      tabIndex={0}
      className={cx('gn-tabpanel', s.tabPanel, className)}
      {...rest}
    >
      {children}
    </div>
  );
});
