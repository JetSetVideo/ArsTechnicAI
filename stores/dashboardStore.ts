/**
 * Dashboard Store — home page filters, publishing accounts, usage counters.
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { v4 as uuidv4 } from 'uuid';
import type {
  DashboardAssetCategory,
  DashboardFilters,
  DashboardMainView,
  DashboardProjectScope,
  PublishingAccount,
  SocialPlatformId,
} from '@/types/dashboard';
import type { DashboardSourceId } from '@/types/dashboard';
import { STORAGE_KEYS } from '@/constants/workspace';
import { normalizePathInput } from '@/lib/workspace/globalPath';

const defaultFilters: DashboardFilters = {
  category: 'all',
  projectScope: 'all',
  sourceScope: 'all',
  mainView: 'projects',
};

const DEFAULT_GLOBAL_PATH = '/projects';

const defaultAccounts: PublishingAccount[] = [
  { id: 'pub-instagram', platform: 'instagram', handle: '', connected: false, postsCount: 0 },
  { id: 'pub-youtube', platform: 'youtube', handle: '', connected: false, postsCount: 0 },
  { id: 'pub-tiktok', platform: 'tiktok', handle: '', connected: false, postsCount: 0 },
];

interface DashboardState {
  filters: DashboardFilters;
  publishingAccounts: PublishingAccount[];
  tokensTracked: number;
  /** Active global/workspace path used to browse and list projects & assets. */
  globalPath: string;
  /** Recently visited global paths for quick cross-device switching. */
  recentGlobalPaths: string[];
}

interface DashboardActions {
  setCategory: (category: DashboardAssetCategory) => void;
  setProjectScope: (scope: DashboardProjectScope) => void;
  setSourceScope: (scope: DashboardSourceId | 'all') => void;
  setMainView: (view: DashboardMainView) => void;
  resetFilters: () => void;
  setGlobalPath: (nextPath: string) => void;
  resetGlobalPath: () => void;

  upsertPublishingAccount: (
    platform: SocialPlatformId,
    updates: Partial<Pick<PublishingAccount, 'handle' | 'displayName' | 'connected'>>
  ) => void;
  recordPost: (accountId: string) => void;
  addTokensUsed: (count: number) => void;
}

type DashboardStore = DashboardState & DashboardActions;

export const useDashboardStore = create<DashboardStore>()(
  persist(
    (set) => ({
      filters: defaultFilters,
      publishingAccounts: defaultAccounts,
      tokensTracked: 0,
      globalPath: DEFAULT_GLOBAL_PATH,
      recentGlobalPaths: [],

      setCategory: (category) =>
        set((state) => ({
          filters: { ...state.filters, category },
        })),

      setProjectScope: (projectScope) =>
        set((state) => ({
          filters: { ...state.filters, projectScope },
        })),

      setSourceScope: (sourceScope) =>
        set((state) => ({
          filters: { ...state.filters, sourceScope },
        })),

      setMainView: (mainView) =>
        set((state) => ({
          filters: { ...state.filters, mainView },
        })),

      resetFilters: () => set({ filters: defaultFilters }),

      setGlobalPath: (nextPath) =>
        set((state) => {
          const normalized = normalizePathInput(nextPath);
          const recent = normalized === DEFAULT_GLOBAL_PATH
            ? state.recentGlobalPaths
            : [normalized, ...state.recentGlobalPaths.filter((p) => p !== normalized)].slice(0, 8);
          return {
            globalPath: normalized,
            recentGlobalPaths: recent,
            filters: normalized === DEFAULT_GLOBAL_PATH
              ? { ...state.filters, projectScope: 'all' }
              : state.filters,
          };
        }),

      resetGlobalPath: () =>
        set((state) => ({
          globalPath: DEFAULT_GLOBAL_PATH,
          filters: { ...state.filters, projectScope: 'all' },
        })),

      upsertPublishingAccount: (platform, updates) => {
        set((state) => {
          const existing = state.publishingAccounts.find((a) => a.platform === platform);
          if (existing) {
            return {
              publishingAccounts: state.publishingAccounts.map((a) =>
                a.platform === platform ? { ...a, ...updates } : a
              ),
            };
          }
          return {
            publishingAccounts: [
              ...state.publishingAccounts,
              {
                id: `pub-${uuidv4()}`,
                platform,
                handle: updates.handle ?? '',
                displayName: updates.displayName,
                connected: updates.connected ?? false,
                postsCount: 0,
              },
            ],
          };
        });
      },

      recordPost: (accountId) => {
        set((state) => ({
          publishingAccounts: state.publishingAccounts.map((a) =>
            a.id === accountId
              ? { ...a, postsCount: a.postsCount + 1, lastPostedAt: Date.now() }
              : a
          ),
        }));
      },

      addTokensUsed: (count) => {
        if (count <= 0) return;
        set((state) => ({ tokensTracked: state.tokensTracked + count }));
      },
    }),
    {
      name: STORAGE_KEYS.dashboard,
      merge: (persisted, current) => {
        const p = persisted as Partial<DashboardStore> | undefined;
        if (!p?.filters) return current;
        return {
          ...current,
          ...p,
          globalPath: typeof p.globalPath === 'string' && p.globalPath.trim()
            ? normalizePathInput(p.globalPath)
            : DEFAULT_GLOBAL_PATH,
          recentGlobalPaths: Array.isArray(p.recentGlobalPaths) ? p.recentGlobalPaths : [],
          filters: {
            ...defaultFilters,
            ...p.filters,
            sourceScope: p.filters.sourceScope ?? 'all',
          },
        };
      },
      partialize: (state) => ({
        filters: state.filters,
        publishingAccounts: state.publishingAccounts,
        tokensTracked: state.tokensTracked,
        globalPath: state.globalPath,
        recentGlobalPaths: state.recentGlobalPaths,
      }),
    }
  )
);

export function getPublishingAccount(
  accounts: PublishingAccount[],
  platform: SocialPlatformId
): PublishingAccount | undefined {
  return accounts.find((a) => a.platform === platform);
}
