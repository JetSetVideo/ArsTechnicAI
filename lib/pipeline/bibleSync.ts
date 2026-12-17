// ─────────────────────────────────────────────────────────────────────────────
// R14 lane CORE — keeps every Character Bible's WIRED references / voice samples in step with the Import cards wired
// into its `refs` (pictures) and `voice` (audio) inputs, after ANY edit (wire, unwire, delete, new import, blueprint
// insert). Writes in the SAME tick as the edit → the store's undo groups both into ONE step (filmSync pattern).
// Only Characters with such wires (or wired items left over) are touched: a legacy card is never rewritten, and the
// load path is skipped (no write on load, CB-05). The Character's working version follows in the same write.
// ─────────────────────────────────────────────────────────────────────────────

import type { PipelineEdge, PipelineNode } from '@/types/pipeline';
import { BIBLE_NODE_TYPE, bibleOf, hasStoredBible, hasWiredBible, reconcileWiredOutcome, wiredBibleInputs, withBible } from '@/lib/bible';
import { withCharacterVersion } from '@/lib/pipeline/characterRefs';
import { useToastStore } from '@/stores/toastStore';

interface GraphSlice { nodes: PipelineNode[]; edges: PipelineEdge[]; isLoadingProject?: boolean }
interface GraphStore<S extends GraphSlice> {
  getState: () => S;
  setState: (partial: Partial<S>) => void;
  subscribe: (listener: (state: S, prev: S) => void) => () => void;
}

/** Wired items a Character did not take, per Character id (STW-03 / STW-09: shown, never silent). */
export type RefusedByCharacter = Map<string, { name: string; refused: string[] }>;

/**
 * Nodes with every wired bible consistent (SAME array when nothing changes). `refused` collects what was not taken;
 * `waiting` (R15.2 CH-9c) the wired data-URL pictures not stored YET — the workshop's promoter
 * (components/workshop/import/promotePicture.ts) moves them into the library, then this sync adds / follows the ref.
 * They are never toasted as refusals: only a failed upload is told (by the promoter).
 */
export function consistentBibleNodes(nodes: PipelineNode[], edges: PipelineEdge[], newId: () => string, refused?: RefusedByCharacter, waiting?: Map<string, string[]>): PipelineNode[] {
  let changed = false;
  const next = nodes.map((n) => {
    if (n.type !== BIBLE_NODE_TYPE) return n;
    const stored = hasStoredBible(n) ? bibleOf(n) : undefined;
    if (!hasWiredBible(n.id, stored, edges)) return n;
    const bible = bibleOf(n);
    const { bible: out, refused: notTaken, waiting: notYet } = reconcileWiredOutcome(bible, wiredBibleInputs(n.id, nodes, edges));
    if (notTaken.length) refused?.set(n.id, { name: bible.name.trim() || n.title || 'Character', refused: notTaken });
    if (notYet.length) waiting?.set(n.id, notYet);
    if (out === bible) return n;
    changed = true;
    return withCharacterVersion(withBible(n, out), newId);
  });
  return changed ? next : nodes;
}

/** Default notice: one warning toast per NEW refusal set of a Character (not on every edit). */
const toastRefused = (name: string, refused: string[]) => useToastStore.getState().addToast({
  type: 'warning', duration: 8000, title: `${refused.length === 1 ? '1 wired file' : `${refused.length} wired files`} not added to ${name}`,
  message: refused.join(' · '),
});

/** Subscribe once; returns the unsubscribe. */
export function installBibleSync<S extends GraphSlice>(store: GraphStore<S>, opts: {
  newId: () => string; warn?: (m: string) => void; notify?: (name: string, refused: string[]) => void;
}): () => void {
  let applying = false;
  const told = new Map<string, string>();
  const tell = (refused: RefusedByCharacter) => {
    for (const [id, r] of refused) {
      const key = r.refused.join('|');
      if (told.get(id) !== key) (opts.notify ?? toastRefused)(r.name, r.refused);
      told.set(id, key);
    }
    for (const id of [...told.keys()]) if (!refused.has(id)) told.delete(id);
  };
  const apply = (state: S) => {
    if (state.isLoadingProject || applying) return;
    const refused: RefusedByCharacter = new Map();
    const nodes = consistentBibleNodes(state.nodes, state.edges, opts.newId, refused);
    tell(refused);
    if (nodes === state.nodes) return;
    applying = true;
    try {
      store.setState({ nodes } as Partial<S>);
      const after = store.getState();
      if (consistentBibleNodes(after.nodes, after.edges, opts.newId) !== after.nodes) opts.warn?.('Bible sync did not settle after one write; left as is.');
    } finally {
      applying = false;
    }
  };
  return store.subscribe((state, prev) => {
    // Never on load (prev loading → now loaded): saved drafts are already consistent; legacy cards stay untouched.
    if (prev.isLoadingProject || (state.nodes === prev.nodes && state.edges === prev.edges)) return;
    apply(state);
  });
}
