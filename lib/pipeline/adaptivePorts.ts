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
import { PIPELINE_NODE_DEFS, linkCandidates, portsCompatible } from '@/lib/pipeline/catalog';
import { nodeInputs, typePorts, type PortNode } from '@/lib/pipeline/nodePorts';
import { landsOnUsualInput, usualInputIds } from '@/lib/pipeline/wireGesture';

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
  /** `hidden` = inputs folded into the slot; `label` = what the slot says ('+N' on collapsePorts cards, else '+ input'). */
  | { kind: 'add'; free: PipelinePort[]; hidden: PipelinePort[]; label: string };

/** R15 PT-1: options of `inputRows`. `unrolled` (card hovered / focused) is honoured by collapsePorts types only. */
export interface InputRowOptions {
  unrolled?: boolean;
}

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

/** R15 PT-1: does this type fold its unwired optional inputs into a '+N' slot that unrolls on hover / focus? */
export function collapsesPorts(type: string): boolean {
  return PIPELINE_NODE_DEFS[type]?.collapsePorts === true;
}

/** Does this card type hide its unused optional inputs? (many optional inputs, or `collapsePorts` on the def) */
export function isAdaptiveType(type: string): boolean {
  const def = PIPELINE_NODE_DEFS[type];
  if (!def) return false;
  const hit = ADAPTIVE_DEFS.get(def);
  if (hit !== undefined) return hit;
  const adaptive = def.collapsePorts === true || countOptional(type) >= ADAPTIVE_MIN_OPTIONAL;
  ADAPTIVE_DEFS.set(def, adaptive);
  return adaptive;
}

function alwaysShown(type: string, port: PipelinePort): boolean {
  return !port.optional || isParamPort(type, port.id);
}

/** Inputs an adaptive card folds away (not required, not a variable, not wired), catalog order. [] when not adaptive. */
export function hiddenInputs(node: AdaptiveNode, wired: ReadonlySet<string>): PipelinePort[] {
  if (!isAdaptiveType(node.type)) return [];
  return nodeInputs(node).filter((p) => !alwaysShown(node.type, p) && !wired.has(p.id));
}

/**
 * Input rows of a card, top to bottom. Non-adaptive cards: every input. Adaptive cards: required + variable +
 * wired inputs (catalog order), then the add slot, then — while a compatible wire is pending — the hidden ports
 * that would take it (`revealed`). R15 PT-1: collapsePorts cards label the slot '+N', drop it when nothing is
 * hidden, and with `unrolled` reveal EVERY hidden port below it. Revealed rows always come after the at-rest rows,
 * so wired rows (and their wire ends) keep their index; geometry and card height read the at-rest rows only.
 */
export function inputRows(
  node: AdaptiveNode,
  wired: ReadonlySet<string>,
  pending?: PendingWireLook | null,
  opts?: InputRowOptions,
): InputRow[] {
  const inputs = nodeInputs(node);
  if (!isAdaptiveType(node.type)) return inputs.map((port) => ({ kind: 'port', port, revealed: false }));
  const collapse = collapsesPorts(node.type);
  const hidden = hiddenInputs(node, wired);
  const rows: InputRow[] = inputs
    .filter((p) => !hidden.includes(p))
    .map((port) => ({ kind: 'port', port, revealed: false }));
  const free = freeInputs(node, wired);
  if (collapse ? hidden.length > 0 : free.length > 0) {
    rows.push({ kind: 'add', free, hidden, label: collapse ? `+${hidden.length}` : '+ input' });
  }
  const unrolled = collapse && !!opts?.unrolled;
  // R16 GN-1 (STR-05): a picture wire reveals ONLY its usual input when the card has it free (or shows it already) —
  // never three identical picture sockets 22 px apart, so a drop cannot land on Sketch by a few pixels.
  const usual = pending && pending.side === 'out' ? usualFreeInput(node, pending.type, wired) : null;
  const wanted = (port: PipelinePort) =>
    unrolled || (!!pending && pending.side === 'out' && portsCompatible(pending.type, port.type)
      && (!usual || port.id === usual.id));
  for (const port of hidden) if (wanted(port)) rows.push({ kind: 'port', port, revealed: true });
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

/**
 * R16 GN-1: the usual input a wire of `wireType` lands on directly (picture wires → Pictures), when it is free and
 * compatible on this card; null for other wire types or when the usual input is taken (then `routeWire` decides).
 */
export function usualFreeInput(node: AdaptiveNode, wireType: string, wired: ReadonlySet<string>): PipelinePort | null {
  if (!landsOnUsualInput(wireType)) return null;
  const free = freeInputs(node, wired);
  for (const id of usualInputIds(wireType)) {
    const port = free.find((p) => p.id === id && portsCompatible(wireType, p.type));
    if (port) return port;
  }
  return null;
}

/** R16 GN-1: where a wire dropped on the card body / add slot goes — the usual free input first, else `routeWire`. */
export function dropRoute(node: AdaptiveNode, wireType: string, wired: ReadonlySet<string>): WireRoute {
  const usual = usualFreeInput(node, wireType, wired);
  return usual ? { kind: 'port', port: usual } : routeWire(node, wireType, wired);
}

/**
 * R16 A11Y-07: the input row that should hold the card's roving Tab stop while another card's output wire is pending —
 * the usual free input (Pictures for a picture), else the first free compatible row, else the add slot; −1 = none.
 */
export function pendingTabRow(
  node: AdaptiveNode,
  rows: readonly InputRow[],
  wired: ReadonlySet<string>,
  pending: PendingWireLook | null | undefined,
): number {
  if (!pending || pending.side !== 'out') return -1;
  const usual = usualFreeInput(node, pending.type, wired);
  if (usual) {
    const at = rows.findIndex((r) => r.kind === 'port' && r.port.id === usual.id);
    if (at >= 0) return at;
  }
  const free = new Set(freeInputs(node, wired).map((p) => p.id));
  const fit = rows.findIndex((r) => r.kind === 'port' && free.has(r.port.id) && portsCompatible(pending.type, r.port.type));
  if (fit >= 0) return fit;
  return rows.findIndex((r) => r.kind === 'add');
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

// ── R15.2 CH-8: one input connector — "Connected" vs "Can add" ────────────────────────────────────────────────

/** A card the connector can add for an input (`portId` = the new card's output that takes the wire). */
export interface ConnectorMaker {
  type: string;
  title: string;
  portId: string;
}

export interface ConnectorModel {
  /** Wired inputs, catalog order, each with the cards wired into it (wire order). */
  wired: { port: PipelinePort; sources: { nodeId: string; title: string }[] }[];
  /** Inputs with no wire yet, each with the cards that could feed it (default first). */
  addable: { port: PipelinePort; makers: ConnectorMaker[] }[];
}

/** Cards offered first by the connector (the usual maker of each input type), then nothing else unless none fits. */
const PREFERRED_MAKERS = ['import', 'prompt', 'character-profile', 'style-dna'];
const PREFERRED_BY_TYPE: Readonly<Record<string, readonly string[]>> = {
  script: ['prompt', 'import'],
  text: ['prompt', 'import'],
  character: ['character-profile'],
  style: ['style-dna'],
};
const MAX_MAKERS = 2;

/**
 * The connector popover of an input add slot: which inputs are connected (and to what) and which can be added (and
 * with which card). Pure; `titleOf` names a source card (cardName in the workshop).
 */
export function connectorModel<N extends { id: string; type: string; title?: string }>(
  node: AdaptiveNode & { id: string; stage?: string },
  nodes: readonly N[],
  edges: readonly PipelineEdge[],
  titleOf: (n: N) => string = (n) => n.title || n.type,
): ConnectorModel {
  const inputs = nodeInputs(node);
  const into = edges.filter((e) => e.to === node.id);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const wired: ConnectorModel['wired'] = [];
  const addable: ConnectorModel['addable'] = [];
  const stage = (node.stage ?? PIPELINE_NODE_DEFS[node.type]?.stage ?? 'concept') as Parameters<typeof linkCandidates>[2];
  for (const port of inputs) {
    const sources = into.filter((e) => e.toPort === port.id).map((e) => {
      const src = byId.get(e.from);
      return { nodeId: e.from, title: src ? titleOf(src) : 'a deleted card' };
    });
    if (sources.length) wired.push({ port, sources });
    // A wired input is listed once, under Connected (a multi input takes more wires by drag, or from its source card).
    if (sources.length) continue;
    const all = linkCandidates(port.type, 'output', stage).filter((c) => c.type !== node.type);
    const preferred = (PREFERRED_BY_TYPE[port.type] ?? PREFERRED_MAKERS).map((t) => all.find((c) => c.type === t)).filter((c): c is NonNullable<typeof c> => !!c);
    const makers = (preferred.length ? preferred : all.slice(0, 1)).slice(0, MAX_MAKERS)
      .map((c) => ({ type: c.type, title: c.title, portId: c.portId }));
    addable.push({ port, makers });
  }
  return { wired, addable };
}

/**
 * E7: what the add slot SAYS at rest, once ("+2 inputs" / "+1 input"; adaptive non-collapse cards "+ input"), and
 * its tooltip listing the folded inputs by name.
 */
export function addSlotText(row: Extract<InputRow, { kind: 'add' }>, collapse: boolean): { text: string; title: string } {
  if (!collapse) {
    return { text: '+ input', title: `Add an input — free: ${row.free.map((p) => p.label).join(', ')}. Click to see what is connected and what you can add, or drop a wire here.` };
  }
  const n = row.hidden.length;
  return {
    text: `+${n} input${n === 1 ? '' : 's'}`,
    title: `${n} more input${n === 1 ? '' : 's'}: ${row.hidden.map((p) => p.label).join(', ')}. Click to see what is connected and what you can add, or drop a wire here.`,
  };
}
