import { useMemo } from 'react';
import { groupTree } from '@/lib/pipeline/groupTree';
import { STAGES } from '@/lib/pipeline/catalog';
import { workflowIcon } from '@/lib/pipeline/blueprintBridge';
import { nodeSize } from '@/lib/pipeline/nodeSizing';
import type { PipelineEdge, PipelineNode, PipelineStageId } from '@/types/pipeline';
import { laneFrameHeight } from '../laneFrames';
import { wiringFor } from '../groupCycles';
import type { Plate } from './GroupPlates';
import type { LaneGroup, Wiring } from './LaneFrames';

/** Derived scene geometry: plates, lane heights, folded wiring and hidden ids (pure memo, no effects). */
export function useCanvasModel(
  nodes: PipelineNode[],
  edges: PipelineEdge[],
  laneGroups: LaneGroup[],
  dragOverStage: PipelineStageId | null,
  dragInsertIndex: number | null,
) {
  const clusters = useMemo<Plate[]>(() => {
    // Nested groups: parents first (drawn under their subgroups); plates inside a folded group hide.
    const byId = new Map(nodes.map((node) => [node.id, node]));
    return groupTree(nodes).filter((entry) => !entry.hiddenByParent).map((entry) => {
      const members = entry.memberIds.map((id) => byId.get(id)!).filter(Boolean);
      const counts = new Map<PipelineStageId, number>();
      for (const member of members) counts.set(member.stage, (counts.get(member.stage) ?? 0) + 1);
      const stage = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'visual';
      const ordered = [...members].sort((a, b) => (a.x ?? 0) - (b.x ?? 0) || (a.y ?? 0) - (b.y ?? 0));
      return {
        id: entry.id,
        stage,
        title: entry.info.title || STAGES[stage].title,
        icon: entry.info.icon || workflowIcon(undefined, entry.info.title),
        collapsed: !!entry.info.collapsed,
        memberIds: ordered.map((member) => member.id),
        depth: entry.depth,
        parentId: entry.parentId,
        layout: entry.info.layout ?? 'free',
        subgroupCount: entry.childIds.length,
        ...entry.frame,
      };
    });
  }, [nodes]);

  // Lane geometry: height driven by populated slots so groups grow/shrink live
  const laneHeights = useMemo(() => {
    const heights: Partial<Record<PipelineStageId, number>> = {};
    for (const g of laneGroups) {
      const inserting = !g.collapsed && dragOverStage === g.stage && dragInsertIndex != null;
      heights[g.stage] = laneFrameHeight(g.nodeIds.length + (inserting ? 1 : 0), !!g.collapsed);
    }
    return heights;
  }, [laneGroups, dragOverStage, dragInsertIndex]);

  const collapsedWiring = useMemo(() => {
    const map = new Map<PipelineStageId, Wiring>();
    for (const group of laneGroups) {
      if (!group.collapsed) continue;
      map.set(group.stage, wiringFor(group.nodeIds, nodes, edges));
    }
    return map;
  }, [laneGroups, nodes, edges]);

  const collapsedNodeIds = useMemo(() => {
    const hidden = new Set<string>();
    for (const g of laneGroups) if (g.collapsed) g.nodeIds.forEach((id) => hidden.add(id));
    return hidden;
  }, [laneGroups]);

  const foldedClusterIds = useMemo(() => {
    const hidden = new Set<string>();
    for (const cluster of clusters) if (cluster.collapsed) cluster.memberIds.forEach((id) => hidden.add(id));
    return hidden;
  }, [clusters]);

  return { clusters, laneHeights, collapsedWiring, collapsedNodeIds, foldedClusterIds };
}
