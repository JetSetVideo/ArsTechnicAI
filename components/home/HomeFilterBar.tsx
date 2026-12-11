/**
 * HomeFilterBar — the faceted filter chips above the home grid (split out of DashboardLayout.tsx).
 * Projects tab: Platform · Source · Sort. Assets tab (the Assets grid publishes `assetFacets`): Source · Model · Edits ·
 * Sort — Platform is hidden there because assets carry no platform, and this Sort is the ONLY sort control of the
 * Assets view (the grid's own 8-option select is gone).
 * Chip = gn-chip; "filter applied" = data-state="on" (the chip is a menu button, so aria-pressed would lie to AT);
 * dropdown rows = gn-menu-item role=menuitemradio aria-checked.
 */
import React, { memo, useCallback, useState } from 'react';
import { Film, Sparkles, ArrowUpDown, ChevronDown, Cpu, PenLine } from 'lucide-react';
import styles from '../layout/DashboardLayout.module.css';
import { useHomeStore, patchHome } from './homeStore';
import {
  DEFAULT_FILTERS, FILTER_PLATFORMS, FILTER_SOURCES, type ActiveFilters, type AssetFacets, type AssetSortId, type FilterEdit, type FilterSort,
} from './homeConstants';
import { NO_MODEL } from '@/lib/assets/modelBadge';
import { useDismiss } from './useDismiss';

type DropId = 'platform' | 'source' | 'model' | 'edit' | 'sort';
const SORTS: FilterSort[] = ['recent', 'alpha', 'size', 'published'];
const SORT_CHIP: Record<FilterSort, string> = { recent: 'Recent', alpha: 'A–Z', size: 'By Size', published: 'Published' };
const SORT_ITEM: Record<FilterSort, string> = { recent: 'Most Recent', alpha: 'Alphabetical', size: 'By Asset Count', published: 'Most Published' };
const ASSET_SORTS: AssetSortId[] = ['recent', 'oldest', 'alpha', 'size'];
const ASSET_SORT_CHIP: Record<AssetSortId, string> = { recent: 'Newest', oldest: 'Oldest', alpha: 'A–Z', size: 'Largest' };
const ASSET_SORT_ITEM: Record<AssetSortId, string> = { recent: 'Newest first', oldest: 'Oldest first', alpha: 'Name A–Z', size: 'Largest file first' };
const EDIT_LABEL: Record<FilterEdit, string> = { edited: 'Edited after generation', original: 'Untouched originals' };
const EDIT_CHIP: Record<FilterEdit, string> = { edited: 'Edited', original: 'Originals' };

const setFilters = (fn: (f: ActiveFilters) => ActiveFilters) =>
  patchHome({ activeFilters: fn(useHomeStore.getState().activeFilters) });

interface DropProps {
  id: DropId;
  open: boolean;
  onToggle: (id: DropId) => void;
  on: boolean;
  icon: React.ReactNode;
  label: React.ReactNode;
  title?: string;
  children: React.ReactNode;
}

function FilterDrop({ id, open, onToggle, on, icon, label, title, children }: DropProps) {
  return (
    <div className={styles.filterDropWrap} data-filter-drop={id}>
      <button type="button" className={`${styles.filterChip} gn-chip`} data-state={on ? 'on' : undefined} title={title}
        aria-haspopup="menu" aria-expanded={open} onClick={() => onToggle(id)}>
        {icon}{label}<ChevronDown size={10} />
      </button>
      {open && <div className={styles.filterDropdown} role="menu">{children}</div>}
    </div>
  );
}

function Item({ checked, onPick, children, count }: { checked: boolean; onPick: () => void; children: React.ReactNode; count?: number }) {
  return (
    <button type="button" role="menuitemradio" aria-checked={checked} className={`${styles.filterDropItem} gn-menu-item`} onClick={onPick}>
      {children}
      {count != null && <span className={styles.filterDropCount}>{count}</span>}
    </button>
  );
}

function ModelDot({ color }: { color: string }) {
  return <span className={styles.modelDot} style={{ background: color }} aria-hidden="true" />;
}

function modelChipLabel(f: ActiveFilters, facets: AssetFacets): React.ReactNode {
  if (!f.model) return 'Model';
  if (f.model === NO_MODEL) return 'No model';
  const m = facets.models.find((x) => x.id === f.model);
  return <><ModelDot color={m?.color ?? '#9CA3AF'} />{m?.label ?? f.model}</>;
}

export const HomeFilterBar = memo(function HomeFilterBar() {
  const f = useHomeStore((s) => s.activeFilters);
  const facets = useHomeStore((s) => s.assetFacets);
  const assets = facets !== null;
  const [open, setOpen] = useState<DropId | null>(null);
  const close = useCallback(() => setOpen(null), []);
  useDismiss(open !== null, '[data-filter-drop]', close);
  const toggle = useCallback((id: DropId) => setOpen((cur) => (cur === id ? null : id)), []);
  const pick = (fn: (f: ActiveFilters) => ActiveFilters) => { setFilters(fn); setOpen(null); };
  const anyFilter = assets ? !!(f.source || f.model || f.edit) : !!(f.platform || f.source);

  return (
    <div id="faceted-filter-chips-row" className={styles.filterChipsRow} data-size="sm" data-context={assets ? 'assets' : 'projects'}>
      {!assets && (
        <FilterDrop id="platform" open={open === 'platform'} onToggle={toggle} on={!!f.platform} icon={<Film size={11} />}
          label={f.platform ? FILTER_PLATFORMS.find((p) => p.id === f.platform)?.label : 'Platform'}>
          <Item checked={!f.platform} onPick={() => pick((x) => ({ ...x, platform: null }))}>All Platforms</Item>
          {FILTER_PLATFORMS.map((p) => (
            <Item key={p.id} checked={f.platform === p.id} onPick={() => pick((x) => ({ ...x, platform: p.id }))}>{p.icon} {p.label}</Item>
          ))}
        </FilterDrop>
      )}
      <FilterDrop id="source" open={open === 'source'} onToggle={toggle} on={!!f.source} icon={<Sparkles size={11} />}
        label={f.source ? FILTER_SOURCES.find((s) => s.id === f.source)?.label : 'Source'}>
        <Item checked={!f.source} onPick={() => pick((x) => ({ ...x, source: null }))}>All Sources</Item>
        {FILTER_SOURCES.map((s) => (
          <Item key={s.id} checked={f.source === s.id} onPick={() => pick((x) => ({ ...x, source: s.id }))}>{s.label}</Item>
        ))}
      </FilterDrop>
      {facets && (
        <FilterDrop id="model" open={open === 'model'} onToggle={toggle} on={!!f.model} icon={<Cpu size={11} />}
          label={modelChipLabel(f, facets)} title="Filter by the model that generated the asset">
          <Item checked={!f.model} onPick={() => pick((x) => ({ ...x, model: null }))}>All models</Item>
          {facets.models.map((m) => (
            <Item key={m.id} checked={f.model === m.id} count={m.count} onPick={() => pick((x) => ({ ...x, model: m.id }))}>
              <ModelDot color={m.color} />
              <span className={styles.modelName} title={m.id}>{m.label}</span>
              <span className={styles.modelProvider}>{m.provider}</span>
            </Item>
          ))}
          <Item checked={f.model === NO_MODEL} count={facets.noModel} onPick={() => pick((x) => ({ ...x, model: NO_MODEL }))}>
            <ModelDot color="transparent" /> No model recorded
          </Item>
          {facets.loading && <div className={styles.filterDropNote}>Reading Workshop drafts…</div>}
          {!facets.loading && facets.models.length === 0 && (
            <div className={styles.filterDropNote}>No asset here has a recorded model.</div>
          )}
        </FilterDrop>
      )}
      {facets && (
        <FilterDrop id="edit" open={open === 'edit'} onToggle={toggle} on={!!f.edit} icon={<PenLine size={11} />}
          label={f.edit ? EDIT_CHIP[f.edit] : 'Edits'}
          title="Assets modified after their generation (Expand, Resize, edits, layers…) vs untouched originals">
          <Item checked={!f.edit} onPick={() => pick((x) => ({ ...x, edit: null }))}>Edited and originals</Item>
          {(['edited', 'original'] as FilterEdit[]).map((e) => (
            <Item key={e} checked={f.edit === e} count={facets.edit[e]} onPick={() => pick((x) => ({ ...x, edit: e }))}>{EDIT_LABEL[e]}</Item>
          ))}
        </FilterDrop>
      )}
      {assets ? (
        <FilterDrop id="sort" open={open === 'sort'} onToggle={toggle} on={f.assetSort !== 'recent'} icon={<ArrowUpDown size={11} />}
          label={ASSET_SORT_CHIP[f.assetSort]} title="Sort the assets">
          {ASSET_SORTS.map((s) => (
            <Item key={s} checked={f.assetSort === s} onPick={() => pick((x) => ({ ...x, assetSort: s }))}>{ASSET_SORT_ITEM[s]}</Item>
          ))}
        </FilterDrop>
      ) : (
        <FilterDrop id="sort" open={open === 'sort'} onToggle={toggle} on={f.sortBy !== 'recent'} icon={<ArrowUpDown size={11} />}
          label={SORT_CHIP[f.sortBy]}>
          {SORTS.map((s) => (
            <Item key={s} checked={f.sortBy === s} onPick={() => pick((x) => ({ ...x, sortBy: s }))}>{SORT_ITEM[s]}</Item>
          ))}
        </FilterDrop>
      )}
      {anyFilter && (
        <button type="button" className={`${styles.clearFiltersBtn} gn-btn`} data-variant="ghost"
          onClick={() => { const cur = useHomeStore.getState().activeFilters; patchHome({ activeFilters: { ...DEFAULT_FILTERS, sortBy: cur.sortBy, assetSort: cur.assetSort } }); }}>
          Clear filters
        </button>
      )}
    </div>
  );
});
