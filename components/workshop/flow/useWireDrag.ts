import { useCallback, useMemo, useState } from 'react';
import { usePipelineStore } from '@/stores/pipelineStore';
import { linkCandidates, type LinkCandidate } from '@/lib/pipeline/catalog';
import type { PipelineNode } from '@/types/pipeline';
import { inputPortPos, outputPortPos } from '../geometry';
import type { WireDrop } from '../PipelineNodeCard';

/** `scene` = where the wire was dropped (scene coords): the new card lands there. */
export type LinkWheelState = WireDrop & { choices: LinkCandidate[]; scene: { x: number; y: number } };
type PendingEdge = NonNullable<ReturnType<typeof usePipelineStore.getState>['pendingEdge']>;

interface Options {
  canvasRef: React.RefObject<HTMLDivElement>;
  toScene: (clientX: number, clientY: number) => { x: number; y: number };
  nodes: PipelineNode[];
  pendingEdge: PendingEdge | null;
}

/**
 * Wire drag: the pending wire's free end (scene coords), the port hint shown on every card
 * while picking, and the link wheel opened when a wire is dropped on empty canvas.
 * Split out of WorkshopFlow, behaviour unchanged.
 */
export function useWireDrag({ canvasRef, toScene, nodes, pendingEdge }: Options) {
  const [mouse, setMouse] = useState({ x: 0, y: 0 });
  const [linkWheel, setLinkWheel] = useState<LinkWheelState | null>(null);

  const trackWire = useCallback((clientX: number, clientY: number) => {
    setMouse(toScene(clientX, clientY));
  }, [toScene]);

  const openLinkMenu = useCallback((drop: WireDrop) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const inside = !!rect
      && drop.clientX >= rect.left && drop.clientX <= rect.right
      && drop.clientY >= rect.top && drop.clientY <= rect.bottom;
    const store = usePipelineStore.getState();
    const source = store.nodes.find((node) => node.id === drop.nodeId);
    if (!inside || !source) {
      store.cancelEdge();
      return;
    }
    const choices = linkCandidates(
      drop.portType,
      drop.side === 'out' ? 'input' : 'output',
      source.stage,
    );
    store.cancelEdge();
    if (choices.length === 0) return;
    setLinkWheel({ ...drop, choices, scene: toScene(drop.clientX, drop.clientY) });
  }, [canvasRef, toScene]);

  const closeLinkWheel = useCallback(() => setLinkWheel(null), []);

  const wireHint = useMemo(() => {
    if (pendingEdge?.origin === 'output') {
      return { nodeId: pendingEdge.from, portId: pendingEdge.fromPort, side: 'out' as const, type: pendingEdge.portType, picking: true };
    }
    if (pendingEdge?.origin === 'input' && pendingEdge.to && pendingEdge.toPort) {
      return { nodeId: pendingEdge.to, portId: pendingEdge.toPort, side: 'in' as const, type: pendingEdge.portType, picking: true };
    }
    if (linkWheel) {
      return { nodeId: linkWheel.nodeId, portId: linkWheel.portId, side: linkWheel.side, type: linkWheel.portType, picking: false };
    }
    return null;
  }, [pendingEdge, linkWheel]);

  const pendingSource = pendingEdge
    ? nodes.find((n) => n.id === (pendingEdge.origin === 'input' ? pendingEdge.to : pendingEdge.from)) ?? null
    : null;
  const pendingStart = pendingSource && pendingEdge
    ? (pendingEdge.origin === 'input'
      ? inputPortPos(pendingSource, pendingEdge.toPort ?? '')
      : outputPortPos(pendingSource, pendingEdge.fromPort))
    : null;

  return { mouse, trackWire, linkWheel, setLinkWheel, closeLinkWheel, openLinkMenu, wireHint, pendingStart };
}
