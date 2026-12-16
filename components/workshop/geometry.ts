import type { PipelineNode } from '@/types/pipeline';
import { portIndex } from '@/lib/pipeline/nodePorts';
import { inputRowIndex, liveWiredInputs, setAdaptiveEdgeSource } from '@/lib/pipeline/adaptivePorts';
import { nodePosition, nodeSize, NODE_W, NODE_H, usePipelineStore } from '@/stores/pipelineStore';

// R12 A1: cards with many optional inputs draw only wired ones + an add slot; sizes and wire ends read the live edges.
setAdaptiveEdgeSource(() => usePipelineStore.getState().edges);

export const PORT_TOP = 52;
export const PORT_SPACING = 22;

/** Port colors by data type — used for dots and edges. */
export const PORT_COLORS: Record<string, string> = {
  image: '#a855f7', 'image-set': '#f59e0b', video: '#ec4899', audio: '#14b8a6',
  text: '#38bdf8', script: '#818cf8', shotlist: '#0ea5e9', storyboard: '#60a5fa',
  character: '#22c55e', location: '#4ade80', palette: '#f59e0b', style: '#fbbf24',
  mask: '#94a3b8', subtitle: '#f97316', timeline: '#fb923c', format: '#84cc16',
  data: '#8a8aa2', any: '#cbd5e1', '3d': '#2dd4bf',
  // R13: Film input (pictures or videos) — between the picture violet and the video pink.
  media: '#c084fc',
};

export function inputPortPos(node: PipelineNode, portId: string): { x: number; y: number } | null {
  const wired = liveWiredInputs(node);
  const idx = wired ? inputRowIndex(node, portId, wired) : portIndex(node, portId, 'in');
  if (idx < 0) return null;
  const { x, y } = nodePosition(node);
  return { x, y: y + PORT_TOP + idx * PORT_SPACING };
}

export function outputPortPos(node: PipelineNode, portId: string): { x: number; y: number } | null {
  const idx = portIndex(node, portId, 'out');
  if (idx < 0) return null;
  const { x, y } = nodePosition(node);
  const { w } = nodeSize(node);
  return { x: x + w, y: y + PORT_TOP + idx * PORT_SPACING };
}

export function edgePath(x1: number, y1: number, x2: number, y2: number): string {
  const dx = Math.max(48, Math.abs(x2 - x1) * 0.45);
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

export { NODE_W, NODE_H };
