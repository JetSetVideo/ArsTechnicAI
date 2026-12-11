// ─────────────────────────────────────────────────────────────────────────────
// Nested groups (subgroups), moving a whole group, and group layouts.
//
// A node's group chain = `clusterParents` (outermost first) + its own plate (the cluster*
// fields). Every member of a group carries a copy of that group's info, so the tree is
// rebuilt from the nodes alone and saves / undoes like any node edit. Pure functions.
// ─────────────────────────────────────────────────────────────────────────────

import { CLUSTER_GAP_MIN_X, CLUSTER_GAP_MIN_Y, CLUSTER_HEADER, CLUSTER_PAD_TOP, CLUSTER_PAD_X, CLUSTER_PAD_BOTTOM, plateAround, ensureFrameContains, type ClusterRect } from '@/lib/pipeline/clusterLayout';
import { nodeSize } from '@/lib/pipeline/nodeSizing';
import type { GroupInfo, GroupLayout, PipelineNode } from '@/types/pipeline';

// ── Chains ──────────────────────────────────────────────────────────────────

/** The node's groups, outermost first. */
export function chainOf(node: PipelineNode): GroupInfo[] {
  const out = [...(node.clusterParents ?? [])];
  if (node.clusterId) {
    out.push({
      id: node.clusterId, title: node.clusterTitle, icon: node.clusterIcon, frame: node.clusterFrame,
      collapsed: node.clusterCollapsed, layout: node.clusterLayout, portsOpen: node.clusterPortsOpen,
    });
  }
  return out;
}

/** Writes a chain back: last entry → cluster* fields, the rest → clusterParents. */
export function withChain(node: PipelineNode, chain: GroupInfo[]): PipelineNode {
  const {
    clusterId: _a, clusterTitle: _b, clusterIcon: _c, clusterFrame: _d, clusterCollapsed: _e, clusterLayout: _f, clusterParents: _g, clusterPortsOpen: _h,
    ...rest
  } = node;
  if (chain.length === 0) return { ...rest, inLane: false, x: node.x, y: node.y };
  const inner = chain[chain.length - 1];
  return {
    ...rest,
    clusterId: inner.id,
    ...(inner.title !== undefined ? { clusterTitle: inner.title } : {}),
    ...(inner.icon !== undefined ? { clusterIcon: inner.icon } : {}),
    ...(inner.frame ? { clusterFrame: inner.frame } : {}),
    ...(inner.collapsed ? { clusterCollapsed: true } : {}),
    ...(inner.layout && inner.layout !== 'free' ? { clusterLayout: inner.layout } : {}),
    ...(inner.portsOpen ? { clusterPortsOpen: true } : {}),
    ...(chain.length > 1 ? { clusterParents: chain.slice(0, -1) } : {}),
  };
}

export const inGroup = (node: PipelineNode, groupId: string) =>
  node.clusterId === groupId || !!node.clusterParents?.some((g) => g.id === groupId);

/** Every node inside the group, subgroups included. */
export function groupMembers(nodes: readonly PipelineNode[], groupId: string): PipelineNode[] {
  return nodes.filter((n) => inGroup(n, groupId));
}

/** Latest info for a group (any member carries it). */
export function groupInfo(nodes: readonly PipelineNode[], groupId: string): GroupInfo | undefined {
  for (const n of nodes) {
    const hit = chainOf(n).find((g) => g.id === groupId);
    if (hit) return hit;
  }
  return undefined;
}

/** Patches one group's info on every member that carries it. Same array back when nothing changes. */
export function patchGroup(nodes: PipelineNode[], groupId: string, patch: (g: GroupInfo) => GroupInfo): PipelineNode[] {
  let changed = false;
  const next = nodes.map((n) => {
    if (!inGroup(n, groupId)) return n;
    const chain = chainOf(n);
    const updated = chain.map((g) => (g.id === groupId ? patch(g) : g));
    if (updated.every((g, i) => g === chain[i])) return n;
    changed = true;
    return withChain(n, updated);
  });
  return changed ? next : nodes;
}

// ── Tree (for drawing) ──────────────────────────────────────────────────────

export interface GroupNodeInfo {
  id: string;
  parentId: string | null;
  depth: number;
  info: GroupInfo;
  /** Cards directly in this group (not in a subgroup). */
  directIds: string[];
  /** Subgroups directly inside. */
  childIds: string[];
  /** Every card inside, subgroups included. */
  memberIds: string[];
  /** Drawn frame: the stored one grown to contain its cards and subgroup plates. */
  frame: ClusterRect;
  /** Some group above is folded: this plate is hidden. */
  hiddenByParent: boolean;
}

const boxOf = (n: PipelineNode): ClusterRect => {
  const s = nodeSize(n);
  return { x: n.x ?? 0, y: n.y ?? 0, w: s.w, h: s.h };
};

/** The box a group occupies inside its parent: its frame, or its folded deck when folded. */
function drawnBox(e: GroupNodeInfo): ClusterRect {
  if (!e.info.collapsed) return e.frame;
  const size = foldedPlateSize(e.childIds.length + e.directIds.length);
  return { x: e.frame.x, y: e.frame.y, w: size.w, h: size.h };
}

/** All groups, parents before children (draw order: outer plates under inner ones). */
export function groupTree(nodes: readonly PipelineNode[]): GroupNodeInfo[] {
  const map = new Map<string, GroupNodeInfo>();
  const placed = nodes.filter((n) => n.x !== undefined && n.y !== undefined);
  for (const n of placed) {
    const chain = chainOf(n);
    chain.forEach((g, i) => {
      let entry = map.get(g.id);
      if (!entry) {
        entry = {
          id: g.id, parentId: i > 0 ? chain[i - 1].id : null, depth: i, info: g,
          directIds: [], childIds: [], memberIds: [], frame: { x: 0, y: 0, w: 0, h: 0 }, hiddenByParent: false,
        };
        map.set(g.id, entry);
      }
      entry.memberIds.push(n.id);
      if (i === chain.length - 1) entry.directIds.push(n.id);
    });
  }
  for (const e of map.values()) {
    if (e.parentId && map.has(e.parentId)) {
      const parent = map.get(e.parentId)!;
      if (!parent.childIds.includes(e.id)) parent.childIds.push(e.id);
    }
  }
  const byId = new Map(placed.map((n) => [n.id, n]));
  // Frames bottom-up: deepest first.
  const deepestFirst = [...map.values()].sort((a, b) => b.depth - a.depth);
  for (const e of deepestFirst) {
    const boxes: ClusterRect[] = e.directIds.map((id) => boxOf(byId.get(id)!));
    // A subgroup is a block inside its parent: pad around it like around a card
    // (a folded subgroup counts as its folded deck, not its open frame).
    for (const c of e.childIds) boxes.push(drawnBox(map.get(c)!));
    const around = boxes.length ? plateAround(boxes) : { x: 0, y: 0, w: 0, h: 0 };
    e.frame = e.info.frame ? ensureFrameContains(e.info.frame, around) : around;
  }
  const ordered = [...map.values()].sort((a, b) => a.depth - b.depth);
  for (const e of ordered) {
    const parent = e.parentId ? map.get(e.parentId) : undefined;
    e.hiddenByParent = !!parent && (parent.hiddenByParent || !!parent.info.collapsed);
  }
  return ordered;
}

// ── Grouping with nesting ───────────────────────────────────────────────────

/**
 * Puts `ids` into a new group. If they all sit inside one group G (and are not all of it), the new
 * group becomes a SUBGROUP of G. Subgroups fully selected move inside the new group intact;
 * partly selected subgroups lose the selected cards. Cards keep their places. Returns the
 * input array when there is nothing to do.
 */
export function nestIntoGroup(
  nodes: PipelineNode[],
  ids: readonly string[],
  group: { id: string; title: string; icon?: string },
): PipelineNode[] {
  const idSet = new Set(ids.filter((id) => nodes.some((n) => n.id === id)));
  if (idSet.size === 0) return nodes;
  const members = nodes.filter((n) => idSet.has(n.id));
  // Deepest group containing every selected card.
  const chains = members.map(chainOf);
  let common = 0;
  while (chains.every((c) => c.length > common && c[common].id === chains[0][common].id)) common += 1;
  // Selecting ALL of that group means "wrap it", not "subgroup inside it".
  while (common > 0) {
    const gid = chains[0][common - 1].id;
    const all = groupMembers(nodes, gid);
    if (all.length > 0 && all.every((n) => idSet.has(n.id))) common -= 1;
    else break;
  }
  const fullySelected = (gid: string) => groupMembers(nodes, gid).every((n) => idSet.has(n.id));
  const frame = plateAround(members.map(boxOf));
  const fresh: GroupInfo = { id: group.id, title: group.title, icon: group.icon, frame };
  return nodes.map((n) => {
    if (!idSet.has(n.id)) return n;
    const chain = chainOf(n);
    const above = chain.slice(0, common);
    // Below the container keep only groups that come along whole.
    const below: GroupInfo[] = [];
    for (const g of chain.slice(common)) {
      if (!fullySelected(g.id)) break;
      below.push(g);
    }
    return withChain({ ...n, inLane: false, x: n.x, y: n.y }, [...above, fresh, ...below]);
  });
}

/** Dissolves one group: its cards and subgroups move up to the group above (or become free). */
export function dissolveGroup(nodes: PipelineNode[], groupId: string): PipelineNode[] {
  let changed = false;
  const next = nodes.map((n) => {
    if (!inGroup(n, groupId)) return n;
    changed = true;
    return withChain(n, chainOf(n).filter((g) => g.id !== groupId));
  });
  return changed ? next : nodes;
}

/** Takes cards out of their innermost group (they stay in the groups above). */
export function leaveInnermost(nodes: PipelineNode[], ids: readonly string[]): PipelineNode[] {
  const idSet = new Set(ids);
  let changed = false;
  const next = nodes.map((n) => {
    if (!idSet.has(n.id) || !n.clusterId) return n;
    changed = true;
    return withChain(n, chainOf(n).slice(0, -1));
  });
  return changed ? next : nodes;
}

// ── Drop into / out of a plate (W10 fix, lane reuse) ───────────────────────

export interface RegroupChange { id: string; from: string | null; to: string | null; toTitle?: string }

const contains = (r: ClusterRect, x: number, y: number) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

/**
 * Cards `ids` were just dropped (dragged, or added) at their stored positions: each free card joins the deepest
 * open plate under its centre, or leaves its plate when its centre is outside it. Plates are measured WITHOUT the
 * dropped cards (a member dragged out must not stretch its own plate). Groups whose every member was dropped
 * together (a lone card's own plate, a whole subgroup in a multi-pick) travel with the cards and nest in the
 * target. A group with a row/column/grid layout re-arranges; the target plate's stored frame grows to hold the
 * card. Pure; the input array back when nothing changes (one store write → one undo step).
 */
export function regroupDropped(nodes: PipelineNode[], ids: readonly string[]): { nodes: PipelineNode[]; changes: RegroupChange[] } {
  const idSet = new Set(ids);
  const movers = nodes.filter((n) => idSet.has(n.id) && n.inLane === false && n.x !== undefined && n.y !== undefined);
  if (movers.length === 0) return { nodes, changes: [] };
  const others = nodes.filter((n) => !idSet.has(n.id));
  const tree = groupTree(others);
  const byGroup = new Map(tree.map((e) => [e.id, e]));
  const carried = (gid: string) => groupMembers(nodes, gid).every((n) => idSet.has(n.id));
  const open = tree.filter((e) => !e.hiddenByParent && !e.info.collapsed);
  const changes: RegroupChange[] = [];
  const relayout = new Set<string>();
  const grown = new Set<string>();
  let next = nodes;
  for (const card of movers) {
    const box = boxOf(card);
    const cx = box.x + box.w / 2; const cy = box.y + box.h / 2;
    let target: GroupNodeInfo | undefined;
    for (const e of open) if (contains(e.frame, cx, cy) && (!target || e.depth >= target.depth)) target = e;
    const chain = chainOf(card);
    let k = chain.length;
    while (k > 0 && carried(chain[k - 1].id)) k -= 1;
    const own = chain.slice(0, k);
    const below = chain.slice(k);
    let targetChain: GroupInfo[] = [];
    if (target) {
      const member = others.find((n) => inGroup(n, target!.id));
      const mc = member ? chainOf(member) : [];
      targetChain = mc.slice(0, mc.findIndex((g) => g.id === target!.id) + 1);
    }
    const sameChain = own.length === targetChain.length && own.every((g, i) => g.id === targetChain[i].id);
    if (sameChain) continue;
    const from = own.length ? own[own.length - 1].id : null;
    const to = targetChain.length ? targetChain[targetChain.length - 1].id : null;
    if (from && byGroup.get(from)?.info.layout && byGroup.get(from)!.info.layout !== 'free') relayout.add(from);
    if (to) {
      if (target?.info.layout && target.info.layout !== 'free') relayout.add(to); else grown.add(to);
    }
    changes.push({ id: card.id, from, to, ...(to ? { toTitle: targetChain[targetChain.length - 1].title } : {}) });
    next = next.map((n) => (n.id === card.id ? withChain({ ...n, inLane: false }, [...targetChain, ...below]) : n));
  }
  if (!changes.length) return { nodes, changes };
  // The plate that received cards keeps them inside its stored frame too (saves, inserts, fit read it).
  if (grown.size) {
    const drawn = groupTree(next);
    for (const gid of grown) {
      const entry = drawn.find((e) => e.id === gid);
      if (!entry) continue;
      // Walk up: parents may need to grow around the grown child.
      const chainIds: string[] = [];
      for (let e: GroupNodeInfo | undefined = entry; e; e = e.parentId ? drawn.find((t) => t.id === e!.parentId) : undefined) chainIds.push(e.id);
      for (const id of chainIds) {
        const f = drawn.find((e) => e.id === id)!.frame;
        const frame = { x: Math.round(f.x), y: Math.round(f.y), w: Math.round(f.w), h: Math.round(f.h) };
        next = patchGroup(next, id, (g) => (g.frame && g.frame.x === frame.x && g.frame.y === frame.y && g.frame.w === frame.w && g.frame.h === frame.h ? g : { ...g, frame }));
      }
    }
  }
  for (const gid of relayout) {
    const info = groupInfo(next, gid);
    if (info?.layout && info.layout !== 'free') next = layoutGroup(next, gid, info.layout);
  }
  return { nodes: next, changes };
}

// ── Move a whole group ──────────────────────────────────────────────────────

/** Moves every card in the group (subgroups included) and its plates by (dx, dy). */
export function moveGroup(nodes: PipelineNode[], groupId: string, dx: number, dy: number): PipelineNode[] {
  const rx = Math.round(dx); const ry = Math.round(dy);
  if (rx === 0 && ry === 0) return nodes;
  const tree = groupTree(nodes);
  const moving = new Set<string>([groupId]);
  for (const e of tree) if (e.parentId && moving.has(e.parentId)) moving.add(e.id);
  const drawn = new Map(tree.map((e) => [e.id, e.frame]));
  return nodes.map((n) => {
    if (!inGroup(n, groupId)) return n;
    const chain = chainOf(n).map((g) => {
      if (!moving.has(g.id)) return g;
      const f = drawn.get(g.id) ?? g.frame;
      return f ? { ...g, frame: { ...f, x: f.x + rx, y: f.y + ry } } : g;
    });
    return withChain({ ...n, inLane: false, x: (n.x ?? 0) + rx, y: (n.y ?? 0) + ry }, chain);
  });
}

// ── Layouts ────────────────────────────────────────────────────────────────

interface Block { kind: 'node' | 'group'; id: string; x: number; y: number; w: number; h: number }

/**
 * Arranges the group's direct children (cards and subgroup plates) in a row, a column or a grid,
 * in their current reading order, from the plate's top-left; the plate shrinks/grows to fit.
 * 'free' only records the choice.
 */
export function layoutGroup(nodes: PipelineNode[], groupId: string, layout: GroupLayout): PipelineNode[] {
  const tree = groupTree(nodes);
  const me = tree.find((e) => e.id === groupId);
  if (!me) return nodes;
  let next = patchGroup(nodes, groupId, (g) => ({ ...g, layout }));
  if (layout === 'free') return next;

  const byId = new Map(nodes.map((n) => [n.id, n]));
  const blocks: Block[] = [
    ...me.directIds.map((id) => ({ kind: 'node' as const, id, ...boxOf(byId.get(id)!) })),
    ...me.childIds.map((id) => ({ kind: 'group' as const, id, ...tree.find((e) => e.id === id)!.frame })),
  ].sort((a, b) => (layout === 'column' ? a.y - b.y || a.x - b.x : Math.abs(a.y - b.y) > 40 ? a.y - b.y : a.x - b.x));
  if (blocks.length === 0) return next;

  const gapX = CLUSTER_GAP_MIN_X + 12;
  const gapY = CLUSTER_GAP_MIN_Y + 12;
  const originX = me.frame.x + CLUSTER_PAD_X;
  const originY = me.frame.y + CLUSTER_PAD_TOP;
  const cols = layout === 'row' ? blocks.length : layout === 'column' ? 1 : Math.ceil(Math.sqrt(blocks.length));
  const colW: number[] = []; const rowH: number[] = [];
  blocks.forEach((b, i) => {
    const c = i % cols; const r = Math.floor(i / cols);
    colW[c] = Math.max(colW[c] ?? 0, b.w);
    rowH[r] = Math.max(rowH[r] ?? 0, b.h);
  });
  const colX = colW.map((_, c) => originX + colW.slice(0, c).reduce((s, w) => s + w + gapX, 0));
  const rowY = rowH.map((_, r) => originY + rowH.slice(0, r).reduce((s, h) => s + h + gapY, 0));

  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const tx = colX[i % cols]; const ty = rowY[Math.floor(i / cols)];
    if (b.kind === 'group') {
      next = moveGroup(next, b.id, tx - b.x, ty - b.y);
    } else {
      const dx = tx - b.x; const dy = ty - b.y;
      if (dx || dy) next = next.map((n) => (n.id === b.id ? { ...n, inLane: false, x: Math.round(tx), y: Math.round(ty) } : n));
    }
  }
  const width = colW.reduce((s, w) => s + w, 0) + gapX * (colW.length - 1) + CLUSTER_PAD_X * 2;
  const height = rowH.reduce((s, h) => s + h, 0) + gapY * (rowH.length - 1) + CLUSTER_PAD_TOP + CLUSTER_PAD_BOTTOM;
  return patchGroup(next, groupId, (g) => ({ ...g, layout, frame: { x: me.frame.x, y: me.frame.y, w: Math.round(width), h: Math.round(height) } }));
}

// ── Fit (double-click a corner) ─────────────────────────────────────────────

const sameRect = (a: ClusterRect | undefined, b: ClusterRect) =>
  !!a && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

/**
 * Snaps the group's plate (and every subgroup plate inside it) tight around what it holds:
 * the deepest subgroups are fitted first, then each parent around its cards and the FITTED
 * subgroup plates. Groups above `groupId` are left alone. One array back → one undo step.
 */
export function fitGroup(nodes: PipelineNode[], groupId: string): PipelineNode[] {
  const tree = groupTree(nodes);
  if (!tree.some((e) => e.id === groupId)) return nodes;
  // tree is parents-first, so one pass collects the whole subtree.
  const inside = new Set<string>([groupId]);
  for (const e of tree) if (e.parentId && inside.has(e.parentId)) inside.add(e.id);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const fitted = new Map<string, ClusterRect>();
  const deepestFirst = tree.filter((e) => inside.has(e.id)).sort((a, b) => b.depth - a.depth);
  for (const e of deepestFirst) {
    const boxes: ClusterRect[] = e.directIds.map((id) => boxOf(byId.get(id)!));
    for (const c of e.childIds) {
      const child = tree.find((t) => t.id === c)!;
      const f = fitted.get(c) ?? child.frame;
      boxes.push(drawnBox({ ...child, frame: f }));
    }
    if (boxes.length === 0) continue;
    const r = plateAround(boxes);
    fitted.set(e.id, { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) });
  }
  let next = nodes;
  for (const [id, frame] of fitted) next = patchGroup(next, id, (g) => (sameRect(g.frame, frame) ? g : { ...g, frame }));
  return next;
}

// ── Folded deck geometry (G4) ───────────────────────────────────────────────

/** One tile of the folded deck (a card or a subgroup's mini plate). */
export const FOLD_TILE_W = 300;
export const FOLD_TILE_H = 64;
/** How much of each tile behind the front one shows above it, and how many show. */
export const FOLD_PEEK = 7;
export const FOLD_MAX_PEEKS = 3;
const FOLD_GAP_TOP = 12;

/**
 * Drawn size of a FOLDED group plate holding `items` direct children (cards + subgroups).
 * The header keeps its open height (CLUSTER_HEADER) so folding never moves the title.
 */
export function foldedPlateSize(items: number): { w: number; h: number; deckTop: number } {
  const peeks = Math.min(Math.max(items - 1, 0), FOLD_MAX_PEEKS);
  const deckTop = CLUSTER_HEADER + FOLD_GAP_TOP + peeks * FOLD_PEEK;
  return {
    w: FOLD_TILE_W + CLUSTER_PAD_X * 2,
    h: items > 0 ? deckTop + FOLD_TILE_H + CLUSTER_PAD_BOTTOM : CLUSTER_HEADER + CLUSTER_PAD_BOTTOM,
    deckTop,
  };
}

export interface DeckItem { kind: 'node' | 'group'; id: string }

/**
 * What a folded group shows, front first: its direct children (subgroups and cards) in reading
 * order (top-to-bottom, then left-to-right), plus the counts for the badge.
 */
export function foldedDeck(nodes: readonly PipelineNode[], groupId: string): { items: DeckItem[]; direct: number; cards: number; subgroups: number } {
  const tree = groupTree(nodes);
  const me = tree.find((e) => e.id === groupId);
  if (!me) return { items: [], direct: 0, cards: 0, subgroups: 0 };
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const blocks = [
    ...me.childIds.map((id) => ({ kind: 'group' as const, id, ...tree.find((e) => e.id === id)!.frame })),
    ...me.directIds.map((id) => ({ kind: 'node' as const, id, ...boxOf(byId.get(id)!) })),
  ].sort((a, b) => (Math.abs(a.y - b.y) > 40 ? a.y - b.y : a.x - b.x));
  return {
    items: blocks.map(({ kind, id }) => ({ kind, id })),
    direct: blocks.length,
    cards: me.memberIds.length,
    subgroups: me.childIds.length,
  };
}

/** Folds / unfolds one group (subgroups included in what it hides). */
export function setGroupCollapsed(nodes: PipelineNode[], groupId: string, collapsed: boolean): PipelineNode[] {
  return patchGroup(nodes, groupId, (g) => (!!g.collapsed === collapsed ? g : { ...g, collapsed }));
}

/** A plate counts as snug when every side sits within this many scene px of the tight fit. */
export const SNUG_SLACK = 24;

/** Tight plate around one group's direct cards and (drawn) subgroup plates; null when empty. */
function tightAround(tree: GroupNodeInfo[], byId: Map<string, PipelineNode>, e: GroupNodeInfo): ClusterRect | null {
  const boxes: ClusterRect[] = e.directIds.map((id) => boxOf(byId.get(id)!));
  for (const c of e.childIds) {
    const child = tree.find((t) => t.id === c);
    if (child) boxes.push(drawnBox(child));
  }
  if (boxes.length === 0) return null;
  const r = plateAround(boxes);
  return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) };
}

/** Is the group's drawn frame within SNUG_SLACK of the tight fit on every side? */
export function isSnug(nodes: readonly PipelineNode[], groupId: string, slack = SNUG_SLACK): boolean {
  const tree = groupTree(nodes);
  const e = tree.find((t) => t.id === groupId);
  if (!e) return false;
  const tight = tightAround(tree, new Map(nodes.map((n) => [n.id, n])), e);
  if (!tight) return false;
  const f = e.frame;
  return tight.x - f.x <= slack && tight.y - f.y <= slack
    && (f.x + f.w) - (tight.x + tight.w) <= slack && (f.y + f.h) - (tight.y + tight.h) <= slack;
}

/**
 * Applies `change` to one group and then refits every group ABOVE it that hugged it before
 * (innermost first, stopping at the first loosely framed one — the user's own frame is left
 * alone): a parent that hugged its subgroup still hugs it after a fold, fit or arrangement, with
 * no gap where the subgroup's old size used to be. Only the ancestors' own frames change (sibling
 * subgroups keep theirs). One array back → one store write → one undo step; the same array back
 * when `change` changes nothing. Shared by fold, Fit frame to cards (groupHeader.ts) and Arrange.
 */
export function changeGroupAndRefitAncestors(
  nodes: PipelineNode[],
  groupId: string,
  change: (nodes: PipelineNode[]) => PipelineNode[],
): PipelineNode[] {
  const treeBefore = groupTree(nodes);
  const target = treeBefore.find((entry) => entry.id === groupId);
  if (!target) return nodes;
  const snugAncestorIds: string[] = [];
  for (let parentId = target.parentId; parentId; parentId = treeBefore.find((entry) => entry.id === parentId)?.parentId ?? null) {
    if (!isSnug(nodes, parentId)) break;
    snugAncestorIds.push(parentId);
  }
  let next = change(nodes);
  if (next === nodes) return nodes;
  for (const ancestorId of snugAncestorIds) {
    const tree = groupTree(next);
    const ancestor = tree.find((entry) => entry.id === ancestorId);
    const tight = ancestor && tightAround(tree, new Map(next.map((node) => [node.id, node])), ancestor);
    if (tight) next = patchGroup(next, ancestorId, (group) => (sameRect(group.frame, tight) ? group : { ...group, frame: tight }));
  }
  return next;
}

/** Folds / unfolds a group and refits the snug groups above it (one undo step). */
export function foldGroupAndRefit(nodes: PipelineNode[], groupId: string, collapsed: boolean): PipelineNode[] {
  return changeGroupAndRefitAncestors(nodes, groupId, (current) => setGroupCollapsed(current, groupId, collapsed));
}

/**
 * "Arrange cards": lays the group out as a row / column / grid (or records free placement) and
 * refits the snug groups above it (one undo step). Choosing free placement on a group that is
 * already free changes nothing (same array back, no undo step).
 */
export function arrangeGroupAndRefit(nodes: PipelineNode[], groupId: string, layout: GroupLayout): PipelineNode[] {
  const currentLayout = groupInfo(nodes, groupId)?.layout ?? 'free';
  if (layout === 'free' && currentLayout === 'free') return nodes;
  return changeGroupAndRefitAncestors(nodes, groupId, (current) => layoutGroup(current, groupId, layout));
}

/** The outermost FOLDED group the node is hidden in (wires end on that plate), if any. */
export function foldedGroupOf(node: PipelineNode): string | undefined {
  return chainOf(node).find((g) => g.collapsed)?.id;
}
