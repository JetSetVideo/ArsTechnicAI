// R15 CH-2 — which Character Bible sections are open, per card, for the session (the inspector panel is keyed by node
// id, so local state would reset on every card switch). `reveal` = a request to open + scroll to a section (the card
// face's "Hero not approved" chip, prompt chips, jump bar); BiblePanel consumes it.
import { create } from 'zustand';

export const BIBLE_SECTIONS = [
  { key: 'prompt', title: 'Full prompt' },
  { key: 'identity', title: 'Identity' },
  { key: 'body', title: 'Body and scale' },
  { key: 'age', title: 'Age' },
  { key: 'states', title: 'States over time' },
  { key: 'looks', title: 'Looks' },
  { key: 'refs', title: 'References' },
  { key: 'voice', title: 'Voice' },
  { key: 'style', title: 'Style lock' },
  { key: 'boards', title: 'Boards' },
  { key: 'relations', title: 'Relations' },
  { key: 'notes', title: 'Story notes' },
] as const;
export type BibleSectionKey = typeof BIBLE_SECTIONS[number]['key'];

/** Open at first sight: what a new Character needs filled in; the rest shows its one-line summary. */
export const DEFAULT_OPEN: ReadonlySet<BibleSectionKey> = new Set<BibleSectionKey>(['prompt', 'identity', 'body', 'looks', 'refs']);

interface SectionState {
  open: Record<string, Partial<Record<BibleSectionKey, boolean>>>;
  reveal: { nodeId: string; key: BibleSectionKey; at: number } | null;
  /** R15.2 (blind Q10): "Hero not approved — pick ★" opens References and makes its ★ buttons glow for a moment. */
  starFlash: { nodeId: string; at: number } | null;
  flashStars: (nodeId: string) => void;
  setOpen: (nodeId: string, key: BibleSectionKey, open: boolean) => void;
  revealSection: (nodeId: string, key: BibleSectionKey) => void;
  clearReveal: () => void;
}

export const useBibleSections = create<SectionState>((set) => ({
  open: {},
  reveal: null,
  setOpen: (nodeId, key, open) => set((s) => ({ open: { ...s.open, [nodeId]: { ...s.open[nodeId], [key]: open } } })),
  revealSection: (nodeId, key) => set((s) => ({
    open: { ...s.open, [nodeId]: { ...s.open[nodeId], [key]: true } },
    reveal: { nodeId, key, at: Date.now() },
  })),
  clearReveal: () => set({ reveal: null }),
  starFlash: null,
  flashStars: (nodeId) => {
    const at = Date.now();
    set((s) => ({
      open: { ...s.open, [nodeId]: { ...s.open[nodeId], refs: true } },
      reveal: { nodeId, key: 'refs', at },
      starFlash: { nodeId, at },
    }));
    setTimeout(() => { if (useBibleSections.getState().starFlash?.at === at) set({ starFlash: null }); }, 4000);
  },
}));

/** R15.2 FIX (inspector was 3.8 screens tall): these default-open sections start FOLDED while they hold nothing — the
 *  badge-less title is enough until the user opens it. Identity, References and the prompt stay open. */
export const FOLD_WHEN_EMPTY: ReadonlySet<BibleSectionKey> = new Set<BibleSectionKey>(['body', 'looks']);

/** Open? The user's choice for this card wins; else the default (an empty FOLD_WHEN_EMPTY section starts folded). */
export function isSectionOpen(state: Pick<SectionState, 'open'>, nodeId: string, key: BibleSectionKey, empty = false): boolean {
  return state.open[nodeId]?.[key] ?? (DEFAULT_OPEN.has(key) && !(empty && FOLD_WHEN_EMPTY.has(key)));
}

export const sectionDomId = (nodeId: string, key: BibleSectionKey) => `bible-${key}-${nodeId}`;

/** Air between the sticky jump bar and a section title brought under it (px). */
export const BELOW_JUMPS_GAP = 6;

/**
 * Pure: how far to scroll (px, + = down) so a title whose top is `top` sits just below the sticky bar (`floor` = the
 * bar's bottom, or the scroller's top) and inside the scroller (`bottom`). `always` = put it right under the bar (a
 * reveal); otherwise only when it is hidden under the bar or below the scroller (a fold / unfold), else 0.
 */
export function scrollDeltaBelowJumps(top: number, height: number, floor: number, bottom: number, always: boolean): number {
  const want = floor + BELOW_JUMPS_GAP;
  if (always) return Math.round(top - want);
  if (top < want) return Math.round(top - want);
  if (top + height > bottom) return Math.round(top + height - bottom + BELOW_JUMPS_GAP);
  return 0;
}

/**
 * R15 FIX ADV-04: keep a section title clickable after a fold / reveal — never under the inspector's sticky jump bar
 * (the bar wraps to 1-2 rows by panel width, so a fixed scroll-margin was not enough at 1440).
 */
export function scrollBelowJumps(head: HTMLElement | null, opts: { always?: boolean; smooth?: boolean } = {}): void {
  if (!head || typeof document === 'undefined') return;
  let scroller: HTMLElement | null = head.parentElement;
  while (scroller && !(/(auto|scroll)/.test(getComputedStyle(scroller).overflowY) && scroller.scrollHeight > scroller.clientHeight)) {
    scroller = scroller.parentElement;
  }
  if (!scroller) return;
  const box = scroller.getBoundingClientRect();
  const bar = head.closest('[data-bible-panel]')?.querySelector<HTMLElement>('[data-bible-jumps]')?.getBoundingClientRect();
  const r = head.getBoundingClientRect();
  const floor = Math.max(box.top, bar && bar.height > 0 ? bar.bottom : box.top);
  const dy = scrollDeltaBelowJumps(r.top, r.height, floor, box.bottom, !!opts.always);
  if (dy !== 0) scroller.scrollBy({ top: dy, behavior: opts.smooth ? 'smooth' : 'auto' });
}
