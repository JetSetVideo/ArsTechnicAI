import { inGroup } from '@/lib/pipeline/groupTree';
import { useCallback, useRef, useState } from 'react';
import { usePipelineStore } from '@/stores/pipelineStore';
import { panByScroll } from '@/lib/canvas/gestures';
import type { PipelineViewport } from '@/types/pipeline';

type Marquee = { x0: number; y0: number; x1: number; y1: number; clientX: number; clientY: number; additive: boolean; base: string[] };
type Rect = { x: number; y: number; w: number; h: number };

interface Options {
  canvasRef: React.RefObject<HTMLDivElement>;
  spaceRef: React.MutableRefObject<boolean>;
  toScene: (clientX: number, clientY: number) => { x: number; y: number };
  setViewport: (viewport: PipelineViewport) => void;
  pickedRef: React.MutableRefObject<string[]>;
  setPicked: (ids: string[]) => void;
  /**
   * Every press on empty canvas goes to the wire gestures first (lib/pipeline/wireGesture.ts emptyCanvasPress):
   * true = it opened or closed the link wheel, so no marquee starts.
   */
  onEmptyPress: (event: { button: number; clientX: number; clientY: number }, panning: boolean) => boolean;
  /** a marquee starts: drop the plate/lane selection (and the picks unless additive) */
  onMarqueeStart: (additive: boolean) => void;
  /** pointermove while a wire is pending */
  onWireMove: (clientX: number, clientY: number) => void;
  wirePending: boolean;
}

function rectOf(drag: Marquee): Rect {
  return {
    x: Math.min(drag.x0, drag.x1),
    y: Math.min(drag.y0, drag.y1),
    w: Math.abs(drag.x1 - drag.x0),
    h: Math.abs(drag.y1 - drag.y0),
  };
}

/**
 * Empty-canvas pointer gestures: middle-button / Space-drag pan, and the marquee
 * (rubber-band) selection with a live preview. A press while a wire is pending belongs to the
 * wire (R12 W1: it opens the link wheel), never to the marquee.
 */
export function useMarquee({ canvasRef, spaceRef, toScene, setViewport, pickedRef, setPicked, onEmptyPress, onMarqueeStart, onWireMove, wirePending }: Options) {
  const marqueeRef = useRef<Marquee | null>(null);
  const [isPanning, setIsPanning] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [marquee, setMarquee] = useState<Rect | null>(null);

  /**
   * Nodes touched by a scene-space rectangle, read from what is actually drawn
   * (card boxes on screen), so the selection is exactly what the user sees:
   * a card counts when any part of it is inside. A folded lane or group counts
   * as one block — touching it takes all of its cards.
   */
  const nodesInSceneRect = useCallback((rect: Rect): string[] => {
    const root = canvasRef.current;
    if (!root) return [];
    const bounds = root.getBoundingClientRect();
    const { viewport: vp, nodes: all } = usePipelineStore.getState();
    const left = bounds.left + vp.x + rect.x * vp.zoom;
    const top = bounds.top + vp.y + rect.y * vp.zoom;
    const right = left + rect.w * vp.zoom;
    const bottom = top + rect.h * vp.zoom;
    const touches = (box: DOMRect) => left < box.right && right > box.left && top < box.bottom && bottom > box.top;
    const ids = new Set<string>();
    root.querySelectorAll<HTMLElement>('[data-folded-group]').forEach((el) => {
      if (!touches(el.getBoundingClientRect())) return;
      const stage = el.dataset.laneStage;
      const clusterId = el.dataset.clusterId;
      for (const node of all) {
        if (stage ? node.stage === stage && node.inLane !== false && !node.clusterId : !!clusterId && inGroup(node, clusterId)) ids.add(node.id);
      }
    });
    root.querySelectorAll<HTMLElement>('[data-node][data-node-id]:not([data-folded-card])').forEach((el) => {
      if (touches(el.getBoundingClientRect())) ids.add(el.dataset.nodeId!);
    });
    return [...ids];
  }, [canvasRef]);

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest('[data-node], [data-wheel], [data-canvas-overlay]')) return;
    const capture = () => {
      try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    };
    const panning = e.button === 1 || (e.button === 0 && spaceRef.current);
    if (onEmptyPress(e, panning)) return;
    if (panning) {
      setIsPanning(true);
      capture();
      return;
    }
    if (e.button !== 0 || wirePending) return;
    const additive = e.shiftKey || e.metaKey;
    const scene = toScene(e.clientX, e.clientY);
    marqueeRef.current = {
      x0: scene.x, y0: scene.y, x1: scene.x, y1: scene.y,
      clientX: e.clientX, clientY: e.clientY, additive,
      base: additive ? pickedRef.current : [],
    };
    setSelecting(true);
    onMarqueeStart(additive);
    capture();
  }, [spaceRef, wirePending, toScene, pickedRef, onEmptyPress, onMarqueeStart]);

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    if (isPanning) {
      // Read the store, not the render closure: wheel/pinch frames may have
      // written the viewport since this render.
      setViewport(panByScroll(usePipelineStore.getState().viewport, -e.movementX, -e.movementY));
    }
    const drag = marqueeRef.current;
    if (drag) {
      const scene = toScene(e.clientX, e.clientY);
      drag.x1 = scene.x;
      drag.y1 = scene.y;
      drag.clientX = e.clientX;
      drag.clientY = e.clientY;
      const rect = rectOf(drag);
      setMarquee(rect);
      // Live preview: light up exactly what the release will select.
      const hits = nodesInSceneRect(rect);
      setPicked(drag.additive ? Array.from(new Set([...drag.base, ...hits])) : hits);
    }
    if (wirePending) onWireMove(e.clientX, e.clientY);
  }, [isPanning, setViewport, wirePending, toScene, nodesInSceneRect, setPicked, onWireMove]);

  const onPointerUp = useCallback(() => {
    setIsPanning(false);
    const drag = marqueeRef.current;
    marqueeRef.current = null;
    setSelecting(false);
    setMarquee(null);
    if (!drag) return;
    const rect = rectOf(drag);
    const zoom = usePipelineStore.getState().viewport.zoom;
    if (rect.w * zoom < 4 && rect.h * zoom < 4) {
      // A click on empty canvas: clear the selection (unless adding).
      setPicked(drag.additive ? drag.base : []);
      return;
    }
    const hits = nodesInSceneRect(rect);
    setPicked(drag.additive ? Array.from(new Set([...drag.base, ...hits])) : hits);
  }, [nodesInSceneRect, setPicked]);

  /** Palm rejection / system gesture / pinch / Escape: drop the drag without selecting. */
  const cancel = useCallback(() => {
    setIsPanning(false);
    marqueeRef.current = null;
    setSelecting(false);
    setMarquee(null);
  }, []);

  return { isPanning, selecting, marquee, onPointerDown, onPointerMove, onPointerUp, cancel };
}
