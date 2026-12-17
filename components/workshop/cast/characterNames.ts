// R15 lane CAST (CH-6, D9) — every Character ADDED to the canvas (Add node, wire spawn, paste, blueprint insert) with
// no name gets a distinct generated one (lib/bible/names.ts), written in the SAME tick as the add (bibleSync pattern:
// the store's undo subscriber already opened the add's undo group, so this write merges into it → ONE undo step,
// labelled by the add). Never on load, never on undo/redo (only ids never seen before are named), never renames a
// card that already has a name. Store-free: pipelineStore installs it (see artifacts/r15-character-flow/cast/proposals.md).
import type { PipelineEdge, PipelineNode } from '@/types/pipeline';
import { BIBLE_NODE_TYPE, bibleOf, hasStoredBible, withBible } from '@/lib/bible';
import { isPlaceholderName, nextCharacterName, randomNameSeed } from '@/lib/bible/names';
import { withCharacterVersion } from '@/lib/pipeline/characterRefs';

interface GraphSlice {
  nodes: PipelineNode[]; edges: PipelineEdge[]; isLoadingProject?: boolean; currentProjectId?: string | null;
  /** Written ONLY by the load paths (project open, local cache, "Restore saved version") — never by an add. */
  paramTemplates?: unknown;
}

/**
 * R15 FIX BRK-02: is this write a LOAD (open project, cached draft, "Restore saved version" / loadSnapshot) rather
 * than an add? Every load path replaces `paramTemplates` together with the nodes (a new array, even when empty); no
 * add / paste / blueprint insert touches it. loadSnapshot sets no `isLoadingProject`, so that flag alone missed it.
 */
export function isLoadWrite(state: GraphSlice, prev: GraphSlice): boolean {
  return !!state.isLoadingProject || !!prev.isLoadingProject || state.currentProjectId !== prev.currentProjectId
    || (state.paramTemplates !== undefined && state.paramTemplates !== prev.paramTemplates);
}
interface GraphStore<S extends GraphSlice> {
  getState: () => S;
  setState: (partial: Partial<S>) => void;
  subscribe: (listener: (state: S, prev: S) => void) => () => void;
}

/** Names of every Character on the canvas (bible name; placeholders skipped). */
export function characterNamesOf(nodes: readonly PipelineNode[]): string[] {
  return nodes.filter((n) => n.type === BIBLE_NODE_TYPE).map((n) => bibleOf(n).name).filter((name) => !isPlaceholderName(name));
}

/**
 * Pure: `nodes` with every Character in `fresh` (ids) that has no name given a distinct generated one. SAME array back
 * when nothing changes. `seed(i)` = the seed of the i-th named card (tests pass constants).
 */
export function nameNewCharacters(nodes: PipelineNode[], fresh: ReadonlySet<string>, newId: () => string, seed: (i: number) => number = randomNameSeed): PipelineNode[] {
  const names = characterNamesOf(nodes);
  let changed = false;
  let i = 0;
  const next = nodes.map((n) => {
    if (n.type !== BIBLE_NODE_TYPE || !fresh.has(n.id)) return n;
    const bible = bibleOf(n);
    if (!isPlaceholderName(bible.name)) return n;
    const name = nextCharacterName(names, seed(i));
    i += 1;
    names.push(name);
    changed = true;
    // A card that already stores a bible gets the name in it; a fresh (legacy-shaped) card only gets `params.name`, so
    // nothing else is invented (no default age line) and later legacy edits (setParam name/age, blueprints) still apply.
    const named = hasStoredBible(n) ? withBible(n, { ...bible, name }) : { ...n, params: { ...n.params, name } };
    // A fresh card has no version yet (it gets one from its first edit / Run, as before R15): do not invent one.
    return n.variants.length ? withCharacterVersion(named, newId) : named;
  });
  return changed ? next : nodes;
}

/** Subscribe once; returns the unsubscribe. */
export function installCharacterNames<S extends GraphSlice>(store: GraphStore<S>, opts: { newId: () => string; seed?: (i: number) => number }): () => void {
  const seen = new Set<string>(store.getState().nodes.map((n) => n.id));
  let applying = false;
  return store.subscribe((state, prev) => {
    if (applying || state.nodes === prev.nodes) return;
    const fresh = new Set<string>();
    for (const n of state.nodes) {
      if (seen.has(n.id)) continue;
      seen.add(n.id);
      if (n.type === BIBLE_NODE_TYPE) fresh.add(n.id);
    }
    // Load / project switch: the ids are remembered (so undo never names them later) but nothing is written.
    if (fresh.size === 0 || isLoadWrite(state, prev)) return;
    const nodes = nameNewCharacters(state.nodes, fresh, opts.newId, opts.seed);
    if (nodes === state.nodes) return;
    applying = true;
    try {
      store.setState({ nodes } as Partial<S>);
    } finally {
      applying = false;
    }
  });
}
