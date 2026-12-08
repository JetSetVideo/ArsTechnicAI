/**
 * HomeFilterBar — platform / source / sort filter chips with their dropdowns (split out of DashboardLayout.tsx).
 * Chip = gn-chip; "filter applied" = data-state="on" (the chip is a menu button, so aria-pressed would lie to AT);
 * dropdown rows = gn-menu-item role=menuitemradio aria-checked.
 */
import React, { memo, useCallback, useState } from 'react';
import { Film, Sparkles, ArrowUpDown, ChevronDown } from 'lucide-react';
import styles from '../layout/DashboardLayout.module.css';
import { useHomeStore, patchHome } from './homeStore';
import { FILTER_PLATFORMS, FILTER_SOURCES, type ActiveFilters, type FilterSort } from './homeConstants';
import { useDismiss } from './useDismiss';

type DropId = 'platform' | 'source' | 'sort';
const SORTS: FilterSort[] = ['recent', 'alpha', 'size', 'published'];
const SORT_CHIP: Record<FilterSort, string> = { recent: 'Recent', alpha: 'A–Z', size: 'By Size', published: 'Published' };
const SORT_ITEM: Record<FilterSort, string> = { recent: 'Most Recent', alpha: 'Alphabetical', size: 'By Asset Count', published: 'Most Published' };

const setFilters = (fn: (f: ActiveFilters) => ActiveFilters) =>
  patchHome({ activeFilters: fn(useHomeStore.getState().activeFilters) });

interface DropProps {
  id: DropId;
  open: boolean;
  onToggle: (id: DropId) => void;
  on: boolean;
  icon: React.ReactNode;
  label: React.ReactNode;
  children: React.ReactNode;
}

function FilterDrop({ id, open, onToggle, on, icon, label, children }: DropProps) {
  return (
    <div className={styles.filterDropWrap} data-filter-drop={id}>
      <button type="button" className={`${styles.filterChip} gn-chip`} data-state={on ? 'on' : undefined}
        aria-haspopup="menu" aria-expanded={open} onClick={() => onToggle(id)}>
        {icon}{label}<ChevronDown size={10} />
      </button>
      {open && <div className={styles.filterDropdown} role="menu">{children}</div>}
    </div>
  );
}

function Item({ checked, onPick, children }: { checked: boolean; onPick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" role="menuitemradio" aria-checked={checked} className={`${styles.filterDropItem} gn-menu-item`} onClick={onPick}>
      {children}
    </button>
  );
}

export const HomeFilterBar = memo(function HomeFilterBar() {
  const f = useHomeStore((s) => s.activeFilters);
  const [open, setOpen] = useState<DropId | null>(null);
  const close = useCallback(() => setOpen(null), []);
  useDismiss(open !== null, '[data-filter-drop]', close);
  const toggle = useCallback((id: DropId) => setOpen((cur) => (cur === id ? null : id)), []);
  const pick = (fn: (f: ActiveFilters) => ActiveFilters) => { setFilters(fn); setOpen(null); };

  return (
    <div id="faceted-filter-chips-row" className={styles.filterChipsRow} data-size="sm">
      <FilterDrop id="platform" open={open === 'platform'} onToggle={toggle} on={!!f.platform} icon={<Film size={11} />}
        label={f.platform ? FILTER_PLATFORMS.find((p) => p.id === f.platform)?.label : 'Platform'}>
        <Item checked={!f.platform} onPick={() => pick((x) => ({ ...x, platform: null }))}>All Platforms</Item>
        {FILTER_PLATFORMS.map((p) => (
          <Item key={p.id} checked={f.platform === p.id} onPick={() => pick((x) => ({ ...x, platform: p.id }))}>{p.icon} {p.label}</Item>
        ))}
      </FilterDrop>
      <FilterDrop id="source" open={open === 'source'} onToggle={toggle} on={!!f.source} icon={<Sparkles size={11} />}
        label={f.source ? FILTER_SOURCES.find((s) => s.id === f.source)?.label : 'Source'}>
        <Item checked={!f.source} onPick={() => pick((x) => ({ ...x, source: null }))}>All Sources</Item>
        {FILTER_SOURCES.map((s) => (
          <Item key={s.id} checked={f.source === s.id} onPick={() => pick((x) => ({ ...x, source: s.id }))}>{s.label}</Item>
        ))}
      </FilterDrop>
      <FilterDrop id="sort" open={open === 'sort'} onToggle={toggle} on={f.sortBy !== 'recent'} icon={<ArrowUpDown size={11} />}
        label={SORT_CHIP[f.sortBy]}>
        {SORTS.map((s) => (
          <Item key={s} checked={f.sortBy === s} onPick={() => pick((x) => ({ ...x, sortBy: s }))}>{SORT_ITEM[s]}</Item>
        ))}
      </FilterDrop>
      {(f.platform || f.source) && (
        <button type="button" className={`${styles.clearFiltersBtn} gn-btn`} data-variant="ghost"
          onClick={() => patchHome({ activeFilters: { platform: null, source: null, sortBy: 'recent' } })}>
          Clear filters
        </button>
      )}
    </div>
  );
});
