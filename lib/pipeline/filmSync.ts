// ─────────────────────────────────────────────────────────────────────────────
// R13 lane CORE — keeps every Film's entries in step with the graph after ANY edit (wire, unwire, delete, group
// change, blueprint insert, sync): a `media` wire adds its card's entry, a removed wire / deleted card / dissolved
// group removes its entries (lib/film/entries.ts reconcileFilmEntries). It writes in the SAME tick as the edit, so
// the store's undo groups both into one step (installPromptGraphSync pattern). Group blocks resolve their members
// live at read time, so a member joining/leaving needs no write at all.
// Skips while a project loads (the load path migrates + reconciles BEFORE set, see stores/pipelineStore.ts
// loadedGraph); re-entrancy guard: one write per edit, never a loop. Takes the store as an argument.
// ─────────────────────────────────────────────────────────────────────────────

import type { PipelineEdge, PipelineNode } from '@/types/pipeline';
import { consistentFilmNodes } from '@/lib/film/entries';
import { FILM_TYPE } from '@/lib/film/model';

interface GraphSlice {
  nodes: PipelineNode[];
  edges: PipelineEdge[];
  isLoadingProject?: boolean;
}

interface GraphStore<S extends GraphSlice> {
  getState: () => S;
  setState: (partial: Partial<S>) => void;
  subscribe: (listener: (state: S, prev: S) => void) => () => void;
}

export interface FilmSyncOptions {
  warn?: (message: string) => void;
}

/** Subscribe once; returns the unsubscribe. */
export function installFilmSync<S extends GraphSlice>(store: GraphStore<S>, opts: FilmSyncOptions = {}): () => void {
  let applying = false;
  const apply = (state: S) => {
    if (state.isLoadingProject || applying) return;
    if (!state.nodes.some((n) => n.type === FILM_TYPE)) return;
    const nodes = consistentFilmNodes(state.nodes, state.edges);
    if (nodes === state.nodes) return;
    applying = true;
    try {
      store.setState({ nodes } as Partial<S>);
      const after = store.getState();
      if (consistentFilmNodes(after.nodes, after.edges) !== after.nodes) opts.warn?.('Film sync did not settle after one write; left as is.');
    } finally {
      applying = false;
    }
  };
  apply(store.getState());
  return store.subscribe((state, prev) => {
    const loadFinished = !!prev.isLoadingProject && !state.isLoadingProject;
    if (!loadFinished && state.nodes === prev.nodes && state.edges === prev.edges) return;
    apply(state);
  });
}
