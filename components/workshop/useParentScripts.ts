import { useCallback, useMemo } from 'react';
import { usePipelineStore } from '@/stores/pipelineStore';
import { STAGES } from '@/lib/pipeline/catalog';
import { expandText, missingTagIds, promptBrief, TAG_INPUT_PORT, tagCandidates, tagSourceText, type TagCandidate } from '@/lib/pipeline/promptTags';
import { countWords, summarizeScriptSnippet, type ParentScriptInfo } from '@/lib/pipeline/scriptComposition';
import { tagCardAt } from './prompt/promptEdit';

/**
 * Live metadata for every card wired into `nodeId`'s Prompt input as an @tag source (title, stage colour, expanded
 * words), the card's own words (its brief — R12 L3: never an AI-written output), their fully expanded text, and the
 * tags whose card no longer exists (red "missing card" chips).
 */
export function useParentScripts(nodeId: string): {
  parents: ParentScriptInfo[];
  rawText: string;
  expandedText: string;
  missingIds: string[];
} {
  const nodes = usePipelineStore((s) => s.nodes);
  const edges = usePipelineStore((s) => s.edges);

  return useMemo(() => {
    const nodeMap = new Map(nodes.map((n) => [n.id, n]));
    const self = nodeMap.get(nodeId);
    const rawText = self ? promptBrief(self) : '';

    const parents: ParentScriptInfo[] = [];
    const seen = new Set<string>();
    for (const edge of edges) {
      if (edge.to !== nodeId || edge.toPort !== TAG_INPUT_PORT) continue;
      const src = nodeMap.get(edge.from);
      if (!src || seen.has(src.id)) continue;
      seen.add(src.id);
      const expandedParent = expandText(tagSourceText(src), nodes, src.id).text;
      parents.push({
        nodeId: src.id,
        edgeId: edge.id,
        title: src.title || src.type,
        text: expandedParent,
        wordCount: countWords(expandedParent),
        preview: summarizeScriptSnippet(expandedParent, 120),
        color: STAGES[src.stage]?.color,
      });
    }

    const expandedText = expandText(rawText, nodes, nodeId).text;
    return { parents, rawText, expandedText, missingIds: missingTagIds(rawText, nodes) };
  }, [nodeId, nodes, edges]);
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
