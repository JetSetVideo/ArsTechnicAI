import { useCallback, useEffect, useRef } from 'react';
import { usePipelineStore, nodePosition } from '@/stores/pipelineStore';
import type { PipelineStageId } from '@/types/pipeline';

/** Escape anywhere: drop the pending wire, the link wheel, every canvas selection and the marquee. */
export function useEscapeAll(onEscape: () => void): void {
  const latest = useRef(onEscape);
  latest.current = onEscape;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') latest.current(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

/** Selection bar "Move to stage": leave plates, open the stage, join it top-to-bottom. */
export function useMoveToStage(ids: string[], done: () => void) {
  return useCallback((stage: PipelineStageId) => {
    const store = usePipelineStore.getState();
    const ordered = [...ids].sort((a, b) => {
      const leftNode = store.nodes.find((node) => node.id === a);
      const rightNode = store.nodes.find((node) => node.id === b);
      if (!leftNode || !rightNode) return 0;
      const pa = nodePosition(leftNode);
      const pb = nodePosition(rightNode);
      return pa.y - pb.y || pa.x - pb.x;
    });
    store.removeFromGroup(ordered);
    store.openStage(stage);
    ordered.forEach((id) => usePipelineStore.getState().joinLane(id, stage));
    done();
  }, [ids, done]);
}
