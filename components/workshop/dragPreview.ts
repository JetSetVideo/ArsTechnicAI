import { create } from 'zustand';

/**
 * Transient position & size of the node being dragged or resized.
 *
 * Keeps 60 fps pointer drags and 8-handle resizes out of the pipeline store so
 * only the active card and EdgeLayer re-render per frame, committing ONE
 * undoable write on pointerup.
 */
export interface DragPreviewState {
  id: string | null;
  x: number;
  y: number;
  w?: number;
  h?: number;
}

export const useDragPreview = create<DragPreviewState>(() => ({ id: null, x: 0, y: 0 }));

export function setDragPreview(id: string, x: number, y: number, w?: number, h?: number): void {
  useDragPreview.setState({ id, x, y, w, h });
}

export function clearDragPreview(): void {
  if (useDragPreview.getState().id !== null) {
    useDragPreview.setState({ id: null, w: undefined, h: undefined });
  }
}

/** The position a node is drawn at: its live drag/resize preview, else its stored position. */
export function previewPosition<T extends { id: string }>(
  node: T,
  stored: { x: number; y: number },
  preview: DragPreviewState,
): { x: number; y: number } {
  return preview.id === node.id ? { x: preview.x, y: preview.y } : stored;
}
