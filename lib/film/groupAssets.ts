// R13 Film — a group link's cards in reading order (SPEC D3). Pure.
// The group's direct cards and its direct subgroups are ordered together by reading order (rows top → bottom, then
// left → right; a row = items whose top is within ROW_TOLERANCE of the row's first item). A subgroup is expanded in
// place (recursively), so its cards stay contiguous and the band can draw one bracket per subgroup.

import type { GroupInfo, PipelineNode } from '@/types/pipeline';
import { chainOf } from '@/lib/pipeline/groupTree';

/** Scene px: two items whose tops differ by less than this sit on the same row. */
export const ROW_TOLERANCE = 80;

export interface GroupCard {
  node: PipelineNode;
  /** Subgroup titles between the linked group and the card, outermost first ([] for direct members). */
  path: string[];
  /** Matching subgroup ids (same length as `path`). */
  pathIds: string[];
}

type Pos = { x: number; y: number };
export type PositionOf = (node: PipelineNode) => Pos;

const defaultPosition: PositionOf = (node) => ({ x: node.x ?? 0, y: node.y ?? 0 });

interface Item { pos: Pos; node?: PipelineNode; group?: GroupInfo }

/** Rows top → bottom, each left → right. */
export function readingOrder<T extends { pos: Pos }>(items: readonly T[]): T[] {
  const byY = [...items].sort((a, b) => a.pos.y - b.pos.y || a.pos.x - b.pos.x);
  const rows: T[][] = [];
  for (const item of byY) {
    const row = rows[rows.length - 1];
    if (row && item.pos.y - row[0].pos.y < ROW_TOLERANCE) row.push(item);
    else rows.push([item]);
  }
  return rows.flatMap((row) => row.sort((a, b) => a.pos.x - b.pos.x));
}

/**
 * Cards inside `groupId` (subgroups flattened) in reading order, each with its subgroup path.
 * `skip` filters cards out (the Film node itself, cards with nothing to show are kept — the caller decides).
 */
export function groupCards(
  nodes: readonly PipelineNode[],
  groupId: string,
  opts: { positionOf?: PositionOf; skip?: (node: PipelineNode) => boolean } = {},
): GroupCard[] {
  const positionOf = opts.positionOf ?? defaultPosition;
  const chains = new Map<string, GroupInfo[]>();
  const members: PipelineNode[] = [];
  for (const node of nodes) {
    if (opts.skip?.(node)) continue;
    const chain = chainOf(node);
    if (!chain.some((g) => g.id === groupId)) continue;
    chains.set(node.id, chain);
    members.push(node);
  }
  const out: GroupCard[] = [];
  const walk = (level: string, path: string[], pathIds: string[], pool: PipelineNode[]) => {
    const items: Item[] = [];
    const subgroups = new Map<string, { info: GroupInfo; cards: PipelineNode[] }>();
    for (const node of pool) {
      const chain = chains.get(node.id) ?? [];
      const at = chain.findIndex((g) => g.id === level);
      const child = chain[at + 1];
      if (!child) { items.push({ pos: positionOf(node), node }); continue; }
      const sub = subgroups.get(child.id) ?? { info: child, cards: [] };
      sub.cards.push(node);
      subgroups.set(child.id, sub);
    }
    for (const sub of subgroups.values()) {
      const frame = sub.info.frame;
      const pos = frame
        ? { x: frame.x, y: frame.y }
        : sub.cards.map(positionOf).reduce((a, b) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y) }));
      items.push({ pos, group: sub.info });
    }
    for (const item of readingOrder(items)) {
      if (item.node) { out.push({ node: item.node, path, pathIds }); continue; }
      const g = item.group as GroupInfo;
      walk(g.id, [...path, g.title?.trim() || 'Group'], [...pathIds, g.id], subgroups.get(g.id)?.cards ?? []);
    }
  };
  walk(groupId, [], [], members);
  return out;
}

/** True when any card still belongs to the group. */
export function groupExists(nodes: readonly PipelineNode[], groupId: string): boolean {
  return nodes.some((n) => n.clusterId === groupId || !!n.clusterParents?.some((g) => g.id === groupId));
}

/** Title of a group (plate label), or "Group". */
export function groupTitle(nodes: readonly PipelineNode[], groupId: string): string {
  for (const n of nodes) {
    const hit = chainOf(n).find((g) => g.id === groupId);
    if (hit) return hit.title?.trim() || 'Group';
  }
  return 'Group';
}
