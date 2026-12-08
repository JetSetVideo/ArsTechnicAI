/**
 * HomeResults — the projects or assets grid. The only home section that reads the search query and the filters.
 */
import React, { memo } from 'react';
import { ProjectsGrid } from '../dashboard';
import { AssetsGrid } from '../dashboard/AssetsGrid';
import { useHomeStore } from './homeStore';
import type { MainTab } from './homeConstants';

interface Props {
  mainTab: MainTab;
  onOpenProject: (projectId: string) => void;
  triggerNew: number;
}

export const HomeResults = memo(function HomeResults({ mainTab, onOpenProject, triggerNew }: Props) {
  const searchQuery = useHomeStore((s) => s.searchQuery);
  const activeFilters = useHomeStore((s) => s.activeFilters);
  return mainTab === 'projects'
    ? <ProjectsGrid onOpenProject={onOpenProject} searchQuery={searchQuery} externalFilters={activeFilters} triggerNew={triggerNew} />
    : <AssetsGrid searchQuery={searchQuery} />;
});
