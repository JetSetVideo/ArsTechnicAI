import type { PipelineNode } from '@/types/pipeline';
import { portIndex } from '@/lib/pipeline/nodePorts';
import { familyColor, FAMILY_OF_TYPE } from '@/lib/pipeline/typeFamily';
import { inputRowIndex, liveWiredInputs, setAdaptiveEdgeSource } from '@/lib/pipeline/adaptivePorts';
import { nodePosition, nodeSize, NODE_W, NODE_H, usePipelineStore } from '@/stores/pipelineStore';
import { foldedSocketOffset } from '@/lib/pipeline/nodeSizing';

// R12 A1: cards with many optional inputs draw only wired ones + an add slot; sizes and wire ends read the live edges.
setAdaptiveEdgeSource(() => usePipelineStore.getState().edges);

export const PORT_TOP = 52;
export const PORT_SPACING = 22;

/**
 * Port colors by data type — used for dots and edges. R16 GN-5: one colour per data FAMILY (lib/pipeline/typeFamily.ts),
 * so image / image-set / palette / style … all read the picture amber; ports also carry a family SHAPE in CSS.
 */
export const PORT_COLORS: Record<string, string> = Object.fromEntries(
  Object.entries(FAMILY_OF_TYPE).map(([type, family]) => [type, familyColor(family)]),
);

/** R17 GX-4: a folded card's one socket per side (scene px); every wire on that side ends there. */
export function foldedSocketPos(node: PipelineNode, side: 'in' | 'out'): { x: number; y: number } {
  const { x, y } = nodePosition(node);
  const off = foldedSocketOffset(node, side);
  return { x: x + off.x, y: y + off.y };
}

export function inputPortPos(node: PipelineNode, portId: string): { x: number; y: number } | null {
  const wired = liveWiredInputs(node);
  const idx = wired ? inputRowIndex(node, portId, wired) : portIndex(node, portId, 'in');
  if (idx < 0) return null;
  if (node.cardFolded) return foldedSocketPos(node, 'in');
  const { x, y } = nodePosition(node);
  return { x, y: y + PORT_TOP + idx * PORT_SPACING };
}

export function outputPortPos(node: PipelineNode, portId: string): { x: number; y: number } | null {
  const idx = portIndex(node, portId, 'out');
  if (idx < 0) return null;
  if (node.cardFolded) return foldedSocketPos(node, 'out');
  const { x, y } = nodePosition(node);
  const { w } = nodeSize(node);
  return { x: x + w, y: y + PORT_TOP + idx * PORT_SPACING };
}

export function edgePath(x1: number, y1: number, x2: number, y2: number): string {
  const dx = Math.max(48, Math.abs(x2 - x1) * 0.45);
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

export { NODE_W, NODE_H };
