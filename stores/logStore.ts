import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { v4 as uuidv4 } from 'uuid';
import type { ActionLogEntry, ActionType } from '@/types';
import { useUserStore } from '@/stores/userStore';
import { relabelEntry } from '@/components/layout/history/historyModel';
import { compressProjectHistory, RECENT_WINDOW } from '@/lib/analytics/historyDigest';

interface LogState {
  entries: ActionLogEntry[];
  maxEntries: number;
  log: (type: ActionType, description: string, data?: Record<string, unknown>, undoable?: boolean) => void;
  /** Every project's entries (tests, telemetry reset). The History popover uses `clearProjectHistory`. */
  clearLog: () => void;
  /** The current project's entries only; other projects' history stays. */
  clearProjectHistory: () => void;
  /** Recent entries for the CURRENT project (digests count as one entry). */
  getRecentEntries: (count: number) => ActionLogEntry[];
  getEntriesByType: (type: ActionType) => ActionLogEntry[];
  /** All entries (raw + digests) for the current project, newest first. */
  getEntriesForCurrentProject: () => ActionLogEntry[];
  undo: () => ActionLogEntry | undefined;
  /** Undo: the newest returnable workshop edit is marked returned (undone). The line stays. */
  markLatestReturned: () => void;
  /** Redo: the undone line Redo re-applies is marked applied again (no new line is added). */
  markLatestRestored: () => void;
  /** R16 FIX ADV-05: rename the newest applied edit line `from` → `to` (a Generate batch step grows). */
  relabel: (from: string, to: string) => void;
}

function currentProjectId(): string | undefined {
  try {
    return useUserStore.getState().currentProject.id;
  } catch {
    return undefined;
  }
}

function isProjectEdit(entry: ActionLogEntry, projectId: string | undefined): boolean {
  return entry.projectId === projectId && entry.type === 'workshop_edit';
}

/** Undone and still on the redo stack (a later edit discards the redo branch). */
function isRedoable(entry: ActionLogEntry): boolean {
  return entry.data?.undone === true && entry.data?.discarded !== true;
}

/**
 * A new workshop edit forks history: the store empties its redo stack, so the undone lines above it can
 * no longer be redone. They stay struck through, flagged `discarded`, and Redo skips them.
 */
function discardRedoBranch(entries: ActionLogEntry[], projectId: string | undefined): ActionLogEntry[] {
  if (!entries.some((entry) => isProjectEdit(entry, projectId) && isRedoable(entry))) return entries;
  return entries.map((entry) => (isProjectEdit(entry, projectId) && isRedoable(entry)
    ? { ...entry, data: { ...(entry.data ?? {}), discarded: true } }
    : entry));
}

/**
 * The line Redo re-applies: undone lines sit above the newest applied edit (Undo marks newest first),
 * so it is the OLDEST redoable line before the first applied one. Returns -1 when there is none.
 */
export function redoTargetIndex(entries: readonly ActionLogEntry[], projectId: string | undefined): number {
  let target = -1;
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    if (!isProjectEdit(entry, projectId)) continue;
    if (entry.data?.undone !== true) break;
    if (isRedoable(entry)) target = index;
  }
  return target;
}

export const useLogStore = create<LogState>()(
  persist(
    (set, get) => ({
      entries: [],
      maxEntries: RECENT_WINDOW,

      log: (type, description, data, undoable = false) => {
        const projectId = currentProjectId();
        const entry: ActionLogEntry = {
          id: uuidv4(),
          type,
          timestamp: Date.now(),
          description,
          data,
          undoable,
          projectId,
        };

        set((state) => {
          const previous = type === 'workshop_edit' ? discardRedoBranch(state.entries, projectId) : state.entries;
          const withNew = [entry, ...previous];
          // Keep the most recent RECENT_WINDOW full-detail entries per
          // project; fold anything older into per-day/type digests instead
          // of dropping them (see lib/analytics/historyDigest.ts).
          const compressed = compressProjectHistory(withNew, projectId);
          return { entries: compressed };
        });

        // Also log to console in dev
        if (process.env.NODE_ENV === 'development') {
          console.log(`[ACTION LOG] ${type}: ${description}`, data);
        }
      },

      clearLog: () => set({ entries: [] }),

      clearProjectHistory: () => {
        const projectId = currentProjectId();
        set((state) => ({ entries: state.entries.filter((entry) => entry.projectId !== projectId) }));
      },

      getEntriesForCurrentProject: () => {
        const projectId = currentProjectId();
        return get().entries.filter((e) => e.projectId === projectId);
      },

      getRecentEntries: (count) => {
        return get().getEntriesForCurrentProject().slice(0, count);
      },

      getEntriesByType: (type) => {
        return get().getEntriesForCurrentProject().filter((e) => e.type === type);
      },

      undo: () => {
        const undoableEntry = get().getEntriesForCurrentProject().find((e) => e.undoable);
        if (undoableEntry) {
          set((state) => ({
            entries: state.entries.filter((e) => e.id !== undoableEntry.id),
          }));
        }
        return undoableEntry;
      },

      markLatestReturned: () => {
        const projectId = currentProjectId();
        set((state) => {
          const index = state.entries.findIndex((entry) =>
            entry.projectId === projectId
            && entry.type === 'workshop_edit'
            && entry.undoable
            && !entry.data?.undone);
          if (index < 0) return state;
          const entries = state.entries.slice();
          const entry = entries[index];
          entries[index] = {
            ...entry,
            undoable: false,
            data: { ...(entry.data ?? {}), undone: true },
          };
          return { entries };
        });
      },

      relabel: (from, to) => set((state) => {
        const entries = relabelEntry(state.entries, currentProjectId(), from, to);
        return entries === state.entries ? state : { entries };
      }),
      markLatestRestored: () => {
        const projectId = currentProjectId();
        set((state) => {
          const index = redoTargetIndex(state.entries, projectId);
          if (index < 0) return state;
          const entries = state.entries.slice();
          const entry = entries[index];
          const { undone: _undone, ...data } = entry.data ?? {};
          entries[index] = { ...entry, undoable: true, data };
          return { entries };
        });
      },
    }),
    {
      name: 'ars-technicai-log',
    }
  )
);
