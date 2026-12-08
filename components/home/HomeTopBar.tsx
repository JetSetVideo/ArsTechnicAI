/**
 * HomeTopBar — wordmark, search, account (split out of DashboardLayout.tsx, R-architect-2).
 * Owns the search box; the query lives in the home store so a keystroke re-renders this bar and the results only.
 */
import React, { memo, useRef, useState } from 'react';
import { Search, UserRound } from 'lucide-react';
import styles from '../layout/DashboardLayout.module.css';
import { Wordmark } from '../ui/Wordmark';
import { useTelemetryStore } from '../../stores/telemetryStore';
import { useHomeStore, patchHome } from './homeStore';
import type { SettingsTab } from './homeConstants';

export const HomeTopBar = memo(function HomeTopBar({ onOpenSettings }: { onOpenSettings: (tab: SettingsTab) => void }) {
  const searchQuery = useHomeStore((s) => s.searchQuery);
  const healthStatus = useTelemetryStore((s) => s.health?.status);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const health = healthStatus === 'ok' ? 'ok' : healthStatus === 'error' || healthStatus === 'degraded' ? 'down' : 'unknown';

  return (
    <header id="dashboard-layout-header-primary-at-top" className={styles.topBar} data-size="sm">
      <Wordmark className={styles.brand} title="Dashboard Home" />
      <div className={styles.searchBox} data-open={searchOpen ? 'true' : 'false'}>
        <button
          type="button"
          className={`${styles.searchToggle} gn-icon-btn`}
          aria-label={searchOpen ? 'Close search' : 'Open search'}
          aria-expanded={searchOpen}
          onClick={() => {
            setSearchOpen((open) => !open);
            if (window.matchMedia('(pointer: coarse)').matches) searchInputRef.current?.focus();
          }}
        >
          <Search size={14} />
        </button>
        <Search size={14} className={styles.searchIcon} aria-hidden="true" />
        <input
          ref={searchInputRef}
          type="text"
          inputMode="search"
          enterKeyHint="search"
          placeholder="Search projects, assets, tags…"
          value={searchQuery}
          onChange={(e) => patchHome({ searchQuery: e.target.value })}
          className={styles.searchInput}
          onFocus={() => setSearchOpen(true)}
        />
      </div>
      <div className={styles.topBarRight}>
        <button
          type="button"
          className={`${styles.avatarBtn} gn-icon-btn`}
          data-variant="ghost"
          title={healthStatus === 'ok' ? 'Connected — account and settings' : 'Degraded — account and settings'}
          onClick={() => onOpenSettings('account')}
        >
          <span className={styles.avatar} data-health={health}><UserRound size={13} /></span>
        </button>
      </div>
    </header>
  );
});
