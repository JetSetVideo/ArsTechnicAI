// R17 lane PANEL (GX-8 / L8) — which inspector sections are open, remembered per card TYPE (not per card) and across
// reloads. Fold "Inputs" on one Generate → every Generate opens with Inputs folded, today and after a reload.
//   • `open[type][key]` = the user's choice; missing = the section's default (`isPanelSectionOpen`).
//   • `reveal(type, key)` = open a section for a request (a face word was clicked) WITHOUT persisting a choice: the
//     next card of the type still follows the user's own fold.
// Value-free on purpose (zustand only): panels of any card type may use it — `usePanelSections(type)`.
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

export const PANEL_SECTIONS_KEY = 'ars:panel-sections';

type OpenMap = Record<string, Record<string, boolean>>;

interface PanelSectionsState {
  /** User choices: `{ [cardType]: { [sectionKey]: open } }` (persisted). */
  open: OpenMap;
  /** Opened by a request this session (not a choice; not persisted): `{ [cardType]: { [sectionKey]: true } }`. */
  revealed: OpenMap;
  setOpen: (type: string, key: string, open: boolean) => void;
  reveal: (type: string, key: string) => void;
}

const memoryStorage = (): Storage => {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k) => (m.has(k) ? m.get(k)! : null),
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => { m.delete(k); },
    setItem: (k, v) => { m.set(k, String(v)); },
  };
};

export const usePanelSectionStore = create<PanelSectionsState>()(
  persist(
    (set) => ({
      open: {},
      revealed: {},
      setOpen: (type, key, open) => set((s) => ({
        open: { ...s.open, [type]: { ...s.open[type], [key]: open } },
        // A choice ends a reveal (folding a revealed section must stick).
        revealed: s.revealed[type]?.[key] ? { ...s.revealed, [type]: { ...s.revealed[type], [key]: false } } : s.revealed,
      })),
      reveal: (type, key) => set((s) => (s.revealed[type]?.[key]
        ? s
        : { revealed: { ...s.revealed, [type]: { ...s.revealed[type], [key]: true } } })),
    }),
    {
      name: PANEL_SECTIONS_KEY,
      version: 1,
      storage: createJSONStorage(() => (typeof window !== 'undefined' && window.localStorage ? window.localStorage : memoryStorage())),
      partialize: (s) => ({ open: s.open }) as unknown as PanelSectionsState,
    },
  ),
);

/** Pure: open? A reveal wins, then the user's choice for this card type, then the section's default. */
export function isPanelSectionOpen(state: Pick<PanelSectionsState, 'open' | 'revealed'>, type: string, key: string, dflt = true): boolean {
  if (state.revealed[type]?.[key]) return true;
  return state.open[type]?.[key] ?? dflt;
}

export interface PanelSections {
  isOpen: (key: string, dflt?: boolean) => boolean;
  setOpen: (key: string, open: boolean) => void;
  toggle: (key: string, dflt?: boolean) => void;
  reveal: (key: string) => void;
}

/** Hook: the section folds of one card type (re-renders only when that type's map changes). */
export function usePanelSections(type: string): PanelSections {
  const open = usePanelSectionStore((s) => s.open[type]);
  const revealed = usePanelSectionStore((s) => s.revealed[type]);
  const isOpen = (key: string, dflt = true) => isPanelSectionOpen({ open: { [type]: open ?? {} }, revealed: { [type]: revealed ?? {} } }, type, key, dflt);
  return {
    isOpen,
    setOpen: (key, v) => usePanelSectionStore.getState().setOpen(type, key, v),
    toggle: (key, dflt = true) => usePanelSectionStore.getState().setOpen(type, key, !isOpen(key, dflt)),
    reveal: (key) => usePanelSectionStore.getState().reveal(type, key),
  };
}
