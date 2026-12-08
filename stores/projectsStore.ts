/**
 * Projects Store
 * 
 * Manages dashboard projects with thumbnails, stats, and recent projects list.
 * Persisted to localStorage for offline access.
 */

import { create } from 'zustand';
import { v4 as uuidv4 } from 'uuid';
import { persist } from 'zustand/middleware';
import type { DashboardProject } from '../types/dashboard';
import { STORAGE_KEYS } from '@/constants/workspace';
import { projectsToAdopt, type ListedProject } from '@/lib/storage/reconcileRules';

// ============================================
// STORE INTERFACE
// ============================================

interface ProjectsState {
  projects: DashboardProject[];
  currentProjectId: string | null;
  recentProjectIds: string[];
  sortBy: 'name' | 'modifiedAt' | 'createdAt';
  sortOrder: 'asc' | 'desc';
  filterTags: string[];
  showFavoritesOnly: boolean;
  /** Ids removed from this browser. Disk must not put them back on the next load. */
  dismissedProjectIds: string[];
}

interface ProjectsActions {
  // Project CRUD
  addProject: (project: Omit<DashboardProject, 'id' | 'createdAt' | 'modifiedAt' | 'assetCount'>) => DashboardProject;
  updateProject: (id: string, updates: Partial<DashboardProject>) => void;
  deleteProject: (id: string) => void;
  duplicateProject: (id: string) => DashboardProject | null;
  /** Put a project the user just opened back on the list, even if it was dismissed. */
  recallProject: (project: ListedProject & { createdAt?: number }) => void;
  /** Add machine projects this browser has never listed and has not dismissed. */
  adoptDiskProjects: (incoming: ListedProject[]) => void;
  deduplicateProjects: () => number;
  
  // Project selection
  setCurrentProject: (id: string | null) => void;
  openProject: (id: string) => void;
  
  // Favorites
  toggleFavorite: (id: string) => void;
  
  // Sorting and filtering
  setSortBy: (sortBy: ProjectsState['sortBy']) => void;
  setSortOrder: (order: ProjectsState['sortOrder']) => void;
  setFilterTags: (tags: string[]) => void;
  toggleShowFavoritesOnly: () => void;
  
  // Getters
  getProject: (id: string) => DashboardProject | undefined;
  getRecentProjects: (limit?: number) => DashboardProject[];
  getFavoriteProjects: () => DashboardProject[];
  getSortedProjects: () => DashboardProject[];
  getAllTags: () => string[];
  getNextDefaultName: (baseName?: string) => string;
}

type ProjectsStore = ProjectsState & ProjectsActions;

// ============================================
// STORE IMPLEMENTATION
// ============================================

export const useProjectsStore = create<ProjectsStore>()(
  persist(
    (set, get) => ({
      // Initial state
      projects: [],
      currentProjectId: null,
      recentProjectIds: [],
      sortBy: 'modifiedAt',
      sortOrder: 'desc',
      filterTags: [],
      showFavoritesOnly: false,
      dismissedProjectIds: [],

      // Project CRUD
      addProject: (projectData) => {
        const newProject: DashboardProject = {
          id: `proj-${uuidv4()}`,
          createdAt: Date.now(),
          modifiedAt: Date.now(),
          assetCount: 0,
          isFavorite: false,
          ...projectData,
        };
        
        // Prevent duplicates by ID
        const existing = get().projects.find((p) => p.id === newProject.id);
        if (existing) return existing;

        set((state) => ({
          projects: [newProject, ...state.projects.filter((p) => p.id !== newProject.id)],
        }));
        
        return newProject;
      },

      updateProject: (id, updates) => {
        set((state) => ({
          projects: state.projects.map((p) =>
            p.id === id
              ? { ...p, ...updates, modifiedAt: Date.now() }
              : p
          ),
        }));
      },

      deleteProject: (id) => {
        set((state) => ({
          projects: state.projects.filter((p) => p.id !== id),
          recentProjectIds: state.recentProjectIds.filter((rid) => rid !== id),
          currentProjectId: state.currentProjectId === id ? null : state.currentProjectId,
          dismissedProjectIds: (state.dismissedProjectIds ?? []).includes(id)
            ? state.dismissedProjectIds
            : [...(state.dismissedProjectIds ?? []), id],
        }));
      },

      recallProject: (project) => {
        const id = project.id?.trim();
        if (!id) return;
        const when = project.modifiedAt || project.createdAt || Date.now();
        set((state) => {
          const dismissedProjectIds = (state.dismissedProjectIds ?? []).filter((item) => item !== id);
          if (state.projects.some((item) => item.id === id)) return { dismissedProjectIds };
          return {
            dismissedProjectIds,
            projects: [{
              id,
              name: project.name?.trim() || 'Untitled Project',
              createdAt: project.createdAt || when,
              modifiedAt: when,
              assetCount: 0,
              tags: [],
              isFavorite: false,
            }, ...state.projects],
          };
        });
      },

      adoptDiskProjects: (incoming) => {
        const state = get();
        const additions = projectsToAdopt(
          state.projects.map((project) => project.id),
          state.dismissedProjectIds ?? [],
          incoming,
        );
        if (additions.length === 0) return;
        const now = Date.now();
        set((current) => ({
          projects: [
            ...additions.map((project) => ({
              id: project.id,
              name: project.name,
              createdAt: project.modifiedAt || now,
              modifiedAt: project.modifiedAt || now,
              assetCount: 0,
              tags: [] as string[],
              isFavorite: false,
            })),
            ...current.projects,
          ],
        }));
      },

      duplicateProject: (id) => {
        const original = get().getProject(id);
        if (!original) return null;
        
        const duplicate: DashboardProject = {
          ...original,
          id: `proj-${uuidv4()}`,
          name: `${original.name} (Copy)`,
          createdAt: Date.now(),
          modifiedAt: Date.now(),
          isFavorite: false,
        };
        
        set((state) => ({
          projects: [duplicate, ...state.projects],
        }));
        
        return duplicate;
      },

      deduplicateProjects: () => {
        const projects = get().projects;
        if (projects.length <= 1) return 0;

        const byName = new Map<string, DashboardProject>();
        let removedCount = 0;

        for (const project of projects) {
          // Same project listed twice → merge. Keyed by id, not name: two different
          // projects may share a name (every synced device has an "Untitled
          // Project"), and merging by name silently hid one of them.
          const key = project.id;
          const existing = byName.get(key);
          if (!existing) {
            byName.set(key, project);
            continue;
          }

          const existingScore = existing.assetCount * 1000 + existing.modifiedAt;
          const incomingScore = project.assetCount * 1000 + project.modifiedAt;
          const keepIncoming = incomingScore > existingScore;

          if (keepIncoming) {
            byName.set(key, {
              ...project,
              tags: Array.from(new Set([...(existing.tags || []), ...(project.tags || [])])),
              isFavorite: Boolean(existing.isFavorite || project.isFavorite),
              thumbnail: project.thumbnail || existing.thumbnail,
            });
          } else {
            byName.set(key, {
              ...existing,
              tags: Array.from(new Set([...(existing.tags || []), ...(project.tags || [])])),
              isFavorite: Boolean(existing.isFavorite || project.isFavorite),
              thumbnail: existing.thumbnail || project.thumbnail,
            });
          }
          removedCount += 1;
        }

        if (removedCount > 0) {
          const deduped = Array.from(byName.values());
          const dedupedIds = new Set(deduped.map((p) => p.id));
          set((state) => ({
            projects: deduped,
            recentProjectIds: state.recentProjectIds.filter((id) => dedupedIds.has(id)),
            currentProjectId: state.currentProjectId && dedupedIds.has(state.currentProjectId)
              ? state.currentProjectId
              : null,
          }));
        }

        return removedCount;
      },

      // Project selection
      setCurrentProject: (id) => {
        set({ currentProjectId: id });
      },

      openProject: (id) => {
        const project = get().getProject(id);
        if (!project) return;
        
        set((state) => {
          const recentIds = [id, ...state.recentProjectIds.filter((rid) => rid !== id)].slice(0, 10);
          return {
            currentProjectId: id,
            recentProjectIds: recentIds,
            projects: state.projects.map((p) =>
              p.id === id ? { ...p, lastOpenedAt: Date.now() } : p
            ),
          };
        });
      },

      // Favorites
      toggleFavorite: (id) => {
        set((state) => ({
          projects: state.projects.map((p) =>
            p.id === id ? { ...p, isFavorite: !p.isFavorite } : p
          ),
        }));
      },

      // Sorting and filtering
      setSortBy: (sortBy) => set({ sortBy }),
      setSortOrder: (sortOrder) => set({ sortOrder }),
      setFilterTags: (filterTags) => set({ filterTags }),
      toggleShowFavoritesOnly: () => set((state) => ({ showFavoritesOnly: !state.showFavoritesOnly })),

      // Getters
      getProject: (id) => get().projects.find((p) => p.id === id),

      getRecentProjects: (limit = 5) => {
        const { projects, recentProjectIds } = get();
        return recentProjectIds
          .map((id) => projects.find((p) => p.id === id))
          .filter((p): p is DashboardProject => p !== undefined)
          .slice(0, limit);
      },

      getFavoriteProjects: () => get().projects.filter((p) => p.isFavorite),

      getSortedProjects: () => {
        const { projects, sortBy, sortOrder, filterTags, showFavoritesOnly } = get();
        
        let filtered = [...projects];
        
        // Filter by favorites
        if (showFavoritesOnly) {
          filtered = filtered.filter((p) => p.isFavorite);
        }
        
        // Filter by tags
        if (filterTags.length > 0) {
          filtered = filtered.filter((p) =>
            filterTags.some((tag) => p.tags.includes(tag))
          );
        }
        
        // Sort
        filtered.sort((a, b) => {
          let comparison = 0;
          switch (sortBy) {
            case 'name':
              comparison = a.name.localeCompare(b.name);
              break;
            case 'modifiedAt':
              comparison = a.modifiedAt - b.modifiedAt;
              break;
            case 'createdAt':
              comparison = a.createdAt - b.createdAt;
              break;
          }
          return sortOrder === 'asc' ? comparison : -comparison;
        });
        
        return filtered;
      },

      getAllTags: () => {
        const tags = new Set<string>();
        get().projects.forEach((p) => p.tags.forEach((t) => tags.add(t)));
        return Array.from(tags).sort();
      },

      getNextDefaultName: (baseName = 'Untitled Project') => {
        const projects = get().projects;
        const pattern = new RegExp(`^${baseName}(?:\\s(\\d+))?$`);
        let maxIndex = 0;

        projects.forEach((project) => {
          const match = project.name.match(pattern);
          if (!match) return;
          const index = match[1] ? Number(match[1]) : 1;
          if (!Number.isNaN(index)) {
            maxIndex = Math.max(maxIndex, index);
          }
        });

        return `${baseName} ${maxIndex + 1}`;
      },
    }),
    {
      name: STORAGE_KEYS.projects,
      version: 1,
    }
  )
);
