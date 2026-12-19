// ─────────────────────────────────────────────────────────────────────────────
// R16 GN-1 — picture roles of a Generate card (CONTRACT docs/r16-generate/SPEC.md, lane WIRE).
//
// A wired picture's role is TWO stored things, no new data model:
//   • the wire's `toPort`: pictures (Subject / Reference) · sketch (Sketch) · annotated (Picture + notes);
//   • on Pictures only, `params.roles[sourceNodeId]` (subject | reference; legacy style / location read as Reference).
// `pictureRoleOf` reads it; `inputRoleEdit` (pure) / `setInputRole` (store) switch it in ONE labelled undo step.
// PURE except `setInputRole`, which uses the store bound once by the workshop (`bindRoleStore`, like cardFit) so
// generatePlan / vitest can import this module without the store (no import cycle).
// ─────────────────────────────────────────────────────────────────────────────

import type { PipelineEdge } from '@/types/pipeline';
import { portsCompatible } from '@/lib/pipeline/catalog';
import { findPort, type PortNode } from '@/lib/pipeline/nodePorts';

export type PictureRole = 'subject' | 'reference' | 'sketch' | 'notes';

/** Input port that carries each role. Subject and Reference share Pictures (told apart by `params.roles`). */
export const ROLE_PORT: Record<PictureRole, string> = {
  subject: 'pictures',
  reference: 'pictures',
  sketch: 'sketch',
  notes: 'annotated',
};

/** The user's words for each role (chips, card labels, undo labels), in chip order. */
export const PICTURE_ROLE_LABEL: Record<PictureRole, string> = {
  subject: 'Subject',
  reference: 'Reference',
  sketch: 'Sketch',
  notes: 'Picture + notes',
};
export const PICTURE_ROLE_ORDER: readonly PictureRole[] = ['subject', 'reference', 'sketch', 'notes'];

/** One-line meaning of each role (chip titles). */
export const PICTURE_ROLE_HINT: Record<PictureRole, string> = {
  subject: 'the picture to work on — kept, edited or re-drawn',
  reference: 'sent along for likeness and detail, never edited',
  sketch: 'a composition guide — follow its layout, not its lines',
  notes: 'a picture with drawn notes saying what to change where',
};

/** Ports of a card that take a picture role (Generate: pictures, sketch, annotated). */
export const PICTURE_ROLE_PORTS: readonly string[] = ['pictures', 'sketch', 'annotated'];

export function isPictureRolePort(portId: string): boolean {
  return PICTURE_ROLE_PORTS.includes(portId);
}

/** Card types whose picture inputs carry roles (Generate). */
const ROLE_CARD_TYPES: ReadonlySet<string> = new Set(['generate']);

export function hasPictureRoles(type: string): boolean {
  return ROLE_CARD_TYPES.has(type);
}

type RoleNode = PortNode & { id: string; params?: Record<string, unknown> };

function storedRoles(node: { params?: Record<string, unknown> } | null | undefined): Record<string, unknown> {
  const r = node?.params?.roles;
  return r && typeof r === 'object' && !Array.isArray(r) ? (r as Record<string, unknown>) : {};
}

/**
 * Role of a wire into a picture port of `node` (null for any other port). On Pictures: the stored role of its
 * source card, else the first Pictures wire is the Subject and the others are References (same default as
 * generatePlan `roleOf`; pass the card's `edges` so the index is known — without them the wire reads as Subject).
 */
export function pictureRoleOf(
  edge: Pick<PipelineEdge, 'id' | 'from' | 'to' | 'toPort'>,
  node: { params?: Record<string, unknown> } | null | undefined,
  edges?: readonly Pick<PipelineEdge, 'id' | 'from' | 'to' | 'toPort'>[],
): PictureRole | null {
  if (edge.toPort === 'sketch') return 'sketch';
  if (edge.toPort === 'annotated') return 'notes';
  if (edge.toPort !== 'pictures') return null;
  const stored = storedRoles(node)[edge.from];
  if (stored === 'subject') return 'subject';
  if (stored === 'reference' || stored === 'style' || stored === 'location') return 'reference';
  if (!edges) return 'subject';
  const onPictures = edges.filter((e) => e.to === edge.to && e.toPort === 'pictures');
  const at = onPictures.findIndex((e) => e.id === edge.id);
  return at <= 0 ? 'subject' : 'reference';
}

/** Short role summary of one input port for the card label: "Subject", "Subject + 2 References", "Sketch". */
export function portRoleSummary(
  node: { id: string; params?: Record<string, unknown> },
  portId: string,
  edges: readonly PipelineEdge[],
): string | null {
  if (!isPictureRolePort(portId)) return null;
  const wires = edges.filter((e) => e.to === node.id && e.toPort === portId);
  if (!wires.length) return null;
  const counts = new Map<PictureRole, number>();
  for (const e of wires) {
    const role = pictureRoleOf(e, node, edges);
    if (role) counts.set(role, (counts.get(role) ?? 0) + 1);
  }
  return PICTURE_ROLE_ORDER.filter((r) => counts.has(r)).map((r) => {
    const n = counts.get(r)!;
    const word = PICTURE_ROLE_LABEL[r];
    return n === 1 ? word : `${n} ${word === 'Picture + notes' ? word : `${word}s`}`;
  }).join(' + ');
}

export type InputRoleEdit<N, E> =
  | { ok: true; nodes: N[]; edges: E[]; label: string; changed: boolean }
  | { ok: false; reason: string };

/**
 * PURE role switch of one wire into a Generate card. Moves the wire to the role's port (same edge id, same source,
 * so wire order and lineage stay), writes `params.roles[source]` for Subject / Reference, forgets it when the
 * source no longer feeds Pictures. A single-wire port (Picture + notes) that is taken hands its old wire to
 * Pictures as a Reference — no picture is ever dropped. Same arrays back (`changed: false`) when nothing changes.
 */
export function inputRoleEdit<N extends RoleNode, E extends PipelineEdge>(
  nodes: readonly N[],
  edges: readonly E[],
  nodeId: string,
  edgeId: string,
  role: PictureRole,
  nameOf: (node: N) => string = (n) => String((n as { title?: string }).title || n.type),
): InputRoleEdit<N, E> {
  const node = nodes.find((n) => n.id === nodeId);
  const edge = edges.find((e) => e.id === edgeId);
  if (!node || !edge || edge.to !== nodeId) return { ok: false, reason: 'That link is no longer on this card.' };
  if (!isPictureRolePort(edge.toPort)) return { ok: false, reason: 'Only a wired picture has a role.' };
  const targetPortId = ROLE_PORT[role];
  const target = findPort(node, targetPortId, 'in');
  if (!target) return { ok: false, reason: `${nameOf(node)} has no ${PICTURE_ROLE_LABEL[role]} input.` };
  if (!portsCompatible(edge.type, target.type)) {
    return { ok: false, reason: `This wire carries ${edge.type}; ${PICTURE_ROLE_LABEL[role]} takes ${target.type}.` };
  }
  const source = nodes.find((n) => n.id === edge.from);
  const label = `Set ${source ? nameOf(source) : 'a picture'} as ${PICTURE_ROLE_LABEL[role]} of ${nameOf(node)}`;
  const current = pictureRoleOf(edge, node, edges);
  if (current === role) return { ok: true, nodes: nodes as N[], edges: edges as E[], label, changed: false };

  let nextEdges = edges as E[];
  const hand: { edge?: E } = {};
  if (edge.toPort !== targetPortId) {
    const twin = edges.find((e) => e.id !== edge.id && e.from === edge.from && e.fromPort === edge.fromPort
      && e.to === nodeId && e.toPort === targetPortId);
    if (twin) return { ok: false, reason: `${source ? nameOf(source) : 'This picture'} is already wired as ${PICTURE_ROLE_LABEL[role]}.` };
    const taken = !target.multi ? edges.find((e) => e.to === nodeId && e.toPort === targetPortId) : undefined;
    // R16 FIX K8 (BRK-06): the taken wire goes to Pictures only when its picture is not ALREADY on Pictures —
    // otherwise it is dropped (the picture stays wired once, with the role it already has there).
    const alreadyOnPictures = !!taken && edges.some((e) => e.id !== taken.id && e.id !== edge.id && e.from === taken.from
      && e.fromPort === taken.fromPort && e.to === nodeId && e.toPort === 'pictures');
    nextEdges = edges.flatMap((e) => {
      if (e.id === edge.id) return [{ ...e, toPort: targetPortId }];
      if (taken && e.id === taken.id) {
        if (alreadyOnPictures) return [];
        hand.edge = { ...e, toPort: 'pictures' };
        return [hand.edge];
      }
      return [e];
    });
  }

  const roles = { ...storedRoles(node) };
  if (role === 'subject' || role === 'reference') roles[edge.from] = role;
  else if (!nextEdges.some((e) => e.to === nodeId && e.toPort === 'pictures' && e.from === edge.from)) delete roles[edge.from];
  // A wire handed over from a taken single port keeps its picture as a Reference.
  if (hand.edge) roles[hand.edge.from] = 'reference';
  const before = storedRoles(node);
  const sameRoles = Object.keys(roles).length === Object.keys(before).length
    && Object.entries(roles).every(([k, v]) => before[k] === v);
  const nextNodes = sameRoles
    ? nodes as N[]
    : nodes.map((n) => (n.id === nodeId ? { ...n, params: { ...(n.params ?? {}), roles } } : n));
  return { ok: true, nodes: nextNodes, edges: nextEdges, label, changed: nextNodes !== nodes || nextEdges !== edges };
}

// ── Store side (bound by the workshop) ──────────────────────────────────────

type RoleStore = {
  getState: () => { nodes: RoleNode[]; edges: PipelineEdge[]; labelLastEdit: (label: string) => void };
  setState: (partial: { nodes?: RoleNode[]; edges?: PipelineEdge[] }) => void;
};

let roleStore: RoleStore | null = null;
let roleNameOf: (node: RoleNode) => string = (n) => String((n as { title?: string }).title || n.type);

/** The workshop binds the pipeline store + the card-name reader once (PipelineNodeCard does it at module load). */
export function bindRoleStore(store: RoleStore, names?: (node: RoleNode) => string): void {
  roleStore = store;
  if (names) roleNameOf = names;
}

/**
 * Switch the role of one wired picture: ONE `setState` + `labelLastEdit("Set <source> as <Role> of <card>")` = one
 * undo step. Returns `{ ok: false, reason }` (nothing written) when the switch cannot happen; `{ ok: true }` also when
 * the picture already had that role (no write, no undo step).
 */
export function setInputRole(nodeId: string, edgeId: string, role: PictureRole): { ok: true; label: string } | { ok: false; reason: string } {
  if (!roleStore) return { ok: false, reason: 'The workshop is not ready.' };
  const state = roleStore.getState();
  const edit = inputRoleEdit(state.nodes, state.edges, nodeId, edgeId, role, roleNameOf);
  if (!edit.ok) return edit;
  if (!edit.changed) return { ok: true, label: edit.label };
  const patch: { nodes?: RoleNode[]; edges?: PipelineEdge[] } = {};
  if (edit.nodes !== state.nodes) patch.nodes = edit.nodes;
  if (edit.edges !== state.edges) patch.edges = edit.edges;
  roleStore.setState(patch);
  roleStore.getState().labelLastEdit(edit.label);
  return { ok: true, label: edit.label };
}
