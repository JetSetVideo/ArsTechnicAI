import { useCallback } from 'react';
import { usePipelineStore } from '@/stores/pipelineStore';
import { cardFamilies } from '@/lib/pipeline/typeFamily';
import { promptBrief, TAG_INPUT_PORT, tagCandidates, tagSourceText, taggedIds, type TagCandidate } from '@/lib/pipeline/promptTags';
import { countWords, expandTagsTree, summarizeScriptSnippet, tagTreeText, type ParentScriptInfo, type TagSource } from '@/lib/pipeline/scriptComposition';
import { edgesInto, nodeIndex } from '@/lib/pipeline/planCache';
import type { PipelineEdge, PipelineNode } from '@/types/pipeline';
import { tagCardAt } from './prompt/promptEdit';

export interface ParentScripts {
  parents: ParentScriptInfo[];
  rawText: string;
  expandedText: string;
  missingIds: string[];
}

/** Same answers as `tagResolver(nodes)` (promptTags), built once per `nodes` identity instead of once per card. */
const RESOLVERS = new WeakMap<readonly PipelineNode[], (id: string) => TagSource | undefined>();
function resolverOf(nodes: readonly PipelineNode[]): (id: string) => TagSource | undefined {
  let r = RESOLVERS.get(nodes);
  if (!r) {
    const byId = nodeIndex(nodes);
    r = (id) => { const n = byId.get(id); return n ? { title: n.title || n.type, text: tagSourceText(n) } : undefined; };
    RESOLVERS.set(nodes, r);
  }
  return r;
}

const sameParent = (a: ParentScriptInfo, b: ParentScriptInfo) => a.nodeId === b.nodeId && a.edgeId === b.edgeId && a.title === b.title
  && a.text === b.text && a.wordCount === b.wordCount && a.preview === b.preview && a.color === b.color;
const sameStrings = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((v, i) => v === b[i]);
const sameResult = (a: ParentScripts, b: ParentScripts) => a.rawText === b.rawText && a.expandedText === b.expandedText
  && sameStrings(a.missingIds, b.missingIds) && a.parents.length === b.parents.length && a.parents.every((p, i) => sameParent(p, b.parents[i]));

/** Last answer per card + the graph it was computed from: equal answers keep their identity (no re-render). */
const LAST = new Map<string, { nodes: readonly PipelineNode[]; edges: readonly PipelineEdge[]; value: ParentScripts }>();

/**
 * Pure: the @tag parents, brief, expansion and missing tags of `nodeId`. R16 PERF-01: returns the SAME object while the
 * answer is unchanged, so a keystroke in one Prompt re-renders only the cards whose words really changed.
 */
export function parentScriptsOf(nodeId: string, nodes: readonly PipelineNode[], edges: readonly PipelineEdge[]): ParentScripts {
  const last = LAST.get(nodeId);
  if (last && last.nodes === nodes && last.edges === edges) return last.value;
  const byId = nodeIndex(nodes);
  const resolve = resolverOf(nodes);
  const self = byId.get(nodeId);
  const rawText = self ? promptBrief(self) : '';

  const parents: ParentScriptInfo[] = [];
  const seen = new Set<string>();
  for (const edge of edgesInto(edges).get(nodeId) ?? []) {
    if (edge.toPort !== TAG_INPUT_PORT) continue;
    const src = byId.get(edge.from);
    if (!src || seen.has(src.id)) continue;
    seen.add(src.id);
    const expandedParent = tagTreeText(expandTagsTree(tagSourceText(src), resolve, src.id));
    parents.push({
      nodeId: src.id,
      edgeId: edge.id,
      title: src.title || src.type,
      text: expandedParent,
      wordCount: countWords(expandedParent),
      preview: summarizeScriptSnippet(expandedParent, 120),
      color: cardFamilies(src).color,
    });
  }

  const expandedText = tagTreeText(expandTagsTree(rawText, resolve, nodeId));
  const missingIds = taggedIds(rawText).filter((id) => !byId.has(id));
  const next: ParentScripts = { parents, rawText, expandedText, missingIds };
  const value = last && sameResult(last.value, next) ? last.value : next;
  LAST.set(nodeId, { nodes, edges, value });
  if (LAST.size > byId.size * 2 + 64) for (const id of [...LAST.keys()]) if (!byId.has(id)) LAST.delete(id);
  return value;
}

/**
 * Live metadata for every card wired into `nodeId`'s Prompt input as an @tag source (title, stage colour, expanded
 * words), the card's own words (its brief — R12 L3: never an AI-written output), their fully expanded text, and the
 * tags whose card no longer exists (red "missing card" chips). Subscribes through `parentScriptsOf`, never to the
 * whole `nodes`/`edges` (R16 PERF-01: every card on the canvas calls this hook).
 */
export function useParentScripts(nodeId: string): ParentScripts {
  return usePipelineStore((s) => parentScriptsOf(nodeId, s.nodes, s.edges));
}

/** NB-05: the `@` picker of a Prompt editor — candidates for a query, and the pick (wire if needed + tag). */
export function useTagPicker(nodeId: string): {
  findTagCandidates: (query: string) => TagCandidate[];
  onPickTag: (parentId: string, nextText: string) => boolean;
} {
  const findTagCandidates = useCallback((query: string) => {
    const st = usePipelineStore.getState();
    return tagCandidates(nodeId, st.nodes, st.edges, query);
  }, [nodeId]);
  const onPickTag = useCallback((parentId: string, nextText: string) => tagCardAt(nodeId, parentId, nextText), [nodeId]);
  return { findTagCandidates, onPickTag };
}
