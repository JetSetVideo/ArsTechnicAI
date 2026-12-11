// ─────────────────────────────────────────────────────────────────────────────
// R12 lane PROMPT — keeps the graph's Prompt cards consistent after ANY edit (wire, unwire, insert, seed, sync):
//   1. Write Script cards that slipped in (blueprints, starters, another device) become Prompt cards;
//   2. every Prompt's @tags match the cards wired into its "Prompt" input (wired ⇔ tagged).
// It writes in the same tick as the edit that caused it, so the store's undo groups both into one step.
// A project load converts its graph BEFORE it is set (the store calls consistentPromptGraph in loadForProject), so a
// conversion is never an undo step; the subscriber also runs when a load finishes, as a safety net (R12 fix L1).
// Re-entrancy guard (R12 fix C2): a graph that never reaches a fixed point is written once and reported, never
// looped on (it used to overflow the stack).
// Takes the store as an argument (lib stays free of store imports).
// ─────────────────────────────────────────────────────────────────────────────

import type { PipelineEdge, PipelineNode } from '@/types/pipeline';
import { droppedWiresNotice, migrateScriptCards, type MigrationOptions } from '@/lib/pipeline/promptTagsMigration';
import { syncPromptTags } from '@/lib/pipeline/promptTags';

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

export interface ConsistentGraph {
  nodes: PipelineNode[];
  edges: PipelineEdge[];
  /** What a Write Script conversion could not keep (null when nothing was dropped). */
  notice: { title: string; detail: string } | null;
}

export interface PromptGraphSyncOptions extends MigrationOptions {
  /** Tell the user about wires a conversion dropped (the store passes its info toast). */
  notify?: (title: string, detail: string) => void;
  /** Reports a graph that is still inconsistent after one write (should never happen). */
  warn?: (message: string) => void;
}

/** The consistent version of a graph (same arrays back when it already is). */
export function consistentPromptGraph(nodes: PipelineNode[], edges: PipelineEdge[], opts: MigrationOptions = {}): ConsistentGraph {
  const migrated = migrateScriptCards(nodes, edges, opts);
  return { nodes: syncPromptTags(migrated.nodes, migrated.edges), edges: migrated.edges, notice: droppedWiresNotice(migrated) };
}

/** Subscribe once; returns the unsubscribe. */
export function installPromptGraphSync<S extends GraphSlice>(store: GraphStore<S>, opts: PromptGraphSyncOptions = {}): () => void {
  let applying = false;
  const apply = (state: S) => {
    if (state.isLoadingProject || applying) return;
    const next = consistentPromptGraph(state.nodes, state.edges, opts);
    if (next.nodes === state.nodes && next.edges === state.edges) return;
    applying = true;
    try {
      store.setState({ nodes: next.nodes, edges: next.edges } as Partial<S>);
      if (next.notice) opts.notify?.(next.notice.title, next.notice.detail);
      const after = store.getState();
      const again = consistentPromptGraph(after.nodes, after.edges, opts);
      if (again.nodes !== after.nodes || again.edges !== after.edges) opts.warn?.('Prompt graph sync did not settle after one write; left as is.');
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
