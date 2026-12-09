import { create } from 'zustand';

/**
 * Transient position & size of the node being dragged or resized — or the shared offset of a group drag.
 *
 * Keeps 60 fps pointer drags and 8-handle resizes out of the pipeline store so
 * only the moving cards and EdgeLayer re-render per frame, committing ONE
 * undoable write on pointerup.
 */
export interface GroupDrag {
  /** Every card that moves (W7 D7: the marquee-picked cards). */
  ids: string[];
  /** Offset in scene units, applied to each card's stored position. */
  dx: number;
  dy: number;
  /** W10 fix (lane reuse): 'plate' = a whole group dragged by its header (cards keep their groups). */
  source?: 'cards' | 'plate';
}

export interface DragPreviewState {
  id: string | null;
  x: number;
  y: number;
  w?: number;
  h?: number;
  group: GroupDrag | null;
}

export const useDragPreview = create<DragPreviewState>(() => ({ id: null, x: 0, y: 0, group: null }));

export function setDragPreview(id: string, x: number, y: number, w?: number, h?: number): void {
  useDragPreview.setState({ id, x, y, w, h, group: null });
}

/** One write per pointermove for the whole group: every picked card reads the same offset. */
export function setGroupDragPreview(ids: string[], dx: number, dy: number, source: 'cards' | 'plate' = 'cards'): void {
  const prev = useDragPreview.getState().group;
  useDragPreview.setState({ id: null, group: { ids: prev && sameIds(prev.ids, ids) ? prev.ids : ids, dx, dy, ...(source === 'plate' ? { source } : {}) } });
}

export function clearDragPreview(): void {
  const state = useDragPreview.getState();
  if (state.id !== null || state.group !== null) {
    useDragPreview.setState({ id: null, w: undefined, h: undefined, group: null });
  }
}

function sameIds(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

/** The position a node is drawn at: its live drag/resize preview or group offset, else its stored position. */
export function previewPosition<T extends { id: string }>(
  node: T,
  stored: { x: number; y: number },
  preview: DragPreviewState,
): { x: number; y: number } {
  if (preview.id === node.id) return { x: preview.x, y: preview.y };
  if (preview.group && preview.group.ids.includes(node.id)) {
    return { x: stored.x + preview.group.dx, y: stored.y + preview.group.dy };
  }
  return stored;
}

/**
 * W7 D7: where every card of a group drag lands — each card's drawn position plus the same delta.
 * The result feeds `moveNodes` (one store write → one undo step). Unknown ids are skipped.
 */
export function groupMoveTargets<T extends { id: string }>(
  nodes: T[],
  ids: string[],
  dx: number,
  dy: number,
  positionOf: (node: T) => { x: number; y: number },
): Record<string, { x: number; y: number }> {
  const out: Record<string, { x: number; y: number }> = {};
  for (const node of nodes) {
    if (!ids.includes(node.id)) continue;
    const at = positionOf(node);
    out[node.id] = { x: at.x + dx, y: at.y + dy };
  }
  return out;
}

/**
 * W7 D7: which cards a press on `nodeId` drags. A press on a card that is in the marquee pick (with ≥ 2 picked)
 * moves the whole pick; anything else is a single-card drag.
 */
export function dragSet(nodeId: string, picked: string[], existing: (id: string) => boolean): string[] | null {
  if (picked.length < 2 || !picked.includes(nodeId)) return null;
  const ids = picked.filter(existing);
  return ids.length >= 2 ? ids : null;
}
