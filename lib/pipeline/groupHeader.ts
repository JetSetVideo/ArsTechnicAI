/**
 * Group plate header (round 11): the pure rules behind the header's fold toggle, its contents
 * chip, the expanding "Arrange cards" segment, "Fit frame to cards" and the History / undo
 * wording of group edits. No React, no store: GroupPlates / GroupToolbar call these and write the
 * result in one store update (one undo step); the store's describeEdit asks describeGroupEdit for
 * the label. Frame geometry (tight fit, snug parents) lives in groupTree.ts and is reused here.
 */
import { changeGroupAndRefitAncestors, fitGroup, groupTree, type GroupNodeInfo } from '@/lib/pipeline/groupTree';
import type { ClusterRect } from '@/lib/pipeline/clusterLayout';
import type { GroupLayout, PipelineNode } from '@/types/pipeline';

// ── Wording shared by the header and History ────────────────────────────────

/** "1 card", "3 cards": the user-facing word for a pipeline node. */
export function cardCount(count: number): string {
  return `${count} card${count === 1 ? '' : 's'}`;
}

/** "1 subgroup", "2 subgroups". */
export function subgroupCount(count: number): string {
  return `${count} subgroup${count === 1 ? '' : 's'}`;
}

/** The header's contents chip, written out: "5 cards · 1 subgroup" (no bare numbers or abbreviations). */
export function groupContentsLabel(contents: { cards: number; subgroups: number }): string {
  return contents.subgroups > 0 ? `${cardCount(contents.cards)} · ${subgroupCount(contents.subgroups)}` : cardCount(contents.cards);
}

// ── Fold toggle (the header's group icon) ───────────────────────────────────

/** Accessible name of the header's fold toggle: says what a press will do. */
export function foldToggleLabel(groupTitle: string, collapsed: boolean): string {
  return collapsed ? `Expand ${groupTitle}` : `Collapse ${groupTitle} into a deck`;
}

// ── Arrange cards segment ──────────────────────────────────────────────────

/** Every arrangement, in the order the expanded segment lists the ones after the active option. */
export const ARRANGEMENTS: readonly GroupLayout[] = ['free', 'row', 'column', 'grid'];

/** Visible name of each arrangement. */
export const ARRANGEMENT_LABEL: Record<GroupLayout, string> = {
  free: 'Free',
  row: 'Row',
  column: 'Column',
  grid: 'Grid',
};

/** What each arrangement does, for the option's tooltip. */
export const ARRANGEMENT_HINT: Record<GroupLayout, string> = {
  free: 'cards stay where you put them',
  row: 'cards side by side',
  column: 'cards top to bottom',
  grid: 'cards in rows and columns',
};

/**
 * Option order of the segment: the active arrangement FIRST, the others after it. Collapsed, only
 * the first shows; expanding reveals the rest to its right, so the option under the pointer never
 * moves (a second click or a double-click on it cannot pick another arrangement by accident).
 */
export function arrangementOrder(active: GroupLayout): GroupLayout[] {
  return [active, ...ARRANGEMENTS.filter((option) => option !== active)];
}

/**
 * Roving focus inside the EXPANDED segment: the option index a key moves to, or null when the
 * key is not a navigation key. Arrows wrap; Home / End jump to the ends.
 */
export function arrangementKeyTarget(key: string, index: number, count: number = ARRANGEMENTS.length): number | null {
  if (count <= 0) return null;
  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return (index + 1) % count;
    case 'ArrowLeft':
    case 'ArrowUp':
      return (index - 1 + count) % count;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}

/** Roving focus across the group tools row (APG toolbar): ←/→ wrap, Home / End jump to the ends. */
export function toolbarKeyTarget(key: string, index: number, count: number): number | null {
  if (key === 'ArrowUp' || key === 'ArrowDown') return null; // ↑/↓ stay free for the arrange segment
  return arrangementKeyTarget(key, index, count);
}

// ── Fit frame to cards ──────────────────────────────────────────────────────

const sameRect = (a: ClusterRect, b: ClusterRect) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

/** Every group's DRAWN frame, by id (what the user sees, not the stored frame). */
function drawnFrames(nodes: readonly PipelineNode[]): Map<string, ClusterRect> {
  return new Map(groupTree(nodes).map((group) => [group.id, group.frame]));
}

/**
 * "Fit frame to cards": snaps the group (and its subgroups, innermost first) around what it
 * holds, then refits every snug group above it (groupTree.changeGroupAndRefitAncestors). When no
 * DRAWN frame changes (the stored frame may differ while the drawn plate is already tight), the
 * input array comes back: no store write, no undo step — the caller says "Already fitted".
 */
export function fitGroupAndRefit(nodes: PipelineNode[], groupId: string): PipelineNode[] {
  const next = changeGroupAndRefitAncestors(nodes, groupId, (current) => fitGroup(current, groupId));
  if (next === nodes) return nodes;
  const framesBefore = drawnFrames(nodes);
  const framesAfter = drawnFrames(next);
  const unchanged = [...framesAfter].every(([id, frame]) => {
    const before = framesBefore.get(id);
    return !!before && sameRect(before, frame);
  });
  return unchanged ? nodes : next;
}

/** The last "Fit frame to cards" write: which group the user fitted and the node array it produced. */
export interface FitRecord {
  groupId: string;
  nodes: readonly PipelineNode[];
}

let lastFit: FitRecord | null = null;

/** GroupPlates records each Fit it writes, so History names the group the user fitted (not a refitted parent or subgroup). */
export function recordFit(groupId: string, nodes: readonly PipelineNode[]): void {
  lastFit = { groupId, nodes };
}

/** The last Fit write (describeEdit passes it to describeGroupEdit). */
export function lastFitRecord(): FitRecord | null {
  return lastFit;
}

// ── History / undo labels of group edits ────────────────────────────────────

/** "Arranged Group 1 as a grid" / "Set Group 1 to free placement". */
export function arrangementEditLabel(groupTitle: string, layout: GroupLayout): string {
  return layout === 'free' ? `Set ${groupTitle} to free placement` : `Arranged ${groupTitle} as a ${ARRANGEMENT_LABEL[layout].toLowerCase()}`;
}

const groupTitleOf = (group: GroupNodeInfo) => group.info.title || 'a group';

const storedFrameChanged = (before: GroupNodeInfo, after: GroupNodeInfo) => {
  const was = before.info.frame;
  const now = after.info.frame;
  if (!was || !now) return was !== now;
  return !sameRect(was, now);
};

/** The card changed only where it sits (or which plate holds it): a repack, a group move, a fit. */
const onlyPlacementChanged = (before: PipelineNode, after: PipelineNode) =>
  before.title === after.title
  && before.width === after.width
  && before.height === after.height
  && before.params === after.params
  && before.variants === after.variants
  && before.activeVariantId === after.activeVariantId;

/**
 * History / undo label of a group edit between two node arrays, or null when the change is not
 * about groups (describeEdit then describes the cards). Highest priority first: a new or dissolved
 * group, cards moved into / out of a plate, a renamed group, a new arrangement, a fold, a whole
 * group dragged by its header, then frame-only edits — "Fitted the frame of <the group the user
 * fitted> to its cards" when `fit` produced exactly `after`, otherwise "Resized the frame of …".
 * Nodes added, removed or linked are described by describeEdit before this runs.
 */
export function describeGroupEdit(
  before: readonly PipelineNode[],
  after: readonly PipelineNode[],
  fit: FitRecord | null = null,
): string | null {
  if (before === after) return null;
  const treeBefore = groupTree(before);
  const treeAfter = groupTree(after);
  const groupBeforeById = new Map(treeBefore.map((group) => [group.id, group]));
  const groupAfterById = new Map(treeAfter.map((group) => [group.id, group]));

  const created = treeAfter.find((group) => !groupBeforeById.has(group.id));
  if (created) return `Grouped ${cardCount(created.memberIds.length)} as ${groupTitleOf(created)}`;
  const dissolved = treeBefore.find((group) => !groupAfterById.has(group.id));
  if (dissolved) return `Ungrouped ${groupTitleOf(dissolved)}`;

  const nodeBeforeById = new Map(before.map((node) => [node.id, node]));
  const changedCards = after.filter((node) => {
    const previous = nodeBeforeById.get(node.id);
    return !!previous && previous !== node;
  });

  const joined = changedCards.filter((node) => node.clusterId && node.clusterId !== nodeBeforeById.get(node.id)!.clusterId);
  if (joined.length > 0) {
    const subject = joined.length === 1 ? joined[0].title : cardCount(joined.length);
    return `Moved ${subject} into ${joined[0].clusterTitle || 'a group'}`;
  }
  const left = changedCards.filter((node) => !node.clusterId && nodeBeforeById.get(node.id)!.clusterId);
  if (left.length > 0) {
    const subject = left.length === 1 ? left[0].title : cardCount(left.length);
    return `Moved ${subject} out of ${nodeBeforeById.get(left[0].id)!.clusterTitle || 'a group'}`;
  }

  for (const group of treeAfter) {
    const previous = groupBeforeById.get(group.id)!;
    if ((previous.info.title || '') !== (group.info.title || '')) {
      return `Renamed group ${previous.info.title || ''} to ${group.info.title || ''}`.replace(/\s+/g, ' ').trim();
    }
  }
  for (const group of treeAfter) {
    const layout = group.info.layout ?? 'free';
    if ((groupBeforeById.get(group.id)!.info.layout ?? 'free') !== layout) return arrangementEditLabel(groupTitleOf(group), layout);
  }
  for (const group of treeAfter) {
    if (!!groupBeforeById.get(group.id)!.info.collapsed !== !!group.info.collapsed) {
      return group.info.collapsed ? `Collapsed ${groupTitleOf(group)} into a deck` : `Expanded ${groupTitleOf(group)}`;
    }
  }

  // Frame-only edits may move cards (a repack, a header drag) but never edit them.
  if (!changedCards.every((node) => onlyPlacementChanged(nodeBeforeById.get(node.id)!, node))) return null;
  const reframed = treeAfter.filter((group) => storedFrameChanged(groupBeforeById.get(group.id)!, group));
  if (reframed.length === 0) return null;

  // A header drag moves every card of the group by the same offset (a resize repack does not).
  const offsets = new Set<string>();
  const movedIds = new Set<string>();
  for (const node of changedCards) {
    const previous = nodeBeforeById.get(node.id)!;
    if (previous.x === node.x && previous.y === node.y) continue;
    movedIds.add(node.id);
    offsets.add(`${(node.x ?? 0) - (previous.x ?? 0)},${(node.y ?? 0) - (previous.y ?? 0)}`);
  }
  const draggedGroup = movedIds.size > 0 && offsets.size === 1
    ? treeAfter.find((group) => group.memberIds.length === movedIds.size && group.memberIds.every((id) => movedIds.has(id)) && reframed.includes(group))
    : undefined;
  if (draggedGroup) return `Moved ${groupTitleOf(draggedGroup)}`;

  if (fit && fit.nodes === after) {
    const fitted = groupAfterById.get(fit.groupId);
    if (fitted) return `Fitted the frame of ${groupTitleOf(fitted)} to its cards`;
  }
  return `Resized the frame of ${groupTitleOf(reframed[reframed.length - 1])}`;
}
