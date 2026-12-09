import React from 'react';
import { nodePosition, usePipelineStore } from '@/stores/pipelineStore';
import type { PipelineNode, PipelineStageId } from '@/types/pipeline';
import { COLLAPSED_HEADER, collapsedClusterSize } from '../laneFrames';
import { cyclePointForStage } from '../groupCycles';
import { inputPortPos, outputPortPos, edgePath, PORT_COLORS } from '../geometry';
import { useDragPreview } from '../dragPreview';
import { foldedGroupOf } from '@/lib/pipeline/groupTree';
import type { Plate } from './GroupPlates';
import type { Wiring } from './LaneFrames';
import styles from '../WorkshopFlow.module.css';

interface Props {
  nodes: PipelineNode[];
  clusters: Plate[];
  collapsedNodeIds: Set<string>;
  collapsedWiring: Map<PipelineStageId, Wiring>;
  laneHeights: Partial<Record<PipelineStageId, number>>;
  pendingStart: { x: number; y: number } | null;
  mouse: { x: number; y: number };
}

/**
 * Wires between ports (+ the pending wire). Subscribes to the transient drag preview so
 * a dragged card's wires follow it without any pipeline-store write (dragPreview.ts).
 */
export function EdgeLayer({ nodes, clusters, collapsedNodeIds, collapsedWiring, laneHeights, pendingStart, mouse }: Props) {
  const edges = usePipelineStore((s) => s.edges);
  const pendingEdge = usePipelineStore((s) => s.pendingEdge);
  const preview = useDragPreview();
  const live = (node: PipelineNode): PipelineNode => {
    if (preview.id === node.id) {
      return {
        ...node,
        x: preview.x,
        y: preview.y,
        width: preview.w ?? node.width,
        height: preview.h ?? node.height,
      };
    }
    // W7 D7: group drag — every picked card's wires follow the shared offset.
    if (preview.group && preview.group.ids.includes(node.id)) {
      const at = nodePosition(node);
      return { ...node, x: at.x + preview.group.dx, y: at.y + preview.group.dy };
    }
    return node;
  };

  return (
    <svg className={styles.edgeSvg} width={1} height={1}>
      {edges.map((edge) => {
        const fromStored = nodes.find((n) => n.id === edge.from);
        const toStored = nodes.find((n) => n.id === edge.to);
        if (!fromStored || !toStored) return null;
        const from = live(fromStored);
        const to = live(toStored);
        const fromFolded = from.inLane !== false && collapsedNodeIds.has(from.id);
        const toFolded = to.inLane !== false && collapsedNodeIds.has(to.id);
        if (fromFolded && toFolded && from.stage === to.stage) return null;
        // Nested groups: the wire ends on the OUTERMOST folded plate the card is hidden in.
        const fromFold = foldedGroupOf(from);
        const toFold = foldedGroupOf(to);
        const fromCluster = fromFold ? clusters.find((c) => c.id === fromFold) : undefined;
        const toCluster = toFold ? clusters.find((c) => c.id === toFold) : undefined;
        if (fromCluster && toCluster && fromCluster.id === toCluster.id) return null;
        const foldedEnd = (node: PipelineNode, side: 'in' | 'out') => {
          const wiring = collapsedWiring.get(node.stage);
          const list = side === 'out' ? wiring?.outputs : wiring?.inputs;
          const index = list?.findIndex((cycle) => cycle.edgeIds.includes(edge.id) && cycle.role === 'external') ?? -1;
          if (!wiring || !list || index < 0) return null;
          return cyclePointForStage(node.stage, laneHeights[node.stage] ?? COLLAPSED_HEADER, side, index, list.length);
        };
        const clusterEnd = (cluster: Plate, side: 'in' | 'out') => {
          const closed = collapsedClusterSize(cluster.memberIds.length);
          return { x: side === 'out' ? cluster.x + closed.w : cluster.x, y: cluster.y + COLLAPSED_HEADER / 2 };
        };
        const p1 = fromCluster ? clusterEnd(fromCluster, 'out') : fromFolded ? foldedEnd(from, 'out') : outputPortPos(from, edge.fromPort);
        const p2 = toCluster ? clusterEnd(toCluster, 'in') : toFolded ? foldedEnd(to, 'in') : inputPortPos(to, edge.toPort);
        if (!p1 || !p2) return null;
        const d = edgePath(p1.x, p1.y, p2.x, p2.y);
        const color = PORT_COLORS[edge.type] ?? '#8a8aa2';
        return (
          <g key={edge.id}>
            <path className={styles.edgeGlow} d={d} stroke={color} />
            <path
              className={styles.edgeHit}
              d={d}
              onClick={(e) => { e.stopPropagation(); usePipelineStore.getState().removeEdge(edge.id); }}
            >
              <title>Click to remove link</title>
            </path>
            <path className={styles.edgePath} d={d} stroke={color} />
          </g>
        );
      })}
      {pendingStart && pendingEdge && (() => {
        const a = pendingEdge.origin === 'input' ? mouse : pendingStart;
        const b = pendingEdge.origin === 'input' ? pendingStart : mouse;
        const d = edgePath(a.x, a.y, b.x, b.y);
        const color = PORT_COLORS[pendingEdge.portType] ?? '#cbd5e1';
        return (
          <g>
            <path className={styles.edgeGlow} d={d} stroke={color} />
            <path className={styles.pendingPath} d={d} stroke={color} />
          </g>
        );
      })()}
    </svg>
  );
}
