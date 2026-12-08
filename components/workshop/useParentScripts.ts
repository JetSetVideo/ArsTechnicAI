import { useMemo } from 'react';
import { usePipelineStore } from '@/stores/pipelineStore';
import {
  countWords,
  expandScriptReferences,
  summarizeScriptSnippet,
  type ParentScriptInfo,
} from '@/lib/pipeline/scriptComposition';
import type { PipelineNode } from '@/types/pipeline';

function activeTextOf(node: PipelineNode): string {
  const v = node.variants.find((item) => item.id === node.activeVariantId) ?? node.variants[0];
  return v?.text ?? '';
}

/**
 * Returns live metadata for every parent Write Script / Import Script node connected into `nodeId`,
 * plus the expanded full script text for metrics and preview.
 */
export function useParentScripts(nodeId: string): {
  parents: ParentScriptInfo[];
  rawText: string;
  expandedText: string;
} {
  const nodes = usePipelineStore((s) => s.nodes);
  const edges = usePipelineStore((s) => s.edges);

  return useMemo(() => {
    const nodeMap = new Map(nodes.map((n) => [n.id, n]));
    const self = nodeMap.get(nodeId);
    const rawText = self ? activeTextOf(self) : '';

    const resolve = (id: string) => {
      const target = nodeMap.get(id);
      if (!target) return undefined;
      return { title: target.title, text: activeTextOf(target) };
    };

    const parents: ParentScriptInfo[] = [];
    const seen = new Set<string>();
    for (const edge of edges) {
      if (edge.to !== nodeId) continue;
      const src = nodeMap.get(edge.from);
      if (!src || seen.has(src.id)) continue;
      const isScriptEdge =
        edge.toPort === 'scripts' ||
        (edge.toPort === 'logline' && (src.type === 'script-gen' || src.type === 'script-import'));
      if (!isScriptEdge) continue;
      seen.add(src.id);
      const expandedParent = expandScriptReferences(activeTextOf(src), resolve);
      parents.push({
        nodeId: src.id,
        edgeId: edge.id,
        title: src.title,
        text: expandedParent,
        wordCount: countWords(expandedParent),
        preview: summarizeScriptSnippet(expandedParent, 120),
      });
    }

    const expandedText = expandScriptReferences(rawText, resolve);
    return { parents, rawText, expandedText };
  }, [nodeId, nodes, edges]);
}
