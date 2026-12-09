// ─────────────────────────────────────────────────────────────────────────────
// W10 — rebuild a blueprint's group chain on insert (lane core; used by the store's applyBlueprint).
//
// A blueprint with `groups` (custom workflows, lane `workflows`) keeps its plates, nesting, layout and card
// positions. This pure step works in the BLUEPRINT's own coordinates and returns the bounds; the store then shifts
// everything together into free canvas space. Blueprints without `groups` keep the old behaviour (one plate).
// ─────────────────────────────────────────────────────────────────────────────

import type { Blueprint, BlueprintGroup } from '@/types/blueprint';
import type { GroupInfo, PipelineNode } from '@/types/pipeline';
import { CLUSTER_PAD_BOTTOM, CLUSTER_PAD_TOP, CLUSTER_PAD_X } from '@/lib/pipeline/clusterLayout';

type Rect = { x: number; y: number; w: number; h: number };

export interface GroupedInsert {
  /** Compiled nodes with x/y, cluster* fields and clusterParents set (blueprint coordinates). */
  nodes: PipelineNode[];
  /** Union of every card and plate (blueprint coordinates). */
  bounds: Rect;
}

function union(rects: Rect[]): Rect | null {
  if (rects.length === 0) return null;
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  const r = Math.max(...rects.map((q) => q.x + q.w));
  const b = Math.max(...rects.map((q) => q.y + q.h));
  return { x, y, w: r - x, h: b - y };
}

/** Outermost-first chain of group ids ending at `id` (cycle-safe; unknown parents end the walk). */
export function groupChain(groups: ReadonlyMap<string, BlueprintGroup>, id: string): string[] {
  const chain: string[] = [];
  const seen = new Set<string>();
  let at: string | undefined = id;
  while (at && groups.has(at) && !seen.has(at)) {
    seen.add(at);
    chain.unshift(at);
    at = groups.get(at)?.parentId;
  }
  return chain;
}

export function applyBlueprintGroups(args: {
  blueprint: Blueprint;
  nodes: PipelineNode[];
  /** compiled node id → blueprint node id (compileBlueprint().sourceIds). */
  sourceIds: Record<string, string>;
  newId: () => string;
  sizeOf: (node: PipelineNode) => { w: number; h: number };
}): GroupedInsert {
  const { blueprint, sourceIds, newId, sizeOf } = args;
  const groups = new Map((blueprint.groups ?? []).map((g) => [g.id, g]));
  const newIds = new Map([...groups.keys()].map((id) => [id, newId()]));
  const srcById = new Map(blueprint.nodes.map((n) => [n.id, n]));

  // Positions: blueprint x/y (a grouped blueprint's (0,0) IS a position, unlike compileBlueprint's "unplaced"
  // convention); cards without numbers line up after the placed ones.
  const withXY = args.nodes.map((n) => {
    const src = srcById.get(sourceIds[n.id] ?? '');
    return src && Number.isFinite(src.x) && Number.isFinite(src.y) ? { ...n, x: src.x, y: src.y } : n;
  });
  const placedRects = withXY.filter((n) => n.x !== undefined && n.y !== undefined)
    .map((n) => ({ x: n.x!, y: n.y!, ...sizeOf(n) }));
  const start = union(placedRects);
  let cursor = start ? start.x + start.w + 48 : 0;
  const positioned = withXY.map((n) => {
    if (n.x !== undefined && n.y !== undefined) return { ...n, inLane: false as const };
    const at = { ...n, inLane: false as const, x: cursor, y: start?.y ?? 0 };
    cursor += sizeOf(n).w + 48;
    return at;
  });

  // Chains per node (innermost last).
  const chainOf = new Map<string, string[]>();
  for (const n of positioned) {
    const gid = srcById.get(sourceIds[n.id] ?? '')?.groupId;
    chainOf.set(n.id, gid && groups.has(gid) ? groupChain(groups, gid) : []);
  }

  // Frames: saved ones as is; missing ones from their members, deepest groups first.
  const depth = (id: string) => groupChain(groups, id).length;
  const frames = new Map<string, Rect>();
  for (const id of [...groups.keys()].sort((a, b) => depth(b) - depth(a))) {
    const saved = groups.get(id)?.frame;
    if (saved) { frames.set(id, saved); continue; }
    const cards = positioned.filter((n) => chainOf.get(n.id)?.at(-1) === id).map((n) => ({ x: n.x!, y: n.y!, ...sizeOf(n) }));
    const subs = [...groups.values()].filter((g) => g.parentId === id).map((g) => frames.get(g.id)).filter((f): f is Rect => !!f);
    const inner = union([...cards, ...subs]);
    if (!inner) continue;
    frames.set(id, {
      x: inner.x - CLUSTER_PAD_X,
      y: inner.y - CLUSTER_PAD_TOP,
      w: inner.w + CLUSTER_PAD_X * 2,
      h: inner.h + CLUSTER_PAD_TOP + CLUSTER_PAD_BOTTOM,
    });
  }

  const info = (id: string): GroupInfo => {
    const g = groups.get(id)!;
    return {
      id: newIds.get(id)!,
      ...(g.title !== undefined ? { title: g.title } : {}),
      ...(g.icon !== undefined ? { icon: g.icon } : {}),
      ...(frames.get(id) ? { frame: frames.get(id) } : {}),
      ...(g.collapsed !== undefined ? { collapsed: g.collapsed } : {}),
      ...(g.layout !== undefined ? { layout: g.layout } : {}),
      ...(g.portsOpen !== undefined ? { portsOpen: g.portsOpen } : {}),
    };
  };

  const nodes = positioned.map((n) => {
    const chain = chainOf.get(n.id) ?? [];
    if (chain.length === 0) return n;
    const inner = info(chain[chain.length - 1]);
    return {
      ...n,
      clusterId: inner.id,
      clusterTitle: inner.title,
      clusterIcon: inner.icon,
      clusterFrame: inner.frame,
      clusterCollapsed: inner.collapsed ?? false,
      clusterLayout: inner.layout,
      clusterPortsOpen: inner.portsOpen,
      ...(chain.length > 1 ? { clusterParents: chain.slice(0, -1).map(info) } : {}),
    };
  });

  const bounds = union([
    ...nodes.map((n) => ({ x: n.x!, y: n.y!, ...sizeOf(n) })),
    ...[...frames.values()],
  ]) ?? { x: 0, y: 0, w: 0, h: 0 };
  return { nodes, bounds };
}

/** Shift every position and plate frame of inserted nodes by (dx, dy). */
export function shiftInserted(nodes: PipelineNode[], dx: number, dy: number): PipelineNode[] {
  const move = <T extends Rect | undefined>(f: T): T => (f ? { ...f, x: f.x + dx, y: f.y + dy } : f) as T;
  return nodes.map((n) => ({
    ...n,
    x: (n.x ?? 0) + dx,
    y: (n.y ?? 0) + dy,
    ...(n.clusterFrame ? { clusterFrame: move(n.clusterFrame) } : {}),
    ...(n.clusterParents ? { clusterParents: n.clusterParents.map((g) => ({ ...g, frame: move(g.frame) })) } : {}),
  }));
}
