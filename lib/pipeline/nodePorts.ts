// ─────────────────────────────────────────────────────────────────────────────
// W10 — resolved node ports (lane core).
//
// Port IDS are fixed per node type; port TYPES (and the count of Prompt variable inputs) can follow a node's
// params. Every port reader (card, wires, wire refusal, lanes, geometry, sizing, inspector tabs, link wheel,
// store) reads ports through `nodePorts(node)` — never `PIPELINE_NODE_DEFS[type].inputs/outputs` directly.
//
//   • `PipelinePort.typeFrom` — `{ param, map, fallback, labels? }`: Import `out` follows `params.kind`,
//     Generate `out` follows `params.mode`.
//   • `PipelineNodeDef.paramPorts` — `{ param, idPrefix, type }`: each name in `params[param]` (string[]) adds
//     an optional input port `idPrefix + name` (Prompt `{variables}` → `var:<name>` text ports).
//
// After a param that drives ports changes, the store's `retypeNode` re-checks every wire on the node with
// `reconcileNodeEdges` (below): edge types are refreshed, wires that no longer fit are dropped (one undo step).
// Pure module: imports catalog values only, never the store.
// ─────────────────────────────────────────────────────────────────────────────

import type { NodeVariant, PipelineEdge, PipelineNode, PipelineNodeDef, PipelinePort, PipelinePortType } from '@/types/pipeline';
import { defaultParams, PIPELINE_NODE_DEFS, portsCompatible } from '@/lib/pipeline/catalog';

/** The least a port reader needs: a type and (optionally) params. Blueprint nodes and real nodes both fit. */
export interface PortNode {
  type: string;
  params?: Record<string, unknown>;
}

export interface NodePortSet {
  inputs: PipelinePort[];
  outputs: PipelinePort[];
}

export type PortSide = 'in' | 'out';

const EMPTY: NodePortSet = { inputs: [], outputs: [] };

/** Cache keyed by the node object (store nodes are immutable: a param change makes a new object). */
const CACHE = new WeakMap<object, { params: unknown; set: NodePortSet }>();

function resolvePort(port: PipelinePort, params: Record<string, unknown>): PipelinePort {
  const from = port.typeFrom;
  if (!from) return port;
  const raw = params[from.param];
  const key = typeof raw === 'string' ? raw : '';
  const type: PipelinePortType = (key && from.map[key]) || from.fallback;
  const label = (key && from.labels?.[key]) || port.label;
  return type === port.type && label === port.label ? port : { ...port, type, label };
}

/** Valid names in a paramPorts list (strings, trimmed, unique, no empties). */
export function paramPortNames(def: PipelineNodeDef | undefined, params: Record<string, unknown> | undefined): string[] {
  const spec = def?.paramPorts;
  if (!spec) return [];
  const raw = params?.[spec.param];
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const name = item.trim();
    if (name) seen.add(name);
  }
  return [...seen];
}

/** Ports of a def for given params (pure, uncached). */
export function resolvePorts(def: PipelineNodeDef | undefined, params: Record<string, unknown> = {}): NodePortSet {
  if (!def) return EMPTY;
  const inputs = def.inputs.map((p) => resolvePort(p, params));
  const spec = def.paramPorts;
  if (spec) {
    const taken = new Set(inputs.map((p) => p.id));
    for (const name of paramPortNames(def, params)) {
      const id = `${spec.idPrefix}${name}`;
      if (taken.has(id)) continue;
      taken.add(id);
      // W10 fix (lane reuse): labelled `{name}` so a refusal reads "It accepts context, {character}" (a slot in the
      // text, not a type). Text ports also take a Character wire (portsCompatible: character → text).
      inputs.push({ id, label: `{${name}}`, type: spec.type, optional: true });
    }
  }
  const outputs = def.outputs.map((p) => resolvePort(p, params));
  return { inputs, outputs };
}

/** Resolved input + output ports of a node (cached per node object). */
export function nodePorts(node: PortNode | null | undefined): NodePortSet {
  if (!node) return EMPTY;
  const def = PIPELINE_NODE_DEFS[node.type];
  if (!def) return EMPTY;
  const params = node.params ?? {};
  const hit = CACHE.get(node);
  if (hit && hit.params === node.params) return hit.set;
  const set = resolvePorts(def, params);
  CACHE.set(node, { params: node.params, set });
  return set;
}

export function nodeInputs(node: PortNode | null | undefined): PipelinePort[] {
  return nodePorts(node).inputs;
}

export function nodeOutputs(node: PortNode | null | undefined): PipelinePort[] {
  return nodePorts(node).outputs;
}

/** One resolved port by id ('in' = input, 'out' = output). */
export function findPort(node: PortNode | null | undefined, portId: string, side: PortSide): PipelinePort | undefined {
  const set = nodePorts(node);
  return (side === 'in' ? set.inputs : set.outputs).find((p) => p.id === portId);
}

/** Index of a port in its side's list (−1 when missing) — geometry rows. */
export function portIndex(node: PortNode | null | undefined, portId: string, side: PortSide): number {
  const set = nodePorts(node);
  return (side === 'in' ? set.inputs : set.outputs).findIndex((p) => p.id === portId);
}

/** Ports of a node TYPE before it exists (Add node, link wheel, starters): resolved with the def defaults. */
export function typePorts(type: string): NodePortSet {
  const def = PIPELINE_NODE_DEFS[type];
  if (!def) return EMPTY;
  return resolvePorts(def, defaultParams(def));
}

/**
 * Params a NEW node of `type` needs so its port `portId` fits a wire of `wireType` (link wheel spawn):
 * `{}` when the default ports already fit, `{ [param]: value }` for the first typeFrom value that fits, null if none.
 * `side` is the NEW node's side ('in' = it receives the wire).
 */
export function paramsToFit(type: string, portId: string, side: PortSide, wireType: string): Record<string, unknown> | null {
  const def = PIPELINE_NODE_DEFS[type];
  if (!def) return null;
  const fits = (t: string) => (side === 'in' ? portsCompatible(wireType, t) : portsCompatible(t, wireType));
  const resolved = (side === 'in' ? typePorts(type).inputs : typePorts(type).outputs).find((p) => p.id === portId);
  if (resolved && fits(resolved.type)) return {};
  const raw = (side === 'in' ? def.inputs : def.outputs).find((p) => p.id === portId);
  const from = raw?.typeFrom;
  if (!from) return null;
  const hit = Object.entries(from.map).find(([, t]) => fits(t));
  return hit ? { [from.param]: hit[0] } : null;
}

/** Params whose value changes the node's ports (typeFrom params + the paramPorts list). */
export function portDrivingParams(type: string): string[] {
  const def = PIPELINE_NODE_DEFS[type];
  if (!def) return [];
  const out = new Set<string>();
  for (const p of [...def.inputs, ...def.outputs]) if (p.typeFrom) out.add(p.typeFrom.param);
  if (def.paramPorts) out.add(def.paramPorts.param);
  return [...out];
}

/** Does this wire still fit its two ends? Returns the resolved source type when it does. */
export function edgeFit(
  edge: PipelineEdge,
  byId: ReadonlyMap<string, PortNode>,
): { ok: true; type: PipelinePortType } | { ok: false; reason: 'missing-node' | 'missing-port' | 'type' } {
  const from = byId.get(edge.from);
  const to = byId.get(edge.to);
  if (!from || !to) return { ok: false, reason: 'missing-node' };
  const out = findPort(from, edge.fromPort, 'out');
  const input = findPort(to, edge.toPort, 'in');
  if (!out || !input) return { ok: false, reason: 'missing-port' };
  if (!portsCompatible(out.type, input.type)) return { ok: false, reason: 'type' };
  return { ok: true, type: out.type };
}

export interface ReconcileResult {
  /** Same array back when nothing changed. */
  edges: PipelineEdge[];
  /** Wires removed because a port vanished or its type no longer fits. */
  dropped: PipelineEdge[];
  /** Wires kept with a refreshed `type`. */
  retyped: number;
}

/**
 * Re-check every wire touching `nodeId` (pure): refresh `edge.type` to the source port's resolved type and drop
 * wires whose ports vanished or no longer fit. Other wires are untouched.
 */
export function reconcileNodeEdges(
  nodes: readonly PipelineNode[],
  edges: readonly PipelineEdge[],
  nodeId: string,
): ReconcileResult {
  const byId = new Map<string, PortNode>(nodes.map((n) => [n.id, n]));
  const dropped: PipelineEdge[] = [];
  let retyped = 0;
  let changed = false;
  const next: PipelineEdge[] = [];
  for (const edge of edges) {
    if (edge.from !== nodeId && edge.to !== nodeId) {
      next.push(edge);
      continue;
    }
    const fit = edgeFit(edge, byId);
    if (!fit.ok) {
      dropped.push(edge);
      changed = true;
      continue;
    }
    if (fit.type !== edge.type) {
      next.push({ ...edge, type: fit.type });
      retyped += 1;
      changed = true;
    } else next.push(edge);
  }
  return { edges: changed ? next : (edges as PipelineEdge[]), dropped, retyped };
}

/**
 * The picture a version sends out of output port `fromPort`. Nodes with several picture outputs keep the extra
 * ones in `variant.meta.ports[<portId>]` (Sketch: `variant.image` = strokes for `sketch`,
 * `meta.ports.composite` = strokes over the underlay). Falls back to `variant.image`.
 */
export function portPicture(variant: NodeVariant | undefined, fromPort: string): string | undefined {
  const ports = variant?.meta?.ports;
  if (ports && typeof ports === 'object' && !Array.isArray(ports)) {
    const src = (ports as Record<string, unknown>)[fromPort];
    if (typeof src === 'string' && src) return src;
  }
  return variant?.image;
}

/** "1 link removed" / "3 links removed" — the retype toast text. */
export function droppedLinksMessage(count: number): string {
  return `${count} link${count === 1 ? '' : 's'} removed`;
}
