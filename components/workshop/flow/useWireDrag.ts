import { useCallback, useMemo, useRef, useState } from 'react';
import { usePipelineStore } from '@/stores/pipelineStore';
import { useToastStore } from '@/stores/toastStore';
import { linkCandidates, type LinkCandidate } from '@/lib/pipeline/catalog';
import { addWithWire, emptyCanvasPress, keyboardWheelPoint, pendingWireEnd, type WireEnd } from '@/lib/pipeline/wireGesture';
import type { PipelineNode } from '@/types/pipeline';
import { inputPortPos, outputPortPos } from '../geometry';
import type { WireDrop } from '../PipelineNodeCard';

/** `scene` = where the wire was dropped (scene coords): the new card lands there. */
export type LinkWheelState = WireDrop & { choices: LinkCandidate[]; scene: { x: number; y: number } };
type PendingEdge = NonNullable<ReturnType<typeof usePipelineStore.getState>['pendingEdge']>;

/** The wire as drawn: fixed port end, free end, colour type. `held` = the link wheel holds it (no cursor hint). */
export interface DrawnWire {
  start: { x: number; y: number };
  end: { x: number; y: number };
  side: 'in' | 'out';
  portType: string;
  held: boolean;
}

/** Result of creating a card while a wire is pending (W3). */
export type PendingWireAdd =
  | { status: 'none' }
  | { status: 'linked'; id: string }
  | { status: 'unfit' };

interface Options {
  canvasRef: React.RefObject<HTMLDivElement>;
  toScene: (clientX: number, clientY: number) => { x: number; y: number };
  nodes: PipelineNode[];
  pendingEdge: PendingEdge | null;
}

/**
 * Wire gestures: the pending wire's free end (scene coords), the port hint shown on every card
 * while picking, the link wheel (wire dropped on empty canvas, or a press on empty canvas while
 * a click-to-connect wire is pending) and auto-linking a card created while a wire is pending.
 * Decisions are pure in lib/pipeline/wireGesture.ts.
 */
export function useWireDrag({ canvasRef, toScene, nodes, pendingEdge }: Options) {
  const [mouse, setMouse] = useState({ x: 0, y: 0 });
  const [linkWheel, setLinkWheel] = useState<LinkWheelState | null>(null);
  // Latest values for callbacks that must stay stable (toolbar Add node, canvas press handler).
  const mouseRef = useRef(mouse);
  mouseRef.current = mouse;
  const wheelRef = useRef(linkWheel);
  wheelRef.current = linkWheel;
  /** The last empty-canvas press was a wire gesture: the contextmenu that follows it is swallowed. */
  const pressHandledRef = useRef(false);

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

  /** Delete wire / Esc: drop the pending wire and the wheel holding it. */
  const dropWire = useCallback(() => {
    usePipelineStore.getState().cancelEdge();
    setLinkWheel(null);
  }, []);

  /**
   * W1: a press on EMPTY canvas. With a pending wire (left or right button) it opens the link wheel at the press
   * point; with the wheel open it dismisses it. Returns true when the press was a wire gesture (no marquee).
   */
  const pressEmptyCanvas = useCallback((event: { button: number; clientX: number; clientY: number }, panning: boolean) => {
    const end = pendingWireEnd(usePipelineStore.getState().pendingEdge);
    const action = emptyCanvasPress({ button: event.button, panning, wirePending: !!end, wheelOpen: !!wheelRef.current });
    pressHandledRef.current = action !== 'none';
    if (action === 'open-wheel' && end) {
      openLinkMenu({ clientX: event.clientX, clientY: event.clientY, nodeId: end.nodeId, portId: end.portId, portType: end.portType, side: end.side });
    } else if (action === 'close-wheel') {
      setLinkWheel(null);
    }
    return action !== 'none';
  }, [openLinkMenu]);

  /**
   * R12 fix A1: the keyboard’s “click empty space” — with a wire pending, open the link wheel a little way out from
   * the port it started on. False when no wire is pending (the key keeps its usual meaning).
   */
  const openWheelFromKeyboard = useCallback((): boolean => {
    const end = pendingWireEnd(usePipelineStore.getState().pendingEdge);
    const root = canvasRef.current;
    if (!end || !root) return false;
    const port = root.querySelector<HTMLElement>(
      `[data-node][data-node-id="${CSS.escape(end.nodeId)}"] [data-port][data-port-id="${CSS.escape(end.portId)}"][data-port-side="${end.side}"]`,
    )?.getBoundingClientRect();
    const bounds = root.getBoundingClientRect();
    const from = port ? { x: port.left + port.width / 2, y: port.top + port.height / 2 } : { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 };
    const at = keyboardWheelPoint(from, end.side, bounds);
    openLinkMenu({ clientX: at.x, clientY: at.y, nodeId: end.nodeId, portId: end.portId, portType: end.portType, side: end.side });
    return true;
  }, [canvasRef, openLinkMenu]);

  /** The browser menu never covers a wire gesture (right click, ctrl+click on a Mac). */
  const onContextMenu = useCallback((event: React.MouseEvent) => {
    const onEmptyCanvas = !(event.target as HTMLElement).closest('[data-node], [data-canvas-overlay]');
    if (onEmptyCanvas && (pressHandledRef.current || usePipelineStore.getState().pendingEdge || wheelRef.current)) {
      event.preventDefault();
    }
    pressHandledRef.current = false;
  }, []);

  /**
   * W3: create a card while a wire is pending (or held by the wheel): it lands at the wire's free end, linked to its
   * first compatible port, in one store write (one undo step). 'unfit' = the type has no port for the wire: the wire
   * is dropped and a toast says why; the caller adds the card unlinked.
   */
  const addOnPendingWire = useCallback((type: string): PendingWireAdd => {
    const store = usePipelineStore.getState();
    const wheel = wheelRef.current;
    const end: WireEnd | null = wheel
      ? { nodeId: wheel.nodeId, portId: wheel.portId, side: wheel.side, portType: wheel.portType }
      : pendingWireEnd(store.pendingEdge);
    if (!end) return { status: 'none' };
    const at = wheel ? wheel.scene : mouseRef.current;
    const source = store.nodes.find((node) => node.id === end.nodeId) ?? null;
    const plan = addWithWire(type, end, source?.stage ?? null);
    setLinkWheel(null);
    if (plan.kind === 'link') {
      const id = store.spawnLinkedNode({
        type, newPortId: plan.newPortId, sourceId: end.nodeId, sourcePortId: end.portId, sourceSide: end.side, at,
      });
      if (id) return { status: 'linked', id };
    }
    store.cancelEdge();
    const message = plan.kind === 'unfit' ? plan.message : 'This card could not take the wire, so it was added without a link.';
    useToastStore.getState().addToast({ type: 'warning', title: 'Added without a link', message, duration: 5000 });
    return { status: 'unfit' };
  }, []);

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

  // The wire stays drawn while the wheel holds it, its free end pinned at the wheel's drop point.
  const held = !pendingEdge && !!linkWheel;
  const fixedEnd: WireEnd | null = pendingWireEnd(pendingEdge)
    ?? (linkWheel ? { nodeId: linkWheel.nodeId, portId: linkWheel.portId, side: linkWheel.side, portType: linkWheel.portType } : null);
  const fixedNode = fixedEnd ? nodes.find((n) => n.id === fixedEnd.nodeId) ?? null : null;
  const start = fixedEnd && fixedNode
    ? (fixedEnd.side === 'in' ? inputPortPos(fixedNode, fixedEnd.portId) : outputPortPos(fixedNode, fixedEnd.portId))
    : null;
  const drawnWire: DrawnWire | null = fixedEnd && start
    ? {
        start,
        end: held && linkWheel ? linkWheel.scene : mouse,
        side: fixedEnd.side,
        portType: fixedEnd.portType,
        held,
      }
    : null;

  return {
    trackWire, linkWheel, closeLinkWheel, dropWire, openLinkMenu, openWheelFromKeyboard, pressEmptyCanvas, onContextMenu,
    addOnPendingWire, wireHint, drawnWire,
  };
}
