// ─────────────────────────────────────────────────────────────────────────────
// R12 A1–A3 — adaptive input ports. PURE (plus one read-only edge source the workshop registers).
//
// A card with many optional inputs (Generate: 9) draws only the inputs that matter — required ones, variable
// ports and every WIRED port — plus ONE add slot ("+ input"). A wire dropped on the add slot (or on the card body)
// goes to the first compatible free port; when several fit, the card shows a small chooser. While a wire is
// pending, the compatible hidden ports are revealed BELOW the add slot, so wired rows never move under the pointer.
// Ports are read through nodePorts only (A3).
// ─────────────────────────────────────────────────────────────────────────────

import type { PipelineEdge, PipelinePort } from '@/types/pipeline';
import { PIPELINE_NODE_DEFS, portsCompatible } from '@/lib/pipeline/catalog';
import { nodeInputs, typePorts, type PortNode } from '@/lib/pipeline/nodePorts';

/** Pseudo port id of the add slot (never stored on a wire). */
export const ADD_SLOT_PORT_ID = '+input';
/** A card becomes adaptive from this many optional (non-variable) inputs. */
export const ADAPTIVE_MIN_OPTIONAL = 4;

/** Adaptive cards are identified by id too (the wired set is per card). */
export interface AdaptiveNode extends PortNode {
  id?: string;
}

/** The wire being drawn, as an input sees it: only output-started wires can land on an input. */
export interface PendingWireLook {
  side: 'in' | 'out';
  type: string;
}

export type InputRow =
  | { kind: 'port'; port: PipelinePort; revealed: boolean }
  | { kind: 'add'; free: PipelinePort[] };

/** Answers per card DEFINITION object: a def replaced by HMR (new ports) is asked again, never a stale answer. */
const ADAPTIVE_DEFS = new WeakMap<object, boolean>();

/** Variable ports (paramPorts) are always shown: they name a slot in the card's own text. */
function isParamPort(type: string, portId: string): boolean {
  const spec = PIPELINE_NODE_DEFS[type]?.paramPorts;
  return !!spec && portId.startsWith(spec.idPrefix);
}

function countOptional(type: string): number {
  return typePorts(type).inputs.filter((p) => p.optional && !isParamPort(type, p.id)).length;
}

/** Does this card type hide its unused optional inputs? */
export function isAdaptiveType(type: string): boolean {
  const def = PIPELINE_NODE_DEFS[type];
  if (!def) return false;
  const hit = ADAPTIVE_DEFS.get(def);
  if (hit !== undefined) return hit;
  const adaptive = countOptional(type) >= ADAPTIVE_MIN_OPTIONAL;
  ADAPTIVE_DEFS.set(def, adaptive);
  return adaptive;
}

function alwaysShown(type: string, port: PipelinePort): boolean {
  return !port.optional || isParamPort(type, port.id);
}

/**
 * Input rows of a card, top to bottom. Non-adaptive cards: every input. Adaptive cards: required + variable +
 * wired inputs (catalog order), then the add slot when a port is still free, then — only while a compatible wire
 * is pending — the hidden ports that would take it (`revealed`).
 */
export function inputRows(node: AdaptiveNode, wired: ReadonlySet<string>, pending?: PendingWireLook | null): InputRow[] {
  const inputs = nodeInputs(node);
  if (!isAdaptiveType(node.type)) return inputs.map((port) => ({ kind: 'port', port, revealed: false }));
  const shown = inputs.filter((p) => alwaysShown(node.type, p) || wired.has(p.id));
  const hidden = inputs.filter((p) => !shown.includes(p));
  const rows: InputRow[] = shown.map((port) => ({ kind: 'port', port, revealed: false }));
  const free = freeInputs(node, wired);
  if (free.length) rows.push({ kind: 'add', free });
  if (pending && pending.side === 'out') {
    for (const port of hidden) if (portsCompatible(pending.type, port.type)) rows.push({ kind: 'port', port, revealed: true });
  }
  return rows;
}

/** Inputs that can still take a wire: unwired ones, and multi ones. */
export function freeInputs(node: AdaptiveNode, wired: ReadonlySet<string>): PipelinePort[] {
  return nodeInputs(node).filter((p) => p.multi || !wired.has(p.id));
}

/** Row of an input port on the drawn card (−1 when it is not drawn). Hidden ports sit on the add slot's row. */
export function inputRowIndex(node: AdaptiveNode, portId: string, wired: ReadonlySet<string>): number {
  const rows = inputRows(node, wired);
  const at = rows.findIndex((r) => r.kind === 'port' && r.port.id === portId);
  if (at >= 0) return at;
  if (!nodeInputs(node).some((p) => p.id === portId)) return -1;
  return rows.findIndex((r) => r.kind === 'add');
}

export type WireRoute =
  | { kind: 'port'; port: PipelinePort }
  | { kind: 'choose'; ports: PipelinePort[] }
  | { kind: 'none' };

/**
 * Where a wire of `wireType` dropped on the card (add slot or body) should go: the only compatible free port,
 * a chooser when several fit (exact type first), or none.
 */
export function routeWire(node: AdaptiveNode, wireType: string, wired: ReadonlySet<string>): WireRoute {
  const fits = freeInputs(node, wired).filter((p) => portsCompatible(wireType, p.type));
  if (!fits.length) return { kind: 'none' };
  if (fits.length === 1) return { kind: 'port', port: fits[0] };
  const exact = fits.filter((p) => p.type === wireType);
  return { kind: 'choose', ports: [...exact, ...fits.filter((p) => !exact.includes(p))] };
}

// ── Wired sets ───────────────────────────────────────────────────────────────

const WIRED = new WeakMap<readonly PipelineEdge[], Map<string, Set<string>>>();
const NONE: ReadonlySet<string> = new Set();

/** Input port ids that have at least one wire, for one card (indexed once per edges array). */
export function wiredInputIds(nodeId: string, edges: readonly PipelineEdge[]): ReadonlySet<string> {
  let index = WIRED.get(edges);
  if (!index) {
    index = new Map();
    for (const e of edges) {
      const set = index.get(e.to) ?? new Set<string>();
      set.add(e.toPort);
      index.set(e.to, set);
    }
    WIRED.set(edges, index);
  }
  return index.get(nodeId) ?? NONE;
}

/**
 * Live edges for readers that only get a node (card size, port geometry). The workshop registers the store's
 * edges once; without a source (tests, server) cards draw every port, as before R12.
 */
let edgeSource: (() => readonly PipelineEdge[]) | null = null;

export function setAdaptiveEdgeSource(source: (() => readonly PipelineEdge[]) | null): void {
  edgeSource = source;
}

/** Wired inputs of a card from the registered source; null when adaptation is off (no source or no id). */
export function liveWiredInputs(node: AdaptiveNode): ReadonlySet<string> | null {
  if (!edgeSource || !node.id || !isAdaptiveType(node.type)) return null;
  return wiredInputIds(node.id, edgeSource());
}

/** Number of input rows the card draws at rest (add slot included). */
export function inputRowCount(node: AdaptiveNode): number {
  const wired = liveWiredInputs(node);
  return wired ? inputRows(node, wired).length : nodeInputs(node).length;
}

/**
 * Swap a wire with the previous (−1) / next (+1) wire into the same input port — the edges order is the send order
 * of a multi port. Same array back when there is nothing to swap with.
 */
export function moveInputWire(edges: PipelineEdge[], edgeId: string, dir: -1 | 1): PipelineEdge[] {
  const at = edges.findIndex((e) => e.id === edgeId);
  if (at < 0) return edges;
  const me = edges[at];
  const same = edges.map((e, i) => ({ e, i })).filter(({ e }) => e.to === me.to && e.toPort === me.toPort);
  const other = same[same.findIndex(({ i }) => i === at) + dir];
  if (!other) return edges;
  const next = [...edges];
  next[at] = other.e;
  next[other.i] = me;
  return next;
}
