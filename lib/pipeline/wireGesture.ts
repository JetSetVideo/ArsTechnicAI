/**
 * R12 lane WIRE: pure decisions for the pending-wire gestures (click-to-connect, link wheel,
 * auto-connecting a card created while a wire is pending). The canvas hooks only wire them up.
 */
import { PIPELINE_NODE_DEFS, linkCandidates } from '@/lib/pipeline/catalog';
import type { PipelineStageId } from '@/types/pipeline';

export type WireSide = 'in' | 'out';

/** The store's `pendingEdge` shape (structural, so this module does not import the store). */
export interface PendingWireLike {
  from: string;
  fromPort: string;
  portType: string;
  origin: 'output' | 'input';
  to?: string;
  toPort?: string;
}

/** The fixed end of a wire: the port it started on. `side` is that port's side. */
export interface WireEnd {
  nodeId: string;
  portId: string;
  side: WireSide;
  portType: string;
}

/** Cursor hint shown while a wire is pending (W4). */
export const PENDING_WIRE_HINT = 'Click a port to connect · click empty space for options · Esc to cancel';

/** Label of the link wheel's centre button (W1/W2): it drops the wire. */
export const DELETE_WIRE_LABEL = 'Delete wire';

/** The port a pending wire started on, or null when the pending state is incomplete. */
export function pendingWireEnd(pending: PendingWireLike | null | undefined): WireEnd | null {
  if (!pending) return null;
  if (pending.origin === 'output') {
    return pending.from && pending.fromPort
      ? { nodeId: pending.from, portId: pending.fromPort, side: 'out', portType: pending.portType }
      : null;
  }
  return pending.to && pending.toPort
    ? { nodeId: pending.to, portId: pending.toPort, side: 'in', portType: pending.portType }
    : null;
}

export type EmptyCanvasPress = 'open-wheel' | 'close-wheel' | 'none';

/**
 * What a press on EMPTY canvas does to the wire state (W1):
 * - pan presses (middle button, Space+drag) never touch the wire;
 * - with a pending wire, a left or right press opens the link wheel at that point;
 * - with the wheel open (no pending wire), any press dismisses it;
 * - otherwise the press is the marquee's / nobody's business.
 */
export function emptyCanvasPress(input: { button: number; panning: boolean; wirePending: boolean; wheelOpen: boolean }): EmptyCanvasPress {
  if (input.panning || input.button === 1) return 'none';
  if (input.wirePending && (input.button === 0 || input.button === 2)) return 'open-wheel';
  if (input.wheelOpen) return 'close-wheel';
  return 'none';
}

export type AddWithWire =
  /** No wire pending: add the card as usual. */
  | { kind: 'plain' }
  /** Spawn the card linked: `newPortId` is the new card's port that takes the wire. */
  | { kind: 'link'; newPortId: string }
  /** A wire is pending but the card has no port for it: add it unlinked and say why. */
  | { kind: 'unfit'; message: string };

/**
 * W3: a card created (link wheel or Add node menu) while a wire is pending connects to its first compatible
 * port — the same candidate list the link wheel offers (`linkCandidates`), so both paths agree.
 */
export function addWithWire(type: string, wire: WireEnd | null, sourceStage: PipelineStageId | null): AddWithWire {
  if (!wire || !sourceStage) return { kind: 'plain' };
  const def = PIPELINE_NODE_DEFS[type];
  if (!def) return { kind: 'unfit', message: `Unknown card type "${type}".` };
  const seeking = wire.side === 'out' ? 'input' : 'output';
  const candidate = linkCandidates(wire.portType, seeking, sourceStage).find((item) => item.type === type);
  if (candidate) return { kind: 'link', newPortId: candidate.portId };
  return {
    kind: 'unfit',
    message: `${def.title} has no ${seeking} port for ${/^[aeiou]/i.test(wire.portType) ? 'an' : 'a'} ${wire.portType} wire, so it was added without a link.`,
  };
}

// ── Loops (R12 fix: cycles are refused at wire time) ────────────────────────

interface EdgeLike { from: string; to: string }

/**
 * True when a new wire `fromId → toId` would close a loop: `toId` already feeds `fromId`
 * (directly or through other cards), or both ends are the same card.
 */
export function wouldCloseLoop(edges: readonly EdgeLike[], fromId: string, toId: string): boolean {
  if (fromId === toId) return true;
  const next = new Map<string, string[]>();
  for (const edge of edges) {
    const list = next.get(edge.from) ?? [];
    list.push(edge.to);
    next.set(edge.from, list);
  }
  const seen = new Set<string>([toId]);
  const queue = [toId];
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (id === fromId) return true;
    for (const to of next.get(id) ?? []) {
      if (seen.has(to)) continue;
      seen.add(to);
      queue.push(to);
    }
  }
  return false;
}

/** Toast for a refused loop wire: `targetTitle` already feeds `sourceTitle`. */
export function loopRefusal(sourceTitle: string, targetTitle: string): { title: string; message: string } {
  return {
    title: 'This wire would make a loop',
    message: `${targetTitle} already feeds ${sourceTitle}, so ${sourceTitle} cannot feed ${targetTitle} too. Nothing was connected.`,
  };
}

// ── Cursor hint placement (W4, SF-1) ─────────────────────────────────────────

/** Pointer offset of the cursor hint, so it never sits under the cursor or the port being aimed at. */
export const HINT_OFFSET = { x: 16, y: 18 };
const HINT_MARGIN = 8;

/**
 * Where the pending-wire hint goes (canvas px): beside the pointer, flipped left when it would run under the
 * inspector / off the right edge, flipped above when it would run under the open Film dock / off the bottom,
 * and always clamped inside the usable canvas.
 */
export function hintPlacement(input: {
  pointer: { x: number; y: number };
  size: { w: number; h: number };
  usable: { right: number; bottom: number };
}): { left: number; top: number } {
  const { pointer, size, usable } = input;
  const fitsRight = pointer.x + HINT_OFFSET.x + size.w <= usable.right - HINT_MARGIN;
  const fitsBelow = pointer.y + HINT_OFFSET.y + size.h <= usable.bottom - HINT_MARGIN;
  const left = fitsRight ? pointer.x + HINT_OFFSET.x : pointer.x - HINT_OFFSET.x - size.w;
  const top = fitsBelow ? pointer.y + HINT_OFFSET.y : pointer.y - HINT_OFFSET.y - size.h;
  const clamp = (value: number, max: number) => Math.max(HINT_MARGIN, Math.min(value, Math.max(HINT_MARGIN, max)));
  return {
    left: clamp(left, usable.right - HINT_MARGIN - size.w),
    top: clamp(top, usable.bottom - HINT_MARGIN - size.h),
  };
}

// ── Keyboard wiring (A1) ─────────────────────────────────────────────────────

/** Roving focus across one card's ports: ↑/← previous, ↓/→ next, Home/End first/last. null = not a move key. */
export function portKeyStep(key: string, index: number, count: number): number | null {
  if (count <= 0) return null;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  if (key === 'ArrowDown' || key === 'ArrowRight') return (index + 1) % count;
  if (key === 'ArrowUp' || key === 'ArrowLeft') return (index - 1 + count) % count;
  return null;
}

/** What Enter / Space on a focused port does with the current pending wire. */
export function portKeyAction(pending: PendingWireLike | null | undefined, side: WireSide): 'start' | 'complete' {
  if (!pending) return 'start';
  return (side === 'in' && pending.origin === 'output') || (side === 'out' && pending.origin === 'input') ? 'complete' : 'start';
}

/** Keys that open the link wheel at the free end of a pending wire when the canvas itself has focus. */
export function opensWheelFromKeyboard(event: { key: string; shiftKey: boolean }): boolean {
  return event.key === 'Enter' || event.key === ' ' || event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey);
}

/**
 * Keyboard stand-in for the pointer when the link wheel opens without one: a point 160 px out from the port the
 * wire started on (to the right of an output, to the left of an input), kept inside the canvas.
 */
export function keyboardWheelPoint(
  port: { x: number; y: number },
  side: WireSide,
  bounds: { left: number; top: number; right: number; bottom: number },
): { x: number; y: number } {
  const reach = 160;
  const x = side === 'out' ? port.x + reach : port.x - reach;
  return {
    x: Math.max(bounds.left + 24, Math.min(bounds.right - 24, x)),
    y: Math.max(bounds.top + 24, Math.min(bounds.bottom - 24, port.y)),
  };
}

// ── Add-slot chooser order (PWR-10) ──────────────────────────────────────────

/**
 * Inputs a wire of this type usually means, most common first: a dropped picture is a reference (Pictures), not a
 * composition guide (Sketch) — the chooser lists these first and the rest keep their order.
 */
const USUAL_INPUT: Readonly<Record<string, readonly string[]>> = {
  image: ['pictures'],
  'image-set': ['pictures'],
  text: ['prompt'],
};

/** R16 GN-1: usual inputs of a wire type, most common first ([] when none is usual). */
export function usualInputIds(wireType: string): readonly string[] {
  return USUAL_INPUT[wireType] ?? [];
}

/**
 * R16 GN-1: wire types that land STRAIGHT on their usual input when the card has it free — a picture dropped
 * anywhere on Generate is a Pictures wire (Subject first); the user switches its role afterwards in one click. The
 * other compatible inputs (Sketch, Picture + notes) are never offered as an equal drop target beside it.
 */
const DIRECT_TO_USUAL: ReadonlySet<string> = new Set(['image', 'image-set']);

export function landsOnUsualInput(wireType: string): boolean {
  return DIRECT_TO_USUAL.has(wireType);
}

export function usualInputsFirst<P extends { id: string }>(ports: readonly P[], wireType: string): P[] {
  const usual = USUAL_INPUT[wireType] ?? [];
  const rank = (port: P) => {
    const at = usual.indexOf(port.id);
    return at < 0 ? usual.length : at;
  };
  return ports.map((port, index) => ({ port, index }))
    .sort((a, b) => rank(a.port) - rank(b.port) || a.index - b.index)
    .map((item) => item.port);
}
