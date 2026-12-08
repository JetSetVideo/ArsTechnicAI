import { useMemo } from 'react';
import { plateAround } from '@/lib/pipeline/clusterLayout';
import { STAGES } from '@/lib/pipeline/catalog';
import { workflowIcon } from '@/lib/pipeline/blueprintBridge';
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
    const grouped = new Map<string, PipelineNode[]>();
    for (const node of nodes) {
      if (!node.clusterId || node.x === undefined || node.y === undefined) continue;
      const members = grouped.get(node.clusterId) ?? [];
      members.push(node);
      grouped.set(node.clusterId, members);
    }
    return [...grouped.entries()].map(([id, members]) => {
      const counts = new Map<PipelineStageId, number>();
      for (const member of members) counts.set(member.stage, (counts.get(member.stage) ?? 0) + 1);
      const stage = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
      const plate = members.find((member) => member.clusterFrame)?.clusterFrame
        ?? plateAround(members.map((member) => ({ x: member.x ?? 0, y: member.y ?? 0 })));
      const ordered = [...members].sort((a, b) => (a.x ?? 0) - (b.x ?? 0) || (a.y ?? 0) - (b.y ?? 0));
      return {
        id,
        stage,
        title: members.find((member) => member.clusterTitle)?.clusterTitle || STAGES[stage].title,
        icon: members.find((member) => member.clusterIcon)?.clusterIcon
          || workflowIcon(undefined, members.find((member) => member.clusterTitle)?.clusterTitle),
        collapsed: members.some((member) => member.clusterCollapsed),
        memberIds: ordered.map((member) => member.id),
        ...plate,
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
