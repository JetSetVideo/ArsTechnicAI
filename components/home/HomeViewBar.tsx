/**
 * HomeViewBar — view tabs (Projects / Assets with live counters), the Favorites filter chip at tab height (ruling 3)
 * and the one lead action, New Project, set apart on the right (R-director-5/6, R-semiotician-1).
 * State on ARIA, paint from gn-states.css.
 */
import React, { memo } from 'react';
import { LayoutGrid, Image as ImageIcon, Star, Plus } from 'lucide-react';
import styles from '../layout/DashboardLayout.module.css';
import { useProjectsStore } from '../../stores/projectsStore';
import { useLibraryAssets } from '../../hooks/useLibraryAssets';
import type { MainTab } from './homeConstants';

interface Props {
  mainTab: MainTab;
  onTab: (tab: MainTab) => void;
  onNewProject: () => void;
}

export const HomeViewBar = memo(function HomeViewBar({ mainTab, onTab, onNewProject }: Props) {
  const showFavoritesOnly = useProjectsStore((s) => s.showFavoritesOnly);
  const toggleShowFavoritesOnly = useProjectsStore((s) => s.toggleShowFavoritesOnly);
  const projectCount = useProjectsStore((s) => s.projects.length);
  const { listedAssets } = useLibraryAssets();
  const assetCount = listedAssets.length;

  return (
    <div id="content-filter-bar-secondary" className={styles.contentBar} data-size="sm">
      <nav className={styles.tabs} role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={mainTab === 'projects'}
          className={`${styles.tab} gn-tab`}
          onClick={() => onTab('projects')}
        >
          <LayoutGrid size={14} />
          <strong className={styles.tabCount}>{projectCount}</strong>
          <span>{projectCount === 1 ? 'Project' : 'Projects'}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mainTab === 'assets'}
          className={`${styles.tab} gn-tab`}
          onClick={() => onTab('assets')}
        >
          <ImageIcon size={14} />
          <strong className={styles.tabCount}>{assetCount}</strong>
          <span>{assetCount === 1 ? 'Asset' : 'Assets'}</span>
        </button>
      </nav>
      <button type="button" className={`${styles.filterChip} gn-chip`} aria-pressed={showFavoritesOnly} onClick={toggleShowFavoritesOnly}>
        <Star size={11} /> Favorites
      </button>
      <button type="button" className={`${styles.newProject} gn-btn`} data-variant="primary" onClick={onNewProject}>
        <Plus size={14} /> New Project
      </button>
    </div>
  );
});
